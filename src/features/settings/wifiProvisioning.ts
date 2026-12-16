export const SETUP_HOTSPOT_SSID = 'AERIS-SETUP-BSAK';
export const SETUP_PORTAL_URL = 'http://192.168.4.1';

export type WifiStatusKind = 'ok' | 'offline';

export interface WifiCardStatusBadge {
  status: WifiStatusKind;
  label: string;
}

export function resolveWifiCardStatus(isOnline: boolean): WifiCardStatusBadge {
  if (isOnline) {
    return { status: 'ok', label: 'Tersambung' };
  }
  return { status: 'offline', label: 'Offline' };
}

export function resolveSetupHotspotSsid(deviceId?: string | null): string {
  const clean = deviceId?.trim().toUpperCase();
  if (!clean) return SETUP_HOTSPOT_SSID;
  const parts = clean.split('-').filter((p) => p.length > 0);
  const suffix = parts[parts.length - 1];
  if (!suffix || suffix.length < 4) return SETUP_HOTSPOT_SSID;
  return `AERIS-SETUP-${suffix.slice(-4)}`;
}

export function isHttpsPage(): boolean {
  if (typeof window === 'undefined') return false;
  return window.location.protocol === 'https:';
}

export function openSetupPortalTab(): void {
  if (typeof window === 'undefined') return;
  window.open(SETUP_PORTAL_URL, '_blank', 'noopener,noreferrer');
}

export function didDeviceReconnect(
  previousOnline: boolean | null,
  currentOnline: boolean,
): boolean {
  return previousOnline === false && currentOnline;
}
