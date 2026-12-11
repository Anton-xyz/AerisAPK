import { History, Link2 } from 'lucide-react';
import { Link } from 'react-router-dom';
import { evaluateDeviceStatus, useNowMs } from '@/data/freshness';
import { useLiveStore } from '@/data/liveStore';
import { formatDiagnosticError, isCellInstalled, type SensorStatus } from '@/data/schema';
import { Button, Panel, ScrollReveal, StaggerItem, StatusPill, WidgetCard, type StatusKind } from '@/design';
import { AddDevicePrompt } from '@/features/devices/AddDevicePrompt';

function sensorStatusLabel(st: SensorStatus | undefined, invalid: boolean): string {
  if (invalid) return 'Data bermasalah';
  switch (st) {
    case 'valid':
      return 'Normal';
    case 'invalid':
      return 'Bermasalah';
    case 'disconnected':
      return 'Terputus';
    case 'not_installed':
      return 'Belum dipasang';
    default:
      return 'Offline';
  }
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

  const env = useLiveStore((s) => s.environment);
  const cell01 = useLiveStore((s) => s.cell_01);
  const cell02 = useLiveStore((s) => s.cell_02);
  const pressure = useLiveStore((s) => s.pressure);
  const diagnostics = useLiveStore((s) => s.diagnostics);

  const devStatus = evaluateDeviceStatus({
    connectionOnline: deviceOnline,
    lastUpdateIso: lastUpdate,
    fallbackTsIso: env.data?.ts ?? null,
    nowMs,
  });

  const cell01Installed = isCellInstalled(cell01.data);
  const cell02Installed = isCellInstalled(cell02.data);

  const unitSensors = [
    ...(cell01Installed || !cell01.data
      ? [{ index: 1, status: cell01.data?.sensor_status, invalid: cell01.invalid }]
      : []),
    ...(cell02Installed || !cell02.data
      ? [{ index: 2, status: cell02.data?.sensor_status, invalid: cell02.invalid }]
      : []),
  ];

  const sensorRows: ReadonlyArray<{
    name: string;
    status: SensorStatus | undefined;
    invalid: boolean;
  }> = [
    {
      name: 'Sensor CO₂',
      status: env.data ? (env.data.co2_valid ? 'valid' : 'invalid') : undefined,
      invalid: env.invalid,
    },
    {
      name: 'Sensor Suhu & Kelembapan',
      status: env.data ? (env.data.dht_valid ? 'valid' : 'invalid') : undefined,
      invalid: env.invalid,
    },
    ...unitSensors.map((unit) => ({
      name: `Sensor Suhu Unit ${String(unit.index)} (C${String(unit.index)})`,
      status: unit.status,
      invalid: unit.invalid,
    })),
    {
      name: 'Sensor Tekanan',
      status: pressure.data?.sensor_status,
      invalid: pressure.invalid,
    },
  ];

  if (!deviceIdConfirmed) {
    return <AddDevicePrompt pageTitle="Kondisi Alat" />;
  }

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-20 font-semibold text-on-surface">Kondisi Alat</h1>

      {/* Hero: Ringkasan kondisi alat */}
      <StaggerItem index={0}>
        <WidgetCard
          label="Kondisi Umum"
          value={
            devStatus.freshness === 'fresh'
              ? diagnostics.data && diagnostics.data.errors.length > 0
                ? `${String(diagnostics.data.errors.length)} Gangguan`
                : 'Normal'
              : devStatus.freshness === 'stale'
                ? 'Data Lama'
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
          subtitle={`Aplikasi: Internet ${internetOnline ? 'Terhubung' : 'Putus'} · Server ${
            dataSource === 'mqtt'
              ? mqttClientConnected
                ? 'Terhubung'
                : 'Putus'
              : dataSource === 'firebase'
                ? firebaseConnected
                  ? 'Terhubung'
                  : 'Putus'
                : demoMode
                  ? 'Demo'
                  : 'Putus'
          }`}
        />
      </StaggerItem>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 lg:gap-4 items-start">
        <div className="lg:col-span-7 flex flex-col gap-3.5 min-w-0">
          {/* Status Tiap Sensor */}
          <Panel title="Status Tiap Sensor">
            <div className="divide-y divide-outline-nav">
              {sensorRows.map((row) => (
                <div
                  key={row.name}
                  className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-12"
                >
                  <span className="text-on-surface">{row.name}</span>
                  <StatusPill
                    status={sensorStatusToKind(row.status, row.invalid)}
                    label={sensorStatusLabel(row.status, row.invalid)}
                  />
                </div>
              ))}
            </div>
          </Panel>
        </div>

        <div className="lg:col-span-5 flex flex-col gap-3.5 min-w-0">
          <ScrollReveal>
            <div className="flex flex-col gap-3.5">
              {/* Catatan Gangguan */}
              <Panel
                title="Catatan Gangguan"
                rightSlot={
                  <span className="text-11 text-on-surface-muted tabular-nums">
                    {formatTs(diagnostics.data?.last_error_ts ?? null)}
                  </span>
                }
              >
                {!diagnostics.data || diagnostics.data.errors.length === 0 ? (
                  <p className="text-12 text-on-surface-muted">Tidak ada gangguan tercatat.</p>
                ) : (
                  <ul className="flex flex-col gap-1.5">
                    {diagnostics.data.errors.map((err, i) => (
                      <li key={`${err}-${String(i)}`} className="text-11 text-error break-all">
                        {formatDiagnosticError(err)}
                      </li>
                    ))}
                  </ul>
                )}
              </Panel>

              {/* Quick access to History & Carbon Proof */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2 gap-3">
                <Link to="/history" className="block">
                  <Button variant="secondary" className="w-full min-h-[48px] justify-start">
                    <History className="h-4 w-4 text-info" strokeWidth={1.75} aria-hidden="true" />
                    <span>Riwayat &amp; Unduh Data</span>
                  </Button>
                </Link>
                <Link to="/blockchain" className="block">
                  <Button variant="secondary" className="w-full min-h-[48px] justify-start">
                    <Link2 className="h-4 w-4 text-info" strokeWidth={1.75} aria-hidden="true" />
                    <span>Carbon Blockchain</span>
                  </Button>
                </Link>
              </div>
            </div>
          </ScrollReveal>
        </div>
      </div>
    </div>
  );
}

export default HealthPage;
