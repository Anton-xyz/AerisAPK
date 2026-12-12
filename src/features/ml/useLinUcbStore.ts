import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAuthStore } from '@/data/authStore';
import { getLazyFirestore } from '@/data/firebase';
import { useLiveStore } from '@/data/liveStore';
import type { Phase } from '@/data/schema';
import { publishMlRecipeCommand } from '@/data/sources/mqtt';
import {
  AERIS_T2_RECIPES,
  computeProxyReward,
  computeRecipeEnergyCost,
  createInitialLinUcbState,
  evaluateRecipeExpectedReward,
  fetchLocalWeatherContext,
  recommendRecipe,
  updateLinUcbModel,
  type LinUcbContextInput,
  type LinUcbRecommendation,
  type LinUcbState,
  type Matrix5x5,
  type RecipeArmState,
  type RecipeId,
  type Vector5,
  type WeatherContext,
} from '@/features/ml/linUcbOptimizer';

const STORAGE_PREFIX = 'aeris-linucb-v1:';
const LAST_AUTO_CYCLE_PREFIX = 'aeris-linucb-last-cycle-v1:';
const WEATHER_REFRESH_MS = 15 * 60 * 1000;
const MIN_ABSORB_LEARN_MS = 5 * 60 * 1000;
const MAX_LEARNING_HISTORY = 20;

function readLastAutoAppliedCycleKey(deviceId: string): string | null {
  try {
    if (typeof window === 'undefined') return null;
    return window.localStorage.getItem(`${LAST_AUTO_CYCLE_PREFIX}${deviceId}`);
  } catch {
    return null;
  }
}

function writeLastAutoAppliedCycleKey(deviceId: string, cycleKey: string | null): void {
  try {
    if (typeof window === 'undefined') return;
    const key = `${LAST_AUTO_CYCLE_PREFIX}${deviceId}`;
    if (cycleKey === null) {
      window.localStorage.removeItem(key);
    } else {
      window.localStorage.setItem(key, cycleKey);
    }
  } catch {
    // Abaikan jika storage diblokir (Incognito/Private Browsing)
  }
}

export interface LinUcbOutcomeSummary {
  readonly recipeName: string;
  readonly co2DropPpm: number;
  readonly rewardScore: number;
  readonly mode: 'auto' | 'simulated';
  readonly timestamp: string;
}

export interface LinUcbLearningEntry {
  readonly cycleIndex: number;
  readonly recipeId: RecipeId;
  readonly recipeName: string;
  readonly rewardScore: number;
  readonly estimatedEnergySavingPct: number;
  readonly mode: 'auto' | 'simulated';
  readonly timestamp: string;
}

export interface LinUcbAnomalyAlert {
  readonly detected: boolean;
  readonly message: string;
  readonly timestamp: string;
}

interface SerializedArm {
  aFlat: number[];
  b: number[];
  pulls: number;
  totalReward: number;
}

interface SerializedLinUcbDoc {
  arms: Partial<Record<RecipeId, SerializedArm>>;
  updatedAt: string;
  lastOutcomeSummary?: LinUcbOutcomeSummary | null;
  learningHistory?: LinUcbLearningEntry[];
  autoPilotEnabled?: boolean;
  lastAutoAppliedAt?: string | null;
}

const BASELINE_ENERGY_COST = computeRecipeEnergyCost(true, 92, 45);

export function computeEstimatedEnergySavingPct(
  ptcEnabled: boolean,
  regenTempC: number,
  absorbMin: number,
): number {
  const cost = computeRecipeEnergyCost(ptcEnabled, regenTempC, absorbMin);
  if (BASELINE_ENERGY_COST <= 0) return 0;
  return Number((((BASELINE_ENERGY_COST - cost) / BASELINE_ENERGY_COST) * 100).toFixed(1));
}

function buildStorageKey(uid: string | null, deviceId: string): string {
  return `${STORAGE_PREFIX}${uid || 'guest'}:${deviceId}`;
}

