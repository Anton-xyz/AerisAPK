import { useEffect, useRef, useState, type ReactNode } from 'react';
import { App as CapApp } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { useAuthStore } from '@/data/authStore';
import { useBackfillStore } from '@/data/backfillStore';
import { firebaseServices } from '@/data/firebase';
import { setFreshnessClockPaused } from '@/data/freshness';
import { useLiveStore } from '@/data/liveStore';
import { demoSource } from '@/data/sources/demo';
import { firebaseSource } from '@/data/sources/firebase';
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

  // Internet HP status
  useEffect(() => {
    const syncOnline = () => {
      useLiveStore.getState().setInternetOnline(navigator.onLine);
    };
    syncOnline();
    window.addEventListener('online', syncOnline);
    window.addEventListener('offline', syncOnline);
    return () => {
      window.removeEventListener('online', syncOnline);
      window.removeEventListener('offline', syncOnline);
    };
  }, []);

  // Lifecycle Capacitor (@capacitor/app) + Web visibilitychange
  useEffect(() => {
    const onVisibility = () => {
      setAppActive(document.visibilityState !== 'hidden');
    };
    document.addEventListener('visibilitychange', onVisibility);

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
      if (capHandle) {
        void capHandle.remove();
      }
    };
  }, []);

  // Pause/resume 1-second freshness clock when app is backgrounded
  useEffect(() => {
    setFreshnessClockPaused(!appActive);
  }, [appActive]);

  // Attach active data source only while app is active in foreground and deviceId is confirmed
  useEffect(() => {
    if (!appActive || !deviceIdConfirmed) {
      return;
    }

    if (dataSource === 'demo') {
      return demoSource.start(deviceId);
    }

    if (dataSource === 'mqtt') {
      return mqttSource.start(deviceId);
    }

    if (!firebaseServices.configured || !user) {
      return;
    }

    return firebaseSource.start(deviceId);
  }, [appActive, dataSource, deviceId, deviceIdConfirmed, retryNonce, user]);

  return <>{children}</>;
}
