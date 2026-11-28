import { useMemo, useState } from 'react';
import { evaluateDeviceStatus, useNowMs } from '@/data/freshness';
import { useLiveStore } from '@/data/liveStore';
import type { Phase } from '@/data/schema';
import { useThrottledValue } from '@/data/useThrottledValue';
import { EmptyState, ErrorState, LiveChart, Panel, Skeleton, StatusPill } from '@/design';
import { COLORS } from '@/design/tokens';

type RangeMinutes = 1 | 5 | 15;

function sliceByWindow(
  timestamps: number[],
  values: Array<number | null>,
  windowSec: number,
): { timestamps: number[]; values: Array<number | null> } {
  const last = timestamps[timestamps.length - 1];
  if (last === undefined) return { timestamps: [], values: [] };
  const cutoff = last - windowSec;
  let startIdx = 0;
  while (startIdx < timestamps.length && (timestamps[startIdx] ?? 0) < cutoff) {
    startIdx += 1;
  }
  return {
    timestamps: timestamps.slice(startIdx),
    values: values.slice(startIdx),
  };
}

function slicePhasesByCount(phases: Phase[], count: number): Phase[] {
  if (count <= 0) return [];
  return phases.slice(Math.max(0, phases.length - count));
}

export function LivePage() {
  const [rangeMin, setRangeMin] = useState<RangeMinutes>(5);
  const rawSeries = useLiveStore((s) => s.series);
  const series = useThrottledValue(rawSeries, 250); // ~4 Hz throttle
  const pressureStatus = useLiveStore((s) => s.pressure.data?.sensor_status);
  const listenerError = useLiveStore((s) => s.listenerError);
  const deviceOnline = useLiveStore((s) => s.deviceOnline);
  const lastUpdate = useLiveStore((s) => s.lastUpdate);
  const envTs = useLiveStore((s) => s.environment.data?.ts ?? null);
  const nowMs = useNowMs();

  const devStatus = evaluateDeviceStatus({
    connectionOnline: deviceOnline,
    lastUpdateIso: lastUpdate,
    fallbackTsIso: envTs,
    nowMs,
  });

  const windowSec = rangeMin * 60;

  const co2Slice = useMemo(
    () => sliceByWindow(series.co2.timestamps, series.co2.values, windowSec),
    [series.co2, windowSec],
  );
  const rhSlice = useMemo(
    () => sliceByWindow(series.humidity.timestamps, series.humidity.values, windowSec),
    [series.humidity, windowSec],
  );
  const c1Slice = useMemo(
    () => sliceByWindow(series.cell01Temp.timestamps, series.cell01Temp.values, windowSec),
    [series.cell01Temp, windowSec],
  );
  const c2Slice = useMemo(
    () => sliceByWindow(series.cell02Temp.timestamps, series.cell02Temp.values, windowSec),
    [series.cell02Temp, windowSec],
  );
  const c1PhasesSlice = useMemo(
    () => slicePhasesByCount(series.cell01Phases, c1Slice.timestamps.length),
    [series.cell01Phases, c1Slice.timestamps.length],
  );
  const pSlice = useMemo(
    () => sliceByWindow(series.pressure.timestamps, series.pressure.values, windowSec),
    [series.pressure, windowSec],
  );

  const isLoading = !lastUpdate && series.co2.timestamps.length === 0 && !listenerError;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h1 className="text-20 font-medium text-text-hi">Grafik Live</h1>
          <StatusPill
            status={
              devStatus.freshness === 'fresh'
                ? 'ok'
                : devStatus.freshness === 'stale'
                  ? 'warn'
                  : 'offline'
            }
            label={devStatus.freshness}
          />
        </div>

        <div className="flex items-center gap-1.5" role="group" aria-label="Rentang waktu grafik">
          {([1, 5, 15] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => {
                setRangeMin(m);
              }}
              className={`min-h-[44px] rounded-sm border px-3 font-mono text-13 transition-colors duration-150 ${
                rangeMin === m
                  ? 'border-violet-500 bg-ink-800 text-text-hi'
                  : 'border-line bg-ink-900 text-text-mid hover:text-text-hi'
              }`}
            >
              {String(m)} mnt
            </button>
          ))}
        </div>
      </div>

      {listenerError ? <ErrorState message={listenerError} /> : null}

      {isLoading ? (
        <div className="flex flex-col gap-4">
          <Skeleton height={220} />
          <Skeleton height={220} />
        </div>
      ) : (
        <>
          <Panel title="CO₂ Udara vs Waktu">
            <LiveChart
              timestamps={co2Slice.timestamps}
              series={[{ label: 'CO₂', unit: 'ppm', values: co2Slice.values }]}
              height={210}
            />
          </Panel>

          <Panel
            title="Suhu Cell_01 & Cell_02 (Pita Fase Cell_01)"
            rightSlot={
              <span className="font-mono text-11 text-text-lo">Ketuk-tahan untuk nilai</span>
            }
          >
            <LiveChart
              timestamps={c1Slice.timestamps}
              phases={c1PhasesSlice}
              series={[
                { label: 'Cell_01', unit: '°C', values: c1Slice.values, color: COLORS.violet300 },
                { label: 'Cell_02', unit: '°C', values: c2Slice.values, color: COLORS.ok },
              ]}
              height={220}
            />
          </Panel>

          <Panel title="Kelembaban Udara (%RH)">
            <LiveChart
              timestamps={rhSlice.timestamps}
              series={[{ label: 'RH', unit: '%', values: rhSlice.values, color: COLORS.ok }]}
              height={190}
            />
          </Panel>

          {pressureStatus === 'not_installed' ? (
            <EmptyState
              title="Grafik Tekanan"
              description="Sensor tekanan belum dipasang pada prototipe T2."
            />
          ) : (
            <Panel title="Tekanan (kPa)">
              <LiveChart
                timestamps={pSlice.timestamps}
                series={[{ label: 'Tekanan', unit: 'kPa', values: pSlice.values }]}
                height={190}
              />
            </Panel>
          )}
        </>
      )}
    </div>
  );
}

export default LivePage;
