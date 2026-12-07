import { lazy, Suspense, useEffect } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { Capacitor } from '@capacitor/core';
import { SplashScreen } from '@capacitor/splash-screen';
import { StatusBar, Style } from '@capacitor/status-bar';
import { AppShell } from '@/app/AppShell';
import { LiveDataProvider } from '@/app/LiveDataProvider';
import { useAuthStore } from '@/data/authStore';
import { useBackfillStore } from '@/data/backfillStore';
import { useDeviceStore } from '@/data/deviceStore';
import { useLiveStore } from '@/data/liveStore';
import { usePreferencesStore } from '@/data/preferencesStore';
import { Skeleton } from '@/design';
import { COLORS } from '@/design/tokens';
import { LoginScreen } from '@/features/auth/LoginScreen';
import { OverviewPage } from '@/features/overview/OverviewPage';

const ENABLE_DEV_ROUTES = import.meta.env.DEV || import.meta.env.VITE_DEV_ROUTES === 'true';

if (ENABLE_DEV_ROUTES && typeof window !== 'undefined') {
  (window as unknown as Record<string, unknown>)['__aerisStores'] = {
    backfill: useBackfillStore,
    device: useDeviceStore,
    live: useLiveStore,
  };
}

const DevModelsPage = ENABLE_DEV_ROUTES ? lazy(() => import('@/three/DevModelsPage')) : null;
const DevUiPage = ENABLE_DEV_ROUTES ? lazy(() => import('@/design/DevUiPage')) : null;
const DevDataPage = ENABLE_DEV_ROUTES ? lazy(() => import('@/data/DevDataPage')) : null;
const DevThreePage = ENABLE_DEV_ROUTES ? lazy(() => import('@/three/DevThreePage')) : null;

const LivePage = lazy(() => import('@/features/live/LivePage'));
const CellsPage = lazy(() => import('@/features/cells/CellsPage'));
const HealthPage = lazy(() => import('@/features/health/HealthPage'));
const SettingsPage = lazy(() => import('@/features/settings/SettingsPage'));
const DevicesPage = lazy(() => import('@/features/devices/DevicesPage'));
const MlPage = lazy(() => import('@/features/health/MlPage'));
const HistoryPage = lazy(() => import('@/features/history/HistoryPage'));

function AuthenticatedRoutes() {
  return (
    <AppShell>
      <Suspense fallback={<Skeleton height={280} />}>
        <Routes>
          <Route path="/" element={<OverviewPage />} />
          <Route path="/live" element={<LivePage />} />
          <Route path="/cells" element={<CellsPage />} />
          <Route path="/health" element={<HealthPage />} />
          <Route path="/devices" element={<DevicesPage />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="/ml" element={<MlPage />} />
          <Route path="/history" element={<HistoryPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
    </AppShell>
  );
}

function RootGate() {
  const initialized = useAuthStore((s) => s.initialized);
  const user = useAuthStore((s) => s.user);
  const dataSource = useLiveStore((s) => s.dataSource);

  if (dataSource === 'firebase' && !initialized) {
    return (
      <main className="min-h-screen w-full bg-ink-950 flex items-center justify-center p-4">
        <div className="w-full max-w-sm rounded border border-line bg-ink-900 p-4 flex flex-col gap-3">
          <Skeleton height={16} className="max-w-[140px]" />
          <Skeleton height={38} />
          <Skeleton height={38} />
        </div>
      </main>
    );
  }

  if (dataSource === 'firebase' && !user) {
    return <LoginScreen />;
  }

  return <AuthenticatedRoutes />;
}

export function App() {
  useEffect(() => {
    void usePreferencesStore.getState().loadPreferences();
    if (!Capacitor.isNativePlatform()) {
      return;
    }
    void StatusBar.setStyle({ style: Style.Dark });
    void StatusBar.setBackgroundColor({ color: COLORS.background });
    void SplashScreen.hide();
  }, []);

  return (
    <BrowserRouter>
      <LiveDataProvider>
        <Routes>
          {ENABLE_DEV_ROUTES && DevModelsPage ? (
            <Route
              path="/dev/models"
              element={
                <Suspense
                  fallback={
                    <div className="min-h-screen bg-ink-950 text-text-mid flex items-center justify-center text-13">
                      Memuat pembanding 3D...
                    </div>
                  }
                >
                  <DevModelsPage />
                </Suspense>
              }
            />
          ) : null}
          {ENABLE_DEV_ROUTES && DevUiPage ? (
            <Route
              path="/dev/ui"
              element={
                <Suspense
                  fallback={
                    <div className="min-h-screen bg-ink-950 text-text-mid flex items-center justify-center text-13">
                      Memuat design system...
                    </div>
                  }
                >
                  <DevUiPage />
                </Suspense>
              }
            />
          ) : null}
          {ENABLE_DEV_ROUTES && DevDataPage ? (
            <Route
              path="/dev/data"
              element={
                <Suspense
                  fallback={
                    <div className="min-h-screen bg-ink-950 text-text-mid flex items-center justify-center text-13">
                      Memuat inspektor data...
                    </div>
                  }
                >
                  <DevDataPage />
                </Suspense>
              }
            />
          ) : null}
          {ENABLE_DEV_ROUTES && DevThreePage ? (
            <Route
              path="/dev/three"
              element={
                <Suspense
                  fallback={
                    <div className="min-h-screen bg-ink-950 text-text-mid flex items-center justify-center text-13">
                      Memuat viewer 3D...
                    </div>
                  }
                >
                  <DevThreePage />
                </Suspense>
              }
            />
          ) : null}
          <Route path="*" element={<RootGate />} />
        </Routes>
      </LiveDataProvider>
    </BrowserRouter>
  );
}
