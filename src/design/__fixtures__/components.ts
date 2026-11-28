import type { Phase } from '@/data/schema';
import type { FreshnessState, StatusKind } from '@/design';

export interface MetricFixture {
  id: string;
  label: string;
  value: number | null;
  unit: string;
  decimals?: number;
  freshness: FreshnessState;
  ageLabel?: string;
}

export const METRIC_FIXTURES: MetricFixture[] = [
  {
    id: 'co2-normal',
    label: 'CO₂ Udara',
    value: 612,
    unit: 'ppm',
    decimals: 0,
    freshness: 'fresh',
  },
  {
    id: 'temp-stale',
    label: 'Suhu Cell 01',
    value: 74.8,
    unit: '°C',
    decimals: 1,
    freshness: 'stale',
    ageLabel: '32 dtk lalu',
  },
  {
    id: 'rh-offline',
    label: 'Kelembaban',
    value: 58.2,
    unit: '%RH',
    decimals: 1,
    freshness: 'offline',
  },
  {
    id: 'pressure-not-installed',
    label: 'Tekanan Vakum',
    value: null,
    unit: 'kPa',
    decimals: 2,
    freshness: 'not_installed',
  },
  {
    id: 'co2-empty',
    label: 'CO₂ Keluar',
    value: null,
    unit: 'ppm',
    decimals: 0,
    freshness: 'fresh',
  },
];

export const STATUS_PILL_FIXTURES: ReadonlyArray<{ status: StatusKind; label?: string }> = [
  { status: 'ok', label: 'Fresh · 2 dtk' },
  { status: 'warn', label: 'Stale · 32 dtk' },
  { status: 'fault', label: 'Fault · Overtemp' },
  { status: 'offline', label: 'Offline' },
  { status: 'not_installed', label: 'Sensor belum dipasang' },
];

export const PHASE_FIXTURES: ReadonlyArray<{ title: string; phase: Phase }> = [
  { title: 'Normal (Capture)', phase: 'capture' },
  { title: 'Regenerasi', phase: 'regeneration' },
  { title: 'Fault', phase: 'fault' },
  { title: 'Unknown', phase: 'unknown' },
];

const BASE_TS = Math.floor(Date.UTC(2026, 10, 27, 14, 0, 0) / 1000);

export const CHART_TIMESTAMPS: number[] = Array.from({ length: 40 }, (_, i) => BASE_TS + i * 5);

export const CHART_CO2_SERIES: Array<number | null> = CHART_TIMESTAMPS.map((_, i) =>
  i === 22 || i === 23 ? null : Math.round(580 + Math.sin(i * 0.35) * 42 + i * 0.8),
);

export const CHART_CELL_TEMP_SERIES: Array<number | null> = CHART_TIMESTAMPS.map((_, i) =>
  Number((38 + Math.cos(i * 0.25) * 6 + i * 0.4).toFixed(1)),
);
