import { memo, useEffect, useMemo, useState } from 'react';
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
  capture: { pct: 20, text: 'Absorb', status: 'normal' },
  regeneration: { pct: 40, text: 'Regen', status: 'normal' },
  isolation: { pct: 60, text: 'Pendinginan', status: 'normal' },
  harvest: { pct: 80, text: 'Harvest', status: 'normal' },
  idle: { pct: 100, text: 'Istirahat', status: 'ok' },
  fault: { pct: 100, text: 'FAULT', status: 'fault' },
  unknown: { pct: null, text: '—', status: 'offline' },
};

function formatShortTime(tsIso: string): string {
  const d = new Date(tsIso);
  if (Number.isNaN(d.getTime())) return tsIso;
  return d.toLocaleTimeString('id-ID', { hour12: false });
}

function formatUnitLabel(key: CellKey): string {
  const num = key === 'cell_01' ? '1' : '2';
  return `Unit ${num} (C${num})`;
}

export function CellsPage() {
  const [selectedCell, setSelectedCell] = useState<CellKey>('cell_01');
  const nowMs = useNowMs();

  const c1Data = useLiveStore((s) => s.cell_01.data);
  const c2Data = useLiveStore((s) => s.cell_02.data);
  const c1Valid = c1Data?.sensor_status === 'valid';
  const c2Valid = c2Data?.sensor_status === 'valid';
  const availableKeys = useMemo<CellKey[]>(() => {
    const detected: CellKey[] = [
      ...(c1Valid ? (['cell_01'] as const) : []),
      ...(c2Valid ? (['cell_02'] as const) : []),
    ];
    return detected.length > 0 ? detected : ['cell_01', 'cell_02'];
  }, [c1Valid, c2Valid]);
  const activeCell: CellKey = availableKeys.includes(selectedCell)
    ? selectedCell
    : (availableKeys[0] ?? 'cell_01');
  const activeUnitLabel = formatUnitLabel(activeCell);

  useEffect(() => {
    if (!availableKeys.includes(selectedCell)) {
      setSelectedCell(availableKeys[0] ?? 'cell_01');
    }
  }, [availableKeys, selectedCell]);

  const cellSlot = useLiveStore((s) => s[activeCell]);
  const deviceIdConfirmed = useLiveStore((s) => s.deviceIdConfirmed);
  const phaseHistory = useLiveStore((s) => s.phaseHistory[activeCell]);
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
    return <AddDevicePrompt pageTitle="Inspeksi Unit" />;
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-20 font-semibold text-on-surface">Inspeksi Unit</h1>
        <div
          className="relative inline-grid rounded-[10px] bg-surface border border-outline-nav p-1"
          style={{ gridTemplateColumns: `repeat(${String(availableKeys.length)}, minmax(0, 1fr))` }}
          role="group"
          aria-label="Pilih unit"
        >
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-1 left-1 rounded-[7px] btn-violet-gradient transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]"
            style={{
              width: `calc((100% - 8px) / ${String(availableKeys.length)})`,
              transform: `translateX(${String(Math.max(0, availableKeys.indexOf(activeCell)) * 100)}%)`,
            }}
          />
          {availableKeys.map((k) => (
            <button
              key={k}
              type="button"
              onClick={() => {
                setSelectedCell(k);
              }}
              className={`relative z-10 min-h-[36px] rounded-[7px] px-3.5 text-12 whitespace-nowrap transition-[color,transform] duration-150 ease-out active:scale-[0.97] focus-visible:outline focus-visible:outline-2 focus-visible:outline-nav-active-dot focus-visible:outline-offset-2 ${
                activeCell === k
                  ? 'text-[#FFFFFF] font-semibold'
                  : 'text-nav-active-label font-medium hover:text-on-surface'
              }`}
            >
              {formatUnitLabel(k)}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 lg:gap-4 items-start">
          <Panel
            title={`Model 3D ${activeUnitLabel}`}
            className="lg:col-span-7"
          >
            <div className="min-w-0 w-full min-h-[250px] rounded-[10px] bg-bg border border-outline-nav overflow-hidden">
              <IsolatedCellViewer
                cellKey={activeCell}
                heightClassName="w-full h-[250px] sm:h-[340px] lg:h-[420px]"
              />
            </div>
          </Panel>

          <div className="lg:col-span-5 flex flex-col gap-3.5 min-w-0">
            {isLoading ? (
              <Skeleton height={150} />
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-1 gap-3.5">
                <WidgetCard
                  label={`Suhu ${activeUnitLabel}`}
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
                    label="Rentang Suhu Aman"
                    value={
                      cellSlot.data?.sensor_status === 'valid' &&
                      !cellSlot.invalid &&
                      devStatus.freshness !== 'offline'
                        ? cellSlot.data.temperature_c
                        : null
                    }
                    min={15}
                    max={95}
                    warnAbove={80}
                    faultAbove={95}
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
                    cellSlot.invalid
                      ? 'Data bermasalah'
                      : cellSlot.data?.sensor_status === 'valid'
                        ? 'Normal'
                        : cellSlot.data?.sensor_status === 'not_installed'
                          ? 'Belum dipasang'
                          : 'Terputus'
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
                          size={104}
                        />
                        <div className="flex flex-col gap-1 text-11 text-on-surface-muted min-w-0">
                          <span>
                            Sensor:{' '}
                            {cellSlot.data?.sensor_status === 'valid'
                              ? 'Normal'
                              : cellSlot.data?.sensor_status === 'not_installed'
                                ? 'Belum dipasang'
                                : (cellSlot.data?.sensor_status ?? '—')}
                          </span>
                          <span>
                            Fase: {devStatus.freshness === 'offline' ? '—' : meta.text}
                          </span>
                          <span className="tabular-nums">Batas 15–95 °C</span>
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
                  description="Perubahan fase selama alat menyala akan tercatat di sini."
                />
              ) : (
                <ul className="divide-y divide-outline-nav">
                  {phaseHistory.map((item, idx) => (
                    <li
                      key={`${item.ts}-${String(idx)}`}
                      className="flex items-center justify-between py-2 text-12"
                    >
                      <span className="font-medium text-on-surface">
                        {PHASE_PROGRESS[item.phase].text}
                      </span>
                      <span className="text-11 text-on-surface-muted tabular-nums">
                        {formatShortTime(item.ts)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
          </div>
        </div>
    </div>
  );
}

export default CellsPage;
