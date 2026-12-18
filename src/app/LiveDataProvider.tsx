import { useEffect, useRef, useState, type ReactNode } from 'react';
import { App as CapApp } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { useAuthStore } from '@/data/authStore';
import { useBackfillStore } from '@/data/backfillStore';
import { ensureFirestoreNetworkEnabled } from '@/data/firebase';
import { setFreshnessClockPaused } from '@/data/freshness';
import { ENABLE_DEMO_SIMULATOR, OFFLINE_GRACE_PERIOD_MS, useLiveStore } from '@/data/liveStore';
import { startDemoSimulator, stopDemoSimulator } from '@/data/simulator';
import { mqttSource, reconnectMqttIfDisconnected } from '@/data/sources/mqtt';
import { useCarbonBlockchainRunner } from '@/features/blockchain/useCarbonBlockchainStore';

interface NetworkInformationLike {
  addEventListener?: (type: 'change', listener: () => void) => void;
  removeEventListener?: (type: 'change', listener: () => void) => void;
}

function getNetworkConnection(): NetworkInformationLike | null {
  if (typeof navigator === 'undefined') return null;
  const nav = navigator as Navigator & { connection?: NetworkInformationLike };
  return nav.connection ?? null;
}

export interface LiveDataProviderProps {
  children: ReactNode;
}

