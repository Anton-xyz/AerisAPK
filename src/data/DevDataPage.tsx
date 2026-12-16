import { FlaskConical, LogOut } from 'lucide-react';
import { useAuthStore } from '@/data/authStore';
import { evaluateDeviceStatus, evaluateFreshness, useNowMs } from '@/data/freshness';
import { useLiveStore, type NodeKey } from '@/data/liveStore';
import { scaleCo2Series } from '@/data/co2Display';
import { Button, DemoBanner, Panel, Sparkline, StatusPill } from '@/design';

const NODE_LIST: ReadonlyArray<NodeKey> = [
  'connection',
  'environment',
  'cell_01',
  'cell_02',
  'pressure',
  'system',
  'diagnostics',
  'ml',
];

export default function DevDataPage() {
  const nowMs = useNowMs();
  const deviceId = useLiveStore((s) => s.deviceId);
  const demoMode = useLiveStore((s) => s.demoMode);
  const internetOnline = useLiveStore((s) => s.internetOnline);
  const firebaseConnected = useLiveStore((s) => s.firebaseConnected);
  const deviceOnline = useLiveStore((s) => s.deviceOnline);
  const lastUpdate = useLiveStore((s) => s.lastUpdate);
  const lastUpdateError = useLiveStore((s) => s.lastUpdateError);
  const listenerError = useLiveStore((s) => s.listenerError);
  const series = useLiveStore((s) => s.series);
  const setDemoMode = useLiveStore((s) => s.setDemoMode);

  const connection = useLiveStore((s) => s.connection);
  const environment = useLiveStore((s) => s.environment);
  const cell01 = useLiveStore((s) => s.cell_01);
  const cell02 = useLiveStore((s) => s.cell_02);
  const pressure = useLiveStore((s) => s.pressure);
  const system = useLiveStore((s) => s.system);
  const diagnostics = useLiveStore((s) => s.diagnostics);
  const ml = useLiveStore((s) => s.ml);

  const user = useAuthStore((s) => s.user);
  const configured = useAuthStore((s) => s.configured);
  const signOut = useAuthStore((s) => s.signOut);

  const slots = {
    connection,
    environment,
    cell_01: cell01,
    cell_02: cell02,
    pressure,
    system,
    diagnostics,
    ml,
  };

  const devStatus = evaluateDeviceStatus({
    connectionOnline: deviceOnline,
    lastUpdateIso: lastUpdate,
    fallbackTsIso: environment.data?.ts ?? null,
    nowMs,
  });

  const envFreshness = evaluateFreshness({
    tsIso: environment.data?.ts ?? lastUpdate,
    nowMs,
    deviceOnline: devStatus.online,
    invalidPayload: environment.invalid,
  });

  return (
    <div className="min-h-screen bg-ink-950 text-text-hi flex flex-col">
      {demoMode ? <DemoBanner /> : null}

      <header className="border-b border-line bg-ink-900 px-4 py-3">
        <div className="mx-auto max-w-6xl flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-col gap-0.5">
            <span className="font-mono text-11 uppercase tracking-[0.08em] text-violet-300">
              DEV / DATA INSPECTOR
            </span>
            <h1 className="text-20 font-medium">
              liveStore · <span className="font-mono text-15 text-text-mid">{deviceId}</span>
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant={demoMode ? 'primary' : 'secondary'}
              size="sm"
              onClick={() => {
                setDemoMode(!demoMode);
              }}
            >
              <FlaskConical className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
              <span>{demoMode ? 'Matikan Mode Demo' : 'Aktifkan Mode Demo'}</span>
            </Button>
            {user ? (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  void signOut();
                }}
              >
                <LogOut className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
                <span>Keluar ({user.email ?? user.uid})</span>
              </Button>
            ) : null}
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-5 flex flex-col gap-4">
        {/* 3-Layer Connection & Freshness */}
        <Panel title="Status Koneksi 3 Lapis & Kesegaran">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="rounded-sm border border-line bg-ink-950 p-3 flex flex-col gap-1.5">
              <span className="text-11 uppercase tracking-[0.08em] text-text-mid">
                (a) HP ↔ Internet
              </span>
              <div>
                <StatusPill
                  status={internetOnline ? 'ok' : 'offline'}
                  label={internetOnline ? 'Terhubung' : 'Putus'}
                />
              </div>
            </div>

            <div className="rounded-sm border border-line bg-ink-950 p-3 flex flex-col gap-1.5">
              <span className="text-11 uppercase tracking-[0.08em] text-text-mid">
                (b) App ↔ Firebase
              </span>
              <div>
                <StatusPill
                  status={
                    demoMode
                      ? 'warn'
                      : !configured
                        ? 'not_installed'
                        : firebaseConnected
                          ? 'ok'
                          : 'offline'
                  }
                  label={
                    demoMode
                      ? 'Mode Demo'
                      : !configured
                        ? 'Belum dikonfigurasi'
                        : firebaseConnected
                          ? 'Connected'
                          : 'Disconnected'
                  }
                />
              </div>
            </div>

            <div className="rounded-sm border border-line bg-ink-950 p-3 flex flex-col gap-1.5">
              <span className="text-11 uppercase tracking-[0.08em] text-text-mid">
                (c) ESP32 Perangkat
              </span>
              <div className="flex items-center gap-2">
                <StatusPill
                  status={
                    devStatus.freshness === 'fresh'
                      ? 'ok'
                      : devStatus.freshness === 'stale'
                        ? 'warn'
                        : deviceOnline === false
                          ? 'fault'
                          : 'offline'
                  }
                  label={
                    devStatus.freshness === 'fresh'
                      ? 'Online'
                      : devStatus.freshness === 'stale'
                        ? 'Stale'
                        : deviceOnline === false
                          ? 'Offline'
                          : 'Offline / Timeout'
                  }
                />
                {devStatus.ageLabel ? (
                  <span className="font-mono text-11 text-text-lo tabular-nums">
                    {devStatus.ageLabel}
                  </span>
                ) : null}
              </div>
            </div>

            <div className="rounded-sm border border-line bg-ink-950 p-3 flex flex-col gap-1.5">
              <span className="text-11 uppercase tracking-[0.08em] text-text-mid">
                Umur Data Environment
              </span>
              <div className="flex items-center gap-2">
                <StatusPill
                  status={
                    envFreshness.state === 'fresh'
                      ? 'ok'
                      : envFreshness.state === 'stale'
                        ? 'warn'
                        : 'offline'
                  }
                  label={envFreshness.state.toUpperCase()}
                />
                <span className="font-mono text-11 text-text-mid tabular-nums">
                  {envFreshness.ageLabel ?? '—'}
                </span>
              </div>
            </div>
          </div>

          {listenerError || lastUpdateError ? (
            <p className="mt-3 font-mono text-11 text-fault">
              Error: {listenerError ?? lastUpdateError}
            </p>
          ) : null}
        </Panel>

        {/* Ring Buffers */}
        <Panel title="Ring Buffer (Maks 600 Titik / Seri)">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {(
              [
                ['CO₂ (ppm)', { ...series.co2, values: scaleCo2Series(series.co2.values) }],
                ['Suhu Lingk. (°C)', series.envTemp],
                ['Kelembaban (%RH)', series.humidity],
                ['Suhu Cell 01 (°C)', series.cell01Temp],
                ['Suhu Cell 02 (°C)', series.cell02Temp],
                ['Tekanan (kPa)', series.pressure],
                ['Anomaly Score', series.anomalyScore],
              ] as const
            ).map(([label, buf]) => {
              const latest = buf.values[buf.values.length - 1];
              return (
                <div
                  key={label}
                  className="rounded-sm border border-line bg-ink-950 p-3 flex flex-col gap-2"
                >
                  <div className="flex items-center justify-between text-11">
                    <span className="text-text-mid">{label}</span>
                    <span className="font-mono text-text-lo tabular-nums">
                      {String(buf.values.length)}/600 · akhir:{' '}
                      {latest !== undefined && latest !== null ? String(latest) : '—'}
                    </span>
                  </div>
                  <Sparkline timestamps={buf.timestamps} values={buf.values} height={36} />
                </div>
              );
            })}
          </div>
        </Panel>

        {/* Raw Store Nodes */}
        <Panel title="Isi liveStore Mentah per Node">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {NODE_LIST.map((key) => {
              const slot = slots[key];
              return (
                <div
                  key={key}
                  className="rounded-sm border border-line bg-ink-950 p-3 flex flex-col gap-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-13 text-violet-300">{key}</span>
                    <StatusPill
                      status={slot.invalid ? 'fault' : slot.data ? 'ok' : 'offline'}
                      label={slot.invalid ? 'Invalid payload' : slot.data ? 'Valid' : 'Kosong'}
                    />
                  </div>
                  {slot.error ? <p className="font-mono text-11 text-fault">{slot.error}</p> : null}
                  <pre className="overflow-x-auto font-mono text-11 text-text-mid leading-relaxed">
                    {JSON.stringify(slot.data, null, 2)}
                  </pre>
                </div>
              );
            })}
          </div>
        </Panel>
      </main>
    </div>
  );
}
