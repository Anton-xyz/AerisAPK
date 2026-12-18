import { ENABLE_DEMO_SIMULATOR, useLiveStore } from '@/data/liveStore';
import type { Phase, PhaseDetail } from '@/data/schema';

const CYCLE: ReadonlyArray<{
  phase: Phase;
  detail: Exclude<PhaseDetail, 'standby'>;
  ticks: number;
  totalSec: number;
}> = [
  { phase: 'capture', detail: 'absorb', ticks: 15, totalSec: 2700 },
  { phase: 'regeneration', detail: 'regen', ticks: 45, totalSec: 600 },
  { phase: 'isolation', detail: 'cooling', ticks: 30, totalSec: 120 },
  { phase: 'harvest', detail: 'harvest', ticks: 15, totalSec: 90 },
  { phase: 'idle', detail: 'idle', ticks: 12, totalSec: 0 },
];

const TOTAL_CYCLE_TICKS = CYCLE.reduce((sum, step) => sum + step.ticks, 0);

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function lerp(start: number, end: number, t: number): number {
  const clamped = clamp(t, 0, 1);
  return start + (end - start) * clamped;
}

function easeInOut(t: number): number {
  const c = clamp(t, 0, 1);
  return 0.5 - 0.5 * Math.cos(Math.PI * c);
}

function computeBaseCellTemp(
  detail: Exclude<PhaseDetail, 'standby'>,
  envTemp: number,
  progress: number,
): number {
  const ambientUnit = envTemp + 0.8;
  switch (detail) {
    case 'absorb':
      return ambientUnit + Math.sin(progress * Math.PI) * 0.5;
    case 'regen':
      return lerp(ambientUnit, 85.0, easeInOut(progress));
    case 'cooling':
      return lerp(85.0, 50.0, easeInOut(progress));
    case 'harvest':
      return lerp(50.0, 35.0, easeInOut(progress));
    case 'idle':
      return lerp(35.0, ambientUnit, easeInOut(progress));
  }
}

export interface DemoSample {
  readonly phase: Phase;
  readonly detail: Exclude<PhaseDetail, 'standby'>;
  readonly totalSec: number;
  readonly tickInPhase: number;
  readonly ticksInPhase: number;
  readonly envTemp: number;
  readonly humidity: number;
  readonly co2: number;
  readonly c1Temp: number;
  readonly c2Temp: number;
  readonly completedCycles: number;
}

export function generateDemoSample(tick: number): DemoSample {
  const cycleTick = ((tick % TOTAL_CYCLE_TICKS) + TOTAL_CYCLE_TICKS) % TOTAL_CYCLE_TICKS;
  let offset = cycleTick;
  let step: (typeof CYCLE)[number] = CYCLE[0] ?? {
    phase: 'capture',
    detail: 'absorb',
    ticks: 15,
    totalSec: 2700,
  };
  for (const candidate of CYCLE) {
    if (offset < candidate.ticks) {
      step = candidate;
      break;
    }
    offset -= candidate.ticks;
  }

  const tickInPhase = offset;
  const progress = tickInPhase / Math.max(1, step.ticks - 1);

  // Lingkungan tropis normal & stabil (tanpa akumulasi antar tick)
  const envTemp = Number(
    clamp(28.5 + Math.sin(tick * 0.06) * 1.1 + Math.cos(tick * 0.025) * 0.35, 26.5, 30.5).toFixed(1),
  );
  const humidity = Number(
    clamp(63.5 + Math.cos(tick * 0.05) * 4.5 + Math.sin(tick * 0.03) * 1.8, 55.0, 72.0).toFixed(1),
  );
  const co2 = Math.round(
    clamp(485 + Math.sin(tick * 0.07) * 42 + Math.cos(tick * 0.03) * 18, 420, 580),
  );

  // Suhu Unit 1 & Unit 2 diturunkan dari baseCellTemp yang sama dengan selisih 0.45..1.15 °C
  const baseCellTemp = computeBaseCellTemp(step.detail, envTemp, progress);
  const unitSpread = 0.8 + Math.sin(tick * 0.17) * 0.35;
  const c1Temp = Number(clamp(baseCellTemp, 26.5, 92.0).toFixed(1));
  const c2Temp = Number(clamp(baseCellTemp + unitSpread, 26.5, 92.0).toFixed(1));

  return {
    phase: step.phase,
    detail: step.detail,
    totalSec: step.totalSec,
    tickInPhase,
    ticksInPhase: step.ticks,
    envTemp,
    humidity,
    co2,
    c1Temp,
    c2Temp,
    completedCycles: Math.floor(tick / TOTAL_CYCLE_TICKS),
  };
}

