import type { Phase } from '@/data/schema';

export type RecipeId =
  | 'eco_night'
  | 'eco_balanced'
  | 'standard_t2'
  | 'standard_boost'
  | 'rapid_tropical'
  | 'rapid_gentle'
  | 'deep_capture'
  | 'humid_guard'
  | 'absorb_only_eco';

export interface AerisRecipe {
  readonly id: RecipeId;
  readonly name: string;
  readonly absorbMin: number;
  readonly ptcEnabled: boolean;
  readonly regenTempC: number;
  readonly ptcModeLabel: string;
  readonly description: string;
  readonly bestForLabel: string;
  readonly plainSummary: string;
}

export const AERIS_T2_RECIPES: readonly AerisRecipe[] = [
  {
    id: 'eco_night',
    name: 'Eco Night',
    absorbMin: 55,
    ptcEnabled: true,
    regenTempC: 88,
    ptcModeLabel: 'Pemanas Hemat',
    description: 'Siklus hemat energi untuk operasi malam dengan beban CO₂ stabil.',
    bestForLabel: 'Udara sejuk & malam hari',
    plainSummary: 'Siklus sedot 55 menit dengan pemanas hemat 88 °C untuk efisiensi malam.',
  },
  {
    id: 'eco_balanced',
    name: 'Eco Balanced',
    absorbMin: 45,
    ptcEnabled: true,
    regenTempC: 88,
    ptcModeLabel: 'Pemanas Hemat',
    description: 'Keseimbangan durasi serap dan daya pemanas paling efisien.',
    bestForLabel: 'Cuaca normal & beban ringan',
    plainSummary: 'Durasi sedot 45 menit dengan pemanas hemat 88 °C untuk beban ringan.',
  },
  {
    id: 'standard_t2',
    name: 'Standard T2',
    absorbMin: 45,
    ptcEnabled: true,
    regenTempC: 92,
    ptcModeLabel: 'Pemanas Standar',
    description: 'Setelan standar harian untuk penangkapan CO₂ yang konsisten.',
    bestForLabel: 'Kondisi harian umum',
    plainSummary: 'Setelan standar 45 menit dengan pemanas 92 °C untuk kondisi normal.',
  },
  {
    id: 'standard_boost',
    name: 'Standard Boost',
    absorbMin: 45,
    ptcEnabled: true,
    regenTempC: 95,
    ptcModeLabel: 'Pemanas Penuh',
    description: 'Daya pemanas penuh untuk pemulihan penyerap secara maksimal.',
    bestForLabel: 'CO₂ sedang tinggi',
    plainSummary: 'Pemanas penuh 95 °C selama siklus 45 menit agar daya serap cepat pulih.',
  },
  {
    id: 'rapid_tropical',
    name: 'Rapid Tropical',
    absorbMin: 35,
    ptcEnabled: true,
    regenTempC: 90,
    ptcModeLabel: 'Pemanas Standar',
    description: 'Siklus cepat dengan pemanasan sedang untuk iklim tropis.',
    bestForLabel: 'Cuaca panas terik',
    plainSummary: 'Siklus cepat 35 menit dengan pemanas 90 °C agar listrik tetap efisien.',
  },
  {
    id: 'rapid_gentle',
    name: 'Rapid Gentle',
    absorbMin: 35,
    ptcEnabled: true,
    regenTempC: 88,
    ptcModeLabel: 'Pemanas Hemat',
    description: 'Siklus singkat berenergi rendah saat kadar CO₂ ruangan moderat.',
    bestForLabel: 'Udara hangat & kering',
    plainSummary: 'Siklus singkat 35 menit dengan pemanas 88 °C untuk menjaga keawetan alat.',
  },
  {
    id: 'deep_capture',
    name: 'Deep Capture',
    absorbMin: 55,
    ptcEnabled: true,
    regenTempC: 95,
    ptcModeLabel: 'Pemanas Penuh',
    description: 'Penyerapan panjang dan pemulihan penuh untuk kapasitas maksimal.',
    bestForLabel: 'Kadar CO₂ sangat tinggi',
    plainSummary: 'Durasi sedot 55 menit dan pemanas 95 °C untuk kapasitas serap penuh.',
  },
  {
    id: 'humid_guard',
    name: 'Humid Guard',
    absorbMin: 40,
    ptcEnabled: true,
    regenTempC: 93,
    ptcModeLabel: 'Pemanas Standar',
    description: 'Menjaga performa serap saat kelembapan udara sekitar tinggi.',
    bestForLabel: 'Kelembapan udara tinggi (>80%)',
    plainSummary: 'Pemanas 93 °C setelah 40 menit untuk menjaga kinerja saat udara lembap.',
  },
  {
    id: 'absorb_only_eco',
    name: 'Absorb Only Eco',
    absorbMin: 50,
    ptcEnabled: false,
    regenTempC: 0,
    ptcModeLabel: 'Tanpa Pemanas',
    description: 'Mode serap murni tanpa pemanas untuk penghematan listrik maksimal.',
    bestForLabel: 'Beban CO₂ rendah & hemat total',
    plainSummary: 'Menyerap 50 menit tanpa pemanas agar konsumsi listrik paling rendah.',
  },
] as const;

