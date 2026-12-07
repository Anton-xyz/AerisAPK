import assert from 'node:assert/strict';
import { createServer } from 'vite';

const server = await createServer({
  server: { middlewareMode: true },
  appType: 'custom',
  optimizeDeps: { noDiscovery: true },
});

try {
  const {
    BACKFILL_COMPLETED_DISPLAY_MS,
    BACKFILL_RECONNECT_WAIT_MS,
    BACKFILL_SYNC_TIMEOUT_MS,
    useBackfillStore,
  } = await server.ssrLoadModule('/src/data/backfillStore.ts');
  const { useLiveStore } = await server.ssrLoadModule('/src/data/liveStore.ts');
  const { parseBackfillData } = await server.ssrLoadModule('/src/data/schema.ts');

  useBackfillStore.getState().resetSession();
  useLiveStore.getState().resetTelemetry();

  const liveSnapshotBefore = {
    lastUpdate: useLiveStore.getState().lastUpdate,
    deviceOnline: useLiveStore.getState().deviceOnline,
    env: useLiveStore.getState().environment,
    cell01: useLiveStore.getState().cell_01,
    co2Len: useLiveStore.getState().series.co2.timestamps.length,
  };

  const t0 = 1_796_360_000_000;

  // 1. Pesan tidak valid diabaikan tanpa error
  assert.equal(parseBackfillData({ backfill: false }).ok, false);
  assert.equal(useBackfillStore.getState().ingestBackfill({ invalid: true }, t0), false);
  assert.equal(useBackfillStore.getState().status, 'idle');
  assert.equal(useBackfillStore.getState().receivedCount, 0);

  // 2. Kirim 3 pesan backfill (oldest first, termasuk 1 entri ts: null)
  const msg1 = {
    ts: null,
    device_id: 'B5ED20',
    uptime_s: 120,
    seq: 1,
    co2_ppm: 540,
    temperature_c: 26.4,
    humidity_rh: 60.1,
    co2_valid: true,
    dht_valid: true,
    cell_temp_c: 35.2,
    cell_valid: true,
    heater_on: false,
    pump_on: false,
    servo_open: true,
    backfill: true,
  };

  const msg2 = {
    ...msg1,
    ts: '2026-12-04T06:00:00.000Z',
    uptime_s: 125,
    seq: 2,
    co2_ppm: 552,
  };

  const msg3 = {
    ...msg1,
    ts: '2026-12-04T06:00:05.000Z',
    uptime_s: 130,
    seq: 3,
    co2_ppm: 560,
  };

  assert.equal(useBackfillStore.getState().ingestBackfill(msg1, t0), true);
  assert.equal(useBackfillStore.getState().status, 'syncing');
  assert.equal(useBackfillStore.getState().oldestTs, null);
  assert.equal(useBackfillStore.getState().newestTs, null);
  assert.equal(useBackfillStore.getState().unknownTsCount, 1);

  assert.equal(useBackfillStore.getState().ingestBackfill(msg2, t0 + 5_000), true);
  assert.equal(useBackfillStore.getState().ingestBackfill(msg3, t0 + 10_000), true);

  const syncingState = useBackfillStore.getState();
  assert.equal(syncingState.status, 'syncing');
  assert.equal(syncingState.receivedCount, 3);
  assert.equal(syncingState.syncCount, 3);
  assert.equal(syncingState.unknownTsCount, 1);
  assert.equal(syncingState.lastSeq, 3);
  assert.equal(syncingState.oldestTs, '2026-12-04T06:00:00.000Z');
  assert.equal(syncingState.newestTs, '2026-12-04T06:00:05.000Z');

  // 3. Pastikan liveStore tidak berubah sama sekali
  const liveNow = useLiveStore.getState();
  assert.equal(liveNow.lastUpdate, liveSnapshotBefore.lastUpdate);
  assert.equal(liveNow.deviceOnline, liveSnapshotBefore.deviceOnline);
  assert.deepEqual(liveNow.environment, liveSnapshotBefore.env);
  assert.deepEqual(liveNow.cell_01, liveSnapshotBefore.cell01);
  assert.equal(liveNow.series.co2.timestamps.length, liveSnapshotBefore.co2Len);

  // 4. Sebelum 15 detik sejak pesan terakhir, tetap syncing
  const lastMsgAt = t0 + 10_000;
  useBackfillStore.getState().evaluateTimers(lastMsgAt + BACKFILL_SYNC_TIMEOUT_MS - 1);
  assert.equal(useBackfillStore.getState().status, 'syncing');

  // 5. Setelah 15 detik tanpa pesan baru -> idle & ringkasan selesai aktif
  useBackfillStore.getState().evaluateTimers(lastMsgAt + BACKFILL_SYNC_TIMEOUT_MS);
  assert.equal(useBackfillStore.getState().status, 'idle');
  assert.equal(useBackfillStore.getState().completedAt, lastMsgAt + BACKFILL_SYNC_TIMEOUT_MS);

  // 6. Ringkasan selesai hilang setelah jendela tampilan berlalu
  useBackfillStore
    .getState()
    .evaluateTimers(lastMsgAt + BACKFILL_SYNC_TIMEOUT_MS + BACKFILL_COMPLETED_DISPLAY_MS);
  assert.equal(useBackfillStore.getState().completedAt, null);

  // 7. Reconnect offline -> online menunggu maksimal 20 detik
  const tReconnect = lastMsgAt + 40_000;
  useBackfillStore.getState().notifyDeviceReconnected(tReconnect);
  assert.equal(
    useBackfillStore.getState().awaitingBackfillUntil,
    tReconnect + BACKFILL_RECONNECT_WAIT_MS,
  );
  useBackfillStore.getState().evaluateTimers(tReconnect + BACKFILL_RECONNECT_WAIT_MS);
  assert.equal(useBackfillStore.getState().awaitingBackfillUntil, null);

  useBackfillStore.getState().resetSession();
  console.log('test-backfill: ALL PASSED');
} finally {
  await server.close();
}
