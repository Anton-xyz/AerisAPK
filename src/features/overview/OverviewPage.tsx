import { useEffect, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { ScreenOrientation } from '@capacitor/screen-orientation';
import { Maximize2, Minimize2, TriangleAlert } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useBackOverlayStore } from '@/data/backOverlayStore';
import { evaluateDeviceStatus, evaluateFreshness, useNowMs } from '@/data/freshness';
import { useLiveStore } from '@/data/liveStore';
import {
  Button,
  EmptyState,
  ErrorState,
  Metric,
  Panel,
  PhaseIndicator,
  Skeleton,
  StatusPill,
} from '@/design';
import { LazyTowerViewer } from '@/three/LazyTowerViewer';

export function OverviewPage() {
  const nowMs = useNowMs();
  const internetOnline = useLiveStore((s) => s.internetOnline);
  const firebaseConnected = useLiveStore((s) => s.firebaseConnected);
  const deviceOnline = useLiveStore((s) => s.deviceOnline);
  const demoMode = useLiveStore((s) => s.demoMode);
  const lastUpdate = useLiveStore((s) => s.lastUpdate);
  const listenerError = useLiveStore((s) => s.listenerError);
  const resetTelemetry = useLiveStore((s) => s.resetTelemetry);

  const env = useLiveStore((s) => s.environment);
  const cell01 = useLiveStore((s) => s.cell_01);
  const cell02 = useLiveStore((s) => s.cell_02);
  const pressure = useLiveStore((s) => s.pressure);
  const diagnostics = useLiveStore((s) => s.diagnostics);

  const [fullscreen3D, setFullscreen3D] = useState(false);

  // Back button closes fullscreen 3D + allow landscape while fullscreen 3D is open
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

  // Prefetch 3D chunk when browser is idle after first data arrives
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

  const envFreshness = evaluateFreshness({
    tsIso: env.data?.ts ?? null,
    nowMs,
    deviceOnline: devStatus.online,
    sensorStatus: env.data ? (env.data.co2_valid ? 'valid' : 'invalid') : undefined,
    invalidPayload: env.invalid,
  });

  const dhtFreshness = evaluateFreshness({
    tsIso: env.data?.ts ?? null,
    nowMs,
    deviceOnline: devStatus.online,
    sensorStatus: env.data ? (env.data.dht_valid ? 'valid' : 'invalid') : undefined,
    invalidPayload: env.invalid,
  });

  const c1Freshness = evaluateFreshness({
    tsIso: cell01.data?.ts ?? null,
    nowMs,
    deviceOnline: devStatus.online,
    sensorStatus: cell01.data?.sensor_status,
    invalidPayload: cell01.invalid,
  });

  const c2Freshness = evaluateFreshness({
    tsIso: cell02.data?.ts ?? null,
    nowMs,
    deviceOnline: devStatus.online,
    sensorStatus: cell02.data?.sensor_status,
    invalidPayload: cell02.invalid,
  });

  const pFreshness = evaluateFreshness({
    tsIso: pressure.data?.ts ?? null,
    nowMs,
    deviceOnline: devStatus.online,
    sensorStatus: pressure.data?.sensor_status,
    invalidPayload: pressure.invalid,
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

  return (
    <div className="flex flex-col gap-4">
      {/* Status row */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-line bg-ink-900 px-3 py-2.5">
        <div className="flex items-center gap-2">
          <StatusPill
            status={
              devStatus.freshness === 'fresh'
                ? 'ok'
                : devStatus.freshness === 'stale'
                  ? 'warn'
                  : 'offline'
            }
            label={
              devStatus.freshness === 'fresh'
                ? 'Perangkat Online'
                : devStatus.freshness === 'stale'
                  ? 'Data Stale'
                  : 'Perangkat Offline'
            }
          />
          <span className="font-mono text-11 text-text-mid tabular-nums">
            {devStatus.ageLabel ?? '—'}
          </span>
        </div>

        <Link
          to="/health"
          className="inline-flex min-h-[36px] items-center gap-1.5 font-mono text-11 text-text-mid hover:text-text-hi"
        >
          <span>App: Net {internetOnline ? 'OK' : 'Off'}</span>
          <span aria-hidden="true">·</span>
          <span>FB {demoMode ? 'Demo' : firebaseConnected ? 'OK' : 'Off'}</span>
          <span aria-hidden="true">|</span>
          <span>
            Alat:{' '}
            {devStatus.freshness === 'fresh'
              ? 'Online'
              : `Tidak diketahui${devStatus.ageLabel ? ` (${devStatus.ageLabel})` : ''}`}
          </span>
        </Link>
      </div>

      {listenerError ? (
        <ErrorState
          message={listenerError}
          onRetry={() => {
            resetTelemetry();
          }}
        />
      ) : null}

      {/* Tower 3D Viewer */}
      <Panel
        title="Model Menara AERIS T2"
        rightSlot={
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              setFullscreen3D(true);
            }}
            className="min-h-[36px]"
          >
            <Maximize2 className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
            <span>Layar penuh</span>
          </Button>
        }
      >
        <LazyTowerViewer heightClassName="h-[320px] sm:h-[380px]" />
      </Panel>

      {fullscreen3D ? (
        <div className="fixed inset-0 z-50 bg-ink-950 flex flex-col gap-2 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))] pl-[max(0.75rem,env(safe-area-inset-left))] pr-[max(0.75rem,env(safe-area-inset-right))]">
          <div className="flex items-center justify-between">
            <span className="font-mono text-11 uppercase tracking-[0.08em] text-text-mid">
              AERIS T2 — Layar Penuh
            </span>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                setFullscreen3D(false);
              }}
              className="min-h-[44px]"
            >
              <Minimize2 className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
              <span>Tutup</span>
            </Button>
          </div>
          <div className="flex-1 min-h-0">
            <LazyTowerViewer heightClassName="h-full" />
          </div>
        </div>
      ) : null}

      {/* Metrics */}
      {isLoading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {Array.from({ length: 6 }, (_, i) => (
            <Skeleton key={i} height={92} />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          <Panel>
            <Metric
              label="CO₂ Lingkungan"
              value={env.data?.co2_valid ? env.data.co2_ppm : null}
              unit="ppm"
              decimals={0}
              freshness={envFreshness.state}
              ageLabel={envFreshness.ageLabel}
            />
          </Panel>
          <Panel>
            <Metric
              label="Suhu Lingkungan"
              value={env.data?.dht_valid ? env.data.temperature_c : null}
              unit="°C"
              decimals={1}
              freshness={dhtFreshness.state}
              ageLabel={dhtFreshness.ageLabel}
            />
          </Panel>
          <Panel>
            <Metric
              label="Kelembaban"
              value={env.data?.dht_valid ? env.data.humidity_rh : null}
              unit="%RH"
              decimals={1}
              freshness={dhtFreshness.state}
              ageLabel={dhtFreshness.ageLabel}
            />
          </Panel>
          <Panel>
            <Metric
              label="Suhu Cell_01"
              value={cell01.data?.sensor_status === 'valid' ? cell01.data.temperature_c : null}
              unit="°C"
              decimals={1}
              freshness={c1Freshness.state}
              ageLabel={c1Freshness.ageLabel}
            />
          </Panel>
          <Panel>
            <Metric
              label="Suhu Cell_02"
              value={cell02.data?.sensor_status === 'valid' ? cell02.data.temperature_c : null}
              unit="°C"
              decimals={1}
              freshness={c2Freshness.state}
              ageLabel={c2Freshness.ageLabel}
            />
          </Panel>
          {pressure.data?.sensor_status === 'not_installed' ? (
            <EmptyState
              title="Tekanan Vakum"
              description="Sensor belum dipasang pada prototipe T2."
            />
          ) : (
            <Panel>
              <Metric
                label="Tekanan"
                value={pressure.data?.sensor_status === 'valid' ? pressure.data.pressure_kpa : null}
                unit="kPa"
                decimals={2}
                freshness={pFreshness.state}
                ageLabel={pFreshness.ageLabel}
              />
            </Panel>
          )}
        </div>
      )}

      {/* PhaseIndicator Cell_01 & Cell_02 side-by-side */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <Panel title="Fase Cell_01">
          <PhaseIndicator phase={cell01.data?.phase ?? 'unknown'} />
        </Panel>
        <Panel title="Fase Cell_02">
          <PhaseIndicator phase={cell02.data?.phase ?? 'unknown'} />
        </Panel>
      </div>

      {/* Active warnings */}
      <Panel title="Peringatan Aktif">
        {warnings.length === 0 ? (
          <p className="text-13 text-text-mid">Tidak ada peringatan</p>
        ) : (
          <ul className="flex flex-col gap-1.5">
            {warnings.map((w, idx) => (
              <li key={`${w}-${String(idx)}`} className="flex items-start gap-2 text-13 text-fault">
                <TriangleAlert
                  className="mt-0.5 h-4 w-4 shrink-0"
                  strokeWidth={1.5}
                  aria-hidden="true"
                />
                <span className="font-mono text-11 break-all">{w}</span>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
}
