import { lazy, Suspense, useEffect } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useSearchParams } from 'react-router-dom';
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

const OverviewPage = lazy(() =>
  import('@/features/overview/OverviewPage').then((m) => ({ default: m.OverviewPage })),
);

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
const DevDeviceIdPage = ENABLE_DEV_ROUTES
  ? lazy(() => import('@/features/devices/DevDeviceIdPage'))
  : null;

const LivePage = lazy(() => import('@/features/live/LivePage'));
const HealthPage = lazy(() => import('@/features/health/HealthPage'));
const SettingsPage = lazy(() => import('@/features/settings/SettingsPage'));
const DevicesPage = lazy(() => import('@/features/devices/DevicesPage'));
const BlockchainWalletPage = lazy(() => import('@/features/blockchain/BlockchainWalletPage'));
const HistoryPage = lazy(() => import('@/features/history/HistoryPage'));

function resolveSafeRedirect(rawRedirect: string | null, focusDeviceId: boolean): string {
  const base =
    rawRedirect && rawRedirect.startsWith('/') && !rawRedirect.startsWith('//') ? rawRedirect : '/';
  if (!focusDeviceId) {
    return base;
  }
  const separator = base.includes('?') ? '&' : '?';
  return base.includes('focusDeviceId=') ? base : `${base}${separator}focusDeviceId=true`;
}

function LoginRoute() {
  const authLoading = useAuthStore((s) => s.authLoading);
  const user = useAuthStore((s) => s.user);
  const [searchParams] = useSearchParams();

  const rawRedirect = searchParams.get('redirect');
  const focusDeviceId = searchParams.get('focusDeviceId') === 'true';
  const targetUrl = resolveSafeRedirect(rawRedirect, focusDeviceId);
  const backTo = resolveSafeRedirect(rawRedirect, false);

  if (authLoading) {
    return (
      <main className="min-h-screen w-full bg-bg text-on-surface flex items-center justify-center p-6">
        <div className="w-full max-w-sm aeris-card p-6 flex flex-col gap-3">
          <Skeleton height={16} className="max-w-[140px]" />
          <Skeleton height={44} />
          <Skeleton height={44} />
        </div>
      </main>
    );
  }

  if (user) {
    return <Navigate to={targetUrl} replace />;
  }

  return <LoginScreen backTo={backTo} />;
}

function MainRoutes() {
  return (
    <AppShell>
      <Suspense fallback={<Skeleton height={280} />}>
        <Routes>
          <Route path="/" element={<OverviewPage />} />
          <Route path="/live" element={<LivePage />} />
          <Route path="/cells" element={<Navigate to="/blockchain" replace />} />
          <Route path="/units" element={<Navigate to="/blockchain" replace />} />
          <Route path="/health" element={<HealthPage />} />
          <Route path="/devices" element={<DevicesPage />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="/blockchain" element={<BlockchainWalletPage />} />
          <Route path="/ml" element={<Navigate to="/blockchain" replace />} />
          <Route path="/history" element={<HistoryPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
    </AppShell>
  );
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
          {ENABLE_DEV_ROUTES && DevDeviceIdPage ? (
            <Route
              path="/dev/device-id"
              element={
                <Suspense
                  fallback={
                    <div className="min-h-screen bg-ink-950 text-text-mid flex items-center justify-center text-13">
                      Memuat generator Device ID...
                    </div>
                  }
                >
                  <DevDeviceIdPage />
                </Suspense>
              }
            />
          ) : null}
          <Route path="/login" element={<LoginRoute />} />
          <Route path="*" element={<MainRoutes />} />
        </Routes>
      </LiveDataProvider>
    </BrowserRouter>
  );
}
