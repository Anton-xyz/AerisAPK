import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, RotateCcw } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAuthStore } from '@/data/authStore';
import { getLazyFirestore } from '@/data/firebase';
import { evaluateDeviceStatus, useNowMs } from '@/data/freshness';
import { useLiveStore } from '@/data/liveStore';
import { Button, EmptyState, Panel, ScrollReveal, StaggerItem, StatusPill } from '@/design';
import { AddDevicePrompt } from '@/features/devices/AddDevicePrompt';

export interface BlockchainBlock {
  blockNumber: number;
  ts: string;
  co2Ppm: number;
  tempC: number | null;
  gramsCo2: number;
  actEarned: number;
}

interface StoredBlockchainState {
  blocks: BlockchainBlock[];
  lastProcessedTs: string | null;
}

const STORAGE_PREFIX = 'aeris-carbon-blockchain-v2:';
const MAX_BLOCKS = 50;
const AUTO_RECORD_INTERVAL_MS = 60_000;

function safeNumber(value: number, fallback = 0): number {
  return Number.isFinite(value) ? value : fallback;
}

function estimateGramsFromPpm(co2Ppm: number): number {
  const safePpm = Math.max(0, Math.min(safeNumber(co2Ppm, 0), 5000));
  return Number(((safePpm / 400) * 1.42).toFixed(2));
}

function gramsToAct(grams: number): number {
  return Number((safeNumber(grams, 0) / 1000).toFixed(4));
}

function formatTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleTimeString('id-ID', { hour12: false });
}

function buildStorageKey(uid: string | null, deviceId: string): string {
  return `${STORAGE_PREFIX}${uid || 'guest'}:${deviceId}`;
}

function sanitizeBlocks(raw: unknown): BlockchainBlock[] {
  if (!Array.isArray(raw)) return [];
  return (raw as Partial<BlockchainBlock>[])
    .filter(
      (b) =>
        typeof b.blockNumber === 'number' &&
        typeof b.ts === 'string' &&
        typeof b.co2Ppm === 'number' &&
        Number.isFinite(b.co2Ppm) &&
        b.co2Ppm > 0,
    )
    .slice(0, MAX_BLOCKS)
    .map((b) => ({
      blockNumber: b.blockNumber as number,
      ts: b.ts as string,
      co2Ppm: b.co2Ppm as number,
      tempC: typeof b.tempC === 'number' && Number.isFinite(b.tempC) ? b.tempC : null,
      gramsCo2:
        typeof b.gramsCo2 === 'number' && Number.isFinite(b.gramsCo2)
          ? b.gramsCo2
          : estimateGramsFromPpm(b.co2Ppm as number),
      actEarned:
        typeof b.actEarned === 'number' && Number.isFinite(b.actEarned)
          ? b.actEarned
          : gramsToAct(estimateGramsFromPpm(b.co2Ppm as number)),
    }));
}

function saveLocalState(uid: string | null, deviceId: string, state: StoredBlockchainState): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(buildStorageKey(uid, deviceId), JSON.stringify(state));
  } catch {
    // Abaikan jika storage penuh atau diblokir mode privat
  }
}

function loadLocalState(uid: string | null, deviceId: string): StoredBlockchainState {
  const empty: StoredBlockchainState = { blocks: [], lastProcessedTs: null };
  if (typeof window === 'undefined') return empty;
  try {
    const raw = window.localStorage.getItem(buildStorageKey(uid, deviceId));
    if (!raw) return empty;
    const parsed = JSON.parse(raw) as Partial<StoredBlockchainState>;
    return {
      blocks: sanitizeBlocks(parsed.blocks),
      lastProcessedTs: typeof parsed.lastProcessedTs === 'string' ? parsed.lastProcessedTs : null,
    };
  } catch {
    return empty;
  }
}

async function syncBlockchainToFirestore(
  uid: string,
  deviceId: string,
  state: StoredBlockchainState,
): Promise<void> {
  try {
    const db = await getLazyFirestore();
    if (!db) return;
    const { doc, setDoc } = await import('firebase/firestore');
    await setDoc(
      doc(db, 'users', uid, 'blockchain', deviceId),
      {
        blocks: state.blocks.slice(0, MAX_BLOCKS),
        lastProcessedTs: state.lastProcessedTs,
        updatedAt: new Date().toISOString(),
      },
      { merge: true },
    );
  } catch {
    // Non-blocking fallback ke localStorage saat offline
  }
}

