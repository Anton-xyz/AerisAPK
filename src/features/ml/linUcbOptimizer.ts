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

export type Vector5 = readonly [number, number, number, number, number];
export type Matrix5x5 = readonly [Vector5, Vector5, Vector5, Vector5, Vector5];

export interface LinUcbContextInput {
  readonly tempC: number;
  readonly rhPct: number;
  readonly co2Ppm: number;
  readonly hourOfDay?: number;
}

export interface RecipeArmState {
  readonly a: Matrix5x5;
  readonly b: Vector5;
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
  readonly pulls: number;
}

export interface LinUcbRecommendation {
  readonly bestRecipe: AerisRecipe;
  readonly confidencePct: number;
  readonly reasonText: string;
  readonly scores: readonly RecipeScore[];
  readonly contextVector: Vector5;
}

function clamp(v: number, min: number, max: number): number {
  if (!Number.isFinite(v)) return min;
  return Math.max(min, Math.min(max, v));
}

export function buildContextVector(input: LinUcbContextInput): Vector5 {
  const safeTempC = clamp(Number.isFinite(input.tempC) ? input.tempC : 28, 15, 45);
  const safeRhPct = clamp(Number.isFinite(input.rhPct) ? input.rhPct : 75, 20, 100);
  const safeCo2Ppm = clamp(Number.isFinite(input.co2Ppm) ? input.co2Ppm : 500, 350, 2500);

  const tempNorm = clamp((safeTempC - 15) / 30, 0, 1);
  const rhNorm = clamp((safeRhPct - 20) / 80, 0, 1);
  const co2Norm = clamp((safeCo2Ppm - 350) / 2150, 0, 1);
  const hour =
    typeof input.hourOfDay === 'number' && Number.isFinite(input.hourOfDay)
      ? input.hourOfDay
      : new Date().getHours() + new Date().getMinutes() / 60;
  const timeOfDaySin = Math.sin((2 * Math.PI * (hour % 24)) / 24);
  return [1, tempNorm, rhNorm, co2Norm, timeOfDaySin];
}

function createIdentity5x5(): Matrix5x5 {
  return [
    [1, 0, 0, 0, 0],
    [0, 1, 0, 0, 0],
    [0, 0, 1, 0, 0],
    [0, 0, 0, 1, 0],
    [0, 0, 0, 0, 1],
  ];
}

function zeroVector5(): Vector5 {
  return [0, 0, 0, 0, 0];
}

function toMatrix5x5(rows: number[][]): Matrix5x5 {
  const getRow = (r: number): Vector5 => {
    const row = rows[r];
    if (!row) return [0, 0, 0, 0, 0];
    return [row[0] ?? 0, row[1] ?? 0, row[2] ?? 0, row[3] ?? 0, row[4] ?? 0];
  };
  return [getRow(0), getRow(1), getRow(2), getRow(3), getRow(4)];
}

function isFiniteVector5(v: Vector5): boolean {
  return (
    Number.isFinite(v[0]) &&
    Number.isFinite(v[1]) &&
    Number.isFinite(v[2]) &&
    Number.isFinite(v[3]) &&
    Number.isFinite(v[4])
  );
}

function isFiniteMatrix5x5(m: Matrix5x5): boolean {
  return m.every((row) => isFiniteVector5(row));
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

export function invert5x5(matrix: Matrix5x5): Matrix5x5 | null {
  if (!isFiniteMatrix5x5(matrix)) {
    return null;
  }
  const n = 5;
  const aug: number[][] = Array.from({ length: n }, (_, r) => {
    const src = matrix[r];
    return [
      src?.[0] ?? 0,
      src?.[1] ?? 0,
      src?.[2] ?? 0,
      src?.[3] ?? 0,
      src?.[4] ?? 0,
      r === 0 ? 1 : 0,
      r === 1 ? 1 : 0,
      r === 2 ? 1 : 0,
      r === 3 ? 1 : 0,
      r === 4 ? 1 : 0,
    ];
  });

  for (let col = 0; col < n; col++) {
    let pivotRow = col;
    let maxVal = Math.abs(aug[col]?.[col] ?? 0);

    for (let r = col + 1; r < n; r++) {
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
    for (let j = 0; j < 2 * n; j++) {
      pivotRowArr[j] = (pivotRowArr[j] ?? 0) / pivotVal;
    }

    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const targetRow = aug[r];
      if (!targetRow) continue;
      const factor = targetRow[col] ?? 0;
      if (factor === 0) continue;
      for (let j = 0; j < 2 * n; j++) {
        targetRow[j] = (targetRow[j] ?? 0) - factor * (pivotRowArr[j] ?? 0);
      }
    }
  }

  const inv = toMatrix5x5(aug.map((row) => row.slice(n, 2 * n)));
  return isFiniteMatrix5x5(inv) ? inv : null;
}

function matVecMul5(m: Matrix5x5, v: Vector5): Vector5 {
  const out: number[] = [0, 0, 0, 0, 0];
  for (let r = 0; r < 5; r++) {
    const row = m[r];
    if (!row) continue;
    out[r] =
      row[0] * v[0] +
      row[1] * v[1] +
      row[2] * v[2] +
      row[3] * v[3] +
      row[4] * v[4];
  }
  return [out[0] ?? 0, out[1] ?? 0, out[2] ?? 0, out[3] ?? 0, out[4] ?? 0];
}

function dot5(a: Vector5, b: Vector5): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3] + a[4] * b[4];
}