function flattenMatrix5x5(m: Matrix5x5): number[] {
  const flat: number[] = [];
  for (let r = 0; r < 5; r++) {
    const row = m[r];
    for (let c = 0; c < 5; c++) {
      const val = row?.[c] ?? (r === c ? 1 : 0);
      flat.push(Number.isFinite(val) ? val : r === c ? 1 : 0);
    }
  }
  return flat;
}

function unflattenMatrix5x5(flat: unknown, fallback: Matrix5x5): Matrix5x5 {
  if (!Array.isArray(flat) || flat.length !== 25) return fallback;
  const rows: Vector5[] = [];
  for (let r = 0; r < 5; r++) {
    const base = r * 5;
    const v = (idx: number, def: number): number => {
      const raw: unknown = flat[base + idx];
      return typeof raw === 'number' && Number.isFinite(raw) ? raw : def;
    };
    rows.push([
      v(0, r === 0 ? 1 : 0),
      v(1, r === 1 ? 1 : 0),
      v(2, r === 2 ? 1 : 0),
      v(3, r === 3 ? 1 : 0),
      v(4, r === 4 ? 1 : 0),
    ]);
  }
  return [
    rows[0] ?? fallback[0],
    rows[1] ?? fallback[1],
    rows[2] ?? fallback[2],
    rows[3] ?? fallback[3],
    rows[4] ?? fallback[4],
  ];
}

function toVector5(raw: unknown, fallback: Vector5): Vector5 {
  if (!Array.isArray(raw) || raw.length !== 5) return fallback;
  const getNum = (idx: number): number => {
    const val: unknown = raw[idx];
    return typeof val === 'number' && Number.isFinite(val) ? val : (fallback[idx] ?? 0);
  };
  return [getNum(0), getNum(1), getNum(2), getNum(3), getNum(4)];
}

function sanitizeOutcomeSummary(raw: unknown): LinUcbOutcomeSummary | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const rec = raw as Partial<LinUcbOutcomeSummary>;
  if (
    typeof rec.recipeName !== 'string' ||
    typeof rec.co2DropPpm !== 'number' ||
    !Number.isFinite(rec.co2DropPpm) ||
    typeof rec.rewardScore !== 'number' ||
    !Number.isFinite(rec.rewardScore) ||
    (rec.mode !== 'auto' && rec.mode !== 'simulated') ||
    typeof rec.timestamp !== 'string'
  ) {
    return null;
  }
  return {
    recipeName: rec.recipeName,
    co2DropPpm: rec.co2DropPpm,
    rewardScore: rec.rewardScore,
    mode: rec.mode,
    timestamp: rec.timestamp,
  };
}

function sanitizeLearningHistory(raw: unknown): LinUcbLearningEntry[] {
  if (!Array.isArray(raw)) return [];
  const recipeMap = new Map<string, RecipeId>(AERIS_T2_RECIPES.map((r) => [r.id, r.id]));
  const out: LinUcbLearningEntry[] = [];
  for (const item of raw) {
    if (typeof item !== 'object' || item === null) continue;
    const rec = item as Partial<LinUcbLearningEntry>;
    const matchedRecipeId =
      typeof rec.recipeId === 'string' ? recipeMap.get(rec.recipeId) : undefined;
    if (
      typeof rec.cycleIndex !== 'number' ||
      !Number.isFinite(rec.cycleIndex) ||
      !matchedRecipeId ||
      typeof rec.recipeName !== 'string' ||
      typeof rec.rewardScore !== 'number' ||
      !Number.isFinite(rec.rewardScore) ||
      typeof rec.estimatedEnergySavingPct !== 'number' ||
      !Number.isFinite(rec.estimatedEnergySavingPct) ||
      (rec.mode !== 'auto' && rec.mode !== 'simulated') ||
      typeof rec.timestamp !== 'string'
    ) {
      continue;
    }
    out.push({
      cycleIndex: rec.cycleIndex,
      recipeId: matchedRecipeId,
      recipeName: rec.recipeName,
      rewardScore: rec.rewardScore,
      estimatedEnergySavingPct: rec.estimatedEnergySavingPct,
      mode: rec.mode,
      timestamp: rec.timestamp,
    });
  }
  return out.slice(-MAX_LEARNING_HISTORY);
}

