import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Cpu, ExternalLink, History, LogOut } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAuthStore } from '@/data/authStore';
import { useDeviceStore } from '@/data/deviceStore';
import { evaluateDeviceStatus, useNowMs } from '@/data/freshness';
import { useLiveStore } from '@/data/liveStore';
import { usePreferencesStore } from '@/data/preferencesStore';
import { publishMqttCommand } from '@/data/sources/mqtt';
import type { DataSourceKind } from '@/data/sources/types';
import { Button, Panel, StatusPill } from '@/design';
import { FRESHNESS_THRESHOLDS_MS } from '@/design/tokens';
import { BackfillSettingsCard } from '@/features/backfill/BackfillStatus';
import { WifiNetworkCard } from '@/features/settings/WifiNetworkCard';
import { didDeviceReconnect } from '@/features/settings/wifiProvisioning';

const APP_VERSION = '0.1.0';

const SOURCE_OPTIONS: ReadonlyArray<{ id: DataSourceKind; label: string }> = [
  { id: 'mqtt', label: 'MQTT (langsung)' },
  { id: 'firebase', label: 'Firebase' },
  { id: 'demo', label: 'Demo' },
];

export function SettingsPage() {
  const deviceId = useLiveStore((s) => s.deviceId);
  const deviceIdConfirmed = useLiveStore((s) => s.deviceIdConfirmed);
  const dataSource = useLiveStore((s) => s.dataSource);
  const mqttClientConnected = useLiveStore((s) => s.mqttClientConnected);
  const deviceOnline = useLiveStore((s) => s.deviceOnline);
  const lastUpdate = useLiveStore((s) => s.lastUpdate);
  const envTs = useLiveStore((s) => s.environment.data?.ts ?? null);
  const connectionSlot = useLiveStore((s) => s.connection);
  const systemSlot = useLiveStore((s) => s.system);
  const setDataSource = useLiveStore((s) => s.setDataSource);

  const nowMs = useNowMs();
  const devStatus = evaluateDeviceStatus({
    connectionOnline: deviceOnline,
    lastUpdateIso: lastUpdate,
    fallbackTsIso: envTs,
    nowMs,
  });
  const isDeviceOnline = devStatus.online;
  const activeSsid =
    connectionSlot.data?.wifi_ssid ?? systemSlot.data?.wifi_ssid ?? null;

  const [confirmWifiOpen, setConfirmWifiOpen] = useState(false);
  const [sendingWifiChange, setSendingWifiChange] = useState(false);
  const [wifiChangeRequested, setWifiChangeRequested] = useState(false);
  const [wifiError, setWifiError] = useState<string | null>(null);
  const [reconnectedMessage, setReconnectedMessage] = useState<string | null>(null);
  const prevOnlineRef = useRef<boolean | null>(null);

  useEffect(() => {
    if (didDeviceReconnect(prevOnlineRef.current, isDeviceOnline)) {
      setReconnectedMessage('Alat sudah tersambung ke WiFi.');
      setWifiChangeRequested(false);
      setWifiError(null);
    } else if (!isDeviceOnline) {
      setReconnectedMessage(null);
    }
    prevOnlineRef.current = isDeviceOnline;
  }, [isDeviceOnline]);

  const handleConfirmChangeWifi = async () => {
    setSendingWifiChange(true);
    setWifiError(null);
    try {
      await publishMqttCommand('wifi_change');
      setConfirmWifiOpen(false);
      setWifiChangeRequested(true);
      setReconnectedMessage(null);
    } catch (err) {
      setWifiError(
        err instanceof Error ? err.message : 'Gagal mengirim perintah ganti WiFi.',
      );
    } finally {
      setSendingWifiChange(false);
    }
  };

  const user = useAuthStore((s) => s.user);
  const signOut = useAuthStore((s) => s.signOut);

  const lowQuality3D = usePreferencesStore((s) => s.lowQuality3D);
  const setLowQuality3D = usePreferencesStore((s) => s.setLowQuality3D);

  const [draftId, setDraftId] = useState(deviceIdConfirmed ? deviceId : '');
  const mqttUrl =
    import.meta.env.VITE_MQTT_URL?.trim() || 'wss://w57dcd11.ala.asia-southeast1.emqxsl.com:8084/mqtt';

  const handleSaveDeviceId = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!draftId.trim()) return;
    useDeviceStore.getState().addDevice(draftId);
  };

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-20 font-semibold text-on-surface">Pengaturan</h1>

      {/* Jaringan WiFi (Hotspot Setup & Status MQTT) */}
      <WifiNetworkCard
        activeSsid={activeSsid}
        isOnline={isDeviceOnline}
        mqttReady={dataSource === 'mqtt' && mqttClientConnected}
        confirmOpen={confirmWifiOpen}
        sendingChange={sendingWifiChange}
        changeRequested={wifiChangeRequested}
        reconnectedMessage={reconnectedMessage}
        errorMessage={wifiError}
        onRequestChangeWifi={() => {
          setWifiError(null);
          setConfirmWifiOpen(true);
        }}
        onConfirmChangeWifi={() => {
          void handleConfirmChangeWifi();
        }}
        onCancelChangeWifi={() => {
          setConfirmWifiOpen(false);
        }}
      />

      {/* Sinkronisasi Data Offline (Backfill) */}
      <BackfillSettingsCard />

      {/* Sumber Data Live */}
      <Panel title="Sumber Data Live">
        <div className="flex flex-col gap-3 text-12">
          <p className="text-11 text-on-surface-muted">
            Menentukan sumber data live. Halaman Riwayat selalu membaca histori dari Firestore.
          </p>
          <div className="grid grid-cols-3 gap-2" role="group" aria-label="Pilih sumber data live">
            {SOURCE_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => {
                  setDataSource(opt.id);
                }}
                className={`min-h-[48px] rounded-full px-2 text-12 transition-colors duration-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-nav-active-dot focus-visible:outline-offset-2 ${
                  dataSource === opt.id
                    ? 'bg-nav-active-dot text-surface-nav font-semibold'
                    : 'bg-bg text-on-surface-muted font-medium hover:text-on-surface hover:bg-white/[0.08]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {dataSource === 'mqtt' ? (
            <div className="flex flex-col gap-0.5 rounded-card bg-bg px-3.5 py-2.5 text-11">
              <span className="text-on-surface-muted">Broker WSS (hanya subscribe):</span>
              <span className="text-on-surface break-all">{mqttUrl}</span>
            </div>
          ) : null}

          {user ? (
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
              <div className="flex flex-col">
                <span className="text-on-surface-muted">Akun Firebase</span>
                <span className="text-on-surface">
                  {user ? (user.email ?? user.uid) : 'Belum masuk'}
                </span>
              </div>
              <Button
                variant="secondary"
                size="sm"
                className="min-h-[48px]"
                onClick={() => {
                  void signOut();
                }}
              >
                <LogOut className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                <span>Keluar</span>
              </Button>
            </div>
          ) : null}
        </div>
      </Panel>

      {/* Device ID */}
      <Panel title="Perangkat Target">
        <form onSubmit={handleSaveDeviceId} className="flex flex-wrap items-end gap-2">
          <label className="flex-1 min-w-[180px] flex flex-col gap-1">
            <span className="text-11 text-on-surface-muted">Device ID</span>
            <input
              type="text"
              value={draftId}
              onChange={(e) => {
                setDraftId(e.target.value);
              }}
              className="min-h-[48px] rounded-card bg-bg px-3.5 text-13 text-on-surface focus-visible:outline focus-visible:outline-2 focus-visible:outline-nav-active-dot focus-visible:outline-offset-2"
            />
          </label>
          <Button type="submit" variant="primary" className="min-h-[48px]">
            Terapkan
          </Button>
        </form>
      </Panel>

      {/* Kualitas 3D */}
      <Panel title="Tampilan 3D">
        <div className="flex items-center justify-between gap-3">
          <div className="flex flex-col">
            <span className="text-13 text-on-surface">Kualitas rendah (hemat GPU)</span>
            <span className="text-11 text-on-surface-muted">
              Menonaktifkan bayangan kontak dan membatasi DPR ke 1.
            </span>
          </div>
          <Button
            variant={lowQuality3D ? 'primary' : 'secondary'}
            size="sm"
            className="min-h-[48px]"
            onClick={() => {
              void setLowQuality3D(!lowQuality3D);
            }}
          >
            {lowQuality3D ? 'Aktif' : 'Nonaktif'}
          </Button>
        </div>
      </Panel>

      {/* Ambang Kesegaran (Read-Only) */}
      <Panel title="Ambang Kesegaran Data" rightSlot={<StatusPill status="ok" label="Read-only" />}>
        <div className="grid grid-cols-3 gap-2 text-11">
          <div className="rounded-card bg-bg p-3">
            <div className="text-success font-medium">Fresh</div>
            <div className="text-on-surface font-semibold tabular-nums">
              &lt; {String(FRESHNESS_THRESHOLDS_MS.freshMaxMs / 1000)} dtk
            </div>
          </div>
          <div className="rounded-card bg-bg p-3">
            <div className="text-warning font-medium">Stale</div>
            <div className="text-on-surface font-semibold tabular-nums">
              {String(FRESHNESS_THRESHOLDS_MS.freshMaxMs / 1000)}–
              {String(FRESHNESS_THRESHOLDS_MS.staleMaxMs / 1000)} dtk
            </div>
          </div>
          <div className="rounded-card bg-bg p-3">
            <div className="text-error font-medium">Offline</div>
            <div className="text-on-surface font-semibold tabular-nums">
              &gt; {String(FRESHNESS_THRESHOLDS_MS.staleMaxMs / 1000)} dtk
            </div>
          </div>
        </div>
      </Panel>

      {/* Riwayat & ML */}
      <Panel title="Data & Analitik">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <Link to="/history" className="block">
            <Button variant="secondary" className="w-full min-h-[48px] justify-start">
              <History className="h-4 w-4 text-info" strokeWidth={1.75} aria-hidden="true" />
              <span>Riwayat &amp; Ekspor CSV</span>
            </Button>
          </Link>
          <Link to="/ml" className="block">
            <Button variant="secondary" className="w-full min-h-[48px] justify-start">
              <Cpu className="h-4 w-4 text-info" strokeWidth={1.75} aria-hidden="true" />
              <span>Analitik ML (Penasihat)</span>
            </Button>
          </Link>
        </div>
      </Panel>

      {/* Tentang */}
      <Panel title="Informasi Aplikasi">
        <div className="flex flex-wrap items-center justify-between gap-2 text-12">
          <span className="text-on-surface-muted">Versi {APP_VERSION} · AERIS T2</span>
          <a
            href="https://aeris-id.web.app"
            target="_blank"
            rel="noreferrer"
            className="inline-flex min-h-[48px] items-center gap-1.5 text-link hover:opacity-80"
          >
            <span>aeris-id.web.app</span>
            <ExternalLink className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          </a>
        </div>
      </Panel>
    </div>
  );
}

export default SettingsPage;
