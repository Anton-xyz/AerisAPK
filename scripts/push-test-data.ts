import fs from 'node:fs/promises';
import path from 'node:path';
import { cert, initializeApp, type ServiceAccount } from 'firebase-admin/app';
import { getDatabase } from 'firebase-admin/database';
import { getFirestore, Timestamp } from 'firebase-admin/firestore';

const RETENTION_MS = 30 * 24 * 60 * 60 * 1000;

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

function parseNumericArg(argv: string[], flag: string): number | null {
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i] ?? '';
    if (arg === flag) {
      const next = Number((argv[i + 1] ?? '').replace(/h$/i, ''));
      return Number.isFinite(next) && next > 0 ? next : null;
    }
    if (arg.startsWith(`${flag}=`)) {
      const val = Number(arg.slice(flag.length + 1).replace(/h$/i, ''));
      return Number.isFinite(val) && val > 0 ? val : null;
    }
  }
  return null;
}

async function backfillFirestore(
  deviceId: string,
  hours: number,
  firestore: ReturnType<typeof getFirestore>,
): Promise<void> {
  const totalMinutes = Math.floor(hours * 60);
  const nowMs = Date.now();
  const colRef = firestore.collection('devices').doc(deviceId).collection('telemetry');

  console.log(`Mengisi backfill Firestore ${String(hours)} jam (${String(totalMinutes)} dok)...`);
  let batch = firestore.batch();
  let ops = 0;

  for (let m = totalMinutes; m >= 1; m--) {
    const minuteMs = nowMs - m * 60_000;
    const minuteIso = new Date(minuteMs).toISOString();
    const docId = `env_${minuteIso.slice(0, 16).replace(/[:T]/g, '-')}`;
    const samples = [0, 20, 40].map((secOffset) => {
      const ts = new Date(minuteMs + secOffset * 1000).toISOString();
      const wave = Math.sin((totalMinutes - m) * 0.15 + secOffset * 0.05);
      return {
        ts,
        co2_ppm: Math.round(535 + wave * 95),
        temperature_c: Number((27.8 + wave * 1.2).toFixed(1)),
        humidity_rh: Number((60.5 - wave * 3.1).toFixed(1)),
      };
    });

    batch.set(colRef.doc(docId), {
      device_id: deviceId,
      stream: 'environment',
      ts: minuteIso,
      expireAt: Timestamp.fromMillis(Date.now() + RETENTION_MS),
      samples,
    });
    ops += 1;
    if (ops >= 400) {
      await batch.commit();
      batch = firestore.batch();
      ops = 0;
    }
  }
  if (ops > 0) {
    await batch.commit();
  }
  console.log(
    `Backfill selesai (${String(totalMinutes)} dokumen di devices/${deviceId}/telemetry).`,
  );
}