export interface WeatherContext {
  readonly tempC: number;
  readonly rhPct: number;
  readonly source: 'open-meteo' | 'fallback';
  readonly fetchedAtMs: number;
}

const OPEN_METEO_URL =
  'https://api.open-meteo.com/v1/forecast?latitude=-6.2088&longitude=106.8456&current=temperature_2m,relative_humidity_2m';
const WEATHER_TIMEOUT_MS = 4000;
const WEATHER_CACHE_TTL_MS = 15 * 60 * 1000;

let cachedWeather: WeatherContext | null = null;

export async function fetchLocalWeatherContext(): Promise<WeatherContext> {
  const now = Date.now();
  if (cachedWeather && now - cachedWeather.fetchedAtMs < WEATHER_CACHE_TTL_MS) {
    return cachedWeather;
  }

  const controller = new AbortController();
  const timer = globalThis.setTimeout(() => {
    controller.abort();
  }, WEATHER_TIMEOUT_MS);

  try {
    const res = await fetch(OPEN_METEO_URL, { signal: controller.signal });
    if (!res.ok) {
      throw new Error(`HTTP ${String(res.status)}`);
    }
    const json = (await res.json()) as {
      current?: {
        temperature_2m?: unknown;
        relative_humidity_2m?: unknown;
      };
    };

    const tempRaw = json.current?.temperature_2m;
    const rhRaw = json.current?.relative_humidity_2m;

    if (
      typeof tempRaw === 'number' &&
      Number.isFinite(tempRaw) &&
      typeof rhRaw === 'number' &&
      Number.isFinite(rhRaw)
    ) {
      const fresh: WeatherContext = {
        tempC: tempRaw,
        rhPct: rhRaw,
        source: 'open-meteo',
        fetchedAtMs: Date.now(),
      };
      cachedWeather = fresh;
      return fresh;
    }
  } catch {
    // Fallback aman saat offline, timeout, atau response tidak valid
  } finally {
    globalThis.clearTimeout(timer);
  }

  return (
    cachedWeather ?? {
      tempC: 28,
      rhPct: 75,
      source: 'fallback',
      fetchedAtMs: Date.now(),
    }
  );
}

export const FEATURE_DIM = 10;
export const DISCOUNT_GAMMA = 0.985;
export const LINUCB_GAMMA = DISCOUNT_GAMMA;

export type ModelMaturityStage = 'Cold Start' | 'Kalibrasi' | 'Optimal';

export type VectorN = readonly number[];
export type MatrixNxN = readonly VectorN[];

export interface LinUcbContextInput {
  readonly tempC: number;
  readonly rhPct: number;
  readonly co2Ppm: number;
  readonly unit1TempC?: number | null;
  readonly unit2TempC?: number | null;
  readonly activePhase?: Phase;
  readonly hourOfDay?: number;
  readonly co2DeltaPpmPerMin?: number;
  readonly tempDeltaCPerMin?: number;
}

export interface RecipeArmState {
  readonly a: MatrixNxN;
  readonly b: VectorN;
  readonly pulls: number;
  readonly totalReward: number;
}

export interface LinUcbState {
  readonly arms: Record<RecipeId, RecipeArmState>;
  readonly updatedAt: string;
}

export interface RecipeScore {
  readonly recipe: AerisRecipe;
  readonly ucbScore: number;
  readonly expectedReward: number;
  readonly explorationBonus: number;
  readonly warmStartBonus: number;
  readonly safetyBlocked: boolean;
  readonly safetyPriority: boolean;
  readonly safetyReason: string | null;
  readonly pulls: number;
}

export interface LinUcbRecommendation {
  readonly bestRecipe: AerisRecipe;
  readonly confidencePct: number;
  readonly reasonText: string;
  readonly topFactors: readonly string[];
  readonly maturityStage: ModelMaturityStage;
  readonly avgExplorationBonus: number;
  readonly safetyGuardActive: boolean;
  readonly safetyGuardLabel: string | null;
  readonly efficiencyBalanceScore: number;
  readonly scores: readonly RecipeScore[];
  readonly contextVector: VectorN;
}

/**
 * 3-point median spike rejection followed by EWMA smoothing.
 * Prevents transient sensor glitches from corrupting LinUCB weights.
 */
export function smoothTelemetrySample(
  recentWindow: readonly number[],
  prevEwma: number | null,
  newValue: number,
  ewmaAlpha = 0.45,
): { readonly smoothed: number; readonly nextWindow: number[]; readonly isOutlier: boolean } {
  const safeNew = Number.isFinite(newValue) ? newValue : (prevEwma ?? 0);
  const window3 = [...recentWindow.slice(-2), safeNew];
  let median = safeNew;
  if (window3.length === 3) {
    const sorted = [...window3].sort((a, b) => a - b);
    median = sorted[1] ?? safeNew;
  } else if (window3.length === 2) {
    median = ((window3[0] ?? safeNew) + (window3[1] ?? safeNew)) / 2;
  }

  const isOutlier = prevEwma !== null && Math.abs(safeNew - median) > Math.max(1, Math.abs(median) * 0.15);
  const alpha = clamp(ewmaAlpha, 0.1, 0.9);
  const smoothed = prevEwma === null ? median : alpha * median + (1 - alpha) * prevEwma;
  return {
    smoothed: Number(smoothed.toFixed(2)),
    nextWindow: window3,
    isOutlier,
  };
}

