import { CheckCircle2, Clock, RefreshCw } from 'lucide-react';
import { useBackfillStore } from '@/data/backfillStore';
import { Panel } from '@/design';
import { COLORS } from '@/design/tokens';

function formatIsoTime(iso: string | null): string {
  if (!iso) return 'waktu tidak diketahui';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'waktu tidak diketahui';
  return d.toLocaleString('id-ID', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
}

function formatEpochTime(epochMs: number | null): string {
  if (epochMs === null) return '—';
  const d = new Date(epochMs);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleTimeString('id-ID', { hour12: false });
}

function formatBackfillRange(
  oldestTs: string | null,
  newestTs: string | null,
  unknownTsCount: number,
): string {
  if (oldestTs && newestTs) {
    const base =
      oldestTs === newestTs
        ? `Waktu data: ${formatIsoTime(oldestTs)}`
        : `Rentang waktu: ${formatIsoTime(oldestTs)} – ${formatIsoTime(newestTs)}`;
    return unknownTsCount > 0
      ? `${base} (${String(unknownTsCount)} data waktu tidak diketahui)`
      : base;
  }
  return 'Waktu data: waktu tidak diketahui';
}

export function BackfillBanner() {
  const status = useBackfillStore((s) => s.status);
  const syncCount = useBackfillStore((s) => s.syncCount);
  const oldestTs = useBackfillStore((s) => s.oldestTs);
  const newestTs = useBackfillStore((s) => s.newestTs);
  const unknownTsCount = useBackfillStore((s) => s.unknownTsCount);
  const completedAt = useBackfillStore((s) => s.completedAt);
  const awaitingBackfillUntil = useBackfillStore((s) => s.awaitingBackfillUntil);

  if (status === 'syncing') {
    const rangeText = formatBackfillRange(oldestTs, newestTs, unknownTsCount);
    return (
      <div
        role="status"
        className="flex items-start gap-2.5 rounded-card border px-3.5 py-3 text-12"
        style={{
          backgroundColor: COLORS.surface,
          borderColor: COLORS.violet300,
          color: COLORS.onSurface,
        }}
      >
        <RefreshCw
          className="mt-0.5 h-4 w-4 shrink-0 animate-spin"
          style={{ color: COLORS.violet300 }}
          strokeWidth={1.75}
          aria-hidden="true"
        />
        <div className="flex flex-col gap-0.5 min-w-0">
          <span className="font-medium" style={{ color: COLORS.violet300 }}>
            Menyinkronkan data offline: {String(syncCount)} data diterima
          </span>
          <span className="text-11" style={{ color: COLORS.onSurfaceMuted }}>
            {rangeText}
          </span>
        </div>
      </div>
    );
  }

  if (completedAt !== null) {
    return (
      <div
        role="status"
        className="flex items-center gap-2.5 rounded-card border px-3.5 py-3 text-12"
        style={{
          backgroundColor: COLORS.surface,
          borderColor: COLORS.ok,
          color: COLORS.ok,
        }}
      >
        <CheckCircle2 className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
        <span className="font-medium">
          Sinkronisasi selesai: {String(syncCount)} data
        </span>
      </div>
    );
  }

  if (awaitingBackfillUntil !== null) {
    return (
      <div
        role="status"
        className="flex items-center gap-2.5 rounded-card border px-3.5 py-3 text-12"
        style={{
          backgroundColor: COLORS.surface,
          borderColor: COLORS.violet700,
          color: COLORS.onSurface,
        }}
      >
        <Clock
          className="h-4 w-4 shrink-0"
          style={{ color: COLORS.violet300 }}
          strokeWidth={1.75}
          aria-hidden="true"
        />
        <span>Alat kembali online. Menunggu data tertunda (jika ada).</span>
      </div>
    );
  }

  return null;
}

export function BackfillSettingsCard() {
  const status = useBackfillStore((s) => s.status);
  const receivedCount = useBackfillStore((s) => s.receivedCount);
  const syncCount = useBackfillStore((s) => s.syncCount);
  const lastReceivedAt = useBackfillStore((s) => s.lastReceivedAt);
  const oldestTs = useBackfillStore((s) => s.oldestTs);
  const newestTs = useBackfillStore((s) => s.newestTs);
  const unknownTsCount = useBackfillStore((s) => s.unknownTsCount);
  const completedAt = useBackfillStore((s) => s.completedAt);
  const awaitingBackfillUntil = useBackfillStore((s) => s.awaitingBackfillUntil);

  const isSyncing = status === 'syncing';
  const isCompleted = !isSyncing && completedAt !== null;

  const badgeStyle = isSyncing
    ? {
        backgroundColor: `${COLORS.violet700}33`,
        color: COLORS.violet300,
      }
    : isCompleted
      ? {
          backgroundColor: `${COLORS.ok}1A`,
          color: COLORS.ok,
        }
      : {
          backgroundColor: COLORS.background,
          color: COLORS.onSurfaceMuted,
        };

  return (
    <Panel
      title="Sinkronisasi Data Offline"
      rightSlot={
        <span
          className="inline-flex items-center gap-1 rounded-sm px-2 py-0.5 text-11 font-medium whitespace-nowrap"
          style={badgeStyle}
        >
          {isSyncing ? (
            <RefreshCw className="h-3.5 w-3.5 animate-spin shrink-0" strokeWidth={1.75} aria-hidden="true" />
          ) : isCompleted ? (
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
          ) : (
            <Clock className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
          )}
          <span>{isSyncing ? 'Menyinkronkan' : 'Idle'}</span>
        </span>
      }
    >
      <div className="flex flex-col gap-2.5 text-12">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <div className="rounded-card bg-bg px-3.5 py-2.5 flex flex-col gap-0.5">
            <span className="text-11 text-on-surface-muted">Status terakhir</span>
            <span
              className="text-13 font-medium"
              style={{ color: isSyncing ? COLORS.violet300 : COLORS.onSurface }}
            >
              {isSyncing ? 'Menyinkronkan' : 'Idle'}
            </span>
          </div>

          <div className="rounded-card bg-bg px-3.5 py-2.5 flex flex-col gap-0.5">
            <span className="text-11 text-on-surface-muted">Data diterima sesi ini</span>
            <span className="text-13 font-medium tabular-nums text-on-surface">
              {String(receivedCount)} data
            </span>
          </div>

          <div className="rounded-card bg-bg px-3.5 py-2.5 flex flex-col gap-0.5">
            <span className="text-11 text-on-surface-muted">Pesan backfill terakhir</span>
            <span className="text-13 font-medium tabular-nums text-on-surface">
              {formatEpochTime(lastReceivedAt)}
            </span>
          </div>
        </div>

        {receivedCount > 0 ? (
          <p className="text-11 text-on-surface-muted">
            {formatBackfillRange(oldestTs, newestTs, unknownTsCount)}
          </p>
        ) : null}

        {isCompleted ? (
          <p className="text-12 font-medium" style={{ color: COLORS.ok }} role="status">
            Sinkronisasi selesai: {String(syncCount)} data
          </p>
        ) : null}

        {!isSyncing && !isCompleted && awaitingBackfillUntil !== null ? (
          <p className="text-12" style={{ color: COLORS.violet300 }} role="status">
            Alat kembali online. Menunggu data tertunda (jika ada).
          </p>
        ) : null}
      </div>
    </Panel>
  );
}
