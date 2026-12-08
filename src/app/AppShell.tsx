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
  const activeTabIndex = NAV_TABS.findIndex((tab) =>
    tab.to === '/' ? location.pathname === '/' : location.pathname.startsWith(tab.to),
  );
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
    <div className="min-h-screen bg-bg text-on-surface flex flex-col overflow-x-hidden">
      <header className="sticky top-0 z-30 bg-bg/95 backdrop-blur-sm border-b border-outline-nav pt-[env(safe-area-inset-top)]">
        <div className="w-full max-w-[1440px] 2xl:max-w-[1680px] mx-auto px-4 sm:px-6 lg:px-8 h-[56px] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 sm:gap-2.5 min-w-0">
            <span className="text-[14px] sm:text-[15px] font-bold tracking-[0.04em] text-on-surface whitespace-nowrap">
              AERIS T2
            </span>
            {deviceIdConfirmed ? (
              <span className="tabular-nums rounded-[4px] bg-[#635BFF]/15 px-1.5 sm:px-2 py-0.5 text-10 sm:text-11 font-semibold text-[#9A96FF] truncate max-w-[96px] sm:max-w-none">
                {deviceId}
              </span>
            ) : null}
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 relative shrink-0">
            {ENABLE_DEV_ROUTES ? (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setDevMenuOpen((v) => !v);
                  }}
                  className="h-[30px] rounded-[6px] bg-surface border border-outline-nav px-2.5 text-11 font-semibold text-nav-active-label transition-colors duration-150 hover:border-borderHi hover:text-on-surface focus-visible:outline focus-visible:outline-2 focus-visible:outline-nav-active-dot focus-visible:outline-offset-2"
                >
                  DEV
                </button>
                {devMenuOpen ? (
                  <div className="aeris-card absolute right-10 top-9 z-40 w-40 p-1.5 flex flex-col border border-borderHi">
                    {DEV_LINKS.map((item) => (
                      <Link
                        key={item.to}
                        to={item.to}
                        onClick={() => {
                          setDevMenuOpen(false);
                        }}
                        className="rounded-[6px] px-3 py-2 text-12 text-on-surface hover:bg-white/[0.06]"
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
              className={`inline-flex h-[30px] w-[30px] items-center justify-center rounded-[6px] bg-surface border transition-colors duration-150 focus-visible:outline focus-visible:outline-2 focus-visible:outline-nav-active-dot focus-visible:outline-offset-2 ${
                isSettings
                  ? 'border-nav-active-dot text-[#B4B0FF]'
                  : 'border-outline-nav text-nav-active-label hover:border-borderHi hover:text-on-surface'
              }`}
            >
              <Settings className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            </Link>
          </div>
        </div>
        {demoMode ? <DemoBanner /> : null}
      </header>

      <main className="w-full max-w-[1440px] 2xl:max-w-[1680px] mx-auto flex-1 px-4 sm:px-6 lg:px-8 pt-5 pb-[calc(96px+env(safe-area-inset-bottom))] sm:pb-[calc(112px+env(safe-area-inset-bottom))]">
        {children}
      </main>

      {exitToast ? (
        <div
          role="status"
          className="fixed bottom-[calc(88px+env(safe-area-inset-bottom))] left-1/2 z-40 -translate-x-1/2 whitespace-nowrap rounded-[8px] bg-surface border border-borderHi px-4 py-2 text-12 text-on-surface"
        >
          Tekan sekali lagi untuk keluar
        </div>
      ) : null}

      <div className="fixed bottom-4 inset-x-0 z-40 flex justify-center px-3 sm:px-4 pb-[env(safe-area-inset-bottom)] pointer-events-none">
        <nav
          aria-label="Navigasi utama"
          className="pointer-events-auto w-full max-w-[calc(100vw-24px)] sm:max-w-md rounded-full bg-[#111318]/95 backdrop-blur-md border border-[#2D3142] p-1.5 shadow-[0_10px_28px_rgba(0,0,0,0.65)]"
        >
          <div className="relative grid grid-cols-5 items-center">
            {activeTabIndex >= 0 ? (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-0 left-0 w-1/5 rounded-full bg-[#635BFF]/18 border border-[#635BFF]/45 transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]"
                style={{ transform: `translateX(${String(activeTabIndex * 100)}%)` }}
              />
            ) : null}

            {NAV_TABS.map((tab) => {
              const Icon = tab.icon;
              return (
                <NavLink
                  key={tab.to}
                  to={tab.to}
                  end={tab.to === '/'}
                  className={({ isActive }) =>
                    `relative z-10 flex min-h-[44px] min-w-0 flex-col items-center justify-center gap-0.5 rounded-full px-1 text-[10px] sm:text-[11px] transition-colors duration-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-nav-active-dot focus-visible:outline-offset-2 ${
                      isActive
                        ? 'text-[#F3F4F6] font-semibold'
                        : 'text-[#8A8F9E] font-medium hover:text-[#F3F4F6]'
                    }`
                  }
                >
                  {({ isActive }) => (
                    <>
                      <Icon
                        className={`h-4 w-4 shrink-0 transition-colors duration-200 ${
                          isActive ? 'text-[#F3F4F6]' : 'text-[#8A8F9E]'
                        }`}
                        strokeWidth={1.75}
                        aria-hidden="true"
                      />
                      <span className="max-w-full truncate leading-tight">{tab.label}</span>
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