export function BlockchainWalletPage() {
  const nowMs = useNowMs();
  const uid = useAuthStore((s) => s.user?.uid ?? null);
  const deviceId = useLiveStore((s) => s.deviceId);
  const deviceIdConfirmed = useLiveStore((s) => s.deviceIdConfirmed);
  const mqttClientConnected = useLiveStore((s) => s.mqttClientConnected);
  const deviceOnline = useLiveStore((s) => s.deviceOnline);
  const lastUpdate = useLiveStore((s) => s.lastUpdate);
  const env = useLiveStore((s) => s.environment);
  const cell01 = useLiveStore((s) => s.cell_01);

  const [stored, setStored] = useState<StoredBlockchainState>(() => loadLocalState(uid, deviceId));
  const [expandedBlock, setExpandedBlock] = useState<number | null>(null);

  // Sinkronkan riwayat blok per uid + deviceId dari cache lokal dan Cloud Firestore
  useEffect(() => {
    const localInitial = loadLocalState(uid, deviceId);
    setStored(localInitial);
    setExpandedBlock(null);

    if (!uid || !deviceIdConfirmed) return;

    const controller = new AbortController();
    const isAborted = (): boolean => controller.signal.aborted;
    let unsubscribe: (() => void) | null = null;

    void (async () => {
      try {
        const db = await getLazyFirestore();
        if (!db || isAborted()) return;
        const { doc, onSnapshot } = await import('firebase/firestore');
        if (isAborted()) return;

        const docRef = doc(db, 'users', uid, 'blockchain', deviceId);
        const unsub = onSnapshot(
          docRef,
          (snap) => {
            if (isAborted() || !snap.exists()) return;
            const data = snap.data() as {
              blocks?: unknown;
              lastProcessedTs?: unknown;
            };
            const cloudState: StoredBlockchainState = {
              blocks: sanitizeBlocks(data.blocks),
              lastProcessedTs:
                typeof data.lastProcessedTs === 'string' ? data.lastProcessedTs : null,
            };
            saveLocalState(uid, deviceId, cloudState);
            setStored(cloudState);
          },
          () => {
            // Abaikan error listener Firestore agar cache lokal tetap aktif
          },
        );
        if (isAborted()) {
          unsub();
          return;
        }
        unsubscribe = unsub;
      } catch {
        // Fallback aman ke localStorage
      }
    })();

    return () => {
      controller.abort();
      unsubscribe?.();
    };
  }, [uid, deviceId, deviceIdConfirmed]);

  const devStatus = evaluateDeviceStatus({
    connectionOnline: deviceOnline,
    lastUpdateIso: lastUpdate,
    fallbackTsIso: env.data?.ts ?? null,
    nowMs,
  });

  const isSynced = mqttClientConnected && devStatus.online;
  const rawCo2 = env.data?.co2_ppm ?? null;
  const co2Ppm = rawCo2 !== null && Number.isFinite(rawCo2) && rawCo2 > 0 ? rawCo2 : null;
  const co2Valid = Boolean(env.data?.co2_valid && co2Ppm !== null && !env.invalid);
  const rawTemp = cell01.data?.temperature_c ?? env.data?.temperature_c ?? null;
  const snapTemp = rawTemp !== null && Number.isFinite(rawTemp) ? rawTemp : null;
  const packetTs = env.data?.ts ?? null;

  // Tambah blok hanya saat perangkat terhubung, sensor CO2 valid (> 0), dan paket ts benar-benar baru
  useEffect(() => {
    if (!isSynced || !co2Valid || co2Ppm === null || !packetTs) return;
    if (stored.lastProcessedTs === packetTs) return;

    const packetMs = Date.parse(packetTs);
    if (Number.isNaN(packetMs)) return;

    const newest = stored.blocks[0];
    if (newest) {
      const newestMs = Date.parse(newest.ts);
      if (!Number.isNaN(newestMs) && packetMs - newestMs < AUTO_RECORD_INTERVAL_MS) {
        return;
      }
    }

    const grams = estimateGramsFromPpm(co2Ppm);
    const act = gramsToAct(grams);

    setStored((prev) => {
      if (prev.lastProcessedTs === packetTs) return prev;
      const top = prev.blocks[0];
      const nextNum = top ? top.blockNumber + 1 : 1;
      const entry: BlockchainBlock = {
        blockNumber: nextNum,
        ts: packetTs,
        co2Ppm,
        tempC: snapTemp,
        gramsCo2: grams,
        actEarned: act,
      };
      const nextState: StoredBlockchainState = {
        blocks: [entry, ...prev.blocks].slice(0, MAX_BLOCKS),
        lastProcessedTs: packetTs,
      };
      saveLocalState(uid, deviceId, nextState);
      if (uid) {
        void syncBlockchainToFirestore(uid, deviceId, nextState);
      }
      return nextState;
    });
  }, [
    isSynced,
    co2Valid,
    co2Ppm,
    snapTemp,
    packetTs,
    uid,
    deviceId,
    stored.blocks,
    stored.lastProcessedTs,
  ]);

  const totals = useMemo(() => {
    const grams = stored.blocks.reduce((acc, b) => acc + safeNumber(b.gramsCo2, 0), 0);
    const act = stored.blocks.reduce((acc, b) => acc + safeNumber(b.actEarned, 0), 0);
    return {
      grams: Number(grams.toFixed(2)),
      act: Number(act.toFixed(4)),
    };
  }, [stored.blocks]);

  const liveRateAct = useMemo(() => {
    if (co2Ppm === null) return 0;
    return gramsToAct(estimateGramsFromPpm(co2Ppm));
  }, [co2Ppm]);

  const cycleProgress = useMemo(() => {
    if (!isSynced || !co2Valid) return { pct: 0, remainingSec: 60 };
    const newest = stored.blocks[0];
    if (!newest) return { pct: 100, remainingSec: 0 };
    const newestMs = Date.parse(newest.ts);
    const elapsed = Number.isNaN(newestMs) ? 0 : Math.max(0, nowMs - newestMs);
    const pct = Math.min(100, Math.max(4, Math.round((elapsed / AUTO_RECORD_INTERVAL_MS) * 100)));
    const remainingSec = Math.max(0, Math.ceil((AUTO_RECORD_INTERVAL_MS - elapsed) / 1000));
    return { pct, remainingSec };
  }, [isSynced, co2Valid, stored.blocks, nowMs]);

  const handleResetHistory = () => {
    const cleared: StoredBlockchainState = {
      blocks: [],
      lastProcessedTs: packetTs,
    };
    saveLocalState(uid, deviceId, cleared);
    if (uid) {
      void syncBlockchainToFirestore(uid, deviceId, cleared);
    }
    setStored(cleared);
    setExpandedBlock(null);
  };

  if (!deviceIdConfirmed) {
    return <AddDevicePrompt pageTitle="Carbon Blockchain" />;
  }

  return (
    <div className="flex flex-col gap-4">
      {/* Header Halaman */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-20 font-semibold text-on-surface">Carbon Blockchain</h1>
        <Link to="/health">
          <Button variant="secondary" size="sm">
            <ArrowLeft className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
            <span>Kembali</span>
          </Button>
        </Link>
      </div>

      {/* Grid 3 Kartu Metrik Utama */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
        <StaggerItem index={0}>
          <Panel
            title="Total Perolehan"
            rightSlot={
              <StatusPill
                status={isSynced ? 'ok' : 'offline'}
                label={isSynced ? 'Live' : 'Standby'}
              />
            }
            className="h-full"
          >
            <div className="flex flex-col gap-1">
              <span className="text-20 font-semibold text-on-surface tabular-nums">
                {totals.act.toFixed(4)} ACT
              </span>
              <span className="text-11 text-on-surface-muted tabular-nums">
                {co2Ppm !== null
                  ? `+${liveRateAct.toFixed(4)} ACT / siklus`
                  : 'Menunggu sensor CO₂'}
              </span>
            </div>
          </Panel>
        </StaggerItem>

        <StaggerItem index={1}>
          <Panel title="Sensor CO₂ Live" className="h-full">
            <div className="flex flex-col gap-1">
              <span className="text-20 font-semibold text-on-surface tabular-nums">
                {co2Ppm !== null ? `${String(co2Ppm)} ppm` : '—'}
              </span>
              <span className="text-11 text-info tabular-nums">
                Tercatat {totals.grams.toFixed(2)} g CO₂
              </span>
            </div>
          </Panel>
        </StaggerItem>

        <StaggerItem index={2}>
          <Panel title="Blok Tercatat" className="h-full">
            <div className="flex flex-col gap-2">
              <span className="text-20 font-semibold text-on-surface tabular-nums">
                {String(stored.blocks.length)} Blok
              </span>
              <div className="flex flex-col gap-1">
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-bg border border-outline-nav">
                  <div
                    className="h-full rounded-full bg-[#2563EB] transition-[width] duration-700 ease-out"
                    style={{ width: `${String(cycleProgress.pct)}%` }}
                  />
                </div>
                <span className="text-11 text-on-surface-muted tabular-nums">
                  {isSynced && co2Valid
                    ? `Siklus otomatis · ${String(cycleProgress.remainingSec)} dtk`
                    : 'Menunggu aliran sensor'}
                </span>
              </div>
            </div>
          </Panel>
        </StaggerItem>
      </div>

      {/* Kartu Riwayat Pencatatan Siklus */}
      <ScrollReveal>
        <Panel
          title="Riwayat Pencatatan"
          rightSlot={
            <div className="flex items-center gap-2">
              <span className="text-11 text-on-surface-muted tabular-nums">
                {String(stored.blocks.length)} Blok
              </span>
              {stored.blocks.length > 0 ? (
                <Button variant="secondary" size="sm" onClick={handleResetHistory}>
                  <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                  <span>Reset Riwayat</span>
                </Button>
              ) : null}
            </div>
          }
        >
          {stored.blocks.length === 0 ? (
            <EmptyState
              title="Belum ada pencatatan"
              description="Belum ada pencatatan. Nilai blockchain akan bertambah otomatis saat sensor CO₂ aktif mengirim data."
            />
          ) : (
            <div className="divide-y divide-[#1E202B]">
              {stored.blocks.map((block) => {
                const isExpanded = expandedBlock === block.blockNumber;

                return (
                  <div key={`${String(block.blockNumber)}-${block.ts}`}>
                    <button
                      type="button"
                      aria-expanded={isExpanded}
                      onClick={() => {
                        setExpandedBlock((prev) =>
                          prev === block.blockNumber ? null : block.blockNumber,
                        );
                      }}
                      className="w-full flex flex-wrap items-center justify-between gap-2 py-2.5 text-left text-12 hover:bg-white/[0.02] transition-colors"
                    >
                      <div className="flex flex-wrap items-center gap-2.5 min-w-0 tabular-nums">
                        <span className="font-mono font-semibold text-on-surface">
                          #{String(block.blockNumber)}
                        </span>
                        <span className="text-nav-active-label">{formatTime(block.ts)}</span>
                        <span className="text-on-surface">{String(block.co2Ppm)} ppm</span>
                      </div>

                      <div className="flex items-center gap-3 tabular-nums shrink-0">
                        <span className="text-11 text-on-surface-muted">
                          {block.gramsCo2.toFixed(2)} g CO₂
                        </span>
                        <span className="font-medium text-success">
                          +{safeNumber(block.actEarned, 0).toFixed(4)} ACT
                        </span>
                      </div>
                    </button>

                    <div
                      className={`grid transition-[grid-template-rows,opacity] duration-[280ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
                        isExpanded ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'
                      }`}
                      aria-hidden={!isExpanded}
                    >
                      <div className="overflow-hidden">
                        <div className="mb-3 rounded-[8px] border border-outline-nav bg-bg p-3 divide-y divide-outline-nav text-11">
                          <div className="flex items-center justify-between gap-2 pb-2">
                            <span className="text-on-surface-muted">Perangkat</span>
                            <span className="font-mono text-on-surface">{deviceId}</span>
                          </div>
                          {block.tempC !== null ? (
                            <div className="flex items-center justify-between gap-2 py-2">
                              <span className="text-on-surface-muted">Suhu</span>
                              <span className="text-on-surface tabular-nums">
                                {block.tempC.toFixed(1)} °C
                              </span>
                            </div>
                          ) : null}
                          <div className="flex items-center justify-between gap-2 py-2">
                            <span className="text-on-surface-muted">CO₂</span>
                            <span className="text-on-surface tabular-nums">
                              {String(block.co2Ppm)} ppm ({block.gramsCo2.toFixed(2)} g)
                            </span>
                          </div>
                          <div className="flex items-center justify-between gap-2 pt-2">
                            <span className="text-on-surface-muted">Perolehan</span>
                            <span className="font-medium text-success tabular-nums">
                              +{safeNumber(block.actEarned, 0).toFixed(4)} ACT
                            </span>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Panel>
      </ScrollReveal>
    </div>
  );
}

export default BlockchainWalletPage;
