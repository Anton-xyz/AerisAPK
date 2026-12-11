import { memo, Suspense, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Capacitor } from '@capacitor/core';
import { ScreenOrientation } from '@capacitor/screen-orientation';
import {
  Layers,
  LoaderCircle,
  Maximize2,
  RefreshCw,
  Thermometer,
  TriangleAlert,
  Wind,
  X,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { useBackOverlayStore } from '@/data/backOverlayStore';
import { evaluateDeviceStatus, useNowMs } from '@/data/freshness';
import { useLiveStore } from '@/data/liveStore';
import { formatDiagnosticError, type Phase } from '@/data/schema';
import { useThrottledValue } from '@/data/useThrottledValue';
import { ErrorState, LiveValue, OverlappingAreaChart, Skeleton, StaggerItem } from '@/design';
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
  switch (phase) {
    case 'capture':
      return 'Absorb';
    case 'regeneration':
      return 'Regen';
    case 'isolation':
      return 'Pendinginan';
    case 'harvest':
      return 'Harvest';
    case 'idle':
      return 'Istirahat';
    case 'fault':
      return 'Fault';
  }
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
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setFullscreen3D(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    const unregister = useBackOverlayStore.getState().register(() => {
      setFullscreen3D(false);
    });
    return () => {
      window.removeEventListener('keydown', onKeyDown);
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
    warnings.push(...diagnostics.data.errors.map(formatDiagnosticError));
  }
  if (env.invalid && env.error) warnings.push(`Sensor Udara: ${env.error}`);
  if (cell01.invalid && cell01.error) warnings.push(`Unit 1: ${cell01.error}`);
  if (cell02.invalid && cell02.error) warnings.push(`Unit 2: ${cell02.error}`);
  if (pressure.invalid && pressure.error) warnings.push(`Tekanan: ${pressure.error}`);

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
      ? 'Aktif'
      : devStatus.freshness === 'stale'
        ? 'Data Lama'
        : 'Offline';
  const statusColorClass =
    devStatus.freshness === 'fresh'
      ? 'text-success'
      : devStatus.freshness === 'stale'
        ? 'text-warning'
        : 'text-on-surface-muted';

  const cell01Valid = cell01.data?.sensor_status === 'valid';
  const cell02Valid = cell02.data?.sensor_status === 'valid';
  const activeCellsCount = (cell01Valid ? 1 : 0) + (cell02Valid ? 1 : 0);
  const hasAnyCellData = Boolean(cell01.data || cell02.data);
  const cellCountDisplay = hasAnyCellData ? String(activeCellsCount) : '—';

  const c1Temp = cell01Valid ? (cell01.data?.temperature_c ?? null) : null;
  const c2Temp = cell02Valid ? (cell02.data?.temperature_c ?? null) : null;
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
    cell01Valid && !cell02Valid
      ? series.cell01Temp
      : !cell01Valid && cell02Valid
        ? series.cell02Temp
        : series.cell01Temp.timestamps.length >= series.cell02Temp.timestamps.length
          ? series.cell01Temp
          : series.cell02Temp;
  const cellChartLabel =
    activeCellsCount === 1 ? (cell01Valid ? 'Suhu Unit 1' : 'Suhu Unit 2') : 'Suhu Unit';

  if (!deviceIdConfirmed) {
    return <AddDevicePrompt pageTitle="Ringkasan" />;
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 lg:gap-4 items-stretch">
      <div className="lg:col-span-7 flex flex-col gap-3.5 min-w-0">
        {isLoading ? (
          <Skeleton height={210} />
        ) : (
          <StaggerItem index={0}>
            <section
              className="aeris-card p-4 min-w-0"
              aria-label="Grafik suhu udara sekitar dan suhu unit"
            >
              <OverlappingAreaChart
                primary={{
                  label: 'Suhu Udara',
                  unit: '°C',
                  color: COLORS.info,
                  timestamps: series.envTemp.timestamps,
                  values: series.envTemp.values,
                  currentValue: crownTempVal,
                }}
                secondary={{
                  label: cellChartLabel,
                  unit: '°C',
                  color: COLORS.brandPurple,
                  timestamps: cellSeriesForOverview.timestamps,
                  values: cellSeriesForOverview.values,
                  currentValue: sorbenTemp,
                }}
                height={196}
                emptyText="Menunggu data suhu udara dan unit secara langsung..."
              />
            </section>
          </StaggerItem>
        )}

        {listenerError ? (
          <ErrorState
            message={listenerError}
            onRetry={() => {
              retryConnection();
            }}
          />
        ) : null}

        {/* Kartu Status */}
        {isLoading ? (
          <Skeleton height={116} />
        ) : (
          <StaggerItem index={1}>
            <section className="aeris-card px-3 sm:px-4 py-4 flex flex-col items-center min-w-0">
              <div className="grid w-full grid-cols-3 divide-x divide-outline-nav text-center">
                <div className="flex flex-col items-center gap-1 px-1.5 sm:px-2 min-w-0">
                  <div className="flex items-center justify-center gap-1 text-on-surface-muted">
                    <Thermometer className="h-3.5 w-3.5 text-info shrink-0" strokeWidth={1.75} aria-hidden="true" />
                    <span className="text-10 sm:text-11">Suhu</span>
                  </div>
                  <LiveValue
                    valueKey={envTempDisplay}
                    className="text-[16px] sm:text-[19px] font-bold text-on-surface truncate"
                  >
                    {envTempDisplay}
                  </LiveValue>
                </div>

              <div className="flex flex-col items-center gap-1 px-1.5 sm:px-2 min-w-0">
                <div className="flex items-center justify-center gap-1 text-on-surface-muted">
                  <RefreshCw className="h-3.5 w-3.5 text-[#93C5FD] shrink-0" strokeWidth={1.75} aria-hidden="true" />
                  <span className="text-10 sm:text-11">Fase</span>
                </div>
                <span className="text-[16px] sm:text-[19px] font-bold text-[#93C5FD] truncate max-w-full">
                  {phaseDisplay}
                </span>
              </div>

              <div className="flex flex-col items-center gap-1 px-1.5 sm:px-2 min-w-0">
                <div className="flex items-center justify-center gap-1 text-on-surface-muted">
                  <LoaderCircle className="h-3.5 w-3.5 text-success shrink-0" strokeWidth={1.75} aria-hidden="true" />
                  <span className="text-10 sm:text-11">Kondisi</span>
                </div>
                <span className={`text-[16px] sm:text-[19px] font-bold truncate ${statusColorClass}`}>
                  {statusText}
                </span>
              </div>
            </div>

            <Link
              to="/live"
              className="mt-2 inline-flex min-h-[36px] items-center justify-center px-3 text-11 font-medium text-link transition-[opacity,transform] duration-150 hover:opacity-80 active:scale-[0.97] focus-visible:outline focus-visible:outline-2 focus-visible:outline-nav-active-dot focus-visible:outline-offset-2"
            >
              Lihat grafik lengkap
            </Link>
          </section>
          </StaggerItem>
        )}
      </div>

      {/* Metric Column + 3D Viewer */}
      <div className="lg:col-span-5 grid grid-cols-1 md:grid-cols-[200px_1fr] lg:flex lg:flex-col gap-3.5 min-w-0 items-stretch">
        <div className="grid grid-cols-3 md:flex md:flex-col lg:grid lg:grid-cols-3 gap-2 sm:gap-3">
          {isLoading ? (
            <>
              <Skeleton height={80} />
              <Skeleton height={80} />
              <Skeleton height={80} />
            </>
          ) : (
            <>
              <div className="aeris-card min-h-[76px] p-2.5 sm:p-3 flex flex-col items-center justify-center gap-1 text-center min-w-0">
                <div className="flex items-center justify-center gap-1 text-on-surface-muted">
                  <Layers className="h-3.5 w-3.5 text-info shrink-0" strokeWidth={1.75} aria-hidden="true" />
                  <span className="text-10 sm:text-11 truncate">Unit Aktif</span>
                </div>
                <span className="text-[17px] sm:text-20 font-bold tabular-nums text-on-surface">
                  {cellCountDisplay}
                </span>
              </div>

              <div className="aeris-card min-h-[76px] p-2.5 sm:p-3 flex flex-col items-center justify-center gap-1 text-center min-w-0">
                <div className="flex items-center justify-center gap-1 text-on-surface-muted max-w-full">
                  <Thermometer className="h-3.5 w-3.5 text-[#93C5FD] shrink-0" strokeWidth={1.75} aria-hidden="true" />
                  <span className="text-10 sm:text-11 truncate">Suhu Unit</span>
                </div>
                <LiveValue
                  valueKey={sorbenTempDisplay}
                  className="text-[17px] sm:text-20 font-bold text-on-surface"
                >
                  {sorbenTempDisplay}
                </LiveValue>
              </div>

              <div className="aeris-card min-h-[76px] p-2.5 sm:p-3 flex flex-col items-center justify-center gap-1 text-center min-w-0">
                <div className="flex items-center justify-center gap-1 text-on-surface-muted">
                  <Wind className="h-3.5 w-3.5 text-info shrink-0" strokeWidth={1.75} aria-hidden="true" />
                  <span className="text-10 sm:text-11 truncate">Kadar CO₂</span>
                </div>
                <LiveValue
                  valueKey={co2Display}
                  className="text-[17px] sm:text-20 font-bold text-on-surface"
                >
                  {co2Display}
                </LiveValue>
              </div>
            </>
          )}
        </div>

        <div className="relative flex-1 min-w-0 w-full min-h-[260px] rounded-[10px] bg-bg border border-outline-nav overflow-hidden">
          <Suspense fallback={<Skeleton height={272} />}>
            <IsolatedTowerViewer heightClassName="w-full h-[260px] sm:h-[320px] lg:h-full lg:min-h-[300px]" />
          </Suspense>
          <button
            type="button"
            onClick={() => {
              setFullscreen3D(true);
            }}
            aria-label="Layar penuh model 3D"
            className="absolute right-2 top-2 z-10 inline-flex h-10 w-10 items-center justify-center rounded-[8px] bg-surface/90 border border-outline-nav text-on-surface transition-[transform,border-color] duration-150 ease-out hover:border-[#3A3F54] active:scale-[0.97] focus-visible:outline focus-visible:outline-2 focus-visible:outline-nav-active-dot focus-visible:outline-offset-2"
          >
            <Maximize2 className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>
      </div>

      {warnings.length > 0 ? (
        <section className="aeris-card lg:col-span-12 p-4 flex flex-col gap-2 min-w-0">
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

      {fullscreen3D && typeof document !== 'undefined'
        ? createPortal(
            <div className="fixed inset-0 z-50 bg-surface-media flex flex-col">
              <button
                type="button"
                onClick={() => {
                  setFullscreen3D(false);
                }}
                aria-label="Tutup 3D Viewport"
                className="fixed top-[max(1rem,calc(env(safe-area-inset-top)+0.75rem))] right-4 z-20 pointer-events-auto inline-flex min-w-[44px] min-h-[44px] items-center justify-center gap-1.5 rounded-full border border-white/15 bg-[#161923]/90 px-3.5 py-2 text-12 font-medium text-white backdrop-blur-md transition-[transform,background-color] duration-150 hover:bg-[#1E2230] active:scale-95 focus-visible:outline focus-visible:outline-2 focus-visible:outline-nav-active-dot focus-visible:outline-offset-2"
              >
                <X className="h-4 w-4 shrink-0" strokeWidth={2} aria-hidden="true" />
                <span>Tutup</span>
              </button>

              <div className="flex-1 min-h-0 w-full h-full">
                <LazyTowerViewer heightClassName="h-full" />
              </div>
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}
