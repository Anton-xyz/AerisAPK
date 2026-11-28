import { useEffect, useState, type ReactNode } from 'react';
import { App as CapApp } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { useAuthStore } from '@/data/authStore';
import { firebaseServices } from '@/data/firebase';
import { setFreshnessClockPaused } from '@/data/freshness';
import { useLiveStore } from '@/data/liveStore';
import { attachLiveListeners } from '@/data/liveSubscription';
import { startDemoSimulator } from '@/data/simulator';

export interface LiveDataProviderProps {
  children: ReactNode;
}

export function LiveDataProvider({ children }: LiveDataProviderProps) {
  const demoMode = useLiveStore((s) => s.demoMode);
  const deviceId = useLiveStore((s) => s.deviceId);
  const user = useAuthStore((s) => s.user);
  const [appActive, setAppActive] = useState<boolean>(() =>
    typeof document !== 'undefined' ? document.visibilityState !== 'hidden' : true,
  );

  // Layer (a): HP <-> internet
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

  // Attach RTDB listeners or Demo Simulator only while active
  useEffect(() => {
    if (!appActive) {
      return;
    }

    if (demoMode) {
      return startDemoSimulator(2000);
    }

    if (!firebaseServices.configured || !user) {
      return;
    }

    return attachLiveListeners(deviceId);
  }, [appActive, demoMode, deviceId, user]);

  return <>{children}</>;
}