function clamp(v: number, min: number, max: number): number {
  if (!Number.isFinite(v)) return min;
  return Math.max(min, Math.min(max, v));
}

function normalizePhaseValue(phase: Phase | undefined): number {
  switch (phase) {
    case 'idle':
      return 0;
    case 'capture':
      return 0.25;
    case 'isolation':
      return 0.5;
    case 'regeneration':
      return 0.75;
    case 'harvest':
      return 1;
    default:
      return 0.1;
  }
}

export function buildContextVector(input: LinUcbContextInput): VectorN {
  const safeTempC = clamp(Number.isFinite(input.tempC) ? input.tempC : 28, 15, 45);
  const safeUnit1C = clamp(
    typeof input.unit1TempC === 'number' && Number.isFinite(input.unit1TempC)
      ? input.unit1TempC
      : safeTempC,
    15,
    110,
  );
  const safeUnit2C = clamp(
    typeof input.unit2TempC === 'number' && Number.isFinite(input.unit2TempC)
      ? input.unit2TempC
      : safeUnit1C,
    15,
    110,
  );
  const safeRhPct = clamp(Number.isFinite(input.rhPct) ? input.rhPct : 75, 20, 100);
  const safeCo2Ppm = clamp(Number.isFinite(input.co2Ppm) ? input.co2Ppm : 500, 350, 2500);

  const ambientTempNorm = clamp((safeTempC - 15) / 30, 0, 1);
  const unit1TempNorm = clamp((safeUnit1C - 15) / 95, 0, 1);
  const unit2TempNorm = clamp((safeUnit2C - 15) / 95, 0, 1);
  const unitTempDiffNorm = clamp(Math.abs(safeUnit1C - safeUnit2C) / 30, 0, 1);
  const rhNorm = clamp((safeRhPct - 20) / 80, 0, 1);
  const co2Norm = clamp((safeCo2Ppm - 350) / 2150, 0, 1);
  const co2DeltaNorm = clamp(
    typeof input.co2DeltaPpmPerMin === 'number' && Number.isFinite(input.co2DeltaPpmPerMin)
      ? (input.co2DeltaPpmPerMin + 25) / 50
      : 0.5,
    0,
    1,
  );
  const phaseNorm = normalizePhaseValue(input.activePhase);
  const hour =
    typeof input.hourOfDay === 'number' && Number.isFinite(input.hourOfDay)
      ? input.hourOfDay
      : new Date().getHours() + new Date().getMinutes() / 60;
  const timeOfDayNorm = (Math.sin((2 * Math.PI * (hour % 24)) / 24) + 1) / 2;

  return [
    1,
    ambientTempNorm,
    unit1TempNorm,
    unit2TempNorm,
    unitTempDiffNorm,
    rhNorm,
    co2Norm,
    co2DeltaNorm,
    phaseNorm,
    timeOfDayNorm,
  ];
}

export function createIdentityMatrix(dim = FEATURE_DIM): MatrixNxN {
  return Array.from({ length: dim }, (_, r) =>
    Array.from({ length: dim }, (_, c) => (r === c ? 1 : 0)),
  );
}

export function createZeroVector(dim = FEATURE_DIM): VectorN {
  return Array.from({ length: dim }, () => 0);
}

function toSquareMatrix(rows: number[][], dim = FEATURE_DIM): MatrixNxN {
  return Array.from({ length: dim }, (_, r) => {
    const row = rows[r];
    return Array.from({ length: dim }, (_, c) => row?.[c] ?? (r === c ? 1 : 0));
  });
}

export function isFiniteVector(v: VectorN, dim = FEATURE_DIM): boolean {
  if (v.length !== dim) return false;
  return v.every((val) => Number.isFinite(val));
}

export function isFiniteMatrix(m: MatrixNxN, dim = FEATURE_DIM): boolean {
  if (m.length !== dim) return false;
  return m.every((row) => isFiniteVector(row, dim));
}

export interface SanitizedRecipeCommand {
  readonly recipeId: string;
  readonly absorbMin: number;
  readonly ptcEnabled: boolean;
  readonly regenTempC: number;
}

export function sanitizeRecipeCommand(recipe: {
  readonly recipeId?: string;
  readonly id?: string;
  readonly absorbMin: number;
  readonly ptcEnabled?: boolean;
  readonly regenTempC: number;
}): SanitizedRecipeCommand {
  const rawId =
    typeof recipe.recipeId === 'string'
      ? recipe.recipeId
      : typeof recipe.id === 'string'
        ? recipe.id
        : 'standard_t2';
  const recipeId = rawId.trim() || 'standard_t2';
  const ptcEnabled =
    typeof recipe.ptcEnabled === 'boolean' ? recipe.ptcEnabled : recipe.regenTempC > 0;
  const absorbMin = Math.round(
    clamp(Number.isFinite(recipe.absorbMin) ? recipe.absorbMin : 45, 30, 60),
  );
  const regenTempC = !ptcEnabled
    ? 0
    : Math.round(clamp(Number.isFinite(recipe.regenTempC) ? recipe.regenTempC : 92, 85, 95));
  return { recipeId, absorbMin, ptcEnabled, regenTempC };
}

