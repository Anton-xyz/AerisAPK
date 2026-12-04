import { ExternalLink, RefreshCw, Wifi } from 'lucide-react';
import { Button, Panel, StatusPill } from '@/design';
import {
  SETUP_HOTSPOT_SSID,
  SETUP_PORTAL_URL,
  resolveWifiCardStatus,
} from '@/features/settings/wifiProvisioning';

export interface WifiNetworkCardProps {
  activeSsid: string | null;
  isOnline: boolean;
  mqttReady: boolean;
  confirmOpen: boolean;
  sendingChange: boolean;
  changeRequested: boolean;
  reconnectedMessage: string | null;
  errorMessage: string | null;
  onRequestChangeWifi: () => void;
  onConfirmChangeWifi: () => void;
  onCancelChangeWifi: () => void;
}

const SETUP_STEPS: ReadonlyArray<{ text: string; isPortalStep?: boolean }> = [
  { text: 'Matikan data seluler di HP.' },
  { text: `Sambungkan HP ke WiFi ${SETUP_HOTSPOT_SSID}. Password ada di label alat.` },
  { text: `Buka ${SETUP_PORTAL_URL} (tombol ini membuka tab baru).`, isPortalStep: true },
  { text: 'Masukkan WiFi rumah atau sekolah, lalu kembali ke halaman ini.' },
];

export function WifiNetworkCard({
  activeSsid,
  isOnline,
  mqttReady,
  confirmOpen,
  sendingChange,
  changeRequested,
  reconnectedMessage,
  errorMessage,
  onRequestChangeWifi,
  onConfirmChangeWifi,
  onCancelChangeWifi,
}: WifiNetworkCardProps) {
  const badge = resolveWifiCardStatus(isOnline);
  const displaySsid = activeSsid ?? '—';
  const canTriggerWifiChange = isOnline && mqttReady && !sendingChange;

  return (
    <Panel
      title="Jaringan WiFi"
      rightSlot={<StatusPill status={badge.status} label={badge.label} />}
    >
      <div className="flex flex-col gap-3 text-12">
        {/* Ringkasan SSID aktif */}
        <div className="flex items-center justify-between gap-3 rounded-card bg-bg px-3.5 py-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <Wifi
              className={`h-4 w-4 shrink-0 ${isOnline ? 'text-info' : 'text-on-surface-muted'}`}
              strokeWidth={1.75}
              aria-hidden="true"
            />
            <div className="flex flex-col min-w-0">
              <span className="text-11 text-nav-active-label">SSID Aktif</span>
              <span className="text-13 font-medium text-on-surface truncate">
                {displaySsid}
              </span>
            </div>
          </div>
          <span className="text-11 text-nav-active-label shrink-0">
            {isOnline ? 'Status MQTT: tersambung' : 'Status MQTT: offline'}
          </span>
        </div>

        {/* Notifikasi saat alat kembali tersambung */}
        {reconnectedMessage ? (
          <div
            className="rounded-card bg-success/10 px-3.5 py-2.5 text-12 font-medium text-success"
            role="status"
          >
            {reconnectedMessage}
          </div>
        ) : null}

        {/* Notifikasi perintah wifi_change terkirim */}
        {changeRequested && !reconnectedMessage ? (
          <div
            className="rounded-card bg-bg px-3.5 py-2.5 text-12 text-nav-active-label"
            role="status"
          >
            Perintah ganti WiFi terkirim ke alat. Ikuti panduan di bawah untuk mengatur WiFi baru.
          </div>
        ) : null}

        {/* Pesan error jika gagal mengirim perintah */}
        {errorMessage ? (
          <p className="text-12 text-error" role="alert">
            {errorMessage}
          </p>
        ) : null}

        {/* Tombol Ganti WiFi (hanya aktif saat alat online) */}
        {!confirmOpen ? (
          <div className="flex flex-col gap-1.5">
            <Button
              variant="secondary"
              className="min-h-[48px] w-full sm:w-auto sm:self-start"
              disabled={!canTriggerWifiChange}
              onClick={onRequestChangeWifi}
            >
              <RefreshCw
                className={`h-4 w-4 ${sendingChange ? 'animate-spin' : ''}`}
                strokeWidth={1.75}
                aria-hidden="true"
              />
              <span>{sendingChange ? 'Mengirim perintah...' : 'Ganti WiFi'}</span>
            </Button>
            {!isOnline ? (
              <p className="text-11 text-on-surface-muted">
                Tombol Ganti WiFi aktif saat alat tersambung ke MQTT. Jika alat belum terhubung WiFi, ikuti panduan setup di bawah.
              </p>
            ) : !mqttReady ? (
              <p className="text-11 text-on-surface-muted">
                Aktifkan sumber data MQTT (langsung) untuk mengirim perintah Ganti WiFi.
              </p>
            ) : null}
          </div>
        ) : (
          <div
            className="flex flex-col gap-3 rounded-card border border-outline-nav bg-bg p-3.5"
            role="dialog"
            aria-label="Konfirmasi ganti WiFi"
          >
            <p className="text-12 text-on-surface">
              Alat akan membuka mode hotspot setup ({SETUP_HOTSPOT_SSID}). Lanjutkan mengirim perintah ganti WiFi?
            </p>
            <div className="flex flex-wrap gap-2">
              <Button
                variant="primary"
                className="min-h-[48px] flex-1"
                disabled={sendingChange}
                onClick={onConfirmChangeWifi}
              >
                {sendingChange ? 'Mengirim...' : 'Lanjutkan'}
              </Button>
              <Button
                variant="secondary"
                className="min-h-[48px] flex-1"
                disabled={sendingChange}
                onClick={onCancelChangeWifi}
              >
                Batal
              </Button>
            </div>
          </div>
        )}

        {/* Panduan setup hotspot captive portal */}
        <div className="flex flex-col gap-2.5 rounded-card bg-bg p-3.5">
          <h3 className="text-12 font-semibold text-on-surface">
            Panduan Setup WiFi (Hotspot Alat)
          </h3>
          <ol className="flex flex-col gap-2 pl-4 list-decimal text-12 text-nav-active-label">
            {SETUP_STEPS.map((step, idx) => (
              <li key={idx} className="leading-relaxed">
                <span>{step.text}</span>
              </li>
            ))}
          </ol>

          <a
            href={SETUP_PORTAL_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-[48px] w-full sm:w-auto sm:self-start items-center justify-center gap-2 rounded-full bg-nav-active-dot px-5 py-2.5 text-13 font-semibold text-surface-nav transition-all duration-200 ease-out hover:brightness-105 active:brightness-95 focus-visible:outline focus-visible:outline-2 focus-visible:outline-nav-active-dot focus-visible:outline-offset-2"
          >
            <span>Buka {SETUP_PORTAL_URL}</span>
            <ExternalLink className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
          </a>
        </div>
      </div>
    </Panel>
  );
}