function serializeLinUcbDoc(
  state: LinUcbState,
  lastOutcomeSummary: LinUcbOutcomeSummary | null,
  learningHistory: readonly LinUcbLearningEntry[],
  autoPilotEnabled: boolean,
  lastAutoAppliedAt: string | null,
): SerializedLinUcbDoc {
  const arms: Partial<Record<RecipeId, SerializedArm>> = {};
  for (const recipe of AERIS_T2_RECIPES) {
    const arm = state.arms[recipe.id];
    arms[recipe.id] = {
      aFlat: flattenMatrix5x5(arm.a),
      b: [arm.b[0], arm.b[1], arm.b[2], arm.b[3], arm.b[4]],
      pulls: arm.pulls,
      totalReward: arm.totalReward,
    };
  }
  return {
    arms,
    updatedAt: state.updatedAt,
    lastOutcomeSummary,
    learningHistory: learningHistory.slice(-MAX_LEARNING_HISTORY),
    autoPilotEnabled,
    lastAutoAppliedAt,
  };
}

function deserializeLinUcbDoc(raw: unknown): {
  state: LinUcbState;
  lastOutcomeSummary: LinUcbOutcomeSummary | null;
  learningHistory: LinUcbLearningEntry[];
  autoPilotEnabled: boolean;
  lastAutoAppliedAt: string | null;
} | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const doc = raw as Partial<SerializedLinUcbDoc>;
  if (!doc.arms || typeof doc.arms !== 'object') return null;

  const base = createInitialLinUcbState();
  const nextArms: Record<RecipeId, RecipeArmState> = { ...base.arms };

  for (const recipe of AERIS_T2_RECIPES) {
    const src = doc.arms[recipe.id];
    if (!src) continue;
    const defArm = base.arms[recipe.id];
    nextArms[recipe.id] = {
      a: unflattenMatrix5x5(src.aFlat, defArm.a),
      b: toVector5(src.b, defArm.b),
      pulls: typeof src.pulls === 'number' && Number.isFinite(src.pulls) ? Math.max(0, src.pulls) : 0,
      totalReward:
        typeof src.totalReward === 'number' && Number.isFinite(src.totalReward)
          ? src.totalReward
          : 0,
    };
  }

  return {
    state: {
      arms: nextArms,
      updatedAt: typeof doc.updatedAt === 'string' && doc.updatedAt ? doc.updatedAt : base.updatedAt,
    },
    lastOutcomeSummary: sanitizeOutcomeSummary(doc.lastOutcomeSummary),
    learningHistory: sanitizeLearningHistory(doc.learningHistory),
    autoPilotEnabled: doc.autoPilotEnabled === true,
    lastAutoAppliedAt: typeof doc.lastAutoAppliedAt === 'string' ? doc.lastAutoAppliedAt : null,
  };
}

function saveLocalLinUcb(
  uid: string | null,
  deviceId: string,
  state: LinUcbState,
  summary: LinUcbOutcomeSummary | null,
  history: readonly LinUcbLearningEntry[],
  autoPilotEnabled: boolean,
  lastAutoAppliedAt: string | null,
): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      buildStorageKey(uid, deviceId),
      JSON.stringify(
        serializeLinUcbDoc(state, summary, history, autoPilotEnabled, lastAutoAppliedAt),
      ),
    );
  } catch {
    // Abaikan error storage pada mode privat / kuota penuh
  }
}

