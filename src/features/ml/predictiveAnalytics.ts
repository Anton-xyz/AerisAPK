import type { SeriesRingBuffer } from '@/data/ringBuffer';
import type { Phase } from '@/data/schema';

export const THERMAL_SAFE_WARNING_C = 100;
export const THERMAL_HARDWARE_LIMIT_C = 110;

export interface ThermalForecast {
  readonly currentC: number | null;
  readonly projected5MinC: number | null;
  readonly projected10MinC: number | null;
  readonly slopeCPerMin: number;
  readonly minutesToSafetyLimit: number | null;
  readonly trendLabel: 'Naik' | 'Stabil' | 'Turun' | 'Belum cukup data';
}

export type SorbentSaturationStatus = 'optimal' | 'saturating' | 'saturated' | 'standby';

export interface SorbentSaturationIndicator {
  readonly status: SorbentSaturationStatus;
  readonly efficiencyPct: number;
  readonly co2DropRatePpmPerMin: number;
  readonly adviceText: string;
}

export interface SensorValidityInput {
  readonly deviceOnline: boolean;
  readonly co2Valid: boolean;
  readonly dhtValid: boolean;
  readonly unit1Valid: boolean;
  readonly unit2Valid: boolean;
  readonly pressureValid: boolean;
}

export interface CompositeDeviceHealth {
  readonly score: number;
  readonly statusLabel: 'Prima' | 'Perlu Perhatian' | 'Waspada';
  readonly thermalMarginScore: number;
  readonly balanceScore: number;
  readonly captureEfficiencyScore: number;
  readonly sensorConsistencyScore: number;
  readonly topCauses: readonly string[];
}

export interface PredictiveAnalyticsSummary {
  readonly unit1: ThermalForecast;
  readonly unit2: ThermalForecast;
  readonly saturation: SorbentSaturationIndicator;
  readonly compositeHealth: CompositeDeviceHealth;
  readonly updatedAtIso: string;
}

interface ValidPoint {
  readonly tsSec: number;
  readonly value: number;
}

function extractRecentValidPoints(buf: SeriesRingBuffer, maxPoints = 60): ValidPoint[] {
  const pts: ValidPoint[] = [];
  const start = Math.max(0, buf.timestamps.length - maxPoints);
  for (let i = start; i < buf.timestamps.length; i++) {
    const tsSec = buf.timestamps[i];
    const val = buf.values[i];
    if (
      typeof tsSec === 'number' &&
      Number.isFinite(tsSec) &&
      typeof val === 'number' &&
      Number.isFinite(val)
    ) {
      pts.push({ tsSec, value: val });
    }
  }
  return pts;
}

function clamp(v: number, min: number, max: number): number {
  if (!Number.isFinite(v)) return min;
  return Math.max(min, Math.min(max, v));
}

/**
 * Holt's linear exponential smoothing adapted for irregular telemetry intervals.
 */