export function LiveDataProvider({ children }: LiveDataProviderProps) {
  const dataSource = useLiveStore((s) => s.dataSource);
  const deviceId = useLiveStore((s) => s.deviceId);
  const deviceIdConfirmed = useLiveStore((s) => s.deviceIdConfirmed);
  const dataMode = useLiveStore((s) => s.dataMode);
  const offlineGraceStartedAt = useLiveStore((s) => s.offlineGraceStartedAt);
  const deviceOnline = useLiveStore((s) => s.deviceOnline);
  const retryNonce = useLiveStore((s) => s.retryNonce);
  const wasOfflineRef = useRef<boolean>(false);
  const [appActive, setAppActive] = useState<boolean>(() =>
    typeof document !== 'undefined' ? document.visibilityState !== 'hidden' : true,
  );

  // Reset sesi backfill saat device atau sumber data berubah
  useEffect(() => {
    wasOfflineRef.current = false;
    useBackfillStore.getState().resetSession();
  }, [dataSource, deviceId]);

  // Deteksi transisi MQTT offline -> online untuk pemberitahuan menunggu backfill
  useEffect(() => {
    if (dataSource !== 'mqtt' || !deviceIdConfirmed) {
      wasOfflineRef.current = false;
      return;
    }
    if (deviceOnline === false) {
      wasOfflineRef.current = true;
    } else if (deviceOnline === true && wasOfflineRef.current) {
      wasOfflineRef.current = false;
      useBackfillStore.getState().notifyDeviceReconnected();
    }
  }, [dataSource, deviceIdConfirmed, deviceOnline]);

  // Internet HP status + pemulihan cepat saat jaringan berubah atau kembali online
  useEffect(() => {
    const triggerFastRecovery = () => {
      const online = typeof navigator !== 'undefined' ? navigator.onLine : true;
      const store = useLiveStore.getState();
      store.setInternetOnline(online);
      if (online) {
        reconnectMqttIfDisconnected();
        if (useAuthStore.getState().user) {
          void ensureFirestoreNetworkEnabled();
        }
      }
    };
    triggerFastRecovery();
    window.addEventListener('online', triggerFastRecovery);
    window.addEventListener('offline', triggerFastRecovery);
    const netConn = getNetworkConnection();
    netConn?.addEventListener?.('change', triggerFastRecovery);
    return () => {
      window.removeEventListener('online', triggerFastRecovery);
      window.removeEventListener('offline', triggerFastRecovery);
      netConn?.removeEventListener?.('change', triggerFastRecovery);
    };
  }, []);

  // Lifecycle Capacitor (@capacitor/app) + Web visibilitychange + Safari bfcache pageshow
  useEffect(() => {
    const recoverConnections = () => {
      if (typeof navigator === 'undefined' || navigator.onLine) {
        reconnectMqttIfDisconnected();
        if (useAuthStore.getState().user) {
          void ensureFirestoreNetworkEnabled();
        }
      }
    };

    const onVisibility = () => {
      const visible = document.visibilityState !== 'hidden';
      setAppActive(visible);
      if (visible) {
        recoverConnections();
      }
    };
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted) {
        setAppActive(true);
        recoverConnections();
      }
    };
    const onWindowFocus = () => {
      setAppActive(true);
      recoverConnections();
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pageshow', onPageShow);
    window.addEventListener('focus', onWindowFocus);

    let cancelled = false;
    let capHandle: { remove: () => Promise<void> } | null = null;
    if (Capacitor.isNativePlatform()) {
      void CapApp.addListener('appStateChange', ({ isActive }) => {
        setAppActive(isActive);
        if (isActive) {
          recoverConnections();
        }
      }).then((h) => {
        if (cancelled) {
          void h.remove();
        } else {
          capHandle = h;
        }
      });
    }

    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pageshow', onPageShow);
      window.removeEventListener('focus', onWindowFocus);
      if (capHandle) {
        void capHandle.remove();
      }
    };
  }, []);

  // Pause/resume 1-second freshness clock when app is backgrounded
  useEffect(() => {
    setFreshnessClockPaused(!appActive);
  }, [appActive]);

  // Pastikan dataMode konsisten ketika deviceIdConfirmed berubah
  useEffect(() => {
    const store = useLiveStore.getState();
    if (!ENABLE_DEMO_SIMULATOR) {
      if (store.dataMode !== 'live' && store.dataMode !== 'offline_empty') {
        store.setDataMode('offline_empty', null);
      }
      return;
    }
    if (!deviceIdConfirmed) {
      if (store.dataMode !== 'demo_no_device') {
        store.setDataMode('demo_no_device', null);
      }
      return;
    }
    if (store.dataMode === 'demo_no_device') {
      store.setDataMode('demo_grace', Date.now());
    }
  }, [deviceIdConfirmed, deviceId]);

  // Jalankan simulator data dummy saat mode demo_no_device atau demo_grace
  useEffect(() => {
    if (
      !ENABLE_DEMO_SIMULATOR ||
      (dataMode !== 'demo_no_device' && dataMode !== 'demo_grace')
    ) {
      stopDemoSimulator();
      return;
    }
    return startDemoSimulator(2000);
  }, [dataMode]);

  // Grace period 30 detik (30_000 ms) saat perangkat masih offline setelah device_id dimasukkan
  useEffect(() => {
    if (!ENABLE_DEMO_SIMULATOR || !deviceIdConfirmed || dataMode !== 'demo_grace') {
      return;
    }
    const startedAt = offlineGraceStartedAt ?? Date.now();
    if (offlineGraceStartedAt === null) {
      useLiveStore.getState().setDataMode('demo_grace', startedAt);
    }

    const expireIfElapsed = () => {
      const current = useLiveStore.getState();
      if (
        current.deviceIdConfirmed &&
        current.dataMode === 'demo_grace' &&
        Date.now() - startedAt >= OFFLINE_GRACE_PERIOD_MS
      ) {
        stopDemoSimulator();
        current.setDataMode('offline_empty');
      }
    };

    const elapsed = Date.now() - startedAt;
    const remaining = Math.max(0, OFFLINE_GRACE_PERIOD_MS - elapsed);
    if (remaining === 0) {
      expireIfElapsed();
      return;
    }

    const timer = window.setTimeout(expireIfElapsed, remaining);
    return () => {
      window.clearTimeout(timer);
    };
  }, [deviceIdConfirmed, dataMode, offlineGraceStartedAt, appActive]);

  // Pertahankan koneksi MQTT tetap hidup selama deviceIdConfirmed aktif (baik mode tamu maupun login)
  // agar perpindahan fokus/tab tidak memutus socket dan menyebabkan data tertahan.
  useEffect(() => {
    if (!deviceIdConfirmed) {
      return;
    }

    return mqttSource.start(deviceId);
  }, [dataSource, deviceId, deviceIdConfirmed, retryNonce]);

  useCarbonBlockchainRunner();

  return <>{children}</>;
}
