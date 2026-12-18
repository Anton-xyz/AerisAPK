import { useEffect, useRef, useState, type ReactNode } from 'react';
import { App as CapApp } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import {
  Activity,
  Check,
  ChevronDown,
  Cpu,
  HeartPulse,
  LayoutDashboard,
  Link2,
  Settings,
} from 'lucide-react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useBackOverlayStore } from '@/data/backOverlayStore';
import { useDeviceStore } from '@/data/deviceStore';
import { useLiveStore } from '@/data/liveStore';
import { DemoBanner, PageTransition } from '@/design';
import { FloatingChatWidget } from '@/features/assistant/FloatingChatWidget';

export interface AppShellProps {
  children: ReactNode;
}

const ENABLE_DEV_ROUTES = import.meta.env.DEV || import.meta.env.VITE_DEV_ROUTES === 'true';

const DEV_LINKS = [
  { to: '/dev/device-id', label: '/dev/device-id' },
  { to: '/dev/ui', label: '/dev/ui' },
  { to: '/dev/data', label: '/dev/data' },
  { to: '/dev/models', label: '/dev/models' },
  { to: '/dev/three', label: '/dev/three' },
] as const;

const NAV_TABS = [
  { to: '/', label: 'Overview', icon: LayoutDashboard },
  { to: '/live', label: 'Live', icon: Activity },
  { to: '/blockchain', label: 'Blockchain', icon: Link2 },
  { to: '/health', label: 'Health', icon: HeartPulse },
  { to: '/devices', label: 'Devices', icon: Cpu },
] as const;