function loadLocalLinUcb(uid: string | null, deviceId: string): {
  state: LinUcbState;
  lastOutcomeSummary: LinUcbOutcomeSummary | null;
  learningHistory: LinUcbLearningEntry[];
  autoPilotEnabled: boolean;
  lastAutoAppliedAt: string | null;
} {
  const empty = {
    state: createInitialLinUcbState(),
    lastOutcomeSummary: null,
    learningHistory: [],
    autoPilotEnabled: false,
    lastAutoAppliedAt: null,
  };
  if (typeof window === 'undefined') return empty;
  try {
    const raw = window.localStorage.getItem(buildStorageKey(uid, deviceId));
    if (!raw) return empty;
    const parsed: unknown = JSON.parse(raw);
    return deserializeLinUcbDoc(parsed) ?? empty;
  } catch {
    return empty;
  }
}

async function syncLinUcbToFirestore(
  uid: string,
  deviceId: string,
  state: LinUcbState,
  summary: LinUcbOutcomeSummary | null,
  history: readonly LinUcbLearningEntry[],
  autoPilotEnabled: boolean,
  lastAutoAppliedAt: string | null,
): Promise<void> {
  try {
    const db = await getLazyFirestore();
    if (!db) return;
    const { doc, setDoc } = await import('firebase/firestore');
    await setDoc(
      doc(db, 'users', uid, 'ml', deviceId),
      serializeLinUcbDoc(state, summary, history, autoPilotEnabled, lastAutoAppliedAt),
      { merge: true },
    );
  } catch {
    // Non-blocking: cache lokal tetap menyimpan state model
  }
}

function simulateRealisticCo2Drop(
  context: LinUcbContextInput,
  recommendation: LinUcbRecommendation,
): number {
  const r = recommendation.bestRecipe;
  const baseDrop = 95 + (context.co2Ppm - 400) * 0.14;
  const ptcBoost = r.ptcEnabled ? (r.regenTempC - 86) * 2.8 : -10;
  const durationBoost = (r.absorbMin - 35) * 1.4;
  const humidityPenalty = context.rhPct > 80 && r.id !== 'humid_guard' ? -14 : 8;
  const jitter = (Math.random() - 0.5) * 18;
  return Number(
    Math.max(25, baseDrop + ptcBoost + durationBoost + humidityPenalty + jitter).toFixed(1),
  );
}

export interface UseLinUcbResult {
  readonly recommendation: LinUcbRecommendation;
  readonly weather: WeatherContext;
  readonly totalCycles: number;
  readonly modelState: LinUcbState;
  readonly lastOutcomeSummary: LinUcbOutcomeSummary | null;
  readonly learningHistory: readonly LinUcbLearningEntry[];
  readonly currentEnergySavingPct: number;
  readonly avgEnergySavingPct: number;
  readonly bestObservedRecipeName: string | null;
  readonly anomalyAlert: LinUcbAnomalyAlert | null;
  readonly autoPilotEnabled: boolean;
  readonly lastAutoAppliedAt: string | null;
  readonly setAutoPilotEnabled: (enabled: boolean) => void;
  readonly dismissAnomalyAlert: () => void;
  readonly recordCycleOutcome: (co2DropPpm?: number) => number;
  readonly resetModel: () => void;
}