export function invertMatrix(matrix: MatrixNxN, dim = FEATURE_DIM): MatrixNxN | null {
  if (!isFiniteMatrix(matrix, dim)) {
    return null;
  }
  const aug: number[][] = Array.from({ length: dim }, (_, r) => {
    const src = matrix[r];
    const left = Array.from({ length: dim }, (_, c) => src?.[c] ?? 0);
    const right = Array.from({ length: dim }, (_, c) => (r === c ? 1 : 0));
    return [...left, ...right];
  });

  for (let col = 0; col < dim; col++) {
    let pivotRow = col;
    let maxVal = Math.abs(aug[col]?.[col] ?? 0);

    for (let r = col + 1; r < dim; r++) {
      const candidate = Math.abs(aug[r]?.[col] ?? 0);
      if (candidate > maxVal) {
        maxVal = candidate;
        pivotRow = r;
      }
    }

    if (maxVal < 1e-10) {
      return null;
    }

    if (pivotRow !== col) {
      const tmp = aug[col];
      const swap = aug[pivotRow];
      if (tmp && swap) {
        aug[col] = swap;
        aug[pivotRow] = tmp;
      }
    }

    const pivotRowArr = aug[col];
    if (!pivotRowArr) return null;
    const pivotVal = pivotRowArr[col] ?? 0;
    for (let j = 0; j < 2 * dim; j++) {
      pivotRowArr[j] = (pivotRowArr[j] ?? 0) / pivotVal;
    }

    for (let r = 0; r < dim; r++) {
      if (r === col) continue;
      const targetRow = aug[r];
      if (!targetRow) continue;
      const factor = targetRow[col] ?? 0;
      if (factor === 0) continue;
      for (let j = 0; j < 2 * dim; j++) {
        targetRow[j] = (targetRow[j] ?? 0) - factor * (pivotRowArr[j] ?? 0);
      }
    }
  }

  const inv = toSquareMatrix(
    aug.map((row) => row.slice(dim, 2 * dim)),
    dim,
  );
  return isFiniteMatrix(inv, dim) ? inv : null;
}

function matVecMul(m: MatrixNxN, v: VectorN, dim = FEATURE_DIM): VectorN {
  const out: number[] = Array.from({ length: dim }, () => 0);
  for (let r = 0; r < dim; r++) {
    const row = m[r];
    if (!row) continue;
    let sum = 0;
    for (let c = 0; c < dim; c++) {
      sum += (row[c] ?? 0) * (v[c] ?? 0);
    }
    out[r] = sum;
  }
  return out;
}

function dotVec(a: VectorN, b: VectorN, dim = FEATURE_DIM): number {
  let sum = 0;
  for (let i = 0; i < dim; i++) {
    sum += (a[i] ?? 0) * (b[i] ?? 0);
  }
  return sum;
}

export function createInitialLinUcbState(): LinUcbState {
  const identity = createIdentityMatrix(FEATURE_DIM);
  const zeros = createZeroVector(FEATURE_DIM);

  const createArm = (): RecipeArmState => ({
    a: identity,
    b: zeros,
    pulls: 0,
    totalReward: 0,
  });

  return {
    arms: {
      eco_night: createArm(),
      eco_balanced: createArm(),
      standard_t2: createArm(),
      standard_boost: createArm(),
      rapid_tropical: createArm(),
      rapid_gentle: createArm(),
      deep_capture: createArm(),
      humid_guard: createArm(),
      absorb_only_eco: createArm(),
    },
    updatedAt: new Date().toISOString(),
  };
}

function computeWarmStartBonus(
  recipeId: RecipeId,
  context: LinUcbContextInput,
  pulls: number,
): number {
  if (pulls >= 2) return 0;

  const tempC = Number.isFinite(context.tempC) ? context.tempC : 28;
  const rhPct = Number.isFinite(context.rhPct) ? context.rhPct : 75;
  const co2Ppm = Number.isFinite(context.co2Ppm) ? context.co2Ppm : 500;

  let rawPrior = 0.04;

  switch (recipeId) {
    case 'humid_guard':
      rawPrior = rhPct >= 80 ? 0.18 : rhPct >= 72 ? 0.11 : 0.03;
      break;
    case 'rapid_tropical':
      rawPrior = tempC >= 31 ? 0.17 : tempC >= 29 && rhPct >= 70 ? 0.12 : 0.04;
      break;
    case 'eco_night':
      rawPrior = tempC <= 26 ? 0.16 : tempC <= 27.5 && co2Ppm < 800 ? 0.1 : 0.03;
      break;
    case 'deep_capture':
      rawPrior = co2Ppm >= 1400 ? 0.18 : co2Ppm >= 1000 ? 0.12 : 0.02;
      break;
    case 'absorb_only_eco':
      rawPrior = co2Ppm < 650 && rhPct < 75 ? 0.15 : 0.03;
      break;
    case 'standard_boost':
      rawPrior = co2Ppm >= 850 && co2Ppm < 1400 ? 0.15 : 0.06;
      break;
    case 'rapid_gentle':
      rawPrior = tempC >= 28 && rhPct < 65 ? 0.14 : 0.05;
      break;
    case 'eco_balanced':
      rawPrior = tempC > 25 && tempC < 30 && rhPct < 78 && co2Ppm < 850 ? 0.13 : 0.06;
      break;
    case 'standard_t2':
      rawPrior = 0.1;
      break;
  }

  const decay = pulls === 1 ? 0.5 : 1;
  return Number(clamp(rawPrior * decay, 0, 0.18).toFixed(4));
}