async function main(): Promise<void> {
  const malformed = process.argv.includes('--malformed') || process.argv.includes('--corrupt');
  const writeHistory = process.argv.includes('--history');
  const stopAfterSec = parseNumericArg(process.argv, '--stop-after');
  const backfillHours = parseNumericArg(process.argv, '--backfill');

  const fileEnv = await loadDotEnv();
  const getVar = (k: string): string => process.env[k] ?? fileEnv[k] ?? '';

  const credPath = getVar('GOOGLE_APPLICATION_CREDENTIALS');
  const dbUrl = getVar('VITE_FIREBASE_DATABASE_URL').replace(/\/+$/, '');
  const deviceId = getVar('VITE_DEVICE_ID') || 'aeris_t2_001';

  if (!credPath || !dbUrl) {
    console.error(
      'Konfigurasi belum lengkap. Wajib di .env / env: GOOGLE_APPLICATION_CREDENTIALS dan VITE_FIREBASE_DATABASE_URL',
    );
    process.exit(1);
  }

  const serviceAccountRaw = await fs.readFile(path.resolve(credPath), 'utf8');
  const serviceAccount = JSON.parse(serviceAccountRaw) as ServiceAccount;

  const app = initializeApp({
    credential: cert(serviceAccount),
    databaseURL: dbUrl,
  });
  const db = getDatabase(app);
  const firestore = writeHistory || backfillHours !== null ? getFirestore(app) : null;

  if (backfillHours !== null && firestore) {
    await backfillFirestore(deviceId, backfillHours, firestore);
    if (!writeHistory && stopAfterSec === null && !malformed) {
      process.exit(0);
    }
  }

  const targetRef = db.ref(`live/${deviceId}`);
  console.log(
    `Terhubung via Admin SDK. Mengirim payload ${malformed ? 'RUSAK (--malformed)' : 'VALID'} ke live/${deviceId}/ setiap 2 detik${
      writeHistory ? ' + Firestore --history' : ''
    }${stopAfterSec ? ` (berhenti setelah ${String(stopAfterSec)} dtk tanpa online=false)` : ''}...`,
  );

  let seq = 1;
  const startedAtMs = Date.now();
  let lastMinuteKey = '';
  let minuteSamples: Array<Record<string, unknown>> = [];

  const pushOnce = async () => {
    const nowIso = new Date().toISOString();
    const co2Ppm = Math.round(520 + Math.sin(seq * 0.3) * 80);
    const envTemp = Number((27.5 + Math.cos(seq * 0.2) * 1.1).toFixed(1));
    const envRh = Number((60.0 + Math.sin(seq * 0.15) * 3.0).toFixed(1));

    const payload = malformed
      ? {
          connection: { online: 'yes', wifi_rssi_dbm: 'bad' },
          environment: { co2_ppm: 'NaN', ts: 12345 },
          cell_01: { phase: 'invalid_phase', seq: 'abc' },
          last_update: 'not-an-iso-date',
        }
      : {
          connection: {
            online: true,
            wifi_rssi_dbm: -58,
            mqtt_connected: true,
            uptime_s: seq * 2,
            fw_version: 't2-test-1.0.0',
          },
          environment: {
            co2_ppm: co2Ppm,
            temperature_c: envTemp,
            humidity_rh: envRh,
            co2_valid: true,
            dht_valid: true,
            ts: nowIso,
            seq,
          },
          cell_01: {
            temperature_c: Number((33.2 + Math.sin(seq * 0.2) * 2.0).toFixed(1)),
            phase: 'capture',
            sensor_status: 'valid',
            ts: nowIso,
            seq,
          },
          cell_02: {
            temperature_c: Number((79.5 + Math.cos(seq * 0.2) * 2.5).toFixed(1)),
            phase: 'regeneration',
            sensor_status: 'valid',
            ts: nowIso,
            seq,
          },
          pressure: {
            pressure_kpa: null,
            measurement_type: 'gauge',
            sensor_status: 'not_installed',
            ts: nowIso,
          },
          system: {
            phase_summary: 'capture',
            blower_commanded: 'on',
            blower_measured: 'unknown',
          },
          diagnostics: {
            errors: [],
            last_error_ts: null,
          },
          ml: {
            model_name: 'aeris_iforest_t2',
            model_version: '0.2.0',
            anomaly_score: 0.11,
            prediction_label: 'normal',
            confidence: 0.91,
            data_quality: 'good',
            ts: nowIso,
          },
          last_update: nowIso,
        };

    await targetRef.set(payload);

    if (writeHistory && firestore && !malformed) {
      const minuteKey = nowIso.slice(0, 16);
      if (lastMinuteKey && lastMinuteKey !== minuteKey) {
        minuteSamples = [];
      }
      lastMinuteKey = minuteKey;
      minuteSamples.push({
        ts: nowIso,
        co2_ppm: co2Ppm,
        temperature_c: envTemp,
        humidity_rh: envRh,
      });
      const docId = `env_${minuteKey.replace(/[:T]/g, '-')}`;
      await firestore.collection('devices').doc(deviceId).collection('telemetry').doc(docId).set({
        device_id: deviceId,
        stream: 'environment',
        ts: nowIso,
        expireAt: Timestamp.fromMillis(Date.now() + RETENTION_MS),
        samples: minuteSamples,
      });
    }

    console.log(`[${nowIso}] Terkirim seq=${String(seq)} (${malformed ? 'malformed' : 'valid'})`);
    seq += 1;
  };

  await pushOnce();
  const intervalId = setInterval(() => {
    if (stopAfterSec !== null && Date.now() - startedAtMs >= stopAfterSec * 1000) {
      clearInterval(intervalId);
      console.log(
        `Berhenti mengirim setelah ${String(stopAfterSec)} dtk (tanpa menulis online=false) untuk uji Stale -> Offline.`,
      );
      process.exit(0);
    }
    void pushOnce();
  }, 2000);
}

main().catch((err: unknown) => {
  console.error('push-test-data gagal:', err);
  process.exit(1);
});
