import { useState } from 'react';
import { Check, Copy, ExternalLink, RefreshCw, Wifi } from 'lucide-react';
import { Button, Panel, StatusPill } from '@/design';
import {
  SETUP_PORTAL_URL,
  isHttpsPage,
  openSetupPortalTab,
  resolveSetupHotspotSsid,
  resolveWifiCardStatus,
} from '@/features/settings/wifiProvisioning';

export interface WifiNetworkCardProps {
  deviceId?: string;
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

function buildSetupSteps(hotspotSsid: string): ReadonlyArray<{ text: string }> {
  return [
    {
      text: 'Matikan Data Seluler & Wi-Fi Assist / Bantuan Wi-Fi (pada iPhone/iPad) agar koneksi tidak berpindah ke jaringan seluler.',
    },
    {
      text: `Sambungkan WiFi ke hotspot ${hotspotSsid} menggunakan kata sandi pada label perangkat.`,
    },
    {
      text: `Buka ${SETUP_PORTAL_URL} di Safari/Chrome (izinkan Local Network Access jika diminta, dan pastikan awalan tetap http:// bukan https://).`,
    },
    {
      text: 'Simpan kredensial WiFi utama, lalu hubungkan kembali perangkat Apple ke WiFi utama.',
    },
  ];
}

async function copyTextSafe(text: string): Promise<boolean> {
  const nav = typeof navigator !== 'undefined' ? (navigator as { clipboard?: Clipboard }) : null;
  if (nav?.clipboard && typeof nav.clipboard.writeText === 'function') {
    try {
      await nav.clipboard.writeText(text);
      return true;
    } catch {
      // Lanjut ke fallback legacy untuk Safari lama / konteks non-clipboard
    }
  }
  if (typeof document === 'undefined') return false;
  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.setAttribute('readonly', '');
  textarea.style.position = 'fixed';
  textarea.style.opacity = '0';
  document.body.appendChild(textarea);
  textarea.select();
  let ok = false;
  try {
    const legacyDoc = document as unknown as { execCommand?: (cmd: string) => boolean };
    ok = legacyDoc.execCommand ? legacyDoc.execCommand('copy') : false;
  } catch {
    ok = false;
  }
  document.body.removeChild(textarea);
  return ok;
}

export function WifiNetworkCard({
  deviceId,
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
  const hotspotSsid = resolveSetupHotspotSsid(deviceId);
  const setupSteps = buildSetupSteps(hotspotSsid);
  const httpsOrigin = isHttpsPage();
  const canTriggerWifiChange = isOnline && mqttReady && !sendingChange;
  const [copiedKey, setCopiedKey] = useState<'ssid' | 'url' | null>(null);

  const handleCopy = (key: 'ssid' | 'url', value: string) => {
    void copyTextSafe(value).then((ok) => {
      if (!ok) return;
      setCopiedKey(key);
      window.setTimeout(() => {
        setCopiedKey((prev) => (prev === key ? null : prev));
      }, 2000);
    });
  };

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
              <span className="text-11 text-on-surface-muted">Nama WiFi Terhubung</span>
              <span className="text-13 font-semibold text-on-surface truncate">
                {displaySsid}
              </span>
            </div>
          </div>
          <span className="text-11 text-nav-active-label shrink-0">
            {isOnline ? 'Terhubung ke server' : 'Tidak terhubung'}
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
                Tombol Ganti WiFi aktif saat alat terhubung ke server. Jika alat belum terhubung WiFi, ikuti panduan di bawah.
              </p>
            ) : !mqttReady ? (
              <p className="text-11 text-on-surface-muted">
                Menunggu koneksi ke server...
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
              Alat akan membuka mode hotspot setup ({hotspotSsid}). Lanjutkan mengirim perintah ganti WiFi?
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
            {setupSteps.map((step, idx) => (
              <li key={idx} className="leading-relaxed">
                <span>{step.text}</span>
              </li>
            ))}
          </ol>

          <div className="flex flex-wrap items-center gap-2 pt-0.5">
            <button
              type="button"
              onClick={openSetupPortalTab}
              className="btn-violet-gradient inline-flex min-h-[44px] w-full sm:w-auto items-center justify-center gap-2 rounded-[8px] px-4 py-2 text-12 font-semibold text-[#FFFFFF] transition-all duration-150 ease-out hover:brightness-110 active:scale-[0.97] active:brightness-95 focus-visible:outline focus-visible:outline-2 focus-visible:outline-nav-active-dot focus-visible:outline-offset-2"
            >
              <span>Buka {SETUP_PORTAL_URL}</span>
              <ExternalLink className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={() => {
                handleCopy('url', SETUP_PORTAL_URL);
              }}
              className="inline-flex min-h-[44px] flex-1 sm:flex-initial items-center justify-center gap-1.5 rounded-[8px] border border-border-hi bg-[#161922] px-3 py-2 text-11 font-medium text-on-surface transition-[transform,colors,border-color] duration-150 ease-out hover:border-[#3A3F54] active:scale-[0.97]"
            >
              {copiedKey === 'url' ? (
                <Check className="h-3.5 w-3.5 text-success" strokeWidth={1.75} aria-hidden="true" />
              ) : (
                <Copy className="h-3.5 w-3.5 text-nav-active-label" strokeWidth={1.75} aria-hidden="true" />
              )}
              <span>{copiedKey === 'url' ? 'Alamat tersalin' : 'Salin 192.168.4.1'}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                handleCopy('ssid', hotspotSsid);
              }}
              className="inline-flex min-h-[44px] flex-1 sm:flex-initial items-center justify-center gap-1.5 rounded-[8px] border border-border-hi bg-[#161922] px-3 py-2 text-11 font-medium text-on-surface transition-[transform,colors,border-color] duration-150 ease-out hover:border-[#3A3F54] active:scale-[0.97]"
            >
              {copiedKey === 'ssid' ? (
                <Check className="h-3.5 w-3.5 text-success" strokeWidth={1.75} aria-hidden="true" />
              ) : (
                <Copy className="h-3.5 w-3.5 text-nav-active-label" strokeWidth={1.75} aria-hidden="true" />
              )}
              <span>{copiedKey === 'ssid' ? 'Hotspot tersalin' : `Salin ${hotspotSsid}`}</span>
            </button>
          </div>
          {httpsOrigin ? (
            <p className="text-11 text-on-surface-muted leading-relaxed">
              Karena dashboard berjalan di HTTPS, tombol di atas membuka tab HTTP baru secara langsung agar tidak terblokir kebijakan Mixed Content browser.
            </p>
          ) : null}
        </div>
      </div>
    </Panel>
  );
}
