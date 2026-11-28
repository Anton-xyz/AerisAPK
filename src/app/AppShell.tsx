import { useEffect, useRef, useState, type ReactNode } from 'react';
import { App as CapApp } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { Activity, Box, HeartPulse, LayoutGrid, Settings } from 'lucide-react';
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
  { to: '/', label: 'Ringkasan', icon: LayoutGrid },
  { to: '/live', label: 'Live', icon: Activity },
  { to: '/cells', label: 'Cell', icon: Box },
  { to: '/health', label: 'Kesehatan', icon: HeartPulse },
] as const;

export function AppShell({ children }: AppShellProps) {
  const demoMode = useLiveStore((s) => s.demoMode);
  const deviceId = useLiveStore((s) => s.deviceId);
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
    <div className="min-h-screen bg-ink-950 text-text-hi flex flex-col">
      <header className="sticky top-0 z-30 border-b border-line bg-ink-900/95 pt-[env(safe-area-inset-top)]">
        <div className="mx-auto max-w-5xl px-4 h-12 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="font-mono text-13 font-medium tracking-[0.06em] text-text-hi">
              AERIS T2
            </span>
            <span className="font-mono text-11 text-text-lo truncate">{deviceId}</span>
          </div>

          <div className="flex items-center gap-1 relative">
            {ENABLE_DEV_ROUTES ? (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setDevMenuOpen((v) => !v);
                  }}
                  className="min-h-[36px] rounded-sm border border-violet-500/60 bg-ink-800 px-2.5 font-mono text-11 text-violet-300"
                >
                  DEV
                </button>
                {devMenuOpen ? (
                  <div className="absolute right-12 top-11 z-40 w-40 rounded border border-line bg-ink-900 p-1 flex flex-col">
                    {DEV_LINKS.map((item) => (
                      <Link
                        key={item.to}
                        to={item.to}
                        onClick={() => {
                          setDevMenuOpen(false);
                        }}
                        className="rounded-sm px-2.5 py-2 font-mono text-11 text-text-mid hover:bg-ink-800 hover:text-text-hi"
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
              className={`inline-flex h-11 w-11 items-center justify-center rounded-sm transition-colors duration-150 ${
                isSettings ? 'text-violet-300 bg-ink-800' : 'text-text-mid hover:text-text-hi'
              }`}
            >
              <Settings className="h-5 w-5" strokeWidth={1.5} aria-hidden="true" />
            </Link>
          </div>
        </div>
        {demoMode ? <DemoBanner /> : null}
      </header>

      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-4 pb-[calc(4.5rem+env(safe-area-inset-bottom))]">
        {children}
      </main>

      {exitToast ? (
        <div
          role="status"
          className="fixed bottom-[calc(4.25rem+env(safe-area-inset-bottom))] left-1/2 z-40 -translate-x-1/2 whitespace-nowrap rounded border border-line bg-ink-800 px-3 py-1.5 text-13 text-text-hi"
        >
          Tekan sekali lagi untuk keluar
        </div>
      ) : null}

      <nav
        aria-label="Navigasi utama"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-ink-900 pb-[env(safe-area-inset-bottom)]"
      >
        <div className="mx-auto max-w-5xl grid grid-cols-4">
          {NAV_TABS.map((tab) => {
            const Icon = tab.icon;
            return (
              <NavLink
                key={tab.to}
                to={tab.to}
                end={tab.to === '/'}
                className={({ isActive }) =>
                  `relative flex min-h-[54px] flex-col items-center justify-center gap-1 px-1 py-1.5 text-11 transition-colors duration-150 ${
                    isActive ? 'text-text-hi font-medium' : 'text-text-mid hover:text-text-hi'
                  }`
                }
              >
                {({ isActive }) => (
                  <>
                    {isActive ? (
                      <span
                        aria-hidden="true"
                        className="absolute inset-x-3 top-0 h-[2px] bg-metallic-violet"
                      />
                    ) : null}
                    <Icon className="h-4 w-4 shrink-0" strokeWidth={1.5} aria-hidden="true" />
                    <span className="truncate">{tab.label}</span>
                  </>
                )}
              </NavLink>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