function buildReasonText(
  bestScore: RecipeScore | undefined,
  context: LinUcbContextInput,
): string {
  const safeTemp = clamp(Number.isFinite(context.tempC) ? context.tempC : 28, 15, 45);
  const safeRh = Math.round(clamp(Number.isFinite(context.rhPct) ? context.rhPct : 75, 20, 100));
  const safeCo2 = Math.round(clamp(Number.isFinite(context.co2Ppm) ? context.co2Ppm : 500, 350, 2500));
  const tempStr = safeTemp.toFixed(1);
  const rhStr = String(safeRh);
  const co2Str = String(safeCo2);

  if (bestScore && bestScore.pulls >= 2) {
    return `Terpilih dari ${String(bestScore.pulls)} siklus belajar pada ${tempStr} °C dan RH ${rhStr}%.`;
  }

  const recipeId = bestScore?.recipe.id;
  if (recipeId === 'absorb_only_eco') {
    return `CO₂ ${co2Str} ppm rendah; mode serap tanpa pemanas paling hemat listrik.`;
  }
  if (recipeId === 'humid_guard' || safeRh >= 80) {
    return `Kelembapan ${rhStr}% tinggi; suhu pemanas 93 °C menjaga daya serap tetap optimal.`;
  }
  if (recipeId === 'rapid_tropical' || safeTemp >= 31) {
    return `Suhu ${tempStr} °C tinggi; siklus singkat 35 menit menekan konsumsi pemanas.`;
  }
  if (recipeId === 'eco_night' || safeTemp <= 26) {
    return `Suhu ${tempStr} °C sejuk; pemanas rendah 88 °C cukup untuk efisiensi daya.`;
  }
  if (recipeId === 'deep_capture' || safeCo2 >= 1000) {
    return `CO₂ ${co2Str} ppm tinggi; siklus 55 menit dan pemanas 95 °C memaksimalkan serapan.`;
  }

  return `Kondisi ${tempStr} °C, kelembapan ${rhStr}%, CO₂ ${co2Str} ppm sesuai untuk mode efisien.`;
}

