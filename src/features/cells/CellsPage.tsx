import { useState } from 'react';
import { evaluateDeviceStatus, evaluateFreshness, useNowMs } from '@/data/freshness';
import { useLiveStore } from '@/data/liveStore';
import { EmptyState, Metric, Panel, PhaseIndicator, Skeleton, StatusPill } from '@/design';
import { LazyCellViewer } from '@/three/LazyCellViewer';

type CellKey = 'cell_01' | 'cell_02';

function formatShortTime(tsIso: string): string {
  const d = new Date(tsIso);
  if (Number.isNaN(d.getTime())) return tsIso;
  return d.toLocaleTimeString('id-ID', { hour12: false });
}

export function CellsPage() {
  const [selectedCell, setSelectedCell] = useState<CellKey>('cell_01');
  const nowMs = useNowMs();

  const cellSlot = useLiveStore((s) => s[selectedCell]);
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

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-20 font-medium text-text-hi">Inspeksi Cell</h1>
        <div className="flex gap-1.5" role="group" aria-label="Pilih modul cell">
          {(['cell_01', 'cell_02'] as const).map((k) => (
            <button
              key={k}
              type="button"
              onClick={() => {
                setSelectedCell(k);
              }}
              className={`min-h-[44px] rounded-sm border px-3.5 font-mono text-13 transition-colors duration-150 ${
                selectedCell === k
                  ? 'border-violet-500 bg-ink-800 text-text-hi'
                  : 'border-line bg-ink-900 text-text-mid hover:text-text-hi'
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
        <LazyCellViewer cellKey={selectedCell} heightClassName="h-[340px] sm:h-[400px]" />
      </Panel>

      {isLoading ? (
        <Skeleton height={110} />
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Panel>
            <Metric
              label={`Suhu ${selectedCell === 'cell_01' ? 'Cell_01' : 'Cell_02'}`}
              value={cellSlot.data?.sensor_status === 'valid' ? cellSlot.data.temperature_c : null}
              unit="°C"
              decimals={1}
              freshness={cellFreshness.state}
              ageLabel={cellFreshness.ageLabel}
            />
          </Panel>

          <Panel title="Status Sensor Suhu (DS18B20 / PT1000)">
            <div className="flex items-center justify-between gap-2">
              <span className="text-13 text-text-mid">Pembacaan sensor</span>
              <StatusPill
                status={
                  cellSlot.invalid
                    ? 'fault'
                    : cellSlot.data?.sensor_status === 'valid'
                      ? 'ok'
                      : cellSlot.data?.sensor_status === 'not_installed'
                        ? 'not_installed'
                        : 'offline'
                }
                label={cellSlot.invalid ? 'Payload rusak' : (cellSlot.data?.sensor_status ?? '—')}
              />
            </div>
          </Panel>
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
          <ul className="divide-y divide-line">
            {phaseHistory.map((item, idx) => (
              <li
                key={`${item.ts}-${String(idx)}`}
                className="flex items-center justify-between py-2 text-13"
              >
                <span className="font-mono text-text-hi">{item.phase}</span>
                <span className="font-mono text-11 text-text-lo tabular-nums">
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
