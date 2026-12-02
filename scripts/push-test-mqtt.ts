import fs from 'node:fs/promises';
import path from 'node:path';
import mqtt from 'mqtt';

interface EnvMap {
  [key: string]: string;
}

async function loadDotEnv(): Promise<EnvMap> {
  const envPath = path.resolve('.env');
  const map: EnvMap = {};
  try {
    const raw = await fs.readFile(envPath, 'utf8');
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eqIdx = trimmed.indexOf('=');
      if (eqIdx <= 0) continue;
      map[trimmed.slice(0, eqIdx).trim()] = trimmed.slice(eqIdx + 1).trim();
    }
  } catch {
    // fallback to process.env
  }
  return map;
}

function parseStopAfterSeconds(argv: string[]): number | null {
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i] ?? '';
    if (arg === '--stop-after') {
      const next = Number((argv[i + 1] ?? '').replace(/s$/i, ''));
      return Number.isFinite(next) && next > 0 ? next : null;
    }
    if (arg.startsWith('--stop-after=')) {
      const val = Number(arg.slice('--stop-after='.length).replace(/s$/i, ''));
      return Number.isFinite(val) && val > 0 ? val : null;
    }
  }
  return null;
}

async function main(): Promise<void> {
  const malformed = process.argv.includes('--malformed') || process.argv.includes('--corrupt');
  const stopAfterSec = parseStopAfterSeconds(process.argv);

  const fileEnv = await loadDotEnv();
  const getVar = (k: string): string => process.env[k] ?? fileEnv[k] ?? '';

  const url = getVar('VITE_MQTT_URL') || 'wss://w57dcd11.ala.asia-southeast1.emqxsl.com:8084/mqtt';
  const deviceId = getVar('VITE_DEVICE_ID') || 'aeris_t2_001';
  const username = getVar('MQTT_PUB_USERNAME') || undefined;
  const password = getVar('MQTT_PUB_PASSWORD') || undefined;

  const prefix = `aeris/${deviceId}`;
  const clientId = `aeris_pub_${Math.random().toString(16).slice(2, 10)}`;

  const client = mqtt.connect(url, {
    clientId,
    username,
    password,
    keepalive: 10,
    clean: true,
    will: {
      topic: `${prefix}/status`,
      payload: Buffer.from(JSON.stringify({ online: false })),
      qos: 1,
      retain: true,
    },
  });

  client.on('error', (err) => {
    console.error('MQTT error:', err.message);
  });

  await new Promise<void>((resolve, reject) => {
    client.once('connect', () => {
      resolve();
    });
    client.once('error', (err) => {
      reject(err);
    });
  });

  console.log(
    `Terhubung ke ${url} (clientId=${clientId}). Publish ${malformed ? 'RUSAK (--malformed)' : 'VALID'} ke ${prefix}/# tiap 2 dtk${
      stopAfterSec ? ` (putus mendadak setelah ${String(stopAfterSec)} dtk agar LWT aktif)` : ''
    }...`,
  );

  let seq = 1;
  const startedAtMs = Date.now();

  const publishAll = () => {
    const nowIso = new Date().toISOString();

    if (malformed) {
      client.publish(`${prefix}/status`, JSON.stringify({ online: 'yes', wifi_rssi_dbm: 'bad' }), {
        qos: 1,
        retain: true,
      });
      client.publish(`${prefix}/telemetry/environment`, '{non-json-corrupt-payload', { qos: 0 });
      client.publish(
        `${prefix}/telemetry/cell_01`,
        JSON.stringify({ phase: 'invalid_phase', seq: 'abc' }),
        { qos: 0 },
      );
      console.log(`[${nowIso}] Published malformed seq=${String(seq)}`);
      seq += 1;
      return;
    }

    const co2 = Math.round(535 + Math.sin(seq * 0.35) * 95);
    const envTemp = Number((27.8 + Math.cos(seq * 0.2) * 1.1).toFixed(1));
    const envRh = Number((60.2 + Math.sin(seq * 0.15) * 3.0).toFixed(1));

    client.publish(
      `${prefix}/status`,
      JSON.stringify({
        online: true,
        wifi_rssi_dbm: -57,
        mqtt_connected: true,
        uptime_s: seq * 2,
        fw_version: 't2-mqtt-1.0.0',
      }),
      { qos: 1, retain: true },
    );

    client.publish(
      `${prefix}/telemetry/environment`,
      JSON.stringify({
        co2_ppm: co2,
        temperature_c: envTemp,
        humidity_rh: envRh,
        co2_valid: true,
        dht_valid: true,
        ts: nowIso,
        seq,
      }),
      { qos: 0 },
    );

    client.publish(
      `${prefix}/telemetry/cell_01`,
      JSON.stringify({
        temperature_c: Number((33.8 + Math.sin(seq * 0.2) * 2.1).toFixed(1)),
        phase: 'capture',
        sensor_status: 'valid',
        ts: nowIso,
        seq,
      }),
      { qos: 0 },
    );

    client.publish(
      `${prefix}/telemetry/cell_02`,
      JSON.stringify({
        temperature_c: Number((81.4 + Math.cos(seq * 0.2) * 2.5).toFixed(1)),
        phase: 'regeneration',
        sensor_status: 'valid',
        ts: nowIso,
        seq,
      }),
      { qos: 0 },
    );

    client.publish(
      `${prefix}/telemetry/pressure`,
      JSON.stringify({
        pressure_kpa: null,
        measurement_type: 'gauge',
        sensor_status: 'not_installed',
        ts: nowIso,
      }),
      { qos: 1, retain: true },
    );

    client.publish(
      `${prefix}/system`,
      JSON.stringify({
        phase_summary: 'capture',
        blower_commanded: 'on',
        blower_measured: 'on',
      }),
      { qos: 1, retain: true },
    );

    client.publish(
      `${prefix}/diagnostics`,
      JSON.stringify({
        errors: [],
        last_error_ts: null,
      }),
      { qos: 1, retain: true },
    );

    client.publish(
      `${prefix}/ml`,
      JSON.stringify({
        model_name: 'aeris_iforest_t2',
        model_version: '0.2.0',
        anomaly_score: Number((0.09 + Math.abs(Math.sin(seq * 0.2)) * 0.08).toFixed(3)),
        prediction_label: 'normal',
        confidence: 0.92,
        data_quality: 'good',
        ts: nowIso,
      }),
      { qos: 0 },
    );

    console.log(`[${nowIso}] Published valid seq=${String(seq)} to ${prefix}/#`);
    seq += 1;
  };

  publishAll();
  const intervalId = setInterval(() => {
    if (stopAfterSec !== null && Date.now() - startedAtMs >= stopAfterSec * 1000) {
      clearInterval(intervalId);
      console.log(
        `Memutus koneksi mendadak setelah ${String(stopAfterSec)} dtk tanpa DISCONNECT agar broker LWT {"online":false} bekerja...`,
      );
      // Putus socket paksa tanpa mengirim packet DISCONNECT agar LWT broker aktif
      const stream = (client as unknown as { stream?: { destroy?: () => void } }).stream;
      stream?.destroy?.();
      process.exit(0);
    }
    publishAll();
  }, 2000);
}

main().catch((err: unknown) => {
  console.error('push-test-mqtt gagal:', err);
  process.exit(1);
});
