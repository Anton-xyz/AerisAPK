import { memo, useState } from 'react';
import { evaluateDeviceStatus, evaluateFreshness, useNowMs } from '@/data/freshness';
import { useLiveStore } from '@/data/liveStore';
import type { Phase } from '@/data/schema';
import {
  EmptyState,
  Panel,
  PhaseIndicator,
  RangeBar,
  RingGauge,
  Skeleton,
  WidgetCard,
  type RingGaugeStatus,
} from '@/design';
import { LazyCellViewer } from '@/three/LazyCellViewer';
import { AddDevicePrompt } from '@/features/devices/AddDevicePrompt';

type CellKey = 'cell_01' | 'cell_02';

const IsolatedCellViewer = memo(function IsolatedCellViewer({
  cellKey,
  heightClassName,
}: {
  cellKey: CellKey;
  heightClassName: string;
}) {
  return <LazyCellViewer cellKey={cellKey} heightClassName={heightClassName} />;
});

const PHASE_PROGRESS: Record<
  Phase,
  { pct: number | null; text: string; status: RingGaugeStatus }
> = {
  idle: { pct: 20, text: 'Idle', status: 'normal' },
  capture: { pct: 40, text: 'Capture', status: 'normal' },
  isolation: { pct: 60, text: 'Isolation', status: 'normal' },
  regeneration: { pct: 80, text: 'Regen', status: 'warn' },
  harvest: { pct: 100, text: 'Harvest', status: 'ok' },
  fault: { pct: 100, text: 'FAULT', status: 'fault' },
  unknown: { pct: null, text: '—', status: 'offline' },
};

function formatShortTime(tsIso: string): string {
  const d = new Date(tsIso);
  if (Number.isNaN(d.getTime())) return tsIso;
  return d.toLocaleTimeString('id-ID', { hour12: false });
}

export function CellsPage() {
  const [selectedCell, setSelectedCell] = useState<CellKey>('cell_01');
  const nowMs = useNowMs();

  const cellSlot = useLiveStore((s) => s[selectedCell]);
  const deviceIdConfirmed = useLiveStore((s) => s.deviceIdConfirmed);
  const phaseHistory = useLiveStore((s) => s.phaseHistory[selectedCell]);
  const deviceOnline = useLiveStore((s) => s.deviceOnline);
  const lastUpdate = useLiveStore((s) => s.lastUpdate);
  const envTs = useLiveStore((s) => s.environment.data?.ts ?? null);
  const demoMode = useLiveStore((s) => s.demoMode);

  const devStatus = evaluateDeviceStatus({
    connectionOnline: deviceOnline,
    lastUpdateIso: lastUpdate,
    fallbackTsIso: envTs,
    nowMs,
  });

  const cellFreshness = evaluateFreshness({
    tsIso: cellSlot.data?.ts ?? null,
    nowMs,
    deviceOnline: devStatus.online,
    sensorStatus: cellSlot.data?.sensor_status,
    invalidPayload: cellSlot.invalid,
  });

  const isLoading = !lastUpdate && !cellSlot.data && !demoMode;

  if (!deviceIdConfirmed) {
    return <AddDevicePrompt pageTitle="Inspeksi Cell" />;
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-20 font-semibold text-on-surface">Inspeksi Cell</h1>
        <div className="flex gap-2" role="group" aria-label="Pilih modul cell">
          {(['cell_01', 'cell_02'] as const).map((k) => (
            <button
              key={k}
              type="button"
              onClick={() => {
                setSelectedCell(k);
              }}
              className={`min-h-[48px] rounded-full px-4 text-12 transition-colors duration-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-nav-active-dot focus-visible:outline-offset-2 ${
                selectedCell === k
                  ? 'bg-nav-active-dot text-surface-nav font-semibold'
                  : 'bg-surface text-on-surface-muted font-medium hover:text-on-surface hover:bg-white/[0.08]'
              }`}
            >
              {k === 'cell_01' ? 'Cell_01' : 'Cell_02'}
            </button>
          ))}
        </div>
      </div>

      <Panel
        title={`Model 3D ${selectedCell === 'cell_01' ? 'Cell_01' : 'Cell_02'} (Ketuk bagian untuk detail)`}
      >
        <IsolatedCellViewer cellKey={selectedCell} heightClassName="h-[340px] sm:h-[400px]" />
      </Panel>

      {isLoading ? (
        <Skeleton height={150} />
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <WidgetCard
            label={`Suhu ${selectedCell === 'cell_01' ? 'Cell_01' : 'Cell_02'}`}
            value={
              cellSlot.data?.sensor_status === 'valid' && devStatus.freshness !== 'offline'
                ? cellSlot.data.temperature_c
                : null
            }
            unit="°C"
            decimals={1}
            status={cellSlot.invalid ? 'invalid' : cellFreshness.state}
            ageLabel={cellFreshness.ageLabel}
          >
            <RangeBar
              label="Rentang Aman Termal"
              value={
                cellSlot.data?.sensor_status === 'valid' &&
                !cellSlot.invalid &&
                devStatus.freshness !== 'offline'
                  ? cellSlot.data.temperature_c
                  : null
              }
              min={15}
              max={90}
              warnAbove={75}
              faultAbove={85}
              unit="°C"
            />
          </WidgetCard>

          <WidgetCard
            label="Progres Fase & Sensor"
            status={
              cellSlot.invalid
                ? 'fault'
                : cellSlot.data?.sensor_status === 'valid'
                  ? 'ok'
                  : cellSlot.data?.sensor_status === 'not_installed'
                    ? 'not_installed'
                    : 'offline'
            }
            statusLabel={
              cellSlot.invalid ? 'Payload rusak' : (cellSlot.data?.sensor_status ?? '—')
            }
          >
            {(() => {
              const activePhase = cellSlot.data?.phase ?? 'unknown';
              const meta =
                devStatus.freshness === 'offline'
                  ? PHASE_PROGRESS.unknown
                  : PHASE_PROGRESS[activePhase];
              return (
                <div className="flex items-center justify-between gap-3">
                  <RingGauge
                    value={meta.pct}
                    centerText={meta.pct !== null ? `${String(meta.pct)}%` : '—'}
                    sublabel={devStatus.freshness === 'offline' ? 'Offline' : meta.text}
                    label="Progres Siklus"
                    status={meta.status}
                    size={112}
                  />
                  <div className="flex flex-col gap-1 text-11 text-on-surface-muted min-w-0">
                    <span>Sensor: {cellSlot.data?.sensor_status ?? '—'}</span>
                    <span>Fase: {devStatus.freshness === 'offline' ? '—' : activePhase}</span>
                    <span>Batas aman: 15–85 °C</span>
                  </div>
                </div>
              );
            })()}
          </WidgetCard>
        </div>
      )}

      <Panel title="Fase Operasi Aktif">
        <PhaseIndicator phase={cellSlot.data?.phase ?? 'unknown'} />
      </Panel>

      <Panel title="Riwayat Fase Sesi Ini">
        {phaseHistory.length === 0 ? (
          <EmptyState
            title="Belum ada transisi fase"
            description="Perubahan fase selama sesi aktif akan tercatat di sini."
          />
        ) : (
          <ul className="divide-y divide-outline-nav">
            {phaseHistory.map((item, idx) => (
              <li
                key={`${item.ts}-${String(idx)}`}
                className="flex items-center justify-between py-2 text-12"
              >
                <span className="font-medium text-on-surface">{item.phase}</span>
                <span className="text-11 text-on-surface-muted tabular-nums">
                  {formatShortTime(item.ts)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
}

export default CellsPage;
