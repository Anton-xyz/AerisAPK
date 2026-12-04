export const SETUP_HOTSPOT_SSID = 'AERIS-SETUP-B5ED20';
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

export function didDeviceReconnect(
  previousOnline: boolean | null,
  currentOnline: boolean,
): boolean {
  return previousOnline === false && currentOnline === true;
}
