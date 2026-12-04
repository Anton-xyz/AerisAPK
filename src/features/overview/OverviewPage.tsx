import { memo, Suspense, useEffect, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { ScreenOrientation } from '@capacitor/screen-orientation';
import {
  Layers,
  LoaderCircle,
  Maximize2,
  Minimize2,
  RefreshCw,
  Thermometer,
  TriangleAlert,
  Wind,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { useBackOverlayStore } from '@/data/backOverlayStore';
import { evaluateDeviceStatus, useNowMs } from '@/data/freshness';
import { useLiveStore } from '@/data/liveStore';
import type { Phase } from '@/data/schema';
import { useThrottledValue } from '@/data/useThrottledValue';
import { Button, ErrorState, OverlappingAreaChart, Skeleton } from '@/design';
import { COLORS } from '@/design/tokens';
import { AddDevicePrompt } from '@/features/devices/AddDevicePrompt';
import { LazyTowerViewer } from '@/three/LazyTowerViewer';

const IsolatedTowerViewer = memo(function IsolatedTowerViewer({
  heightClassName,
}: {
  heightClassName: string;
}) {
  return <LazyTowerViewer heightClassName={heightClassName} />;
});

function formatPhaseLabel(phase: Phase | undefined): string {
  if (!phase || phase === 'unknown') return '—';
  if (phase === 'regeneration') return 'Regen';
  return phase.charAt(0).toUpperCase() + phase.slice(1);
}

export function OverviewPage() {
  const nowMs = useNowMs();
  const deviceIdConfirmed = useLiveStore((s) => s.deviceIdConfirmed);
  const deviceOnline = useLiveStore((s) => s.deviceOnline);
  const demoMode = useLiveStore((s) => s.demoMode);
  const lastUpdate = useLiveStore((s) => s.lastUpdate);
  const listenerError = useLiveStore((s) => s.listenerError);
  const retryConnection = useLiveStore((s) => s.retryConnection);

  const env = useLiveStore((s) => s.environment);
  const cell01 = useLiveStore((s) => s.cell_01);
  const cell02 = useLiveStore((s) => s.cell_02);
  const pressure = useLiveStore((s) => s.pressure);
  const system = useLiveStore((s) => s.system);
  const diagnostics = useLiveStore((s) => s.diagnostics);
  const rawSeries = useLiveStore((s) => s.series);
  const series = useThrottledValue(rawSeries, 500);

  const [fullscreen3D, setFullscreen3D] = useState(false);

  useEffect(() => {
    if (!fullscreen3D) return;
    if (Capacitor.isNativePlatform()) {
      void ScreenOrientation.unlock();
    }
    const unregister = useBackOverlayStore.getState().register(() => {
      setFullscreen3D(false);
    });
    return () => {
      unregister();
      if (Capacitor.isNativePlatform()) {
        void ScreenOrientation.lock({ orientation: 'portrait' });
      }
    };
  }, [fullscreen3D]);

  useEffect(() => {
    if (!lastUpdate) return;
    const prefetch = () => {
      void import('@/three/TowerViewer');
    };
    if (typeof window.requestIdleCallback === 'function') {
      const id = window.requestIdleCallback(prefetch);
      return () => {
        window.cancelIdleCallback(id);
      };
    }
    const timer = window.setTimeout(prefetch, 600);
    return () => {
      window.clearTimeout(timer);
    };
  }, [lastUpdate]);

  const devStatus = evaluateDeviceStatus({
    connectionOnline: deviceOnline,
    lastUpdateIso: lastUpdate,
    fallbackTsIso: env.data?.ts ?? null,
    nowMs,
  });

  const warnings: string[] = [];
  if (diagnostics.data?.errors) {
    warnings.push(...diagnostics.data.errors);
  }
  if (env.invalid && env.error) warnings.push(`Environment: ${env.error}`);
  if (cell01.invalid && cell01.error) warnings.push(`Cell_01: ${cell01.error}`);
  if (cell02.invalid && cell02.error) warnings.push(`Cell_02: ${cell02.error}`);
  if (pressure.invalid && pressure.error) warnings.push(`Pressure: ${pressure.error}`);

  const isLoading =
    !lastUpdate && !env.data && !cell01.data && !cell02.data && !listenerError && !demoMode;

  const envTempDisplay =
    env.data?.dht_valid && env.data.temperature_c !== null
      ? `${String(Math.round(env.data.temperature_c))}°C`
      : '—';

  const activePhase = system.data?.phase_summary ?? cell01.data?.phase ?? cell02.data?.phase;
  const phaseDisplay = devStatus.freshness === 'offline' ? '—' : formatPhaseLabel(activePhase);

  const statusText =
    devStatus.freshness === 'fresh'
      ? 'Online'
      : devStatus.freshness === 'stale'
        ? 'Stale'
        : 'Offline';
  const statusColorClass =
    devStatus.freshness === 'fresh'
      ? 'text-success'
      : devStatus.freshness === 'stale'
        ? 'text-warning'
        : 'text-on-surface-muted';

  const activeCellsCount = [cell01.data, cell02.data].filter(
    (c) => c && c.sensor_status !== 'not_installed',
  ).length;
  const cellCountDisplay = activeCellsCount > 0 ? String(activeCellsCount) : '2';

  const c1Temp =
    cell01.data?.sensor_status === 'valid' ? cell01.data.temperature_c : null;
  const c2Temp =
    cell02.data?.sensor_status === 'valid' ? cell02.data.temperature_c : null;
  const sorbenTemp =
    c1Temp !== null && c2Temp !== null
      ? Math.max(c1Temp, c2Temp)
      : (c1Temp ?? c2Temp);
  const sorbenTempDisplay =
    sorbenTemp !== null && Number.isFinite(sorbenTemp) ? `${String(Math.round(sorbenTemp))}°C` : '—';

  const crownTempVal =
    env.data?.dht_valid && env.data.temperature_c !== null && Number.isFinite(env.data.temperature_c)
      ? env.data.temperature_c
      : null;

  const co2Display =
    env.data?.co2_valid && env.data.co2_ppm !== null && Number.isFinite(env.data.co2_ppm)
      ? String(Math.round(env.data.co2_ppm))
      : '—';

  const cellSeriesForOverview =
    series.cell01Temp.timestamps.length >= series.cell02Temp.timestamps.length
      ? series.cell01Temp
      : series.cell02Temp;

  if (!deviceIdConfirmed) {
    return <AddDevicePrompt pageTitle="Ringkasan" />;
  }

  return (
    <div className="flex flex-col">
      {isLoading ? (
        <div className="mt-3">
          <Skeleton height={210} />
        </div>
      ) : (
        <section
          className="aeris-card mt-3 p-4"
          aria-label="Live grafik suhu udara di crown dan suhu cell"
        >
          <OverlappingAreaChart
            primary={{
              label: 'Suhu Crown',
              unit: '°C',
              color: COLORS.info,
              timestamps: series.envTemp.timestamps,
              values: series.envTemp.values,
              currentValue: crownTempVal,
            }}
            secondary={{
              label: 'Suhu Cell',
              unit: '°C',
              color: COLORS.navActiveDot,
              timestamps: cellSeriesForOverview.timestamps,
              values: cellSeriesForOverview.values,
              currentValue: sorbenTemp,
            }}
            height={176}
            emptyText="Menunggu data suhu Crown & Cell realtime..."
          />
        </section>
      )}

      {listenerError ? (
        <div className="mt-4">
          <ErrorState
            message={listenerError}
            onRetry={() => {
              retryConnection();
            }}
          />
        </div>
      ) : null}

      {/* §4.3 Kartu Status (16px below logo) */}
      <div className="mt-4">
        {isLoading ? (
          <Skeleton height={132} />
        ) : (
          <section className="aeris-card p-4 flex flex-col items-center">
            <div className="grid w-full grid-cols-3 gap-2 text-center">
              <div className="flex flex-col items-center gap-2 min-w-0">
                <div className="flex items-center justify-center gap-1">
                  <Thermometer className="h-4 w-4 text-info shrink-0" strokeWidth={1.75} aria-hidden="true" />
                  <span className="text-12 font-normal text-on-surface">Temp</span>
                </div>
                <span className="text-20 font-semibold tabular-nums text-on-surface truncate">
                  {envTempDisplay}
                </span>
              </div>

              <div className="flex flex-col items-center gap-2 min-w-0">
                <div className="flex items-center justify-center gap-1">
                  <RefreshCw className="h-4 w-4 text-info shrink-0" strokeWidth={1.75} aria-hidden="true" />
                  <span className="text-12 font-normal text-on-surface">Phase</span>
                </div>
                <span className="text-20 font-semibold text-on-surface truncate">
                  {phaseDisplay}
                </span>
              </div>

              <div className="flex flex-col items-center gap-2 min-w-0">
                <div className="flex items-center justify-center gap-1">
                  <LoaderCircle className="h-4 w-4 text-info shrink-0" strokeWidth={1.75} aria-hidden="true" />
                  <span className="text-12 font-normal text-on-surface">Status</span>
                </div>
                <span className={`text-20 font-semibold truncate ${statusColorClass}`}>
                  {statusText}
                </span>
              </div>
            </div>

            <Link
              to="/live"
              className="mt-3 inline-flex min-h-[48px] min-w-[48px] items-center justify-center px-3 text-11 font-normal text-link transition-opacity duration-150 hover:opacity-80 focus-visible:outline focus-visible:outline-2 focus-visible:outline-nav-active-dot focus-visible:outline-offset-2"
            >
              Show live graph
            </Link>
          </section>
        )}
      </div>

      {/* §3, §4.4, §4.5 Metric Column + 3D Viewer (40px below Status Card) */}
      <div className="mt-10 flex items-stretch gap-6">
        <div className="w-[112px] sm:w-[140px] shrink-0 flex flex-col gap-4">
          {isLoading ? (
            <>
              <Skeleton height={80} />
              <Skeleton height={80} />
              <Skeleton height={80} />
            </>
          ) : (
            <>
              <div className="aeris-card min-h-[80px] p-3 flex flex-col items-center justify-center gap-2 text-center">
                <div className="flex items-center justify-center gap-1">
                  <Layers className="h-4 w-4 text-info shrink-0" strokeWidth={1.75} aria-hidden="true" />
                  <span className="text-12 font-normal text-on-surface">Cell</span>
                </div>
                <span className="text-20 font-semibold tabular-nums text-on-surface">
                  {cellCountDisplay}
                </span>
              </div>

              <div className="aeris-card min-h-[80px] p-3 flex flex-col items-center justify-center gap-2 text-center">
                <div className="flex items-center justify-center gap-1">
                  <Thermometer className="h-4 w-4 text-info shrink-0" strokeWidth={1.75} aria-hidden="true" />
                  <span className="text-12 font-normal text-on-surface truncate">Sorben Temp</span>
                </div>
                <span className="text-20 font-semibold tabular-nums text-on-surface">
                  {sorbenTempDisplay}
                </span>
              </div>

              <div className="aeris-card min-h-[80px] p-3 flex flex-col items-center justify-center gap-2 text-center">
                <div className="flex items-center justify-center gap-1">
                  <Wind className="h-4 w-4 text-info shrink-0" strokeWidth={1.75} aria-hidden="true" />
                  <span className="text-12 font-normal text-on-surface">CO₂ ppm</span>
                </div>
                <span className="text-20 font-semibold tabular-nums text-on-surface">
                  {co2Display}
                </span>
              </div>
            </>
          )}
        </div>

        <div className="relative flex-1 min-w-0">
          <Suspense fallback={<Skeleton height={272} />}>
            <IsolatedTowerViewer heightClassName="h-[272px] sm:h-[320px]" />
          </Suspense>
          <button
            type="button"
            onClick={() => {
              setFullscreen3D(true);
            }}
            aria-label="Layar penuh model 3D"
            className="absolute right-2 top-2 z-10 inline-flex h-12 w-12 items-center justify-center rounded-full bg-surface-nav/80 text-on-surface transition-colors duration-150 hover:bg-white/[0.12] focus-visible:outline focus-visible:outline-2 focus-visible:outline-nav-active-dot focus-visible:outline-offset-2"
          >
            <Maximize2 className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>
      </div>

      {warnings.length > 0 ? (
        <section className="aeris-card mt-6 p-4 flex flex-col gap-2">
          <h2 className="text-12 font-semibold text-on-surface">Peringatan Aktif</h2>
          <ul className="flex flex-col gap-1.5">
            {warnings.map((w, idx) => (
              <li key={`${w}-${String(idx)}`} className="flex items-start gap-2 text-12 text-error">
                <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                <span className="break-all">{w}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {fullscreen3D ? (
        <div className="fixed inset-0 z-50 bg-surface-media flex flex-col gap-2 pt-[max(12px,env(safe-area-inset-top))] pb-[max(12px,env(safe-area-inset-bottom))] pl-[max(12px,env(safe-area-inset-left))] pr-[max(12px,env(safe-area-inset-right))]">
          <div className="flex items-center justify-between px-3">
            <span className="text-12 font-semibold text-on-surface">AERIS T2 — Layar Penuh</span>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                setFullscreen3D(false);
              }}
              className="min-h-[48px]"
            >
              <Minimize2 className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              <span>Tutup</span>
            </Button>
          </div>
          <div className="flex-1 min-h-0">
            <LazyTowerViewer heightClassName="h-full" />
          </div>
        </div>
      ) : null}
    </div>
  );
}
