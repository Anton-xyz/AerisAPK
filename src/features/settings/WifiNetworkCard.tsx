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
  {
    text: 'Nonaktifkan sementara koneksi Data Seluler (dan fitur Wi-Fi Assist pada iPhone) agar perangkat tetap terhubung ke jaringan lokal alat.',
  },
  {
    text: `Hubungkan WiFi ponsel ke hotspot perangkat dengan nama ${SETUP_HOTSPOT_SSID} menggunakan kata sandi yang tertera pada label perangkat.`,
  },
  {
    text: `Buka browser (Chrome/Safari) dan akses alamat ${SETUP_PORTAL_URL} (izinkan akses jaringan lokal jika diminta oleh iOS).`,
    isPortalStep: true,
  },
  {
    text: 'Pilih jaringan WiFi utama, masukkan kata sandinya, lalu simpan pengaturan dan sambungkan kembali ponsel Anda ke WiFi utama.',
  },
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
        <div className="flex items-center justify-between gap-3 border-b border-outline-nav pb-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <Wifi
              className={`h-4 w-4 shrink-0 ${isOnline ? 'text-info' : 'text-on-surface-muted'}`}
              strokeWidth={1.75}
              aria-hidden="true"
            />
            <div className="flex flex-col min-w-0">
              <span className="text-11 text-on-surface-muted">SSID Aktif</span>
              <span className="text-13 font-semibold text-on-surface truncate">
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
              className="min-h-[44px] w-full sm:w-auto sm:self-start"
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
        <div className="flex flex-col gap-2.5 border-t border-outline-nav pt-3">
          <h3 className="text-12 font-semibold text-on-surface">
            Panduan Konfigurasi Jaringan WiFi Perangkat
          </h3>
          <ol className="flex flex-col gap-1.5 pl-4 list-decimal text-11 text-nav-active-label">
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
            className="btn-violet-gradient inline-flex min-h-[44px] w-full sm:w-auto sm:self-start items-center justify-center gap-2 rounded-[8px] px-4 py-2 text-12 font-semibold text-[#FFFFFF] transition-all duration-150 ease-out hover:brightness-110 active:brightness-95 focus-visible:outline focus-visible:outline-2 focus-visible:outline-nav-active-dot focus-visible:outline-offset-2"
          >
            <span>Buka {SETUP_PORTAL_URL}</span>
            <ExternalLink className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
          </a>
        </div>
      </div>
    </Panel>
  );
}