export function createInitialLinUcbState(): LinUcbState {
  const identity = createIdentity5x5();
  const zeros = zeroVector5();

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
    const safeA = isFiniteMatrix5x5(arm.a) ? arm.a : createIdentity5x5();
    const safeB = isFiniteVector5(arm.b) ? arm.b : zeroVector5();
    const aInv = invert5x5(safeA) ?? createIdentity5x5();
    const theta = matVecMul5(aInv, safeB);
    const expectedReward = dot5(theta, x);
    const aInvX = matVecMul5(aInv, x);
    const variance = Math.max(0, dot5(x, aInvX));
    const explorationBonus = effectiveAlpha * Math.sqrt(variance);
    const warmStartBonus = computeWarmStartBonus(recipe.id, context, arm.pulls);
    const ucbScore = expectedReward + explorationBonus + warmStartBonus;

    return {
      recipe,
      ucbScore,
      expectedReward,
      explorationBonus,
      warmStartBonus,
      pulls: arm.pulls,
    };
  });

  scores.sort((a, b) => b.ucbScore - a.ucbScore);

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

  return {
    bestRecipe,
    confidencePct,
    reasonText: buildReasonText(top, context),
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
  lambda = 0.58,
): number {
  const safeDrop = clamp(co2DropPpm, -100, 1200);
  const co2Reward = safeDrop / 250;
  const energyPenalty = computeRecipeEnergyCost(
    recipe.ptcEnabled,
    recipe.regenTempC,
    recipe.absorbMin,
  );

  return Number((co2Reward - clamp(lambda, 0, 2) * energyPenalty).toFixed(4));
}

export function evaluateRecipeExpectedReward(
  state: LinUcbState,
  recipeId: RecipeId,
  context: LinUcbContextInput,
): number {
  const arm = state.arms[recipeId];
  const safeA = isFiniteMatrix5x5(arm.a) ? arm.a : createIdentity5x5();
  const safeB = isFiniteVector5(arm.b) ? arm.b : zeroVector5();
  const aInv = invert5x5(safeA) ?? createIdentity5x5();
  const theta = matVecMul5(aInv, safeB);
  const x = buildContextVector(context);
  return dot5(theta, x);
}

export function updateLinUcbModel(
  state: LinUcbState,
  recipeId: RecipeId,
  context: LinUcbContextInput,
  co2DropPpm: number,
  lambda = 0.58,
  discountGamma = 0.96,
  learningWeight = 1,
): LinUcbState {
  const recipe = AERIS_T2_RECIPES.find((r) => r.id === recipeId);
  if (!recipe) return state;

  const arm = state.arms[recipeId];
  const armHealthy = isFiniteMatrix5x5(arm.a) && isFiniteVector5(arm.b);
  const baseA = armHealthy ? arm.a : createIdentity5x5();
  const baseB = armHealthy ? arm.b : zeroVector5();
  const baseTotalReward = armHealthy && Number.isFinite(arm.totalReward) ? arm.totalReward : 0;

  const x = buildContextVector(context);
  const reward = computeProxyReward(recipe, co2DropPpm, lambda);
  const gamma = clamp(discountGamma, 0.9, 1);
  const weight = clamp(learningWeight, 0.05, 1);

  const nextARows: number[][] = Array.from({ length: 5 }, (_, r) => {
    const row = baseA[r];
    const xr = x[r] ?? 0;
    return Array.from({ length: 5 }, (_, c) => {
      const decayed = (row?.[c] ?? 0) * gamma;
      const guarded = r === c ? Math.max(0.05, decayed) : decayed;
      return guarded + weight * xr * (x[c] ?? 0);
    });
  });

  const nextB: Vector5 = [
    baseB[0] * gamma + weight * reward * x[0],
    baseB[1] * gamma + weight * reward * x[1],
    baseB[2] * gamma + weight * reward * x[2],
    baseB[3] * gamma + weight * reward * x[3],
    baseB[4] * gamma + weight * reward * x[4],
  ];

  const nextA = toMatrix5x5(nextARows);
  const safeNextA = isFiniteMatrix5x5(nextA) ? nextA : createIdentity5x5();
  const safeNextB = isFiniteVector5(nextB) ? nextB : zeroVector5();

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
