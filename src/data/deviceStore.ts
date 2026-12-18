import { create } from 'zustand';
import { normalizeDeviceId } from '@/data/deviceIdValidation';
import { getLazyFirestore } from '@/data/firebase';
import { ENABLE_DEMO_SIMULATOR, useLiveStore } from '@/data/liveStore';

export interface SavedDevice {
  id: string;
  label?: string;
  addedAt: string;
}

const LEGACY_DEVICES_KEY = 'aeris_saved_devices_v1';
const LEGACY_ACTIVE_KEY = 'aeris_active_device_id_v1';
const DEVICES_KEY_PREFIX = 'aeris_saved_devices_v2:';
const ACTIVE_KEY_PREFIX = 'aeris_active_device_id_v2:';

let activeUnsubscribe: (() => void) | null = null;
let bindSessionNonce = 0;

function sanitizeDevices(raw: unknown): SavedDevice[] {
  if (!Array.isArray(raw)) return [];
  const out: SavedDevice[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (typeof item !== 'object' || item === null) continue;
    const rec = item as Partial<SavedDevice>;
    if (typeof rec.id !== 'string' || rec.id.trim().length === 0) continue;
    const cleanId = normalizeDeviceId(rec.id);
    if (seen.has(cleanId)) continue;
    seen.add(cleanId);
    const cleanLabel = typeof rec.label === 'string' && rec.label.trim().length > 0 ? rec.label.trim() : undefined;
    const addedAt = typeof rec.addedAt === 'string' && rec.addedAt ? rec.addedAt : new Date().toISOString();
    out.push(cleanLabel ? { id: cleanId, label: cleanLabel, addedAt } : { id: cleanId, addedAt });
  }
  return out;
}

function loadDevicesFromKey(key: string): SavedDevice[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return [];
    return sanitizeDevices(JSON.parse(raw) as unknown);
  } catch {
    return [];
  }
}

function loadActiveIdFromKey(key: string, devices: SavedDevice[]): string | null {
  if (typeof window === 'undefined') return devices[0]?.id ?? null;
  try {
    const raw = window.localStorage.getItem(key);
    const cleaned = raw?.trim() ? normalizeDeviceId(raw) : '';
    if (cleaned && devices.some((d) => d.id === cleaned)) {
      return cleaned;
    }
    return devices[0]?.id ?? null;
  } catch {
    return devices[0]?.id ?? null;
  }
}

function persistDevicesForUid(
  uid: string | null,
  devices: SavedDevice[],
  activeDeviceId: string | null,
): void {
  if (typeof window === 'undefined' || !uid) return;
  try {
    window.localStorage.setItem(`${DEVICES_KEY_PREFIX}${uid}`, JSON.stringify(devices));
    if (activeDeviceId) {
      window.localStorage.setItem(`${ACTIVE_KEY_PREFIX}${uid}`, activeDeviceId);
    } else {
      window.localStorage.removeItem(`${ACTIVE_KEY_PREFIX}${uid}`);
    }
  } catch {
    // Abaikan error storage pada mode privat / kuota penuh
  }
}

function clearLegacyKeys(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(LEGACY_DEVICES_KEY);
    window.localStorage.removeItem(LEGACY_ACTIVE_KEY);
  } catch {
    // Abaikan error storage
  }
}

function syncLiveStoreDevice(activeId: string | null): void {
  const live = useLiveStore.getState();
  if (activeId) {
    if (!live.deviceIdConfirmed || live.deviceId !== activeId) {
      live.confirmDeviceId(activeId);
    }
  } else {
    live.resetTelemetry();
    useLiveStore.setState({
      deviceIdConfirmed: false,
      deviceOnline: null,
      dataMode: ENABLE_DEMO_SIMULATOR ? 'demo_no_device' : 'offline_empty',
      offlineGraceStartedAt: null,
    });
  }
}

async function syncDevicesToFirestore(
  uid: string,
  devices: SavedDevice[],
  activeDeviceId: string | null,
): Promise<void> {
  try {
    const db = await getLazyFirestore();
    if (!db) return;
    const { doc, setDoc } = await import('firebase/firestore');
    const cleanDevices = sanitizeDevices(devices);
    await setDoc(
      doc(db, 'users', uid),
      {
        savedDevices: cleanDevices,
        activeDeviceId,
        updatedAt: new Date().toISOString(),
      },
      { merge: true },
    );
  } catch {
    // Non-blocking: cache lokal tetap tersimpan bila offline
  }
}

export interface DeviceStoreState {
  currentUid: string | null;
  devices: SavedDevice[];
  activeDeviceId: string | null;
  bindUserDevices: (uid: string | null) => void;
  addDevice: (id: string, label?: string) => void;
  selectDevice: (id: string) => void;
  removeDevice: (id: string) => void;
}

