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
  FEATURE_DIM,
  fetchLocalWeatherContext,
  LINUCB_GAMMA,
  recommendRecipe,
  smoothTelemetrySample,
  updateLinUcbModel,
  type AerisRecipe,
  type LinUcbContextInput,
  type LinUcbRecommendation,
  type LinUcbState,
  type MatrixNxN,
  type RecipeArmState,
  type RecipeId,
  type VectorN,
  type WeatherContext,
} from '@/features/ml/linUcbOptimizer';
import {
  buildPredictiveAnalyticsSummary,
  type PredictiveAnalyticsSummary,
} from '@/features/ml/predictiveAnalytics';

const STORAGE_PREFIX = 'aeris-linucb-model-v2:';
const LAST_AUTO_CYCLE_PREFIX = 'aeris-linucb-last-cycle-v1:';
const WEATHER_REFRESH_MS = 15 * 60 * 1000;
const MIN_ABSORB_LEARN_MS = 5 * 60 * 1000;
const AUTO_PILOT_MIN_INTERVAL_MS = 60 * 1000;
const MAX_LEARNING_HISTORY = 20;

function readLastAutoAppliedCycleKey(deviceId: string): string | null {
  try {
    if (typeof window === 'undefined' || !useAuthStore.getState().user?.uid) return null;
    return window.localStorage.getItem(`${LAST_AUTO_CYCLE_PREFIX}${deviceId}`);
  } catch {
    return null;
  }
}

