import { create } from 'zustand';
import { useLiveStore } from '@/data/liveStore';

export interface SavedDevice {
  id: string;
  label?: string;
  addedAt: string;
}

const STORAGE_DEVICES_KEY = 'aeris_saved_devices_v1';
const STORAGE_ACTIVE_KEY = 'aeris_active_device_id_v1';

function loadInitialDevices(): SavedDevice[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_DEVICES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is SavedDevice =>
        typeof item === 'object' &&
        item !== null &&
        typeof (item as SavedDevice).id === 'string' &&
        (item as SavedDevice).id.trim().length > 0,
    );
  } catch {
    return [];
  }
}

function loadInitialActiveId(devices: SavedDevice[]): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(STORAGE_ACTIVE_KEY);
    const cleaned = raw?.trim();
    if (cleaned && devices.some((d) => d.id === cleaned)) {
      return cleaned;
    }
    return devices[0]?.id ?? null;
  } catch {
    return devices[0]?.id ?? null;
  }
}

function persistDevices(devices: SavedDevice[], activeDeviceId: string | null): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_DEVICES_KEY, JSON.stringify(devices));
    if (activeDeviceId) {
      window.localStorage.setItem(STORAGE_ACTIVE_KEY, activeDeviceId);
    } else {
      window.localStorage.removeItem(STORAGE_ACTIVE_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

const initialDevices = loadInitialDevices();
const initialActiveId = loadInitialActiveId(initialDevices);

if (initialActiveId) {
  useLiveStore.getState().confirmDeviceId(initialActiveId);
}

export interface DeviceStoreState {
  devices: SavedDevice[];
  activeDeviceId: string | null;
  addDevice: (id: string, label?: string) => void;
  selectDevice: (id: string) => void;
  removeDevice: (id: string) => void;
}

export const useDeviceStore = create<DeviceStoreState>((set, get) => ({
  devices: initialDevices,
  activeDeviceId: initialActiveId,

  addDevice: (id, label) => {
    const cleanedId = id.trim();
    if (!cleanedId) return;
    const cleanedLabel = label?.trim() || undefined;
    const existing = get().devices;
    const idx = existing.findIndex((d) => d.id === cleanedId);
    let nextDevices: SavedDevice[];
    if (idx >= 0) {
      nextDevices = existing.map((d, i) =>
        i === idx ? { ...d, label: cleanedLabel ?? d.label } : d,
      );
    } else {
      nextDevices = [
        ...existing,
        { id: cleanedId, label: cleanedLabel, addedAt: new Date().toISOString() },
      ];
    }
    persistDevices(nextDevices, cleanedId);
    set({ devices: nextDevices, activeDeviceId: cleanedId });
    useLiveStore.getState().confirmDeviceId(cleanedId);
  },

  selectDevice: (id) => {
    const cleanedId = id.trim();
    if (!cleanedId) return;
    const exists = get().devices.some((d) => d.id === cleanedId);
    if (!exists) return;
    persistDevices(get().devices, cleanedId);
    set({ activeDeviceId: cleanedId });
    useLiveStore.getState().confirmDeviceId(cleanedId);
  },

  removeDevice: (id) => {
    const nextDevices = get().devices.filter((d) => d.id !== id);
    const wasActive = get().activeDeviceId === id;
    const nextActiveId = wasActive ? (nextDevices[0]?.id ?? null) : get().activeDeviceId;
    persistDevices(nextDevices, nextActiveId);
    set({ devices: nextDevices, activeDeviceId: nextActiveId });

    if (wasActive) {
      if (nextActiveId) {
        useLiveStore.getState().confirmDeviceId(nextActiveId);
      } else {
        useLiveStore.getState().resetTelemetry();
        useLiveStore.setState({ deviceIdConfirmed: false, deviceOnline: null });
      }
    }
  },
}));
