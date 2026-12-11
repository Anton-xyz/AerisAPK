import { useEffect, useRef, useState, type ReactNode } from 'react';
import { App as CapApp } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { useAuthStore } from '@/data/authStore';
import { useBackfillStore } from '@/data/backfillStore';
import { setFreshnessClockPaused } from '@/data/freshness';
import { useLiveStore } from '@/data/liveStore';
import { mqttSource } from '@/data/sources/mqtt';

export interface LiveDataProviderProps {
  children: ReactNode;
}

export function LiveDataProvider({ children }: LiveDataProviderProps) {
  const dataSource = useLiveStore((s) => s.dataSource);
  const deviceId = useLiveStore((s) => s.deviceId);
  const deviceIdConfirmed = useLiveStore((s) => s.deviceIdConfirmed);
  const deviceOnline = useLiveStore((s) => s.deviceOnline);
  const retryNonce = useLiveStore((s) => s.retryNonce);
  const user = useAuthStore((s) => s.user);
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

  // Internet HP status + pemulihan cepat saat jaringan kembali online
  useEffect(() => {
    const syncOnline = () => {
      const online = navigator.onLine;
      const store = useLiveStore.getState();
      store.setInternetOnline(online);
      if (online && !store.mqttClientConnected) {
        store.retryConnection();
      }
    };
    syncOnline();
    window.addEventListener('online', syncOnline);
    window.addEventListener('offline', syncOnline);
    return () => {
      window.removeEventListener('online', syncOnline);
      window.removeEventListener('offline', syncOnline);
    };
  }, []);

  // Lifecycle Capacitor (@capacitor/app) + Web visibilitychange + Safari bfcache pageshow
  useEffect(() => {
    const onVisibility = () => {
      setAppActive(document.visibilityState !== 'hidden');
    };
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted) {
        setAppActive(true);
        useLiveStore.getState().retryConnection();
      }
    };
    const onWindowFocus = () => {
      setAppActive(true);
      const store = useLiveStore.getState();
      if (navigator.onLine && !store.mqttClientConnected) {
        store.retryConnection();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pageshow', onPageShow);
    window.addEventListener('focus', onWindowFocus);

    let capHandle: { remove: () => Promise<void> } | null = null;
    if (Capacitor.isNativePlatform()) {
      void CapApp.addListener('appStateChange', ({ isActive }) => {
        setAppActive(isActive);
      }).then((h) => {
        capHandle = h;
      });
    }

    return () => {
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

  // Attach active MQTT data source only while app is active in foreground, deviceId confirmed, and user authenticated
  useEffect(() => {
    if (!appActive || !deviceIdConfirmed || !user) {
      return;
    }

    return mqttSource.start(deviceId);
  }, [appActive, dataSource, deviceId, deviceIdConfirmed, retryNonce, user]);

  return <>{children}</>;
}