function writeLastAutoAppliedCycleKey(deviceId: string, cycleKey: string | null): void {
  try {
    if (typeof window === 'undefined' || !useAuthStore.getState().user?.uid) return;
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

function buildStorageKey(deviceId: string): string {
  return `${STORAGE_PREFIX}${deviceId}`;
}

function flattenMatrix(m: MatrixNxN): number[] {
  const flat: number[] = [];
  for (let r = 0; r < FEATURE_DIM; r++) {
    const row = m[r];
    for (let c = 0; c < FEATURE_DIM; c++) {
      const val = row?.[c] ?? (r === c ? 1 : 0);
      flat.push(Number.isFinite(val) ? val : r === c ? 1 : 0);
    }
  }
  return flat;
}

function unflattenMatrix(flat: unknown, fallback: MatrixNxN): MatrixNxN {
  if (!Array.isArray(flat)) return fallback;

  const srcDim =
    flat.length === FEATURE_DIM * FEATURE_DIM
      ? FEATURE_DIM
      : flat.length === 49
        ? 7
        : flat.length === 25
          ? 5
          : 0;
  if (srcDim === 0) return fallback;

  return Array.from({ length: FEATURE_DIM }, (_, r) =>
    Array.from({ length: FEATURE_DIM }, (_, c) => {
      const def = r === c ? 1 : 0;
      if (r < srcDim && c < srcDim) {
        const raw: unknown = flat[r * srcDim + c];
        return typeof raw === 'number' && Number.isFinite(raw) ? raw : def;
      }
      return def;
    }),
  );
}

function toVectorN(raw: unknown, fallback: VectorN): VectorN {
  if (!Array.isArray(raw)) return fallback;
  if (raw.length !== FEATURE_DIM && raw.length !== 7 && raw.length !== 5) return fallback;
  return Array.from({ length: FEATURE_DIM }, (_, idx) => {
    if (idx < raw.length) {
      const val: unknown = raw[idx];
      return typeof val === 'number' && Number.isFinite(val) ? val : (fallback[idx] ?? 0);
    }
    return 0;
  });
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
      aFlat: flattenMatrix(arm.a),
      b: arm.b.slice(0, FEATURE_DIM),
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
      a: unflattenMatrix(src.aFlat, defArm.a),
      b: toVectorN(src.b, defArm.b),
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
  deviceId: string,
  state: LinUcbState,
  summary: LinUcbOutcomeSummary | null,
  history: readonly LinUcbLearningEntry[],
  autoPilotEnabled: boolean,
  lastAutoAppliedAt: string | null,
): void {
  if (typeof window === 'undefined' || !useAuthStore.getState().user?.uid) return;
  try {
    window.localStorage.setItem(
      buildStorageKey(deviceId),
      JSON.stringify(
        serializeLinUcbDoc(state, summary, history, autoPilotEnabled, lastAutoAppliedAt),
      ),
    );
  } catch {
    // Abaikan error storage pada mode privat / kuota penuh
  }
}

function loadLocalLinUcb(deviceId: string): {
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
  if (typeof window === 'undefined' || !useAuthStore.getState().user?.uid) return empty;
  try {
    const raw = window.localStorage.getItem(buildStorageKey(deviceId));
    if (!raw) return empty;
    const parsed: unknown = JSON.parse(raw);
    return deserializeLinUcbDoc(parsed) ?? empty;
  } catch {
    return empty;
  }
}

async function syncLinUcbToFirestore(
  deviceId: string,
  state: LinUcbState,
  summary: LinUcbOutcomeSummary | null,
  history: readonly LinUcbLearningEntry[],
  autoPilotEnabled: boolean,
  lastAutoAppliedAt: string | null,
): Promise<void> {
  if (!useAuthStore.getState().user?.uid) return;
  try {
    const db = await getLazyFirestore();
    if (!db) return;
    const { doc, setDoc } = await import('firebase/firestore');
    await setDoc(
      doc(db, 'devices', deviceId, 'shared', 'ml'),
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
  readonly co2DeltaPpmPerMin: number;
  readonly tempDeltaCPerMin: number;
  readonly recentAvgReward: number | null;
  readonly rewardDeltaVsBaselinePct: number | null;
  readonly predictiveSummary: PredictiveAnalyticsSummary;
  readonly setAutoPilotEnabled: (enabled: boolean) => void;
  readonly dismissAnomalyAlert: () => void;
  readonly recordCycleOutcome: (co2DropPpm?: number) => number;
  readonly resetModel: () => void;
}

export function useLinUcb(
  deviceId: string | null,
  options?: { readonly enableSideEffects?: boolean },
): UseLinUcbResult {
  const enableSideEffects = options?.enableSideEffects ?? true;
  const cleanDeviceId = deviceId?.trim() || 'default';
  const uid = useAuthStore((s) => s.user?.uid ?? null);
  const env = useLiveStore((s) => s.environment.data);
  const cell01Data = useLiveStore((s) => s.cell_01.data);
  const cell02Data = useLiveStore((s) => s.cell_02.data);
  const pressureData = useLiveStore((s) => s.pressure.data);
  const co2Series = useLiveStore((s) => s.series.co2);
  const cell01TempSeries = useLiveStore((s) => s.series.cell01Temp);
  const cell02TempSeries = useLiveStore((s) => s.series.cell02Temp);
  const deviceOnline = useLiveStore((s) => s.deviceOnline);
  const dataMode = useLiveStore((s) => s.dataMode);
  const mqttClientConnected = useLiveStore((s) => s.mqttClientConnected);
  const systemPhase = useLiveStore((s) => s.system.data?.phase_summary);
  const phaseDetail = useLiveStore((s) => s.system.data?.phase_detail);
  const cell01Phase = useLiveStore((s) => s.cell_01.data?.phase);
  const activePhase: Phase = systemPhase ?? cell01Phase ?? 'unknown';

  const [modelState, setModelState] = useState<LinUcbState>(
    () => loadLocalLinUcb(cleanDeviceId).state,
  );
  const [lastOutcomeSummary, setLastOutcomeSummary] = useState<LinUcbOutcomeSummary | null>(
    () => loadLocalLinUcb(cleanDeviceId).lastOutcomeSummary,
  );
  const [learningHistory, setLearningHistory] = useState<LinUcbLearningEntry[]>(
    () => loadLocalLinUcb(cleanDeviceId).learningHistory,
  );
  const [autoPilotEnabled, setAutoPilotState] = useState<boolean>(
    () => loadLocalLinUcb(cleanDeviceId).autoPilotEnabled,
  );
  const [lastAutoAppliedAt, setLastAutoAppliedAt] = useState<string | null>(
    () => loadLocalLinUcb(cleanDeviceId).lastAutoAppliedAt,
  );
  const [anomalyAlert, setAnomalyAlert] = useState<LinUcbAnomalyAlert | null>(null);
  const [autoLearnedNonce, setAutoLearnedNonce] = useState(0);
  const [weather, setWeather] = useState<WeatherContext>(() => ({
    tempC: 28,
    rhPct: 75,
    source: 'fallback',
    fetchedAtMs: Date.now(),
  }));

  const absorbStartRef = useRef<{
    co2Ppm: number;
    startedAtMs: number;
    recipe: AerisRecipe;
    context: LinUcbContextInput;
  } | null>(null);
  const lastSampleKeyRef = useRef<string>('');
  const prevPhaseRef = useRef<Phase>(activePhase);
  const lastLearnedCycleTsRef = useRef<string | null>(null);
  const lastAutoAppliedCycleKeyRef = useRef<string | null>(null);
  const wasDeviceOfflineRef = useRef<boolean>(false);
  const prevTelemetryRef = useRef<{ co2Ppm: number; tempC: number; tsMs: number } | null>(null);
  const noiseFilterRef = useRef<{
    co2Win: number[];
    co2Ewma: number | null;
    tempWin: number[];
    tempEwma: number | null;
    rhWin: number[];
    rhEwma: number | null;
    u1Win: number[];
    u1Ewma: number | null;
    u2Win: number[];
    u2Ewma: number | null;
  }>({
    co2Win: [],
    co2Ewma: null,
    tempWin: [],
    tempEwma: null,
    rhWin: [],
    rhEwma: null,
    u1Win: [],
    u1Ewma: null,
    u2Win: [],
    u2Ewma: null,
  });
  const trendRef = useRef<{ co2DeltaPpmPerMin: number; tempDeltaCPerMin: number }>({
    co2DeltaPpmPerMin: 0,
    tempDeltaCPerMin: 0,
  });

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

  // Pulihkan state Auto-Pilot & pembelajaran saat IoT kembali online setelah mati listrik
  useEffect(() => {
    if (deviceOnline === false) {
      wasDeviceOfflineRef.current = true;
      absorbStartRef.current = null;
    } else if (deviceOnline === true && wasDeviceOfflineRef.current) {
      wasDeviceOfflineRef.current = false;
      absorbStartRef.current = null;
      lastAutoAppliedCycleKeyRef.current = null;
      writeLastAutoAppliedCycleKey(cleanDeviceId, null);
    }
  }, [deviceOnline, cleanDeviceId]);

  // Sinkronkan model LinUCB per deviceId dengan localStorage dan Cloud Firestore
  useEffect(() => {
    const local = loadLocalLinUcb(cleanDeviceId);
    setModelState(local.state);
    setLastOutcomeSummary(local.lastOutcomeSummary);
    setLearningHistory(local.learningHistory);
    setAutoPilotState(local.autoPilotEnabled);
    setLastAutoAppliedAt(local.lastAutoAppliedAt);
    setAnomalyAlert(null);
    setAutoLearnedNonce(0);
    absorbStartRef.current = null;
    prevPhaseRef.current = 'unknown';
    lastLearnedCycleTsRef.current = null;
    lastAutoAppliedCycleKeyRef.current = readLastAutoAppliedCycleKey(cleanDeviceId);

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

        const docRef = doc(db, 'devices', cleanDeviceId, 'shared', 'ml');
        const unsub = onSnapshot(
          docRef,
          (snap) => {
            if (isAborted() || !snap.exists()) return;
            const rawData = snap.data();
            if (Object.keys(rawData).length === 0) return;
            const cloudDoc = deserializeLinUcbDoc(rawData);
            if (!cloudDoc) return;
            saveLocalLinUcb(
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
    const rawTempC =
      env?.dht_valid && env.temperature_c !== null && Number.isFinite(env.temperature_c)
        ? env.temperature_c
        : weather.tempC;
    const rawRhPct =
      env?.dht_valid && env.humidity_rh !== null && Number.isFinite(env.humidity_rh)
        ? env.humidity_rh
        : weather.rhPct;
    const rawCo2Ppm =
      env?.co2_valid && env.co2_ppm !== null && Number.isFinite(env.co2_ppm)
        ? env.co2_ppm
        : 420;

    const nf = noiseFilterRef.current;
    const sampleKey = `${env?.ts ?? ''}|${cell01Data?.ts ?? ''}|${cell02Data?.ts ?? ''}`;
    const isNewSample = sampleKey !== lastSampleKeyRef.current;
    if (isNewSample) {
      lastSampleKeyRef.current = sampleKey;
    }

    const tempFiltered = isNewSample
      ? smoothTelemetrySample(nf.tempWin, nf.tempEwma, rawTempC)
      : { nextWindow: nf.tempWin, smoothed: nf.tempEwma ?? rawTempC };
    nf.tempWin = tempFiltered.nextWindow;
    nf.tempEwma = tempFiltered.smoothed;

    const rhFiltered = isNewSample
      ? smoothTelemetrySample(nf.rhWin, nf.rhEwma, rawRhPct)
      : { nextWindow: nf.rhWin, smoothed: nf.rhEwma ?? rawRhPct };
    nf.rhWin = rhFiltered.nextWindow;
    nf.rhEwma = rhFiltered.smoothed;

    const co2Filtered = isNewSample
      ? smoothTelemetrySample(nf.co2Win, nf.co2Ewma, rawCo2Ppm)
      : { nextWindow: nf.co2Win, smoothed: nf.co2Ewma ?? rawCo2Ppm };
    nf.co2Win = co2Filtered.nextWindow;
    nf.co2Ewma = co2Filtered.smoothed;

    const tempC = tempFiltered.smoothed;
    const rhPct = rhFiltered.smoothed;
    const co2Ppm = co2Filtered.smoothed;

    const sampleMs = env?.ts ? Date.parse(env.ts) : Number.NaN;
    if (!Number.isNaN(sampleMs)) {
      const prev = prevTelemetryRef.current;
      if (prev && sampleMs > prev.tsMs) {
        const dtMin = (sampleMs - prev.tsMs) / 60_000;
        if (dtMin >= 0.05) {
          const rawCo2Delta = (co2Ppm - prev.co2Ppm) / dtMin;
          const rawTempDelta = (tempC - prev.tempC) / dtMin;
          trendRef.current = {
            co2DeltaPpmPerMin: Number(Math.max(-40, Math.min(40, rawCo2Delta)).toFixed(2)),
            tempDeltaCPerMin: Number(Math.max(-4, Math.min(4, rawTempDelta)).toFixed(2)),
          };
          prevTelemetryRef.current = { co2Ppm, tempC, tsMs: sampleMs };
        }
      } else if (!prev) {
        prevTelemetryRef.current = { co2Ppm, tempC, tsMs: sampleMs };
      }
    }

    const rawUnit1TempC =
      cell01Data?.sensor_status === 'valid' &&
      cell01Data.temperature_c !== null &&
      Number.isFinite(cell01Data.temperature_c)
        ? cell01Data.temperature_c
        : null;
    const rawUnit2TempC =
      cell02Data?.sensor_status === 'valid' &&
      cell02Data.temperature_c !== null &&
      Number.isFinite(cell02Data.temperature_c)
        ? cell02Data.temperature_c
        : null;

    let unit1TempC: number | null = null;
    if (rawUnit1TempC !== null) {
      const u1Filtered = isNewSample
        ? smoothTelemetrySample(nf.u1Win, nf.u1Ewma, rawUnit1TempC)
        : { nextWindow: nf.u1Win, smoothed: nf.u1Ewma ?? rawUnit1TempC };
      nf.u1Win = u1Filtered.nextWindow;
      nf.u1Ewma = u1Filtered.smoothed;
      unit1TempC = u1Filtered.smoothed;
    }

    let unit2TempC: number | null = null;
    if (rawUnit2TempC !== null) {
      const u2Filtered = isNewSample
        ? smoothTelemetrySample(nf.u2Win, nf.u2Ewma, rawUnit2TempC)
        : { nextWindow: nf.u2Win, smoothed: nf.u2Ewma ?? rawUnit2TempC };
      nf.u2Win = u2Filtered.nextWindow;
      nf.u2Ewma = u2Filtered.smoothed;
      unit2TempC = u2Filtered.smoothed;
    }

    return {
      tempC,
      rhPct,
      co2Ppm,
      unit1TempC,
      unit2TempC,
      activePhase,
      co2DeltaPpmPerMin: trendRef.current.co2DeltaPpmPerMin,
      tempDeltaCPerMin: trendRef.current.tempDeltaCPerMin,
    };
  }, [env, weather, cell01Data, cell02Data, activePhase]);

  const recommendation = useMemo(
    () => recommendRecipe(modelState, contextInput),
    [modelState, contextInput],
  );

  const predictiveSummary = useMemo(
    () =>
      buildPredictiveAnalyticsSummary({
        cell01Buf: cell01TempSeries,
        cell02Buf: cell02TempSeries,
        co2Buf: co2Series,
        unit1TempC: contextInput.unit1TempC ?? null,
        unit2TempC: contextInput.unit2TempC ?? null,
        co2Ppm: contextInput.co2Ppm,
        co2DeltaPpmPerMin: contextInput.co2DeltaPpmPerMin ?? 0,
        activePhase,
        sensorValidity: {
          deviceOnline: deviceOnline === true,
          co2Valid: env?.co2_valid ?? false,
          dhtValid: env?.dht_valid ?? false,
          unit1Valid: cell01Data?.sensor_status === 'valid',
          unit2Valid:
            cell02Data?.sensor_status === 'valid' || cell02Data?.sensor_status === 'not_installed',
          pressureValid:
            pressureData?.sensor_status === 'valid' ||
            pressureData?.sensor_status === 'not_installed',
        },
      }),
    [
      cell01TempSeries,
      cell02TempSeries,
      co2Series,
      contextInput,
      activePhase,
      deviceOnline,
      env?.co2_valid,
      env?.dht_valid,
      cell01Data?.sensor_status,
      cell02Data?.sensor_status,
      pressureData?.sensor_status,
    ],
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
    (
      co2DropPpm: number,
      mode: 'auto' | 'simulated',
      overrideRecipe?: AerisRecipe,
      overrideContext?: LinUcbContextInput,
    ): number => {
      const chosen = overrideRecipe ?? recommendation.bestRecipe;
      const evalContext = overrideContext ?? contextInput;
      const rewardScore = computeProxyReward(chosen, co2DropPpm, evalContext);
      const armPulls = modelState.arms[chosen.id].pulls;
      const predictedReward = evaluateRecipeExpectedReward(modelState, chosen.id, evalContext);
      const isAnomaly = armPulls >= 2 && predictedReward - rewardScore > 0.38;
      const learningWeight = isAnomaly ? 0.25 : 1;

      const nextState = updateLinUcbModel(
        modelState,
        chosen.id,
        evalContext,
        co2DropPpm,
        LINUCB_GAMMA,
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
        cleanDeviceId,
        nextState,
        summary,
        nextHistory,
        autoPilotEnabled,
        lastAutoAppliedAt,
      );
      if (uid && deviceId?.trim()) {
        void syncLinUcbToFirestore(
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
    if (!enableSideEffects || dataMode !== 'live') {
      absorbStartRef.current = null;
      return;
    }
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
          recipe: recommendation.bestRecipe,
          context: contextInput,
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
        commitOutcome(dropPpm, 'auto', started.recipe, started.context);
      }
      return;
    }

    if (activePhase === 'idle' || activePhase === 'fault' || activePhase === 'unknown') {
      absorbStartRef.current = null;
    }
  }, [enableSideEffects, dataMode, activePhase, env, deviceId, commitOutcome, recommendation.bestRecipe, contextInput]);

  // Full Auto-Pilot: hanya kirim parameter resep saat siklus aktif berlangsung (tidak pernah saat IDLE)
  useEffect(() => {
    if (
      !enableSideEffects ||
      dataMode !== 'live' ||
      !autoPilotEnabled ||
      deviceOnline !== true ||
      !mqttClientConnected ||
      !deviceId?.trim()
    ) {
      return;
    }

    if (
      phaseDetail === 'idle' ||
      activePhase === 'idle' ||
      activePhase === 'unknown' ||
      activePhase === 'fault'
    ) {
      return;
    }

    const isCycleTrigger = activePhase === 'capture' || autoLearnedNonce > 0;
    if (!isCycleTrigger) return;

    if (lastAutoAppliedAt) {
      const lastMs = Date.parse(lastAutoAppliedAt);
      if (!Number.isNaN(lastMs) && Date.now() - lastMs < AUTO_PILOT_MIN_INTERVAL_MS) {
        return;
      }
    }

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
          cleanDeviceId,
          modelState,
          lastOutcomeSummary,
          learningHistory,
          autoPilotEnabled,
          appliedAt,
        );
        if (uid) {
          void syncLinUcbToFirestore(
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
    enableSideEffects,
    dataMode,
    autoPilotEnabled,
    deviceOnline,
    mqttClientConnected,
    deviceId,
    cleanDeviceId,
    activePhase,
    phaseDetail,
    autoLearnedNonce,
    lastAutoAppliedAt,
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
        cleanDeviceId,
        modelState,
        lastOutcomeSummary,
        learningHistory,
        enabled,
        lastAutoAppliedAt,
      );
      if (uid && deviceId?.trim()) {
        void syncLinUcbToFirestore(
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
    setAutoLearnedNonce(0);
    absorbStartRef.current = null;
    lastLearnedCycleTsRef.current = null;
    lastAutoAppliedCycleKeyRef.current = null;
    writeLastAutoAppliedCycleKey(cleanDeviceId, null);
    saveLocalLinUcb(cleanDeviceId, fresh, null, [], autoPilotEnabled, lastAutoAppliedAt);
    if (uid && deviceId?.trim()) {
      void syncLinUcbToFirestore(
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

  const { recentAvgReward, rewardDeltaVsBaselinePct } = useMemo(() => {
    if (learningHistory.length === 0) {
      return { recentAvgReward: null, rewardDeltaVsBaselinePct: null };
    }
    const recentSlice = learningHistory.slice(-5);
    const recentAvg =
      recentSlice.reduce((acc, entry) => acc + entry.rewardScore, 0) / recentSlice.length;
    const baselineSlice = learningHistory.slice(0, Math.min(3, learningHistory.length));
    const baselineAvg =
      learningHistory.length >= 4
        ? baselineSlice.reduce((acc, entry) => acc + entry.rewardScore, 0) / baselineSlice.length
        : 0.5;
    const deltaPct =
      baselineAvg > 0.05 ? ((recentAvg - baselineAvg) / baselineAvg) * 100 : 0;
    return {
      recentAvgReward: Number(recentAvg.toFixed(2)),
      rewardDeltaVsBaselinePct: Number(deltaPct.toFixed(1)),
    };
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
    co2DeltaPpmPerMin: contextInput.co2DeltaPpmPerMin ?? 0,
    tempDeltaCPerMin: contextInput.tempDeltaCPerMin ?? 0,
    recentAvgReward,
    rewardDeltaVsBaselinePct,
    predictiveSummary,
    setAutoPilotEnabled,
    dismissAnomalyAlert,
    recordCycleOutcome,
    resetModel,
  };
}