export function holtLinearThermalForecast(
  buf: SeriesRingBuffer,
  fallbackCurrentC: number | null,
): ThermalForecast {
  const safeFallbackC =
    fallbackCurrentC !== null && Number.isFinite(fallbackCurrentC) ? fallbackCurrentC : null;
  const pts = extractRecentValidPoints(buf, 45);
  if (pts.length < 3) {
    return {
      currentC: safeFallbackC,
      projected5MinC: safeFallbackC,
      projected10MinC: safeFallbackC,
      slopeCPerMin: 0,
      minutesToSafetyLimit: null,
      trendLabel: 'Belum cukup data',
    };
  }

  const first = pts[0];
  const second = pts[1];
  if (!first || !second) {
    return {
      currentC: safeFallbackC,
      projected5MinC: safeFallbackC,
      projected10MinC: safeFallbackC,
      slopeCPerMin: 0,
      minutesToSafetyLimit: null,
      trendLabel: 'Belum cukup data',
    };
  }

  const alpha = 0.42;
  const beta = 0.22;
  const dtInitMin = Math.max(1 / 60, (second.tsSec - first.tsSec) / 60);
  let level = first.value;
  let slopePerMin = clamp((second.value - first.value) / dtInitMin, -4, 4);
  let prevTsSec = first.tsSec;

  for (let i = 1; i < pts.length; i++) {
    const pt = pts[i];
    if (!pt) continue;
    const dtMin = Math.max(1 / 60, (pt.tsSec - prevTsSec) / 60);
    const prevLevel = level;
    const expected = prevLevel + slopePerMin * dtMin;
    level = alpha * pt.value + (1 - alpha) * expected;
    const instantSlope = clamp((level - prevLevel) / dtMin, -5, 5);
    slopePerMin = beta * instantSlope + (1 - beta) * slopePerMin;
    prevTsSec = pt.tsSec;
  }

  const lastVal = pts[pts.length - 1]?.value ?? level;
  const currentC = Number((safeFallbackC ?? lastVal).toFixed(1));
  const safeSlope = Number(clamp(slopePerMin, -4, 4).toFixed(2));
  const projected5MinC = Number(clamp(currentC + safeSlope * 5, 0, 130).toFixed(1));
  const projected10MinC = Number(clamp(currentC + safeSlope * 10, 0, 130).toFixed(1));

  let minutesToSafetyLimit: number | null = null;
  if (safeSlope > 0.08 && currentC < THERMAL_SAFE_WARNING_C) {
    minutesToSafetyLimit = Math.max(
      1,
      Math.round((THERMAL_SAFE_WARNING_C - currentC) / safeSlope),
    );
  }

  const trendLabel: ThermalForecast['trendLabel'] =
    safeSlope > 0.12 ? 'Naik' : safeSlope < -0.12 ? 'Turun' : 'Stabil';

  return {
    currentC,
    projected5MinC,
    projected10MinC,
    slopeCPerMin: safeSlope,
    minutesToSafetyLimit,
    trendLabel,
  };
}

/**
 * Evaluates sorbent capture efficiency and early-warning saturation during Capture/Absorb.
 */
export function evaluateSorbentSaturation(
  co2Buf: SeriesRingBuffer,
  activePhase: Phase,
  co2DeltaPpmPerMin: number,
  currentCo2Ppm: number | null,
): SorbentSaturationIndicator {
  const pts = extractRecentValidPoints(co2Buf, 60);
  const dropRate = Number(clamp(-co2DeltaPpmPerMin, -40, 40).toFixed(2));

  if (activePhase !== 'capture') {
    return {
      status: 'standby',
      efficiencyPct: activePhase === 'regeneration' ? 100 : 85,
      co2DropRatePpmPerMin: dropRate,
      adviceText:
        activePhase === 'regeneration'
          ? 'Sedang regenerasi termal untuk memulihkan kapasitas sorben.'
          : 'Indikator kejenuhan aktif memantau saat fase Absorb berlangsung.',
    };
  }

  if (pts.length < 6) {
    return {
      status: 'optimal',
      efficiencyPct: 90,
      co2DropRatePpmPerMin: dropRate,
      adviceText: 'Fase Absorb baru berjalan; mengumpulkan kurva serapan CO₂.',
    };
  }

  const mid = Math.floor(pts.length / 2);
  const firstPt = pts[0];
  const midPt = pts[mid];
  const lastPt = pts[pts.length - 1];

  let earlyDropRate = dropRate;
  let recentDropRate = dropRate;

  if (firstPt && midPt && lastPt) {
    const earlyDt = Math.max(0.1, (midPt.tsSec - firstPt.tsSec) / 60);
    const recentDt = Math.max(0.1, (lastPt.tsSec - midPt.tsSec) / 60);
    earlyDropRate = (firstPt.value - midPt.value) / earlyDt;
    recentDropRate = (midPt.value - lastPt.value) / recentDt;
  }

  const effectiveRecentDrop = Math.max(recentDropRate, dropRate);
  const ratio =
    earlyDropRate > 1.5 ? clamp(effectiveRecentDrop / earlyDropRate, 0, 1.5) : 1;

  if (effectiveRecentDrop <= 0.35 && (currentCo2Ppm ?? 0) >= 650 && earlyDropRate > 1.5) {
    return {
      status: 'saturated',
      efficiencyPct: Math.round(clamp(ratio * 100, 15, 45)),
      co2DropRatePpmPerMin: Number(effectiveRecentDrop.toFixed(2)),
      adviceText:
        'Laju serap melambat tajam (indikasi sorben jenuh) — pertimbangkan pindah ke fase Regen.',
    };
  }

  if (earlyDropRate > 1.5 && ratio < 0.55) {
    return {
      status: 'saturating',
      efficiencyPct: Math.round(clamp(ratio * 100, 40, 72)),
      co2DropRatePpmPerMin: Number(effectiveRecentDrop.toFixed(2)),
      adviceText:
        'Efisiensi serap mulai menurun — siapkan transisi ke pemulihan sorben atau mode Boost.',
    };
  }

  const efficiencyPct = Math.round(clamp(70 + Math.min(30, Math.max(0, effectiveRecentDrop * 6)), 70, 99));
  return {
    status: 'optimal',
    efficiencyPct,
    co2DropRatePpmPerMin: Number(effectiveRecentDrop.toFixed(2)),
    adviceText: 'Penyerapan CO₂ berlangsung aktif dan stabil.',
  };
}