export const useDeviceStore = create<DeviceStoreState>((set, get) => ({
  currentUid: null,
  devices: [],
  activeDeviceId: null,

  bindUserDevices: (uid) => {
    const cleanUid = uid?.trim() || null;

    if (cleanUid === null) {
      bindSessionNonce += 1;
      if (activeUnsubscribe) {
        activeUnsubscribe();
        activeUnsubscribe = null;
      }
      set({ currentUid: null, devices: [], activeDeviceId: null });
      syncLiveStoreDevice(null);
      return;
    }

    if (get().currentUid === cleanUid && activeUnsubscribe !== null) {
      return;
    }

    bindSessionNonce += 1;
    const myNonce = bindSessionNonce;
    if (activeUnsubscribe) {
      activeUnsubscribe();
      activeUnsubscribe = null;
    }

    // 1. Muat cepat cache lokal v2:<uid>
    let initialDevices = loadDevicesFromKey(`${DEVICES_KEY_PREFIX}${cleanUid}`);
    let initialActive = loadActiveIdFromKey(`${ACTIVE_KEY_PREFIX}${cleanUid}`, initialDevices);
    let migratedFromLegacy = false;

    // 2. Migrasi satu kali dari key global lama jika cache v2:<uid> kosong
    if (initialDevices.length === 0) {
      const legacyDevices = loadDevicesFromKey(LEGACY_DEVICES_KEY);
      if (legacyDevices.length > 0) {
        initialDevices = legacyDevices;
        initialActive = loadActiveIdFromKey(LEGACY_ACTIVE_KEY, legacyDevices);
        persistDevicesForUid(cleanUid, initialDevices, initialActive);
        clearLegacyKeys();
        migratedFromLegacy = true;
      }
    }

    set({
      currentUid: cleanUid,
      devices: initialDevices,
      activeDeviceId: initialActive,
    });
    syncLiveStoreDevice(initialActive);

    // 3. Sinkronisasi real-time Cloud Firestore (users/{uid})
    void (async () => {
      try {
        const db = await getLazyFirestore();
        if (!db || myNonce !== bindSessionNonce) return;

        const { doc, onSnapshot, setDoc } = await import('firebase/firestore');
        if (myNonce !== bindSessionNonce) return;

        const userDocRef = doc(db, 'users', cleanUid);
        let initialCheckDone = false;

        const unsubscribe = onSnapshot(
          userDocRef,
          (snap) => {
            if (myNonce !== bindSessionNonce) return;

            if (snap.exists()) {
              const data = snap.data() as {
                savedDevices?: unknown;
                activeDeviceId?: unknown;
              };
              const cloudDevices = sanitizeDevices(data.savedDevices);
              const rawActive =
                typeof data.activeDeviceId === 'string' && data.activeDeviceId.trim()
                  ? normalizeDeviceId(data.activeDeviceId)
                  : null;
              const cloudActive =
                rawActive && cloudDevices.some((d) => d.id === rawActive)
                  ? rawActive
                  : (cloudDevices[0]?.id ?? null);

              persistDevicesForUid(cleanUid, cloudDevices, cloudActive);
              set({
                currentUid: cleanUid,
                devices: cloudDevices,
                activeDeviceId: cloudActive,
              });
              syncLiveStoreDevice(cloudActive);

              if (!initialCheckDone && migratedFromLegacy) {
                clearLegacyKeys();
              }
              initialCheckDone = true;
              return;
            }

            if (!initialCheckDone) {
              initialCheckDone = true;
              const cur = get();
              if (cur.currentUid === cleanUid && cur.devices.length > 0) {
                void setDoc(
                  userDocRef,
                  {
                    savedDevices: sanitizeDevices(cur.devices),
                    activeDeviceId: cur.activeDeviceId,
                    updatedAt: new Date().toISOString(),
                  },
                  { merge: true },
                ).catch(() => undefined);
                clearLegacyKeys();
              }
            }
          },
          () => {
            // Abaikan error listener Firestore agar cache lokal tetap bekerja
          },
        );

        if (myNonce !== bindSessionNonce) {
          unsubscribe();
          return;
        }
        activeUnsubscribe = unsubscribe;
      } catch {
        // Fallback aman ke cache lokal
      }
    })();
  },

  addDevice: (id, label) => {
    if (!id.trim()) return;
    const cleanedId = normalizeDeviceId(id);
    const cleanedLabel = label?.trim() || undefined;
    const existing = get().devices;
    const idx = existing.findIndex((d) => d.id === cleanedId);
    let nextDevices: SavedDevice[];
    if (idx >= 0) {
      nextDevices = existing.map((d, i) =>
        i === idx
          ? {
              id: d.id,
              addedAt: d.addedAt,
              ...(cleanedLabel ?? d.label ? { label: cleanedLabel ?? d.label } : {}),
            }
          : d,
      );
    } else {
      nextDevices = [
        ...existing,
        {
          id: cleanedId,
          addedAt: new Date().toISOString(),
          ...(cleanedLabel ? { label: cleanedLabel } : {}),
        },
      ];
    }

    const uid = get().currentUid;
    persistDevicesForUid(uid, nextDevices, cleanedId);
    set({ devices: nextDevices, activeDeviceId: cleanedId });
    syncLiveStoreDevice(cleanedId);

    if (uid) {
      void syncDevicesToFirestore(uid, nextDevices, cleanedId);
    }
  },

  selectDevice: (id) => {
    if (!id.trim()) return;
    const cleanedId = normalizeDeviceId(id);
    const exists = get().devices.some((d) => d.id === cleanedId);
    if (!exists) return;

    const uid = get().currentUid;
    persistDevicesForUid(uid, get().devices, cleanedId);
    set({ activeDeviceId: cleanedId });
    syncLiveStoreDevice(cleanedId);

    if (uid) {
      void syncDevicesToFirestore(uid, get().devices, cleanedId);
    }
  },

  removeDevice: (id) => {
    const nextDevices = get().devices.filter((d) => d.id !== id);
    const wasActive = get().activeDeviceId === id;
    const nextActiveId = wasActive ? (nextDevices[0]?.id ?? null) : get().activeDeviceId;

    const uid = get().currentUid;
    persistDevicesForUid(uid, nextDevices, nextActiveId);
    set({ devices: nextDevices, activeDeviceId: nextActiveId });

    if (wasActive) {
      syncLiveStoreDevice(nextActiveId);
    }

    if (uid) {
      void syncDevicesToFirestore(uid, nextDevices, nextActiveId);
    }
  },
}));
