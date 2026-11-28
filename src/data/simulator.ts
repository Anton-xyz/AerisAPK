import { useLiveStore } from '@/data/liveStore';
import type { Phase } from '@/data/schema';

const CYCLE: ReadonlyArray<{ c1: Phase; c2: Phase; summary: Phase }> = [
  { c1: 'capture', c2: 'regeneration', summary: 'capture' },
  { c1: 'isolation', c2: 'harvest', summary: 'isolation' },
  { c1: 'regeneration', c2: 'capture', summary: 'regeneration' },
  { c1: 'harvest', c2: 'isolation', summary: 'harvest' },
  { c1: 'idle', c2: 'capture', summary: 'capture' },
];

export function startDemoSimulator(intervalMs = 2000): () => void {
  let seq = 1;
  let tick = 0;

  const emit = () => {
    const store = useLiveStore.getState();
    const nowIso = new Date().toISOString();
    const cycleIdx = Math.floor(tick / 6) % CYCLE.length;
    const step = CYCLE[cycleIdx] ?? { c1: 'capture', c2: 'regeneration', summary: 'capture' };

    // Simulasi sensor sesekali invalid pada tick tertentu untuk menguji UI jujur
    const injectInvalid = tick > 0 && tick % 19 === 0;

    const co2 = Math.round(540 + Math.sin(tick * 0.35) * 115 + Math.cos(tick * 0.13) * 28);
    const envTemp = Number((28.4 + Math.sin(tick * 0.15) * 1.4).toFixed(1));
    const humidity = Number((61.5 + Math.cos(tick * 0.18) * 4.5).toFixed(1));

    const c1Temp =
      step.c1 === 'regeneration'
        ? Number((82.5 + Math.sin(tick * 0.4) * 3.2).toFixed(1))
        : Number((31.2 + Math.cos(tick * 0.3) * 1.8).toFixed(1));

    const c2Temp =
      step.c2 === 'regeneration'
        ? Number((84.1 + Math.cos(tick * 0.4) * 2.9).toFixed(1))
        : Number((30.8 + Math.sin(tick * 0.3) * 1.6).toFixed(1));

    store.applyRawNode('connection', {
      online: true,
      wifi_rssi_dbm: -56 - (tick % 5),
      mqtt_connected: true,
      uptime_s: 3600 + tick * 2,
      fw_version: 't2-demo-1.0.0',
    });

    store.applyRawNode('environment', {
      co2_ppm: injectInvalid ? null : co2,
      temperature_c: envTemp,
      humidity_rh: humidity,
      co2_valid: !injectInvalid,
      dht_valid: true,
      ts: nowIso,
      seq,
    });

    store.applyRawNode('cell_01', {
      temperature_c: c1Temp,
      phase: step.c1,
      sensor_status: 'valid',
      ts: nowIso,
      seq,
    });

    store.applyRawNode('cell_02', {
      temperature_c: injectInvalid ? null : c2Temp,
      phase: step.c2,
      sensor_status: injectInvalid ? 'invalid' : 'valid',
      ts: nowIso,
      seq,
    });

    // Pressure belum dipasang pada prototipe T2 (jujur not_installed)
    store.applyRawNode('pressure', {
      pressure_kpa: null,
      measurement_type: 'gauge',
      sensor_status: 'not_installed',
      ts: nowIso,
    });

    store.applyRawNode('system', {
      phase_summary: step.summary,
      blower_commanded: step.summary === 'idle' ? 'off' : 'on',
      blower_measured: 'unknown',
    });

    store.applyRawNode('diagnostics', {
      errors: injectInvalid ? ['SIM_SENSOR_INVALID_CELL_02'] : [],
      last_error_ts: injectInvalid ? nowIso : null,
    });

    store.applyRawNode('ml', {
      model_name: 'aeris_iforest_t2',
      model_version: '0.2.0-sim',
      anomaly_score: Number((0.08 + Math.abs(Math.sin(tick * 0.25)) * 0.14).toFixed(3)),
      prediction_label: injectInvalid ? 'sensor_glitch' : 'normal',
      confidence: injectInvalid ? null : 0.92,
      data_quality: injectInvalid ? 'degraded' : 'good',
      ts: nowIso,
    });

    store.applyRawLastUpdate(nowIso);

    seq += 1;
    tick += 1;
  };

  emit();
  const id = window.setInterval(emit, intervalMs);
  return () => {
    window.clearInterval(id);
  };
}
