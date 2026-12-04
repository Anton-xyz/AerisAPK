import { useState } from 'react';
import { Activity, Cpu, Layers } from 'lucide-react';
import {
  Button,
  DemoBanner,
  EmptyState,
  ErrorState,
  LiveChart,
  Metric,
  MiniBars,
  Panel,
  PhaseIndicator,
  RangeBar,
  RingGauge,
  Skeleton,
  Sparkline,
  StatusPill,
  Tabs,
  TrendArea,
  WidgetCard,
  type TabItem,
} from '@/design';
import { WifiNetworkCard } from '@/features/settings/WifiNetworkCard';
import {
  CHART_CELL_TEMP_SERIES,
  CHART_CO2_SERIES,
  CHART_TIMESTAMPS,
  HOURLY_BAR_TIMESTAMPS,
  HOURLY_BAR_VALUES,
  METRIC_FIXTURES,
  PHASE_FIXTURES,
  STATUS_PILL_FIXTURES,
  WIDGET_CARD_FIXTURES,
} from '@/design/__fixtures__/components';

type DemoTab = 'normal' | 'states' | 'charts';

const DEMO_TABS: ReadonlyArray<TabItem<DemoTab>> = [
  {
    id: 'normal',
    label: 'Metrik & Fase',
    icon: <Activity className="h-3.5 w-3.5" strokeWidth={1.5} />,
  },
  { id: 'states', label: 'Keadaan', icon: <Layers className="h-3.5 w-3.5" strokeWidth={1.5} /> },
  { id: 'charts', label: 'Grafik uPlot', icon: <Cpu className="h-3.5 w-3.5" strokeWidth={1.5} /> },
];

const WIFI_PROVISIONING_FIXTURES: ReadonlyArray<{
  id: string;
  title: string;
  activeSsid: string | null;
  isOnline: boolean;
  confirmOpen: boolean;
  changeRequested: boolean;
  reconnectedMessage: string | null;
}> = [
  {
    id: 'online',
    title: 'Online (Tersambung)',
    activeSsid: 'Lab_AERIS',
    isOnline: true,
    confirmOpen: false,
    changeRequested: false,
    reconnectedMessage: null,
  },
  {
    id: 'confirm_change',
    title: 'Dialog Konfirmasi Ganti WiFi',
    activeSsid: 'Lab_AERIS',
    isOnline: true,
    confirmOpen: true,
    changeRequested: false,
    reconnectedMessage: null,
  },
  {
    id: 'offline',
    title: 'Offline (Setup Hotspot)',
    activeSsid: null,
    isOnline: false,
    confirmOpen: false,
    changeRequested: false,
    reconnectedMessage: null,
  },
  {
    id: 'reconnected',
    title: 'Tersambung Kembali',
    activeSsid: 'AERIS_Guest',
    isOnline: true,
    confirmOpen: false,
    changeRequested: false,
    reconnectedMessage: 'Alat sudah tersambung ke WiFi.',
  },
];

