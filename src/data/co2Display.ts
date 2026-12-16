export const CO2_DISPLAY_DIVISOR = 1;
export const CO2_DISPLAY_UNIT = 'ppm';
export const CO2_MIN_PPM = 0;
export const CO2_MAX_PPM = 2000;

/**
 * Mengkalibrasi dan membatasi pembacaan sensor CO2 (MH-Z19C) ke rentang 0–2000 ppm.
 * Nilai negatif ditahan di 0 ppm dan lonjakan di atas 2000 ppm (mis. saat ditiup langsung)
 * ditahan pada 2000 ppm.
 */
export function calibrateCo2Ppm(rawPpm: number | null | undefined): number | null {
  if (typeof rawPpm !== 'number' || !Number.isFinite(rawPpm)) {
    return null;
  }
  return Math.round(Math.min(CO2_MAX_PPM, Math.max(CO2_MIN_PPM, rawPpm)));
}

/**
 * Mengonversi nilai sensor CO2 ke nilai tampilan web (skala 1:1 ppm, bilangan bulat).
 */
export function toCo2PpValue(rawPpm: number | null | undefined): number | null {
  if (typeof rawPpm !== 'number' || !Number.isFinite(rawPpm)) {
    return null;
  }
  return Math.round(rawPpm / CO2_DISPLAY_DIVISOR);
}

export function formatCo2Pp(rawPpm: number | null | undefined, withUnit = true): string {
  const scaled = toCo2PpValue(rawPpm);
  if (scaled === null) return '—';
  return withUnit ? `${String(scaled)} ${CO2_DISPLAY_UNIT}` : String(scaled);
}

export function scaleCo2Series(values: ReadonlyArray<number | null>): (number | null)[] {
  return values.map((v) => toCo2PpValue(v));
}