function computeTopFactors(
  bestTheta: VectorN,
  x: VectorN,
  context: LinUcbContextInput,
  bestScore: RecipeScore | undefined,
): string[] {
  const candidates: Array<{ readonly weight: number; readonly label: string }> = [];

  const safeTempC = Number.isFinite(context.tempC) ? context.tempC : 28;
  const safeRhPct = Number.isFinite(context.rhPct) ? context.rhPct : 75;
  const safeCo2Ppm = Number.isFinite(context.co2Ppm) ? context.co2Ppm : 420;
  const co2Delta =
    typeof context.co2DeltaPpmPerMin === 'number' && Number.isFinite(context.co2DeltaPpmPerMin)
      ? context.co2DeltaPpmPerMin
      : 0;
  const tempDelta =
    typeof context.tempDeltaCPerMin === 'number' && Number.isFinite(context.tempDeltaCPerMin)
      ? context.tempDeltaCPerMin
      : 0;
  const unit1C =
    typeof context.unit1TempC === 'number' && Number.isFinite(context.unit1TempC)
      ? context.unit1TempC
      : null;
  const unit2C =
    typeof context.unit2TempC === 'number' && Number.isFinite(context.unit2TempC)
      ? context.unit2TempC
      : null;

  const featureLabels: ReadonlyArray<{ readonly idx: number; readonly label: string }> = [
    { idx: 1, label: `Suhu udara ${safeTempC.toFixed(1)} °C` },
    {
      idx: 2,
      label:
        typeof unit1C === 'number'
          ? `Suhu Unit 1 ${unit1C.toFixed(1)} °C${tempDelta > 0.15 ? ' (naik)' : ''}`
          : 'Suhu Unit 1 stabil',
    },
    {
      idx: 3,
      label:
        typeof unit2C === 'number'
          ? `Suhu Unit 2 ${unit2C.toFixed(1)} °C${tempDelta > 0.15 ? ' (naik)' : ''}`
          : 'Suhu Unit 2 stabil',
    },
    {
      idx: 4,
      label:
        typeof unit1C === 'number' && typeof unit2C === 'number'
          ? `Selisih |T1−T2| ${Math.abs(unit1C - unit2C).toFixed(1)} °C`
          : 'Keseimbangan antar-unit',
    },
    { idx: 5, label: `Kelembapan ${String(Math.round(safeRhPct))}%` },
    { idx: 6, label: `CO₂ ${String(Math.round(safeCo2Ppm))} ppm` },
    {
      idx: 7,
      label:
        co2Delta < -1.5
          ? `CO₂ turun ${Math.abs(co2Delta).toFixed(1)} ppm/mnt`
          : co2Delta > 1.5
            ? `CO₂ naik +${co2Delta.toFixed(1)} ppm/mnt`
            : 'ΔCO₂ melambat/stabil',
    },
    {
      idx: 8,
      label: `Fase ${context.activePhase && context.activePhase !== 'unknown' ? context.activePhase : 'standby'}`,
    },
  ];

  if (bestScore && bestScore.pulls >= 2) {
    for (const f of featureLabels) {
      const contrib = Math.abs((bestTheta[f.idx] ?? 0) * (x[f.idx] ?? 0));
      if (contrib > 0.005) {
        candidates.push({ weight: contrib, label: f.label });
      }
    }
    candidates.sort((a, b) => b.weight - a.weight);
  }

  if (candidates.length >= 2) {
    return candidates.slice(0, 3).map((c) => c.label);
  }

  const heuristicFactors: string[] = [];
  if (Math.abs(co2Delta) <= 0.6 && context.activePhase === 'capture') {
    heuristicFactors.push('ΔCO₂ melambat');
  } else if (co2Delta > 1) {
    heuristicFactors.push(`CO₂ naik +${co2Delta.toFixed(1)} ppm/mnt`);
  } else {
    heuristicFactors.push(`CO₂ ${String(Math.round(safeCo2Ppm))} ppm`);
  }

  if (typeof unit2C === 'number' && unit2C >= 40) {
    heuristicFactors.push(`Suhu Unit 2 ${unit2C.toFixed(1)} °C`);
  } else if (typeof unit1C === 'number' && typeof unit2C === 'number' && Math.abs(unit1C - unit2C) >= 5) {
    heuristicFactors.push(`Selisih |T1−T2| ${Math.abs(unit1C - unit2C).toFixed(1)} °C`);
  } else {
    heuristicFactors.push(`Suhu udara ${safeTempC.toFixed(1)} °C`);
  }

  if (safeRhPct >= 78) {
    heuristicFactors.push(`Kelembapan ${String(Math.round(safeRhPct))}% tinggi`);
  } else if (context.activePhase && context.activePhase !== 'unknown') {
    heuristicFactors.push(`Fase ${context.activePhase}`);
  }

  return heuristicFactors.slice(0, 3);
}

interface SafetyConstraintResult {
  readonly blocked: boolean;
  readonly priority: boolean;
  readonly boost: number;
  readonly reason: string | null;
}

function evaluateSafetyConstraint(
  recipeId: RecipeId,
  context: LinUcbContextInput,
): SafetyConstraintResult {
  const co2 = Number.isFinite(context.co2Ppm) ? context.co2Ppm : 500;
  const temp = Number.isFinite(context.tempC) ? context.tempC : 28;
  const rh = Number.isFinite(context.rhPct) ? context.rhPct : 75;

  if (co2 > 1300) {
    if (recipeId === 'absorb_only_eco' || recipeId === 'eco_night') {
      return {
        blocked: true,
        priority: false,
        boost: -1,
        reason: 'Dibatasi: CO₂ > 1300 ppm',
      };
    }
    if (recipeId === 'deep_capture' || recipeId === 'standard_boost') {
      return {
        blocked: false,
        priority: true,
        boost: 0.25,
        reason: 'Prioritas kapasitas tinggi',
      };
    }
  }

  if (temp > 35) {
    if (recipeId === 'eco_night' || recipeId === 'absorb_only_eco') {
      return {
        blocked: true,
        priority: false,
        boost: -1,
        reason: 'Dibatasi: Suhu > 35 °C',
      };
    }
    if (recipeId === 'rapid_tropical' || recipeId === 'rapid_gentle') {
      return {
        blocked: false,
        priority: true,
        boost: 0.25,
        reason: 'Prioritas siklus cepat',
      };
    }
  }

  if (rh > 85 && recipeId === 'humid_guard') {
    return {
      blocked: false,
      priority: true,
      boost: 0.28,
      reason: 'Prioritas kelembapan > 85%',
    };
  }

  return {
    blocked: false,
    priority: false,
    boost: 0,
    reason: null,
  };
}