export default function DevUiPage() {
  const [activeTab, setActiveTab] = useState<DemoTab>('normal');
  const [retryCount, setRetryCount] = useState(0);

  return (
    <div className="min-h-screen bg-ink-950 text-text-hi flex flex-col">
      <DemoBanner />

      <header className="border-b border-line bg-ink-900 px-4 py-3">
        <div className="mx-auto max-w-5xl flex flex-col gap-1">
          <span className="font-mono text-11 uppercase tracking-[0.08em] text-violet-300">
            DEV / DESIGN SYSTEM
          </span>
          <h1 className="text-20 font-medium text-text-hi">AERIS T2 — Komponen UI</h1>
        </div>
      </header>

      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-5 flex flex-col gap-6">
        <Tabs items={DEMO_TABS} value={activeTab} onChange={setActiveTab} />

        {/* Metrik & StatusPill */}
        <Panel
          title="Metric — Fresh / Stale / Offline / Not Installed / Kosong"
          rightSlot={<StatusPill status="ok" label="Fixture statis" />}
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {METRIC_FIXTURES.map((m) => (
              <div key={m.id} className="rounded-sm border border-line bg-ink-950 p-3">
                <Metric
                  label={m.label}
                  value={m.value}
                  unit={m.unit}
                  decimals={m.decimals}
                  freshness={m.freshness}
                  ageLabel={m.ageLabel}
                />
              </div>
            ))}
          </div>
        </Panel>

        {/* StatusPill */}
        <Panel title="StatusPill — Ikon + Teks">
          <div className="flex flex-wrap gap-2">
            {STATUS_PILL_FIXTURES.map((item) => (
              <StatusPill key={item.status} status={item.status} label={item.label} />
            ))}
          </div>
        </Panel>

        {/* PhaseIndicator */}
        <Panel title="PhaseIndicator — Urutan Fase & Keadaan Khusus">
          <div className="flex flex-col gap-3">
            {PHASE_FIXTURES.map((item) => (
              <div key={item.title} className="flex flex-col gap-1">
                <span className="text-11 text-text-mid">{item.title}</span>
                <PhaseIndicator phase={item.phase} />
              </div>
            ))}
          </div>
        </Panel>

        {/* Button, Skeleton, EmptyState, ErrorState */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Panel title="Button & Skeleton">
            <div className="flex flex-col gap-4">
              <div className="flex flex-wrap gap-2">
                <Button variant="primary">Tombol Primer</Button>
                <Button variant="secondary">Tombol Sekunder</Button>
                <Button variant="secondary" size="sm" disabled>
                  Nonaktif
                </Button>
              </div>
              <div className="flex flex-col gap-2">
                <span className="text-11 uppercase tracking-[0.08em] text-text-mid">
                  Skeleton (ukuran tetap)
                </span>
                <Skeleton height={20} className="max-w-[180px]" />
                <Skeleton height={44} />
              </div>
            </div>
          </Panel>

          <Panel title="EmptyState & ErrorState">
            <div className="flex flex-col gap-3">
              <EmptyState
                title="Sensor belum dipasang"
                description="Sensor tekanan vakum (pressure) berstatus not_installed pada prototipe T2 saat ini."
              />
              <ErrorState
                message={`Koneksi RTDB terputus atau izin ditolak. (Percobaan ulang: ${String(retryCount)})`}
                onRetry={() => {
                  setRetryCount((c) => c + 1);
                }}
              />
            </div>
          </Panel>
        </div>

        {/* Sparkline & LiveChart */}
        <Panel title="Sparkline & LiveChart (uPlot)">
          <div className="flex flex-col gap-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="rounded-sm border border-line bg-ink-950 p-3 flex flex-col gap-2">
                <span className="text-11 uppercase tracking-[0.08em] text-text-mid">
                  Sparkline Normal (CO₂)
                </span>
                <Sparkline timestamps={CHART_TIMESTAMPS} values={CHART_CO2_SERIES} />
              </div>
              <div className="rounded-sm border border-line bg-ink-950 p-3 flex flex-col gap-2">
                <span className="text-11 uppercase tracking-[0.08em] text-text-mid">
                  Sparkline Kosong
                </span>
                <Sparkline timestamps={[]} values={[]} />
              </div>
            </div>

            <LiveChart
              timestamps={CHART_TIMESTAMPS}
              series={[
                { label: 'CO₂ Udara', unit: 'ppm', values: CHART_CO2_SERIES },
                { label: 'Suhu Cell 01', unit: '°C', values: CHART_CELL_TEMP_SERIES },
              ]}
            />
          </div>
        </Panel>

        {/* WidgetCard — Semua State */}
        <Panel title="WidgetCard — Fresh / Valid / Stale / Offline / Invalid / Not Installed / Kosong">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            {WIDGET_CARD_FIXTURES.map((w) => (
              <WidgetCard
                key={w.id}
                label={w.label}
                value={w.value}
                unit={w.unit}
                decimals={w.decimals}
                status={w.status}
                statusLabel={w.statusLabel}
                ageLabel={w.ageLabel}
                subtitle={w.subtitle}
              />
            ))}
          </div>
        </Panel>

        {/* RingGauge & RangeBar */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Panel title="RingGauge — Progres Fase & Kosong">
            <div className="flex flex-wrap items-center justify-around gap-4">
              <RingGauge value={40} centerText="40%" sublabel="Capture" label="Normal" size={116} />
              <RingGauge
                value={80}
                centerText="80%"
                sublabel="Regen"
                label="Peringatan"
                status="warn"
                size={116}
              />
              <RingGauge
                value={null}
                centerText="—"
                sublabel="Offline"
                label="Kosong"
                status="offline"
                size={116}
              />
            </div>
          </Panel>

          <Panel title="RangeBar — Rentang Aman Termal">
            <div className="flex flex-col gap-4">
              <RangeBar label="Normal (34.6 °C)" value={34.6} min={15} max={90} warnAbove={75} faultAbove={85} unit="°C" />
              <RangeBar label="Tinggi (79.5 °C)" value={79.5} min={15} max={90} warnAbove={75} faultAbove={85} unit="°C" />
              <RangeBar label="Kosong / Invalid" value={null} min={15} max={90} unit="°C" />
            </div>
          </Panel>
        </div>

        {/* TrendArea & MiniBars */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Panel title="TrendArea — Tren & Kosong">
            <div className="flex flex-col gap-3">
              <TrendArea
                timestamps={CHART_TIMESTAMPS}
                values={CHART_CO2_SERIES}
                label="CO₂"
                unit="ppm"
                height={140}
              />
              <TrendArea timestamps={[]} values={[]} label="CO₂" height={90} />
            </div>
          </Panel>

          <Panel title="MiniBars — Ringkasan per Jam & Kosong">
            <div className="flex flex-col gap-3">
              <MiniBars
                timestamps={HOURLY_BAR_TIMESTAMPS}
                values={HOURLY_BAR_VALUES}
                label="Rata-rata CO₂"
                unit="ppm"
                height={140}
              />
              <MiniBars timestamps={[]} values={[]} label="Kosong" height={90} />
            </div>
          </Panel>
        </div>

        {/* Jaringan WiFi (Hotspot Setup) — Fixture State */}
        <Panel title="Jaringan WiFi (Hotspot Setup) — Fixture State">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {WIFI_PROVISIONING_FIXTURES.map((fx) => (
              <div key={fx.id} data-wifi-fixture={fx.id} className="flex flex-col gap-2">
                <span className="text-11 uppercase tracking-[0.08em] text-nav-active-label">
                  {fx.title}
                </span>
                <WifiNetworkCard
                  activeSsid={fx.activeSsid}
                  isOnline={fx.isOnline}
                  mqttReady
                  confirmOpen={fx.confirmOpen}
                  sendingChange={false}
                  changeRequested={fx.changeRequested}
                  reconnectedMessage={fx.reconnectedMessage}
                  errorMessage={null}
                  onRequestChangeWifi={() => undefined}
                  onConfirmChangeWifi={() => undefined}
                  onCancelChangeWifi={() => undefined}
                />
              </div>
            ))}
          </div>
        </Panel>
      </main>
    </div>
  );
}