export function AppShell({ children }: AppShellProps) {
  const demoMode = useLiveStore((s) => s.demoMode);
  const deviceId = useLiveStore((s) => s.deviceId);
  const deviceIdConfirmed = useLiveStore((s) => s.deviceIdConfirmed);
  const devices = useDeviceStore((s) => s.devices);
  const selectDevice = useDeviceStore((s) => s.selectDevice);
  const location = useLocation();
  const navigate = useNavigate();
  const isSettings = location.pathname === '/settings';
  const activeTabIndex = NAV_TABS.findIndex((tab) =>
    tab.to === '/' ? location.pathname === '/' : location.pathname.startsWith(tab.to),
  );
  const [devMenuOpen, setDevMenuOpen] = useState(false);
  const [deviceMenuOpen, setDeviceMenuOpen] = useState(false);
  const deviceMenuRef = useRef<HTMLDivElement | null>(null);
  const [exitToast, setExitToast] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const onChatOpen = (e: Event) => {
      const custom = e as CustomEvent<boolean>;
      setChatOpen(custom.detail);
    };
    window.addEventListener('aeris-chat-open', onChatOpen);
    return () => {
      window.removeEventListener('aeris-chat-open', onChatOpen);
    };
  }, []);
  const [isMorphing, setIsMorphing] = useState(false);
  const lastBackPressRef = useRef<number>(0);
  const prevTabIndexRef = useRef<number>(activeTabIndex);

  useEffect(() => {
    const prev = prevTabIndexRef.current;
    prevTabIndexRef.current = activeTabIndex;
    if (prev !== activeTabIndex && prev >= 0 && activeTabIndex >= 0) {
      setIsMorphing(true);
      const timer = window.setTimeout(() => {
        setIsMorphing(false);
      }, 360);
      return () => {
        window.clearTimeout(timer);
      };
    }
    return undefined;
  }, [activeTabIndex]);

  useEffect(() => {
    const onScroll = () => {
      setScrolled(window.scrollY > 12);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
    };
  }, []);

  // Close DEV popover on back button if open
  useEffect(() => {
    if (!devMenuOpen) return;
    return useBackOverlayStore.getState().register(() => {
      setDevMenuOpen(false);
    });
  }, [devMenuOpen]);

  // Close quick device switcher on back button, Escape, or outside click
  useEffect(() => {
    if (!deviceMenuOpen) return;
    const unregister = useBackOverlayStore.getState().register(() => {
      setDeviceMenuOpen(false);
    });
    const onPointerDown = (e: PointerEvent) => {
      if (deviceMenuRef.current && !deviceMenuRef.current.contains(e.target as Node)) {
        setDeviceMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setDeviceMenuOpen(false);
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      unregister();
      document.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [deviceMenuOpen]);

  // Android hardware back button handling
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;

    let cancelled = false;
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
      if (cancelled) {
        void h.remove();
      } else {
        handle = h;
      }
    });

    return () => {
      cancelled = true;
      if (handle) {
        void handle.remove();
      }
    };
  }, [location.pathname, navigate]);

  return (
    <div className="min-h-screen bg-bg text-on-surface flex flex-col aeris-overflow-clip">
      <header
        className={`fixed top-0 inset-x-0 z-40 border-b pt-[env(safe-area-inset-top)] transition-all duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] ${scrolled
          ? 'bg-[#0A0B0E]/65 backdrop-blur-2xl backdrop-saturate-150 border-white/10 shadow-[0_8px_28px_rgba(0,0,0,0.45)]'
          : 'bg-bg border-outline-nav'
          }`}
      >
        <div className="w-full max-w-[1440px] 2xl:max-w-[1680px] mx-auto px-4 sm:px-6 lg:px-8 h-[56px] flex items-center justify-between gap-2">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src="/aeris-logo.png"
              alt="AERIS"
              className={`h-8 sm:h-9 w-auto object-contain shrink-0 origin-left transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] brightness-125 contrast-110 drop-shadow-[0_1px_10px_rgba(120,115,255,0.35)] ${scrolled ? 'scale-[0.94]' : 'scale-100'
                }`}
            />
            {deviceIdConfirmed ? (
              <div ref={deviceMenuRef} className="relative">
                <button
                  type="button"
                  aria-expanded={deviceMenuOpen}
                  aria-haspopup="menu"
                  onClick={() => {
                    setDeviceMenuOpen((v) => !v);
                  }}
                  className="inline-flex items-center gap-1 tabular-nums rounded-[6px] bg-[#2563EB]/15 border border-[#2563EB]/25 px-2 py-1 text-10 sm:text-11 font-semibold text-[#93C5FD] hover:bg-[#2563EB]/25 active:scale-[0.97] transition-[transform,background-color] duration-150 focus-visible:outline focus-visible:outline-2 focus-visible:outline-nav-active-dot focus-visible:outline-offset-2"
                >
                  <span className="truncate max-w-[84px] sm:max-w-[140px]">{deviceId}</span>
                  <ChevronDown
                    className={`h-3 w-3 shrink-0 transition-transform duration-150 ${deviceMenuOpen ? 'rotate-180' : ''
                      }`}
                    strokeWidth={2}
                    aria-hidden="true"
                  />
                </button>

                {deviceMenuOpen ? (
                  <div
                    role="menu"
                    className="aeris-card absolute left-0 top-9 z-50 w-56 p-1.5 flex flex-col border border-borderHi shadow-[0_14px_32px_rgba(0,0,0,0.65)]"
                  >
                    <div className="px-2.5 py-1 text-10 font-medium text-on-surface-muted">
                      Pilih Perangkat ({String(devices.length)})
                    </div>
                    <div className="flex flex-col gap-0.5 max-h-56 overflow-y-auto">
                      {devices.map((dev) => {
                        const isActive = dev.id === deviceId;
                        return (
                          <button
                            key={dev.id}
                            type="button"
                            role="menuitemradio"
                            aria-checked={isActive}
                            onClick={() => {
                              selectDevice(dev.id);
                              setDeviceMenuOpen(false);
                            }}
                            className={`flex items-center justify-between gap-2 rounded-[6px] px-2.5 py-2 text-left text-12 transition-colors ${isActive
                              ? 'bg-[#2563EB]/15 text-on-surface font-semibold'
                              : 'text-nav-active-label hover:bg-white/[0.05] hover:text-on-surface'
                              }`}
                          >
                            <div className="flex flex-col min-w-0">
                              <span className="tabular-nums truncate">{dev.id}</span>
                              {dev.label ? (
                                <span className="text-10 text-on-surface-muted truncate">
                                  {dev.label}
                                </span>
                              ) : null}
                            </div>
                            {isActive ? (
                              <Check className="h-3.5 w-3.5 shrink-0 text-[#93C5FD]" strokeWidth={2} />
                            ) : null}
                          </button>
                        );
                      })}
                    </div>
                    <Link
                      to="/devices"
                      onClick={() => {
                        setDeviceMenuOpen(false);
                      }}
                      className="mt-1 border-t border-outline-nav px-2.5 py-2 text-11 font-medium text-[#93C5FD] hover:bg-white/[0.04] rounded-b-[6px]"
                    >
                      Kelola Perangkat →
                    </Link>
                  </div>
                ) : null}
              </div>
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
              className={`inline-flex h-[30px] w-[30px] items-center justify-center rounded-[6px] bg-surface border transition-colors duration-150 focus-visible:outline focus-visible:outline-2 focus-visible:outline-nav-active-dot focus-visible:outline-offset-2 ${isSettings
                ? 'border-nav-active-dot text-[#93C5FD]'
                : 'border-outline-nav text-nav-active-label hover:border-borderHi hover:text-on-surface'
                }`}
            >
              <Settings className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            </Link>
          </div>
        </div>
        {demoMode ? <DemoBanner /> : null}
      </header>

      <main className="w-full max-w-[1440px] 2xl:max-w-[1680px] mx-auto flex-1 px-4 sm:px-6 lg:px-8 pt-[calc(76px+env(safe-area-inset-top))] pb-[calc(96px+env(safe-area-inset-bottom))] sm:pb-[calc(112px+env(safe-area-inset-bottom))]">
        <PageTransition key={location.pathname}>{children}</PageTransition>
      </main>

      {exitToast ? (
        <div
          role="status"
          className="fixed bottom-[calc(88px+env(safe-area-inset-bottom))] left-1/2 z-40 -translate-x-1/2 whitespace-nowrap rounded-[8px] bg-surface border border-borderHi px-4 py-2 text-12 text-on-surface"
        >
          Tekan sekali lagi untuk keluar
        </div>
      ) : null}

      <div
        className={`fixed bottom-4 inset-x-0 z-40 justify-center px-3 sm:px-4 pb-[env(safe-area-inset-bottom)] pointer-events-none ${
          chatOpen ? 'hidden md:flex' : 'flex'
        }`}
      >
        <nav
          aria-label="Navigasi utama"
          className="pointer-events-auto relative overflow-hidden w-full max-w-[calc(100vw-24px)] sm:max-w-md rounded-full p-1.5 aeris-liquid-glass-dock"
        >
          <div className="relative grid grid-cols-5 items-center">
            {activeTabIndex >= 0 ? (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-0 left-0 w-1/5 transition-transform duration-[480ms] ease-[cubic-bezier(0.28,1.35,0.55,1)]"
                style={{ transform: `translateX(${String(activeTabIndex * 100)}%)` }}
              >
                <div
                  className={`h-full w-full rounded-full aeris-liquid-glass-pill transition-transform duration-[360ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${isMorphing ? 'scale-x-[1.14] scale-y-[0.92]' : 'scale-x-100 scale-y-100'
                    }`}
                />
              </div>
            ) : null}

            {NAV_TABS.map((tab) => {
              const Icon = tab.icon;
              return (
                <NavLink
                  key={tab.to}
                  to={tab.to}
                  end={tab.to === '/'}
                  className={({ isActive }) =>
                    `relative z-10 flex min-h-[44px] min-w-0 flex-col items-center justify-center gap-0.5 rounded-full px-1 text-[10px] sm:text-[11px] transition-[color,transform] duration-300 ease-out active:scale-[0.92] focus-visible:outline focus-visible:outline-2 focus-visible:outline-nav-active-dot focus-visible:outline-offset-2 ${isActive
                      ? 'text-white font-semibold scale-[1.06] drop-shadow-[0_1px_6px_rgba(255,255,255,0.25)]'
                      : 'text-[#B2B7C4] font-medium hover:text-[#F3F4F6]'
                    }`
                  }
                >
                  {({ isActive }) => (
                    <>
                      <Icon
                        className={`h-4 w-4 shrink-0 transition-[color,transform] duration-300 ${isActive ? 'text-white' : 'text-[#B2B7C4]'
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

      <FloatingChatWidget />
    </div>
  );
}