export function recommendRecipe(
  state: LinUcbState,
  context: LinUcbContextInput,
  baseAlpha = 0.35,
): LinUcbRecommendation {
  const x = buildContextVector(context);
  const safeBaseAlpha = clamp(baseAlpha, 0.01, 2);
  const totalPulls = AERIS_T2_RECIPES.reduce((sum, r) => sum + state.arms[r.id].pulls, 0);
  const effectiveAlpha = Math.max(0.08, safeBaseAlpha / (1 + totalPulls * 0.08));

  const scores: RecipeScore[] = AERIS_T2_RECIPES.map((recipe) => {
    const arm = state.arms[recipe.id];
    const safeA = isFiniteMatrix(arm.a, FEATURE_DIM)
      ? arm.a
      : createIdentityMatrix(FEATURE_DIM);
    const safeB = isFiniteVector(arm.b, FEATURE_DIM) ? arm.b : createZeroVector(FEATURE_DIM);
    const aInv = invertMatrix(safeA, FEATURE_DIM) ?? createIdentityMatrix(FEATURE_DIM);
    const theta = matVecMul(aInv, safeB, FEATURE_DIM);
    const expectedReward = dotVec(theta, x, FEATURE_DIM);
    const aInvX = matVecMul(aInv, x, FEATURE_DIM);
    const variance = Math.max(0, dotVec(x, aInvX, FEATURE_DIM));
    const explorationBonus = effectiveAlpha * Math.sqrt(variance);
    const warmStartBonus = computeWarmStartBonus(recipe.id, context, arm.pulls);
    const safety = evaluateSafetyConstraint(recipe.id, context);
    const ucbScore = expectedReward + explorationBonus + warmStartBonus + safety.boost;

    return {
      recipe,
      ucbScore,
      expectedReward,
      explorationBonus,
      warmStartBonus,
      safetyBlocked: safety.blocked,
      safetyPriority: safety.priority,
      safetyReason: safety.reason,
      pulls: arm.pulls,
    };
  });

  scores.sort((a, b) => {
    if (a.safetyBlocked !== b.safetyBlocked) {
      return a.safetyBlocked ? 1 : -1;
    }
    return b.ucbScore - a.ucbScore;
  });

  const top = scores[0];
  const second = scores[1];
  const bestRecipe = top?.recipe ?? AERIS_T2_RECIPES[2] ?? AERIS_T2_RECIPES[0];
  if (!bestRecipe) {
    throw new Error('AERIS_T2_RECIPES tidak boleh kosong');
  }

  const margin = top && second ? Math.max(0, top.ucbScore - second.ucbScore) : 0;
  const uncertainty = top ? top.explorationBonus : effectiveAlpha;
  const experienceFactor = top && top.pulls > 0 ? Math.min(1, top.pulls / 10) : 0.15;
  const rawConfidence = (margin / (margin + uncertainty + 0.15)) * 100 * (0.4 + 0.6 * experienceFactor);
  const confidencePct = Math.round(clamp(rawConfidence + (top && top.pulls > 0 ? 35 : 15), 10, 99));

  const blockedCount = scores.filter((s) => s.safetyBlocked).length;
  const guardNotes: string[] = [];
  if (context.co2Ppm > 1300) guardNotes.push('CO₂ > 1300 ppm');
  if (context.tempC > 35) guardNotes.push('Suhu > 35 °C');
  if (context.rhPct > 85) guardNotes.push('RH > 85%');
  const safetyGuardActive = blockedCount > 0 || guardNotes.length > 0;
  const safetyGuardLabel = safetyGuardActive
    ? `Safety Guard: ${guardNotes.join(' · ')}`
    : null;

  const cost = computeRecipeEnergyCost(
    bestRecipe.ptcEnabled,
    bestRecipe.regenTempC,
    bestRecipe.absorbMin,
  );
  const efficiencyBalanceScore = Math.round(clamp((1 - cost) * 100, 15, 98));

  const bestScore = top;
  const bestArm = state.arms[bestRecipe.id];
  const safeBestA = isFiniteMatrix(bestArm.a, FEATURE_DIM)
    ? bestArm.a
    : createIdentityMatrix(FEATURE_DIM);
  const safeBestB = isFiniteVector(bestArm.b, FEATURE_DIM)
    ? bestArm.b
    : createZeroVector(FEATURE_DIM);
  const bestAInv = invertMatrix(safeBestA, FEATURE_DIM) ?? createIdentityMatrix(FEATURE_DIM);
  const bestTheta = matVecMul(bestAInv, safeBestB, FEATURE_DIM);

  const avgExplorationBonus = Number(
    (
      scores.reduce((sum, s) => sum + s.explorationBonus, 0) / Math.max(1, scores.length)
    ).toFixed(4),
  );
  const maturityStage: ModelMaturityStage =
    totalPulls < 4
      ? 'Cold Start'
      : totalPulls >= 15 && avgExplorationBonus <= 0.14
        ? 'Optimal'
        : 'Kalibrasi';

  return {
    bestRecipe,
    confidencePct,
    reasonText: buildReasonText(top, context),
    topFactors: computeTopFactors(bestTheta, x, context, bestScore),
    maturityStage,
    avgExplorationBonus,
    safetyGuardActive,
    safetyGuardLabel,
    efficiencyBalanceScore,
    scores,
    contextVector: x,
  };
}

export function computeRecipeEnergyCost(
  ptcEnabled: boolean,
  regenTempC: number,
  absorbMin: number,
): number {
  const heaterCost = ptcEnabled ? clamp((regenTempC - 85) / 15, 0, 1) : 0;
  const constantFanBase = 0.08;
  const durationCost = clamp(absorbMin / 60, 0, 1);
  return 0.7 * heaterCost + constantFanBase + 0.22 * durationCost;
}

