import type { Phase } from '@/data/schema';
import type { FreshnessState, StatusKind, WidgetCardStatus } from '@/design';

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
    value: 61.2,
    unit: 'ppm',
    decimals: 1,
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
    decimals: 1,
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

export const HOURLY_BAR_TIMESTAMPS: number[] = Array.from(
  { length: 8 },
  (_, i) => BASE_TS + i * 3600,
);

export const HOURLY_BAR_VALUES: Array<number | null> = [540, 565, 610, 595, 640, 622, 588, 570];

export interface WidgetCardFixture {
  id: string;
  label: string;
  value: number | string | null;
  unit?: string;
  decimals?: number;
  status: WidgetCardStatus;
  statusLabel?: string;
  ageLabel?: string;
  subtitle?: string;
}

export const WIDGET_CARD_FIXTURES: WidgetCardFixture[] = [
  {
    id: 'w-fresh',
    label: 'CO₂ (Fresh)',
    value: 58.4,
    unit: 'ppm',
    decimals: 1,
    status: 'fresh',
    subtitle: 'Sensor aktif',
  },
  {
    id: 'w-valid',
    label: 'Suhu Cell_01 (Valid)',
    value: 34.6,
    unit: '°C',
    decimals: 1,
    status: 'ok',
    statusLabel: 'Valid',
    subtitle: 'DS18B20 normal',
  },
  {
    id: 'w-stale',
    label: 'Suhu Udara (Stale)',
    value: 28.4,
    unit: '°C',
    decimals: 1,
    status: 'stale',
    ageLabel: '24 dtk lalu',
    subtitle: 'Data terlambat',
  },
  {
    id: 'w-offline',
    label: 'Kelembaban (Offline)',
    value: null,
    unit: '%RH',
    decimals: 1,
    status: 'offline',
    ageLabel: '3 mnt lalu',
    subtitle: 'Perangkat putus',
  },
  {
    id: 'w-invalid',
    label: 'Suhu Cell_02 (Invalid)',
    value: null,
    unit: '°C',
    decimals: 1,
    status: 'invalid',
    subtitle: 'Checksum / sensor error',
  },
  {
    id: 'w-not-installed',
    label: 'Tekanan (Not Installed)',
    value: null,
    unit: 'kPa',
    decimals: 2,
    status: 'not_installed',
    subtitle: 'Belum dipasang',
  },
  {
    id: 'w-empty',
    label: 'Data Kosong',
    value: null,
    unit: 'ppm',
    decimals: 1,
    status: 'fresh',
    statusLabel: 'Kosong',
    subtitle: 'Menunggu sampel pertama',
  },
];