let activeTimerId: number | null = null;

export function stopDemoSimulator(): void {
  if (activeTimerId !== null) {
    window.clearInterval(activeTimerId);
    activeTimerId = null;
  }
}

export function startDemoSimulator(intervalMs = 2000): () => void {
  stopDemoSimulator();
  if (!ENABLE_DEMO_SIMULATOR) {
    return () => undefined;
  }

  let seq = 1;
  let tick = 0;

  const emit = () => {
    const store = useLiveStore.getState();
    if (store.dataMode === 'live' || store.dataMode === 'offline_empty') {
      return;
    }

    const nowIso = new Date().toISOString();
    const sample = generateDemoSample(tick);
    const demoOpts = { isDemo: true } as const;

    store.applyRawNode(
      'connection',
      {
        online: true,
        wifi_rssi_dbm: -56 - (tick % 5),
        mqtt_connected: true,
        uptime_s: 3600 + tick * 2,
        fw_version: 't2-demo-3.5.2',
      },
      demoOpts,
    );

    store.applyRawNode(
      'environment',
      {
        co2_ppm: sample.co2,
        temperature_c: sample.envTemp,
        humidity_rh: sample.humidity,
        co2_valid: true,
        dht_valid: true,
        ts: nowIso,
        seq,
      },
      demoOpts,
    );

    store.applyRawNode(
      'cell_01',
      {
        temperature_c: sample.c1Temp,
        phase: sample.phase,
        sensor_status: 'valid',
        ts: nowIso,
        seq,
      },
      demoOpts,
    );

    store.applyRawNode(
      'cell_02',
      {
        temperature_c: sample.c2Temp,
        phase: sample.phase,
        sensor_status: 'valid',
        ts: nowIso,
        seq,
      },
      demoOpts,
    );

    store.applyRawNode(
      'pressure',
      {
        pressure_kpa: null,
        measurement_type: 'gauge',
        sensor_status: 'not_installed',
        ts: nowIso,
      },
      demoOpts,
    );

    const remainingS =
      sample.detail === 'idle' ? undefined : Math.max(0, sample.totalSec - sample.tickInPhase * 2);

    store.applyRawNode(
      'system',
      {
        phase_summary: sample.phase,
        phase_detail: sample.detail,
        ...(remainingS !== undefined ? { phase_remaining_s: remainingS } : {}),
        completed_cycles: sample.completedCycles,
        absorb_min: 45,
        ptc_enabled: true,
        ptc_on: sample.detail === 'regen',
        pump_on: sample.detail === 'harvest' && sample.tickInPhase < 2,
        servo_open: sample.detail === 'absorb',
      },
      demoOpts,
    );

    store.applyRawNode(
      'diagnostics',
      {
        errors: [],
        last_error_ts: null,
      },
      demoOpts,
    );

    store.applyRawNode(
      'ml',
      {
        model_name: 'aeris_iforest_t2',
        model_version: '0.2.0-sim',
        anomaly_score: Number((0.08 + Math.abs(Math.sin(tick * 0.25)) * 0.14).toFixed(3)),
        prediction_label: 'normal',
        confidence: 0.92,
        data_quality: 'good',
        ts: nowIso,
      },
      demoOpts,
    );

    store.applyRawLastUpdate(nowIso, demoOpts);

    seq += 1;
    tick += 1;
  };

  emit();
  const id = window.setInterval(emit, intervalMs);
  activeTimerId = id;
  return () => {
    if (activeTimerId === id) {
      stopDemoSimulator();
    } else {
      window.clearInterval(id);
    }
  };
}