export function computeProxyReward(
  recipe: AerisRecipe,
  co2DropPpm: number,
  context?: LinUcbContextInput,
): number {
  const safeDrop = clamp(co2DropPpm, 0, 1200);
  const co2Score = clamp(safeDrop / 260, 0, 1);

  const safeTemp = clamp(context?.tempC ?? 26, 15, 45);
  const safeRh = clamp(context?.rhPct ?? 60, 20, 100);
  const tempDist = Math.abs(safeTemp - 26) / 14;
  const rhDist = Math.abs(safeRh - 60) / 40;
  const ambientScore = clamp(1 - (0.55 * tempDist + 0.45 * rhDist), 0, 1);

  const unit1C =
    typeof context?.unit1TempC === 'number' && Number.isFinite(context.unit1TempC)
      ? context.unit1TempC
      : safeTemp;
  const unit2C =
    typeof context?.unit2TempC === 'number' && Number.isFinite(context.unit2TempC)
      ? context.unit2TempC
      : unit1C;
  const maxUnitTemp = Math.max(unit1C, unit2C);
  const thermalSafetyPenalty =
    maxUnitTemp > 96 ? clamp((maxUnitTemp - 96) / 14, 0, 0.85) : 0;
  const unitImbalancePenalty = clamp(Math.abs(unit1C - unit2C) / 40, 0, 0.25);
  const thermalScore = clamp(
    ambientScore - thermalSafetyPenalty - unitImbalancePenalty,
    0,
    1,
  );

  const energyCost = computeRecipeEnergyCost(
    recipe.ptcEnabled,
    recipe.regenTempC,
    recipe.absorbMin,
  );
  const efficiencyScore = clamp(1 - energyCost, 0, 1);

  const reward = clamp(0.5 * co2Score + 0.25 * thermalScore + 0.25 * efficiencyScore, 0, 1);
  return Number(reward.toFixed(4));
}

export function evaluateRecipeExpectedReward(
  state: LinUcbState,
  recipeId: RecipeId,
  context: LinUcbContextInput,
): number {
  const arm = state.arms[recipeId];
  const safeA = isFiniteMatrix(arm.a, FEATURE_DIM) ? arm.a : createIdentityMatrix(FEATURE_DIM);
  const safeB = isFiniteVector(arm.b, FEATURE_DIM) ? arm.b : createZeroVector(FEATURE_DIM);
  const aInv = invertMatrix(safeA, FEATURE_DIM) ?? createIdentityMatrix(FEATURE_DIM);
  const theta = matVecMul(aInv, safeB, FEATURE_DIM);
  const x = buildContextVector(context);
  return dotVec(theta, x, FEATURE_DIM);
}

export function updateLinUcbModel(
  state: LinUcbState,
  recipeId: RecipeId,
  context: LinUcbContextInput,
  co2DropPpm: number,
  discountGamma = LINUCB_GAMMA,
  learningWeight = 1,
): LinUcbState {
  const recipe = AERIS_T2_RECIPES.find((r) => r.id === recipeId);
  if (!recipe) return state;

  const arm = state.arms[recipeId];
  const armHealthy = isFiniteMatrix(arm.a, FEATURE_DIM) && isFiniteVector(arm.b, FEATURE_DIM);
  const baseA = armHealthy ? arm.a : createIdentityMatrix(FEATURE_DIM);
  const baseB = armHealthy ? arm.b : createZeroVector(FEATURE_DIM);
  const baseTotalReward = armHealthy && Number.isFinite(arm.totalReward) ? arm.totalReward : 0;

  const x = buildContextVector(context);
  const reward = computeProxyReward(recipe, co2DropPpm, context);
  const gamma = clamp(discountGamma, 0.9, 1);
  const weight = clamp(learningWeight, 0.05, 1);

  const nextARows: number[][] = Array.from({ length: FEATURE_DIM }, (_, r) => {
    const row = baseA[r];
    const xr = x[r] ?? 0;
    return Array.from({ length: FEATURE_DIM }, (_, c) => {
      const decayed = (row?.[c] ?? 0) * gamma;
      const guarded = r === c ? Math.max(0.05, decayed) : decayed;
      return guarded + weight * xr * (x[c] ?? 0);
    });
  });

  const nextB: VectorN = Array.from({ length: FEATURE_DIM }, (_, i) => {
    const prev = baseB[i] ?? 0;
    const xi = x[i] ?? 0;
    return prev * gamma + weight * reward * xi;
  });

  const nextA = toSquareMatrix(nextARows, FEATURE_DIM);
  const safeNextA = isFiniteMatrix(nextA, FEATURE_DIM)
    ? nextA
    : createIdentityMatrix(FEATURE_DIM);
  const safeNextB = isFiniteVector(nextB, FEATURE_DIM)
    ? nextB
    : createZeroVector(FEATURE_DIM);

  return {
    arms: {
      ...state.arms,
      [recipeId]: {
        a: safeNextA,
        b: safeNextB,
        pulls: arm.pulls + 1,
        totalReward: Number((baseTotalReward + reward).toFixed(4)),
      },
    },
    updatedAt: new Date().toISOString(),
  };
}