export function computeCompositeDeviceHealth(params: {
  readonly unit1: ThermalForecast;
  readonly unit2: ThermalForecast;
  readonly saturation: SorbentSaturationIndicator;
  readonly sensorValidity: SensorValidityInput;
}): CompositeDeviceHealth {
  const { unit1, unit2, saturation, sensorValidity } = params;
  const causes: Array<{ readonly penalty: number; readonly label: string }> = [];

  // 1. Thermal safety & Holt +5/+10m projection margin (0..100)
  const peakProjTemp = Math.max(
    unit1.currentC ?? 28,
    unit2.currentC ?? 28,
    unit1.projected5MinC ?? 28,
    unit2.projected5MinC ?? 28,
    unit1.projected10MinC ?? 28,
    unit2.projected10MinC ?? 28,
  );
  let thermalMarginScore = 100;
  if (peakProjTemp >= THERMAL_HARDWARE_LIMIT_C) {
    thermalMarginScore = 15;
    causes.push({
      penalty: 45,
      label: `Proyeksi suhu mendekati/melampaui batas keras (${peakProjTemp.toFixed(1)} °C)`,
    });
  } else if (peakProjTemp >= THERMAL_SAFE_WARNING_C) {
    thermalMarginScore = Math.round(clamp(100 - (peakProjTemp - 90) * 4, 25, 80));
    causes.push({
      penalty: 32,
      label: `Proyeksi suhu tinggi (${peakProjTemp.toFixed(1)} °C dalam 10 mnt)`,
    });
  } else if (unit1.minutesToSafetyLimit !== null || unit2.minutesToSafetyLimit !== null) {
    const minEta = Math.min(
      unit1.minutesToSafetyLimit ?? 999,
      unit2.minutesToSafetyLimit ?? 999,
    );
    if (minEta <= 15) {
      thermalMarginScore = 68;
      causes.push({
        penalty: 24,
        label: `Tren suhu naik menuju batas aman (~${String(minEta)} mnt)`,
      });
    }
  }

  // 2. Inter-unit thermal balance |T1 - T2| (0..100)
  let balanceScore = 100;
  if (unit1.currentC !== null && unit2.currentC !== null) {
    const diffC = Math.abs(unit1.currentC - unit2.currentC);
    balanceScore = Math.round(clamp(100 - Math.max(0, diffC - 4) * 3.5, 25, 100));
    if (diffC > 12) {
      causes.push({
        penalty: Math.min(28, Math.round(diffC * 1.4)),
        label: `Ketidakseimbangan suhu Unit 1–2 (${diffC.toFixed(1)} °C)`,
      });
    }
  }

  // 3. Sorbent capture efficiency / saturation (0..100)
  const captureEfficiencyScore = clamp(saturation.efficiencyPct, 15, 100);
  if (saturation.status === 'saturated') {
    causes.push({
      penalty: 26,
      label: 'Laju serap CO₂ melambat tajam (sorben jenuh)',
    });
  } else if (saturation.status === 'saturating') {
    causes.push({
      penalty: 16,
      label: 'Efisiensi serap CO₂ mulai menurun',
    });
  }

  // 4. Sensor consistency & validity (0..100)
  let sensorConsistencyScore = 100;
  if (!sensorValidity.deviceOnline) {
    sensorConsistencyScore = 35;
    causes.push({ penalty: 38, label: 'Perangkat ESP32-S3 sedang offline' });
  } else {
    const invalidSensors: string[] = [];
    if (!sensorValidity.co2Valid) invalidSensors.push('CO₂');
    if (!sensorValidity.dhtValid) invalidSensors.push('DHT');
    if (!sensorValidity.unit1Valid) invalidSensors.push('Unit 1');
    if (!sensorValidity.unit2Valid) invalidSensors.push('Unit 2');
    if (!sensorValidity.pressureValid) invalidSensors.push('Tekanan');

    if (invalidSensors.length > 0) {
      sensorConsistencyScore = Math.round(clamp(100 - invalidSensors.length * 18, 20, 100));
      causes.push({
        penalty: invalidSensors.length * 15,
        label: `Sensor bermasalah/belum valid (${invalidSensors.join(', ')})`,
      });
    }
  }

  const score = Math.round(
    clamp(
      0.35 * thermalMarginScore +
        0.2 * balanceScore +
        0.25 * captureEfficiencyScore +
        0.2 * sensorConsistencyScore,
      0,
      100,
    ),
  );

  causes.sort((a, b) => b.penalty - a.penalty);
  const topCauses =
    score < 85
      ? causes.slice(0, 2).map((c) => c.label)
      : causes.length > 0
        ? [causes[0]?.label ?? 'Semua parameter dalam batas optimal']
        : ['Semua parameter dalam batas optimal'];

  const statusLabel: CompositeDeviceHealth['statusLabel'] =
    score >= 85 ? 'Prima' : score >= 65 ? 'Perlu Perhatian' : 'Waspada';

  return {
    score,
    statusLabel,
    thermalMarginScore,
    balanceScore,
    captureEfficiencyScore,
    sensorConsistencyScore,
    topCauses,
  };
}

export function buildPredictiveAnalyticsSummary(params: {
  readonly cell01Buf: SeriesRingBuffer;
  readonly cell02Buf: SeriesRingBuffer;
  readonly co2Buf: SeriesRingBuffer;
  readonly unit1TempC: number | null;
  readonly unit2TempC: number | null;
  readonly co2Ppm: number | null;
  readonly co2DeltaPpmPerMin: number;
  readonly activePhase: Phase;
  readonly sensorValidity: SensorValidityInput;
}): PredictiveAnalyticsSummary {
  const unit1 = holtLinearThermalForecast(params.cell01Buf, params.unit1TempC);
  const unit2 = holtLinearThermalForecast(params.cell02Buf, params.unit2TempC);
  const saturation = evaluateSorbentSaturation(
    params.co2Buf,
    params.activePhase,
    params.co2DeltaPpmPerMin,
    params.co2Ppm,
  );
  const compositeHealth = computeCompositeDeviceHealth({
    unit1,
    unit2,
    saturation,
    sensorValidity: params.sensorValidity,
  });

  return {
    unit1,
    unit2,
    saturation,
    compositeHealth,
    updatedAtIso: new Date().toISOString(),
  };
}
