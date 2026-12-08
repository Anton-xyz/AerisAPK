import { Cpu, Database, History } from 'lucide-react';
import { Link } from 'react-router-dom';
import { evaluateDeviceStatus, useNowMs } from '@/data/freshness';
import { useLiveStore } from '@/data/liveStore';
import type { SensorStatus } from '@/data/schema';
import { Button, Panel, StatusPill, WidgetCard, type StatusKind } from '@/design';
import { AddDevicePrompt } from '@/features/devices/AddDevicePrompt';

function formatUptime(seconds: number | undefined): string {
  if (seconds === undefined || !Number.isFinite(seconds)) return '—';
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);
  return `${String(h)}j ${String(m)}m ${String(s)}d`;
}

function rssiCategory(rssi: number | undefined): { label: string; status: StatusKind } {
  if (rssi === undefined || !Number.isFinite(rssi)) {
    return { label: '—', status: 'offline' };
  }
  if (rssi >= -60) return { label: `${String(rssi)} dBm (Kuat)`, status: 'ok' };
  if (rssi >= -75) return { label: `${String(rssi)} dBm (Sedang)`, status: 'warn' };
  return { label: `${String(rssi)} dBm (Lemah)`, status: 'fault' };
}

function sensorStatusToKind(st: SensorStatus | undefined, invalid: boolean): StatusKind {
  if (invalid || st === 'invalid') return 'fault';
  if (st === 'valid') return 'ok';
  if (st === 'not_installed') return 'not_installed';
  return 'offline';
}

