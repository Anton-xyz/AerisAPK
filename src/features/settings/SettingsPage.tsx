import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ExternalLink, History, Link2, LogIn, LogOut, User as UserIcon } from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import { useAuthStore } from '@/data/authStore';
import { formatDeviceIdValidationError, validateDeviceId } from '@/data/deviceIdValidation';
import { useDeviceStore } from '@/data/deviceStore';
import { evaluateDeviceStatus, useNowMs } from '@/data/freshness';
import { useLiveStore } from '@/data/liveStore';
import { publishMqttCommand } from '@/data/sources/mqtt';
import { Button, Panel, ScrollReveal, StatusPill } from '@/design';
import { FRESHNESS_THRESHOLDS_MS } from '@/design/tokens';
import { GuestModeWarningModal } from '@/features/auth/GuestModeWarningModal';
import { BackfillSettingsCard } from '@/features/backfill/BackfillStatus';
import { WifiNetworkCard } from '@/features/settings/WifiNetworkCard';
import { didDeviceReconnect } from '@/features/settings/wifiProvisioning';

const APP_VERSION = '0.1.0';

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
  const user = useAuthStore((s) => s.user);
  const signOut = useAuthStore((s) => s.signOut);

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

  const [searchParams, setSearchParams] = useSearchParams();
  const deviceIdInputRef = useRef<HTMLInputElement | null>(null);
  const [draftId, setDraftId] = useState(deviceIdConfirmed ? deviceId : '');
  const [deviceError, setDeviceError] = useState<string | null>(null);
  const [pendingGuestDeviceId, setPendingGuestDeviceId] = useState<string | null>(null);

  useEffect(() => {
    if (searchParams.get('focusDeviceId') === 'true') {
      deviceIdInputRef.current?.focus();
      const next = new URLSearchParams(searchParams);
      next.delete('focusDeviceId');
      setSearchParams(next, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  const handleSaveDeviceId = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const cleaned = draftId.trim().toUpperCase();
    if (!cleaned) {
      setDeviceError('ID perangkat wajib diisi.');
      return;
    }
    const check = validateDeviceId(cleaned);
    if (!check.valid) {
      setDeviceError(formatDeviceIdValidationError(check.reason));
      return;
    }
    setDeviceError(null);
    if (user) {
      useDeviceStore.getState().addDevice(check.normalizedId);
      return;
    }
    setPendingGuestDeviceId(check.normalizedId);
  };

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-20 font-semibold text-on-surface">Pengaturan</h1>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5 lg:gap-4 items-start">
        <div className="flex flex-col gap-3.5 min-w-0">
          {/* Jaringan WiFi (Hotspot Setup & Status MQTT) */}
      <WifiNetworkCard
        deviceId={deviceId}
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
        </div>

        <div className="flex flex-col gap-3.5 min-w-0">
      {/* Perangkat Target */}
      <Panel title="Perangkat Target">
        <form onSubmit={handleSaveDeviceId} className="flex flex-col gap-2">
          <div className="flex flex-col sm:flex-row sm:items-end gap-2">
            <label className="flex-1 min-w-0 flex flex-col gap-1">
              <span className="text-11 text-on-surface-muted">ID Perangkat</span>
              <input
                ref={deviceIdInputRef}
                type="text"
                autoCapitalize="characters"
                autoCorrect="off"
                spellCheck={false}
                placeholder="AERIS-XXXX-XXXX"
                value={draftId}
                onChange={(e) => {
                  if (deviceError) setDeviceError(null);
                  setDraftId(e.target.value);
                }}
                className="min-h-[44px] w-full rounded-[8px] bg-bg border border-borderHi px-3.5 text-12 font-semibold tabular-nums text-on-surface placeholder:text-on-surface-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-nav-active-dot focus-visible:outline-offset-2"
              />
            </label>
            <Button type="submit" variant="primary" className="min-h-[44px] w-full sm:w-auto">
              Terapkan
            </Button>
          </div>
          {deviceError ? (
            <p className="text-11 text-error" role="alert">
              {deviceError}
            </p>
          ) : null}
        </form>
      </Panel>

      {/* Batas Status Data */}
      <ScrollReveal>
      <Panel title="Batas Status Data" rightSlot={<StatusPill status="ok" label="Info" />}>
        <div className="grid grid-cols-3 divide-x divide-outline-nav text-12 text-center">
          <div className="px-2">
            <div className="text-success font-semibold">Terbaru</div>
            <div className="text-on-surface font-semibold tabular-nums mt-0.5">
              &lt; {String(FRESHNESS_THRESHOLDS_MS.freshMaxMs / 1000)} dtk
            </div>
          </div>
          <div className="px-2">
            <div className="text-warning font-semibold">Data Lama</div>
            <div className="text-on-surface font-semibold tabular-nums mt-0.5">
              {String(FRESHNESS_THRESHOLDS_MS.freshMaxMs / 1000)}–
              {String(FRESHNESS_THRESHOLDS_MS.staleMaxMs / 1000)} dtk
            </div>
          </div>
          <div className="px-2">
            <div className="text-error font-semibold">Offline</div>
            <div className="text-on-surface font-semibold tabular-nums mt-0.5">
              &gt; {String(FRESHNESS_THRESHOLDS_MS.staleMaxMs / 1000)} dtk
            </div>
          </div>
        </div>
      </Panel>

      {/* Riwayat & Carbon Blockchain */}
      <Panel title="Riwayat & Carbon Blockchain">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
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
      </Panel>

      {/* Akun Google */}
      {user ? (
        <Panel title="Akun Google">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              {user.photoURL ? (
                <img
                  src={user.photoURL}
                  alt={user.displayName ?? user.email ?? 'Foto profil Google'}
                  referrerPolicy="no-referrer"
                  className="h-10 w-10 rounded-full object-cover shrink-0 bg-bg"
                />
              ) : (
                <div className="h-10 w-10 rounded-full bg-bg flex items-center justify-center shrink-0 text-on-surface-muted">
                  <UserIcon className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
                </div>
              )}
              <div className="flex flex-col min-w-0">
                <span className="text-13 font-medium text-on-surface truncate">
                  {user.displayName ?? 'Pengguna Google'}
                </span>
                <span className="text-11 text-on-surface-muted truncate">
                  {user.email ?? user.uid}
                </span>
              </div>
            </div>
            <Button
              variant="secondary"
              size="sm"
              className="min-h-[44px] w-full sm:w-auto"
              onClick={() => {
                void signOut();
              }}
            >
              <LogOut className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              <span>Keluar (Sign Out)</span>
            </Button>
          </div>
        </Panel>
      ) : (
        <Panel title="Akun Google">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-col min-w-0">
              <span className="text-13 font-medium text-on-surface">Mode Tamu (Belum Masuk)</span>
              <span className="text-11 text-on-surface-muted">
                Masuk dengan Google untuk menghubungkan Device ID dan membuka fitur penuh.
              </span>
            </div>
            <Link to="/login?redirect=/settings" className="w-full sm:w-auto">
              <Button variant="primary" size="sm" className="min-h-[44px] w-full sm:w-auto">
                <LogIn className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                <span>Masuk dengan Google</span>
              </Button>
            </Link>
          </div>
        </Panel>
      )}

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
      </ScrollReveal>
        </div>
      </div>
      <GuestModeWarningModal
        open={pendingGuestDeviceId !== null}
        onContinueAsGuest={() => {
          if (!pendingGuestDeviceId) return;
          useLiveStore.getState().setGuestSession(true);
          useDeviceStore.getState().addDevice(pendingGuestDeviceId);
          setPendingGuestDeviceId(null);
        }}
        onLoginNow={() => {
          if (pendingGuestDeviceId) {
            useLiveStore.getState().setPendingGuestDevice({ id: pendingGuestDeviceId });
          }
          setPendingGuestDeviceId(null);
        }}
        onCancel={() => {
          setPendingGuestDeviceId(null);
        }}
      />
    </div>
  );
}

export default SettingsPage;