export function useLinUcb(deviceId: string | null): UseLinUcbResult {
  const cleanDeviceId = deviceId?.trim() || 'default';
  const uid = useAuthStore((s) => s.user?.uid ?? null);
  const env = useLiveStore((s) => s.environment.data);
  const deviceOnline = useLiveStore((s) => s.deviceOnline);
  const mqttClientConnected = useLiveStore((s) => s.mqttClientConnected);
  const systemPhase = useLiveStore((s) => s.system.data?.phase_summary);
  const cell01Phase = useLiveStore((s) => s.cell_01.data?.phase);
  const activePhase: Phase = systemPhase ?? cell01Phase ?? 'unknown';

  const [modelState, setModelState] = useState<LinUcbState>(
    () => loadLocalLinUcb(uid, cleanDeviceId).state,
  );
  const [lastOutcomeSummary, setLastOutcomeSummary] = useState<LinUcbOutcomeSummary | null>(
    () => loadLocalLinUcb(uid, cleanDeviceId).lastOutcomeSummary,
  );
  const [learningHistory, setLearningHistory] = useState<LinUcbLearningEntry[]>(
    () => loadLocalLinUcb(uid, cleanDeviceId).learningHistory,
  );
  const [autoPilotEnabled, setAutoPilotState] = useState<boolean>(
    () => loadLocalLinUcb(uid, cleanDeviceId).autoPilotEnabled,
  );
  const [lastAutoAppliedAt, setLastAutoAppliedAt] = useState<string | null>(
    () => loadLocalLinUcb(uid, cleanDeviceId).lastAutoAppliedAt,
  );
  const [anomalyAlert, setAnomalyAlert] = useState<LinUcbAnomalyAlert | null>(null);
  const [autoLearnedNonce, setAutoLearnedNonce] = useState(0);
  const [weather, setWeather] = useState<WeatherContext>(() => ({
    tempC: 28,
    rhPct: 75,
    source: 'fallback',
    fetchedAtMs: Date.now(),
  }));

  const absorbStartRef = useRef<{ co2Ppm: number; startedAtMs: number } | null>(null);
  const prevPhaseRef = useRef<Phase>(activePhase);
  const lastLearnedCycleTsRef = useRef<string | null>(null);
  const lastAutoAppliedCycleKeyRef = useRef<string | null>(null);

  // Muat cuaca lokal saat mount dan refresh tiap 15 menit
  useEffect(() => {
    let active = true;
    const load = () => {
      void fetchLocalWeatherContext().then((w) => {
        if (active) {
          setWeather(w);
        }
      });
    };
    load();
    const timer = window.setInterval(load, WEATHER_REFRESH_MS);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, []);

  // Sinkronkan model LinUCB per uid + deviceId dengan localStorage dan Cloud Firestore
  useEffect(() => {
    const local = loadLocalLinUcb(uid, cleanDeviceId);
    setModelState(local.state);
    setLastOutcomeSummary(local.lastOutcomeSummary);
    setLearningHistory(local.learningHistory);
    setAutoPilotState(local.autoPilotEnabled);
    setLastAutoAppliedAt(local.lastAutoAppliedAt);
    setAnomalyAlert(null);
    absorbStartRef.current = null;
    prevPhaseRef.current = 'unknown';
    lastLearnedCycleTsRef.current = null;
    lastAutoAppliedCycleKeyRef.current = null;
    writeLastAutoAppliedCycleKey(cleanDeviceId, null);

    if (!uid || !deviceId?.trim()) return;

    const controller = new AbortController();
    const isAborted = (): boolean => controller.signal.aborted;
    let unsubscribe: (() => void) | null = null;

    void (async () => {
      try {
        const db = await getLazyFirestore();
        if (!db || isAborted()) return;
        const { doc, onSnapshot } = await import('firebase/firestore');
        if (isAborted()) return;

        const docRef = doc(db, 'users', uid, 'ml', cleanDeviceId);
        const unsub = onSnapshot(
          docRef,
          (snap) => {
            if (isAborted() || !snap.exists()) return;
            const rawData = snap.data();
            if (Object.keys(rawData).length === 0) return;
            const cloudDoc = deserializeLinUcbDoc(rawData);
            if (!cloudDoc) return;
            saveLocalLinUcb(
              uid,
              cleanDeviceId,
              cloudDoc.state,
              cloudDoc.lastOutcomeSummary,
              cloudDoc.learningHistory,
              cloudDoc.autoPilotEnabled,
              cloudDoc.lastAutoAppliedAt,
            );
            setModelState(cloudDoc.state);
            setLastOutcomeSummary(cloudDoc.lastOutcomeSummary);
            setLearningHistory(cloudDoc.learningHistory);
            setAutoPilotState(cloudDoc.autoPilotEnabled);
            setLastAutoAppliedAt(cloudDoc.lastAutoAppliedAt);
          },
          () => {
            // Abaikan error listener agar cache lokal tetap bekerja
          },
        );

        if (isAborted()) {
          unsub();
          return;
        }
        unsubscribe = unsub;
      } catch {
        // Fallback aman ke localStorage
      }
    })();

    return () => {
      controller.abort();
      if (unsubscribe) {
        unsubscribe();
        unsubscribe = null;
      }
    };
  }, [uid, cleanDeviceId, deviceId]);

  const contextInput = useMemo<LinUcbContextInput>(() => {
    const tempC =
      env?.dht_valid && env.temperature_c !== null && Number.isFinite(env.temperature_c)
        ? env.temperature_c
        : weather.tempC;
    const rhPct =
      env?.dht_valid && env.humidity_rh !== null && Number.isFinite(env.humidity_rh)
        ? env.humidity_rh
        : weather.rhPct;
    const co2Ppm =
      env?.co2_valid && env.co2_ppm !== null && Number.isFinite(env.co2_ppm)
        ? env.co2_ppm
        : 420;
    return { tempC, rhPct, co2Ppm };
  }, [env, weather]);

  const recommendation = useMemo(
    () => recommendRecipe(modelState, contextInput),
    [modelState, contextInput],
  );

  const totalCycles = useMemo(
    () => AERIS_T2_RECIPES.reduce((sum, r) => sum + modelState.arms[r.id].pulls, 0),
    [modelState],
  );

  const currentEnergySavingPct = useMemo(() => {
    const r = recommendation.bestRecipe;
    return computeEstimatedEnergySavingPct(r.ptcEnabled, r.regenTempC, r.absorbMin);
  }, [recommendation]);

  const commitOutcome = useCallback(
    (co2DropPpm: number, mode: 'auto' | 'simulated'): number => {
      const chosen = recommendation.bestRecipe;
      const rewardScore = computeProxyReward(chosen, co2DropPpm);
      const armPulls = modelState.arms[chosen.id].pulls;
      const predictedReward = evaluateRecipeExpectedReward(modelState, chosen.id, contextInput);
      const isAnomaly = armPulls >= 2 && predictedReward - rewardScore > 1.8;
      const learningWeight = isAnomaly ? 0.25 : 1;

      const nextState = updateLinUcbModel(
        modelState,
        chosen.id,
        contextInput,
        co2DropPpm,
        0.58,
        0.96,
        learningWeight,
      );
      const nowIso = new Date().toISOString();
      const summary: LinUcbOutcomeSummary = {
        recipeName: chosen.name,
        co2DropPpm: Number(co2DropPpm.toFixed(1)),
        rewardScore,
        mode,
        timestamp: nowIso,
      };
      const entry: LinUcbLearningEntry = {
        cycleIndex: totalCycles + 1,
        recipeId: chosen.id,
        recipeName: chosen.name,
        rewardScore,
        estimatedEnergySavingPct: computeEstimatedEnergySavingPct(
          chosen.ptcEnabled,
          chosen.regenTempC,
          chosen.absorbMin,
        ),
        mode,
        timestamp: nowIso,
      };
      const nextHistory = [...learningHistory, entry].slice(-MAX_LEARNING_HISTORY);

      setModelState(nextState);
      setLastOutcomeSummary(summary);
      setLearningHistory(nextHistory);
      if (isAnomaly) {
        setAnomalyAlert({
          detected: true,
          message: `Anomali penurunan CO₂ pada ${chosen.name} (prediksi ${predictedReward.toFixed(2)}, aktual ${rewardScore.toFixed(2)}). Bobot belajar diturunkan ke 25%.`,
          timestamp: nowIso,
        });
      } else {
        setAnomalyAlert(null);
      }
      saveLocalLinUcb(
        uid,
        cleanDeviceId,
        nextState,
        summary,
        nextHistory,
        autoPilotEnabled,
        lastAutoAppliedAt,
      );
      if (uid && deviceId?.trim()) {
        void syncLinUcbToFirestore(
          uid,
          cleanDeviceId,
          nextState,
          summary,
          nextHistory,
          autoPilotEnabled,
          lastAutoAppliedAt,
        );
      }
      if (mode === 'auto') {
        setAutoLearnedNonce((n) => n + 1);
      }
      return co2DropPpm;
    },
    [
      contextInput,
      recommendation,
      modelState,
      totalCycles,
      learningHistory,
      autoPilotEnabled,
      lastAutoAppliedAt,
      uid,
      cleanDeviceId,
      deviceId,
    ],
  );

  const recordCycleOutcome = useCallback(
    (co2DropPpm?: number): number => {
      const effectiveDrop =
        typeof co2DropPpm === 'number' && Number.isFinite(co2DropPpm)
          ? co2DropPpm
          : simulateRealisticCo2Drop(contextInput, recommendation);
      return commitOutcome(effectiveDrop, 'simulated');
    },
    [commitOutcome, contextInput, recommendation],
  );

  // Pembelajaran otomatis saat fase Absorb ('capture') selesai menuju fase berikutnya
  useEffect(() => {
    const prevPhase = prevPhaseRef.current;
    prevPhaseRef.current = activePhase;

    if (!deviceId?.trim()) return;

    const validCo2 =
      env?.co2_valid && env.co2_ppm !== null && Number.isFinite(env.co2_ppm)
        ? env.co2_ppm
        : null;

    if (activePhase === 'capture') {
      if (!absorbStartRef.current && validCo2 !== null) {
        absorbStartRef.current = {
          co2Ppm: validCo2,
          startedAtMs: Date.now(),
        };
      }
      return;
    }

    const exitedAbsorbToNextStage =
      prevPhase === 'capture' &&
      (activePhase === 'regeneration' || activePhase === 'isolation' || activePhase === 'harvest');

    if (exitedAbsorbToNextStage && absorbStartRef.current) {
      const started = absorbStartRef.current;
      absorbStartRef.current = null;
      const elapsedMs = Date.now() - started.startedAtMs;
      const cycleTs = env?.ts ?? new Date().toISOString();

      if (
        elapsedMs >= MIN_ABSORB_LEARN_MS &&
        validCo2 !== null &&
        lastLearnedCycleTsRef.current !== cycleTs
      ) {
        lastLearnedCycleTsRef.current = cycleTs;
        const dropPpm = Math.max(0, Number((started.co2Ppm - validCo2).toFixed(1)));
        commitOutcome(dropPpm, 'auto');
      }
      return;
    }

    if (activePhase === 'idle' || activePhase === 'fault' || activePhase === 'unknown') {
      absorbStartRef.current = null;
    }
  }, [activePhase, env, deviceId, commitOutcome]);

  // Full Auto-Pilot: kirim resep rekomendasi secara otomatis satu kali per siklus baru / selesai auto-learn
  useEffect(() => {
    if (!autoPilotEnabled || deviceOnline !== true || !mqttClientConnected || !deviceId?.trim()) {
      return;
    }

    const isCycleTrigger = activePhase === 'capture' || autoLearnedNonce > 0;
    if (!isCycleTrigger) return;

    const cycleKey = `${cleanDeviceId}:${activePhase}:${String(autoLearnedNonce)}`;
    if (
      lastAutoAppliedCycleKeyRef.current === cycleKey ||
      readLastAutoAppliedCycleKey(cleanDeviceId) === cycleKey
    ) {
      return;
    }
    lastAutoAppliedCycleKeyRef.current = cycleKey;
    writeLastAutoAppliedCycleKey(cleanDeviceId, cycleKey);

    const r = recommendation.bestRecipe;
    void publishMlRecipeCommand({
      recipeId: r.id,
      absorbMin: r.absorbMin,
      ptcEnabled: r.ptcEnabled,
      regenTempC: r.regenTempC,
    })
      .then(() => {
        const appliedAt = new Date().toISOString();
        setLastAutoAppliedAt(appliedAt);
        saveLocalLinUcb(
          uid,
          cleanDeviceId,
          modelState,
          lastOutcomeSummary,
          learningHistory,
          autoPilotEnabled,
          appliedAt,
        );
        if (uid) {
          void syncLinUcbToFirestore(
            uid,
            cleanDeviceId,
            modelState,
            lastOutcomeSummary,
            learningHistory,
            autoPilotEnabled,
            appliedAt,
          );
        }
      })
      .catch(() => {
        // Izinkan retry jika publish gagal sementara
        if (lastAutoAppliedCycleKeyRef.current === cycleKey) {
          lastAutoAppliedCycleKeyRef.current = null;
        }
        if (readLastAutoAppliedCycleKey(cleanDeviceId) === cycleKey) {
          writeLastAutoAppliedCycleKey(cleanDeviceId, null);
        }
      });
  }, [
    autoPilotEnabled,
    deviceOnline,
    mqttClientConnected,
    deviceId,
    cleanDeviceId,
    activePhase,
    autoLearnedNonce,
    recommendation,
    uid,
    modelState,
    lastOutcomeSummary,
    learningHistory,
  ]);

  const setAutoPilotEnabled = useCallback(
    (enabled: boolean) => {
      setAutoPilotState(enabled);
      if (!enabled) {
        lastAutoAppliedCycleKeyRef.current = null;
        writeLastAutoAppliedCycleKey(cleanDeviceId, null);
      }
      saveLocalLinUcb(
        uid,
        cleanDeviceId,
        modelState,
        lastOutcomeSummary,
        learningHistory,
        enabled,
        lastAutoAppliedAt,
      );
      if (uid && deviceId?.trim()) {
        void syncLinUcbToFirestore(
          uid,
          cleanDeviceId,
          modelState,
          lastOutcomeSummary,
          learningHistory,
          enabled,
          lastAutoAppliedAt,
        );
      }
    },
    [
      uid,
      cleanDeviceId,
      deviceId,
      modelState,
      lastOutcomeSummary,
      learningHistory,
      lastAutoAppliedAt,
    ],
  );

  const dismissAnomalyAlert = useCallback(() => {
    setAnomalyAlert(null);
  }, []);

  const resetModel = useCallback(() => {
    const fresh = createInitialLinUcbState();
    setModelState(fresh);
    setLastOutcomeSummary(null);
    setLearningHistory([]);
    setAnomalyAlert(null);
    absorbStartRef.current = null;
    lastLearnedCycleTsRef.current = null;
    lastAutoAppliedCycleKeyRef.current = null;
    writeLastAutoAppliedCycleKey(cleanDeviceId, null);
    saveLocalLinUcb(uid, cleanDeviceId, fresh, null, [], autoPilotEnabled, lastAutoAppliedAt);
    if (uid && deviceId?.trim()) {
      void syncLinUcbToFirestore(
        uid,
        cleanDeviceId,
        fresh,
        null,
        [],
        autoPilotEnabled,
        lastAutoAppliedAt,
      );
    }
  }, [uid, cleanDeviceId, deviceId, autoPilotEnabled, lastAutoAppliedAt]);

  const avgEnergySavingPct = useMemo<number>(() => {
    if (learningHistory.length === 0) return 0;
    const sum = learningHistory.reduce((acc, entry) => acc + entry.estimatedEnergySavingPct, 0);
    return Number((sum / learningHistory.length).toFixed(1));
  }, [learningHistory]);

  const bestObservedRecipeName = useMemo<string | null>(() => {
    if (learningHistory.length === 0) return null;
    let best = learningHistory[0];
    for (const entry of learningHistory) {
      if (best && entry.rewardScore > best.rewardScore) {
        best = entry;
      }
    }
    return best ? best.recipeName : null;
  }, [learningHistory]);

  return {
    recommendation,
    weather,
    totalCycles,
    modelState,
    lastOutcomeSummary,
    learningHistory,
    currentEnergySavingPct,
    avgEnergySavingPct,
    bestObservedRecipeName,
    anomalyAlert,
    autoPilotEnabled,
    lastAutoAppliedAt,
    setAutoPilotEnabled,
    dismissAnomalyAlert,
    recordCycleOutcome,
    resetModel,
  };
}
