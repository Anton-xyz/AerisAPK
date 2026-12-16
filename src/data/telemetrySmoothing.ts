import { CO2_MAX_PPM, CO2_MIN_PPM } from '@/data/co2Display';

/**
 * Peredam lonjakan & kalibrasi telemetri live (Offset + Clamping + Deadband + EWMA + Slew-Rate Limiter)
 * yang disesuaikan untuk kondisi iklim tropis dataran rendah Indonesia (Surakarta / Jawa Tengah).
 */

export interface SmoothingConfig {
  /** Faktor EWMA (0..1). Nilai lebih kecil = lebih halus. */
  readonly alpha: number;
  /** Perubahan maksimum per interval 2 detik. */
  readonly maxStepPer2s: number;
  /** Ambang batas kritis: jika raw >= criticalBypassAt, lewati filter demi proteksi keamanan. */
  readonly criticalBypassAt?: number;
  /** Kompensasi offset kalibrasi (diterapkan ke raw sebelum clamping). Default 0. */
  readonly offset?: number;
  /** Ambang perubahan minimum agar UI tidak berkedip akibat jitter mikro. */
  readonly deadband?: number;
  /** Batas minimum nilai terkalibrasi (opsional). */
  readonly min?: number;
  /** Batas maksimum nilai terkalibrasi (opsional). */
  readonly max?: number;
  /** Jumlah angka desimal pembulatan. */
  readonly decimals: number;
}

export const CO2_SMOOTHING_CONFIG: SmoothingConfig = {
  alpha: 0.5,
  maxStepPer2s: 85, // ±85 ppm / 2 dtk pada rentang 0–2000 ppm
  deadband: 3,
  min: CO2_MIN_PPM, // 0 ppm
  max: CO2_MAX_PPM, // 2000 ppm
  decimals: 0,
};

export const ENV_TEMP_SMOOTHING_CONFIG: SmoothingConfig = {
  offset: -0.6, // Kompensasi panas box/PSU perangkat untuk DHT22 ambien tropis
  min: 22.0,
  max: 42.0,
  alpha: 0.35,
  maxStepPer2s: 0.35,
  deadband: 0.1,
  decimals: 1,
};

export const HUMIDITY_SMOOTHING_CONFIG: SmoothingConfig = {
  offset: -1.5, // Kompensasi sensitivitas atas DHT22 di udara lembap tropis
  min: 45.0,
  max: 92.0,
  alpha: 0.35,
  maxStepPer2s: 1.8,
  deadband: 0.3,
  decimals: 1,
};

export const CELL_TEMP_SMOOTHING_CONFIG: SmoothingConfig = {
  min: 22.0,
  max: 130.0,
  alpha: 0.4,
  maxStepPer2s: 0.9,
  deadband: 0.15,
  criticalBypassAt: 110, // Proteksi overheat instan >= 110 °C
  decimals: 2,
};

function roundTo(value: number, decimals: number): number {
  if (decimals <= 0) {
    return Math.round(value);
  }
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

function clampToRange(value: number, config: SmoothingConfig): number {
  let clamped = value;
  if (config.min !== undefined) {
    clamped = Math.max(config.min, clamped);
  }
  if (config.max !== undefined) {
    clamped = Math.min(config.max, clamped);
  }
  return clamped;
}

/**
 * Mendeteksi outlier sensor 1-Wire DS18B20:
 * - <= -20 °C atau >= 130 °C (error pembacaan / kabel putus)
 * - Lonjakan palsu tepat 85.0 °C (power-on reset DS18B20)
 */
export function isDs18b20Outlier(
  rawTemp: number | null | undefined,
  prevTemp: number | null | undefined,
): boolean {
  if (typeof rawTemp !== 'number' || !Number.isFinite(rawTemp)) {
    return false;
  }
  if (rawTemp <= -20 || rawTemp >= 130) {
    return true;
  }
  if (Math.abs(rawTemp - 85.0) < 0.05) {
    if (typeof prevTemp !== 'number' || !Number.isFinite(prevTemp)) {
      return true;
    }
    if (Math.abs(rawTemp - prevTemp) > 15) {
      return true;
    }
  }
  return false;
}

/**
 * Menghitung nilai telemetri yang sudah dikalibrasi (offset + clamping) dan dihaluskan.
 * - Jika raw >= criticalBypassAt (mis. >= 110 °C), langsung kembalikan nilai aktual.
 * - Jika belum ada nilai sebelumnya (paket valid pertama), langsung kembalikan nilai terkalibrasi pertama.
 * - Jika selisih absolut < deadband, pertahankan nilai tersaring sebelumnya.
 */
export function smoothTelemetryValue(
  prev: number | null | undefined,
  raw: number | null | undefined,
  dtMs: number,
  config: SmoothingConfig,
): number | null {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) {
    return null;
  }

  if (config.criticalBypassAt !== undefined && raw >= config.criticalBypassAt) {
    return roundTo(raw, config.decimals);
  }

  const calibrated = clampToRange(raw + (config.offset ?? 0), config);

  if (typeof prev !== 'number' || !Number.isFinite(prev)) {
    return roundTo(calibrated, config.decimals);
  }

  if (config.deadband !== undefined && Math.abs(calibrated - prev) < config.deadband) {
    return prev;
  }

  const ewma = prev + config.alpha * (calibrated - prev);
  const safeDtMs = Number.isFinite(dtMs) && dtMs > 0 ? dtMs : 2000;
  const dtScale = Math.min(2.5, Math.max(0.25, safeDtMs / 2000));
  const maxDelta = config.maxStepPer2s * dtScale;

  const delta = ewma - prev;
  const clampedDelta = Math.max(-maxDelta, Math.min(maxDelta, delta));
  const next = clampToRange(prev + clampedDelta, config);

  return roundTo(next, config.decimals);
}
