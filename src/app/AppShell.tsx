import { useEffect, useRef, useState, type ReactNode } from 'react';
import { App as CapApp } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { Activity, Box, Cpu, HeartPulse, LayoutDashboard, Settings } from 'lucide-react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useBackOverlayStore } from '@/data/backOverlayStore';
import { useLiveStore } from '@/data/liveStore';
import { DemoBanner } from '@/design';

export interface AppShellProps {
  children: ReactNode;
}

const ENABLE_DEV_ROUTES = import.meta.env.DEV || import.meta.env.VITE_DEV_ROUTES === 'true';

const DEV_LINKS = [
  { to: '/dev/ui', label: '/dev/ui' },
  { to: '/dev/data', label: '/dev/data' },
  { to: '/dev/models', label: '/dev/models' },
  { to: '/dev/three', label: '/dev/three' },
] as const;

const NAV_TABS = [
  { to: '/', label: 'Ringkasan', icon: LayoutDashboard },
  { to: '/live', label: 'Live', icon: Activity },
  { to: '/cells', label: 'Cell', icon: Box },
  { to: '/health', label: 'Kesehatan', icon: HeartPulse },
  { to: '/devices', label: 'Device', icon: Cpu },
] as const;

export function AppShell({ children }: AppShellProps) {
  const demoMode = useLiveStore((s) => s.demoMode);
  const deviceId = useLiveStore((s) => s.deviceId);
  const deviceIdConfirmed = useLiveStore((s) => s.deviceIdConfirmed);
  const location = useLocation();
  const navigate = useNavigate();
  const isSettings = location.pathname === '/settings';
  const [devMenuOpen, setDevMenuOpen] = useState(false);
  const [exitToast, setExitToast] = useState(false);
  const lastBackPressRef = useRef<number>(0);

  // Close DEV popover on back button if open
  useEffect(() => {
    if (!devMenuOpen) return;
    return useBackOverlayStore.getState().register(() => {
      setDevMenuOpen(false);
    });
  }, [devMenuOpen]);

  // Android hardware back button handling
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;

    let handle: { remove: () => Promise<void> } | null = null;
    void CapApp.addListener('backButton', () => {
      if (useBackOverlayStore.getState().tryCloseTop()) {
        return;
      }
      if (location.pathname !== '/') {
        void navigate(-1);
        return;
      }
      const now = Date.now();
      if (now - lastBackPressRef.current < 2000) {
        void CapApp.exitApp();
      } else {
        lastBackPressRef.current = now;
        setExitToast(true);
        window.setTimeout(() => {
          setExitToast(false);
        }, 2000);
      }
    }).then((h) => {
      handle = h;
    });

    return () => {
      if (handle) {
        void handle.remove();
      }
    };
  }, [location.pathname, navigate]);

  return (
    <div className="min-h-screen bg-bg text-on-surface flex flex-col">
      <header className="sticky top-0 z-30 bg-bg/95 backdrop-blur-sm pt-[max(12px,env(safe-area-inset-top))]">
        <div className="mx-auto max-w-5xl px-6 h-12 flex items-center justify-between gap-2">
          <div className="flex items-baseline gap-1 min-w-0">
            <span className="text-20 font-semibold text-on-surface tracking-tight">
              AERIS T2
            </span>
            {deviceIdConfirmed ? (
              <span className="text-12 font-normal text-on-surface truncate">
                {deviceId}
              </span>
            ) : null}
          </div>

          <div className="flex items-center gap-1 relative">
            {ENABLE_DEV_ROUTES ? (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setDevMenuOpen((v) => !v);
                  }}
                  className="min-h-[40px] rounded-full bg-surface px-3 text-11 font-medium text-nav-active-dot transition-colors duration-200 hover:bg-white/[0.08] focus-visible:outline focus-visible:outline-2 focus-visible:outline-nav-active-dot focus-visible:outline-offset-2"
                >
                  DEV
                </button>
                {devMenuOpen ? (
                  <div className="aeris-card absolute right-12 top-12 z-40 w-40 p-1.5 flex flex-col border border-outline-nav">
                    {DEV_LINKS.map((item) => (
                      <Link
                        key={item.to}
                        to={item.to}
                        onClick={() => {
                          setDevMenuOpen(false);
                        }}
                        className="rounded-sm px-3 py-2 text-12 text-on-surface hover:bg-white/[0.08]"
                      >
                        {item.label}
                      </Link>
                    ))}
                  </div>
                ) : null}
              </>
            ) : null}

            <Link
              to="/settings"
              aria-label="Pengaturan"
              className={`inline-flex h-12 w-12 items-center justify-center rounded-full transition-colors duration-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-nav-active-dot focus-visible:outline-offset-2 ${
                isSettings
                  ? 'text-nav-active-icon bg-surface'
                  : 'text-on-surface-muted hover:text-on-surface hover:bg-white/[0.08]'
              }`}
            >
              <Settings className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
            </Link>
          </div>
        </div>
        {demoMode ? <DemoBanner /> : null}
      </header>

      <main className="mx-auto w-full max-w-5xl flex-1 px-6 pt-3 pb-[calc(96px+env(safe-area-inset-bottom))]">
        {children}
      </main>

      {exitToast ? (
        <div
          role="status"
          className="fixed bottom-[calc(88px+env(safe-area-inset-bottom))] left-1/2 z-40 -translate-x-1/2 whitespace-nowrap rounded-full bg-surface border border-outline-nav px-4 py-2 text-12 text-on-surface"
        >
          Tekan sekali lagi untuk keluar
        </div>
      ) : null}

      <div className="pointer-events-none fixed inset-x-0 bottom-0 z-30 flex justify-center pb-[calc(16px+env(safe-area-inset-bottom))]">
        <nav
          aria-label="Navigasi utama"
          className="pointer-events-auto w-[92%] max-w-[420px] rounded-full bg-surface-media p-[3px]"
        >
          <div className="grid grid-cols-5 h-[50px] rounded-full bg-surface-nav border border-outline-nav">
            {NAV_TABS.map((tab) => {
              const Icon = tab.icon;
              return (
                <NavLink
                  key={tab.to}
                  to={tab.to}
                  end={tab.to === '/'}
                  className={({ isActive }) =>
                    `relative flex min-h-[48px] flex-col items-center justify-center gap-[2px] rounded-full px-1 text-10 transition-colors duration-200 ease-out hover:bg-white/[0.08] focus-visible:outline focus-visible:outline-2 focus-visible:outline-nav-active-dot focus-visible:outline-offset-2 ${
                      isActive
                        ? 'text-nav-active-label font-semibold'
                        : 'text-on-surface-muted font-medium'
                    }`
                  }
                >
                  {({ isActive }) => (
                    <>
                      <Icon
                        className={`h-5 w-5 shrink-0 ${
                          isActive ? 'text-nav-active-icon' : 'text-on-surface-muted'
                        }`}
                        strokeWidth={1.75}
                        aria-hidden="true"
                      />
                      <span className="truncate leading-[14px]">{tab.label}</span>
                      {isActive ? (
                        <span
                          aria-hidden="true"
                          className="h-1 w-1 rounded-full bg-nav-active-dot"
                        />
                      ) : null}
                    </>
                  )}
                </NavLink>
              );
            })}
          </div>
        </nav>
      </div>
    </div>
  );
}