function formatTs(tsIso: string | null): string {
  if (!tsIso) return '—';
  const d = new Date(tsIso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleTimeString('id-ID', { hour12: false });
}

export function HealthPage() {
  const nowMs = useNowMs();
  const deviceIdConfirmed = useLiveStore((s) => s.deviceIdConfirmed);
  const dataSource = useLiveStore((s) => s.dataSource);
  const internetOnline = useLiveStore((s) => s.internetOnline);
  const firebaseConnected = useLiveStore((s) => s.firebaseConnected);
  const mqttClientConnected = useLiveStore((s) => s.mqttClientConnected);
  const deviceOnline = useLiveStore((s) => s.deviceOnline);
  const demoMode = useLiveStore((s) => s.demoMode);
  const lastUpdate = useLiveStore((s) => s.lastUpdate);

  const conn = useLiveStore((s) => s.connection);
  const env = useLiveStore((s) => s.environment);
  const cell01 = useLiveStore((s) => s.cell_01);
  const cell02 = useLiveStore((s) => s.cell_02);
  const pressure = useLiveStore((s) => s.pressure);
  const system = useLiveStore((s) => s.system);
  const diagnostics = useLiveStore((s) => s.diagnostics);
  const lastValidTs = useLiveStore((s) => s.lastValidTs);

  const devStatus = evaluateDeviceStatus({
    connectionOnline: deviceOnline,
    lastUpdateIso: lastUpdate,
    fallbackTsIso: env.data?.ts ?? null,
    nowMs,
  });

  const deviceIsFresh = devStatus.freshness === 'fresh';
  const unknownDeviceText = devStatus.ageLabel
    ? `Tidak diketahui (data terakhir ${devStatus.ageLabel})`
    : 'Tidak diketahui';

  const rssi = rssiCategory(conn.data?.wifi_rssi_dbm);

  const sensorRows: ReadonlyArray<{
    name: string;
    status: SensorStatus | undefined;
    invalid: boolean;
    lastValid: string | null;
  }> = [
    {
      name: 'CO₂ (NDIR)',
      status: env.data ? (env.data.co2_valid ? 'valid' : 'invalid') : undefined,
      invalid: env.invalid,
      lastValid: lastValidTs.co2,
    },
    {
      name: 'DHT (Suhu & RH)',
      status: env.data ? (env.data.dht_valid ? 'valid' : 'invalid') : undefined,
      invalid: env.invalid,
      lastValid: lastValidTs.dht,
    },
    {
      name: 'Suhu Cell_01',
      status: cell01.data?.sensor_status,
      invalid: cell01.invalid,
      lastValid: lastValidTs.cell_01,
    },
    {
      name: 'Suhu Cell_02',
      status: cell02.data?.sensor_status,
      invalid: cell02.invalid,
      lastValid: lastValidTs.cell_02,
    },
    {
      name: 'Tekanan Vakum',
      status: pressure.data?.sensor_status,
      invalid: pressure.invalid,
      lastValid: lastValidTs.pressure,
    },
  ];

  if (!deviceIdConfirmed) {
    return <AddDevicePrompt pageTitle="Kesehatan Sistem" />;
  }

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-20 font-semibold text-on-surface">Kesehatan Sistem</h1>

      {/* Hero: Ringkasan status kesehatan */}
      <WidgetCard
        label="Status Kesehatan"
        value={
          devStatus.freshness === 'fresh'
            ? diagnostics.data && diagnostics.data.errors.length > 0
              ? `${String(diagnostics.data.errors.length)} Error`
              : 'Sehat'
            : devStatus.freshness === 'stale'
              ? 'Stale'
              : 'Offline'
        }
        size="hero"
        status={
          devStatus.freshness === 'offline'
            ? 'offline'
            : diagnostics.data && diagnostics.data.errors.length > 0
              ? 'fault'
              : devStatus.freshness
        }
        ageLabel={devStatus.ageLabel}
        subtitle={`App: Net ${internetOnline ? 'OK' : 'Off'} · ${
          dataSource === 'mqtt'
            ? `MQTT ${mqttClientConnected ? 'OK' : 'Off'}`
            : dataSource === 'firebase'
              ? `FB ${firebaseConnected ? 'OK' : 'Off'}`
              : 'Demo'
        }`}
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 lg:gap-4 items-start">
        <div className="lg:col-span-6 flex flex-col gap-3.5 min-w-0">
          {/* Diukur oleh aplikasi */}
      <Panel title="Diukur oleh Aplikasi">
        <div className="grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 sm:divide-x divide-outline-nav">
          <div className="flex items-center justify-between pb-2.5 sm:pb-0 sm:pr-4">
            <span className="text-12 text-on-surface">Internet HP</span>
            <StatusPill
              status={internetOnline ? 'ok' : 'offline'}
              label={internetOnline ? 'Terhubung' : 'Putus'}
            />
          </div>
          {dataSource === 'mqtt' ? (
            <div className="flex items-center justify-between pt-2.5 sm:pt-0 sm:pl-4">
              <span className="text-12 text-on-surface">Broker MQTT (WSS)</span>
              <StatusPill
                status={mqttClientConnected ? 'ok' : 'offline'}
                label={mqttClientConnected ? 'Terhubung' : 'Putus'}
              />
            </div>
          ) : (
            <div className="flex items-center justify-between pt-2.5 sm:pt-0 sm:pl-4">
              <span className="text-12 text-on-surface">Firebase RTDB</span>
              <StatusPill
                status={demoMode ? 'warn' : firebaseConnected ? 'ok' : 'offline'}
                label={demoMode ? 'Mode Demo' : firebaseConnected ? 'Terhubung' : 'Putus'}
              />
            </div>
          )}
        </div>
      </Panel>

      {/* Dilaporkan perangkat */}
      <Panel
        title="Dilaporkan Perangkat (ESP32-S3)"
        rightSlot={
          !deviceIsFresh ? (
            <StatusPill
              status={devStatus.freshness === 'stale' ? 'warn' : 'offline'}
              label={devStatus.freshness === 'stale' ? 'Stale' : 'Offline'}
            />
          ) : null
        }
      >
        {!deviceIsFresh ? (
          <div className="flex flex-col gap-2 text-13">
            <p className="text-text-mid">{unknownDeviceText}</p>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-line text-11 font-mono text-text-lo">
              <div>ESP32: Tidak diketahui</div>
              <div>MQTT: Tidak diketahui</div>
              <div>RSSI: Tidak diketahui</div>
              <div>Uptime: Tidak diketahui</div>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-2 xl:grid-cols-5 gap-3 text-13">
            <div className="flex flex-col gap-1">
              <span className="text-11 uppercase tracking-[0.08em] text-text-mid">ESP32</span>
              <div>
                <StatusPill status="ok" label="Online" />
              </div>
            </div>

            <div className="flex flex-col gap-1">
              <span className="text-11 uppercase tracking-[0.08em] text-text-mid">MQTT</span>
              <div>
                <StatusPill
                  status={conn.data?.mqtt_connected ? 'ok' : 'offline'}
                  label={conn.data?.mqtt_connected ? 'Terhubung' : 'Putus'}
                />
              </div>
            </div>

            <div className="flex flex-col gap-1">
              <span className="text-11 uppercase tracking-[0.08em] text-text-mid">Wi-Fi RSSI</span>
              <div>
                <StatusPill status={rssi.status} label={rssi.label} />
              </div>
            </div>

            <div className="flex flex-col gap-1">
              <span className="text-11 uppercase tracking-[0.08em] text-text-mid">Uptime</span>
              <span className="font-mono text-text-hi tabular-nums">
                {formatUptime(conn.data?.uptime_s)}
              </span>
            </div>

            <div className="flex flex-col gap-1">
              <span className="text-11 uppercase tracking-[0.08em] text-text-mid">Firmware</span>
              <span className="font-mono text-text-hi">{conn.data?.fw_version ?? '—'}</span>
            </div>
          </div>
        )}
      </Panel>

      {/* Status Blower */}
      <Panel title="Status Blower">
        <div className="grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 sm:divide-x divide-outline-nav text-12">
          <div className="flex items-center justify-between pb-2.5 sm:pb-0 sm:pr-4">
            <span className="text-on-surface-muted">Diperintah (Commanded)</span>
            <span className="font-semibold uppercase text-on-surface">
              {system.data?.blower_commanded ?? '—'}
            </span>
          </div>
          <div className="flex items-center justify-between pt-2.5 sm:pt-0 sm:pl-4">
            <span className="text-on-surface-muted">Terukur (Measured)</span>
            <StatusPill
              status={
                system.data?.blower_measured === 'on'
                  ? 'ok'
                  : system.data?.blower_measured === 'off'
                    ? 'offline'
                    : 'warn'
              }
              label={
                system.data?.blower_measured === 'unknown'
                  ? 'Tidak diketahui'
                  : (system.data?.blower_measured ?? '—')
              }
            />
          </div>
        </div>
      </Panel>

        </div>

        <div className="lg:col-span-6 flex flex-col gap-3.5 min-w-0">
          {/* Per-sensor status */}
      <Panel title="Status Tiap Sensor">
        <div className="divide-y divide-outline-nav">
          {sensorRows.map((row) => (
            <div
              key={row.name}
              className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-12"
            >
              <div className="flex flex-col">
                <span className="text-on-surface">{row.name}</span>
                <span className="text-11 text-on-surface-muted tabular-nums">
                  Valid terakhir: {formatTs(row.lastValid)}
                </span>
              </div>
              <StatusPill
                status={sensorStatusToKind(row.status, row.invalid)}
                label={row.invalid ? 'Payload invalid' : (row.status ?? 'offline')}
              />
            </div>
          ))}
        </div>
      </Panel>

      {/* Latest Errors */}
      <Panel
        title="Log Error Perangkat"
        rightSlot={
          <span className="text-11 text-on-surface-muted tabular-nums">
            {formatTs(diagnostics.data?.last_error_ts ?? null)}
          </span>
        }
      >
        {!diagnostics.data || diagnostics.data.errors.length === 0 ? (
          <p className="text-12 text-on-surface-muted">Tidak ada error tercatat.</p>
        ) : (
          <ul className="flex flex-col gap-1.5">
            {diagnostics.data.errors.map((err, i) => (
              <li key={`${err}-${String(i)}`} className="text-11 text-error break-all">
                {err}
              </li>
            ))}
          </ul>
        )}
      </Panel>

      {/* Quick access to History & ML without adding a 5th bottom tab */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Link to="/history" className="block">
          <Button variant="secondary" className="w-full min-h-[48px] justify-start">
            <History className="h-4 w-4 text-info" strokeWidth={1.75} aria-hidden="true" />
            <span>Buka Riwayat &amp; Ekspor CSV</span>
          </Button>
        </Link>
        <Link to="/ml" className="block">
          <Button variant="secondary" className="w-full min-h-[48px] justify-start">
            <Cpu className="h-4 w-4 text-info" strokeWidth={1.75} aria-hidden="true" />
            <span>Buka Analitik ML (Penasihat)</span>
          </Button>
        </Link>
      </div>
        <div className="flex items-center gap-1.5 text-11 text-on-surface-muted">
          <Database className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
          <span>Histori Firestore dimuat hanya saat halaman Riwayat dibuka.</span>
        </div>
        </div>
      </div>
    </div>
  );
}

export default HealthPage;
