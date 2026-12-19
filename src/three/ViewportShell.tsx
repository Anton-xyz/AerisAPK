import { Component, useEffect, useRef, useState, type ReactNode } from 'react';
import { Layers, RotateCcw } from 'lucide-react';
import { DemoBanner, StatusPill } from '@/design';
import type { FreshnessState } from '@/design';

interface WebGLErrorBoundaryProps {
  children: ReactNode;
  fallback?: ReactNode;
}

interface WebGLErrorBoundaryState {
  hasError: boolean;
}

export class WebGLErrorBoundary extends Component<
  WebGLErrorBoundaryProps,
  WebGLErrorBoundaryState
> {
  state: WebGLErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): WebGLErrorBoundaryState {
    return { hasError: true };
  }

  render() {
    if (this.state.hasError) {
      return (
        this.props.fallback ?? (
          <div className="flex h-full w-full items-center justify-center p-4 text-center text-12 text-on-surface-muted">
            Tampilan 3D tidak tersedia pada perangkat atau browser ini.
          </div>
        )
      );
    }
    return this.props.children;
  }
}

export interface ViewportShellProps {
  demoMode: boolean;
  freshness: FreshnessState;
  ageLabel?: string;
  exploded?: boolean;
  onToggleExplode?: () => void;
  onResetCamera: () => void;
  overlayBottomLeft?: ReactNode;
  toolbarExtra?: ReactNode;
  showFps?: boolean;
  heightClassName?: string;
  children: (ctx: {
    isVisible: boolean;
    onUserInteract: () => void;
    fpsRef: React.RefObject<HTMLSpanElement>;
  }) => ReactNode;
}

export function ViewportShell({
  demoMode,
  freshness,
  ageLabel,
  exploded = false,
  onToggleExplode,
  onResetCamera,
  overlayBottomLeft,
  toolbarExtra,
  showFps = false,
  heightClassName = 'h-[420px] md:h-[520px]',
  children,
}: ViewportShellProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [inView, setInView] = useState(true);
  const [docVisible, setDocVisible] = useState(() =>
    typeof document !== 'undefined' ? document.visibilityState !== 'hidden' : true,
  );
  const lastInteractRef = useRef<number>(Date.now());
  const fpsRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry) {
          setInView(entry.isIntersecting);
        }
      },
      { threshold: 0.05 },
    );
    io.observe(el);
    return () => {
      io.disconnect();
    };
  }, []);

  useEffect(() => {
    const onVis = () => {
      setDocVisible(document.visibilityState !== 'hidden');
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      document.removeEventListener('visibilitychange', onVis);
    };
  }, []);

  const isVisible = inView && docVisible;

  const onUserInteract = () => {
    lastInteractRef.current = Date.now();
  };

  return (
    <div
      ref={containerRef}
      onPointerDown={onUserInteract}
      onWheel={onUserInteract}
      onDoubleClick={onResetCamera}
      className={`relative w-full overflow-hidden rounded-card bg-surface-media select-none ${heightClassName}`}
    >
      {demoMode ? (
        <div className="absolute inset-x-0 top-0 z-20">
          <DemoBanner />
        </div>
      ) : null}

      {/* Freshness / Stale / Offline status & FPS badge in viewport */}
      <div
        className={`pointer-events-none absolute left-3 z-10 flex items-center gap-2 ${
          demoMode ? 'top-10' : 'top-3'
        }`}
      >
        {showFps ? (
          <span
            ref={fpsRef}
            className="rounded-[6px] border border-[#1E202B] bg-[#111318]/85 px-2 py-0.5 text-10 font-medium tabular-nums text-nav-active-label"
          >
            60 FPS
          </span>
        ) : null}
        {freshness === 'stale' ? (
          <StatusPill status="warn" label={`Data stale · ${ageLabel ?? '—'}`} />
        ) : freshness === 'offline' ? (
          <StatusPill status="offline" label="Perangkat offline" />
        ) : null}
        {!isVisible ? (
          <span className="rounded-sm border border-line bg-ink-900/90 px-2 py-0.5 font-mono text-11 text-text-lo">
            Render dijeda
          </span>
        ) : null}
      </div>

      {/* Bottom-left selection / part info overlay */}
      {overlayBottomLeft ? (
        <div className="absolute bottom-3 left-3 z-10 max-w-[280px]">{overlayBottomLeft}</div>
      ) : null}

      {/* Bottom-right compact toolbar */}
      <div className="absolute bottom-3 right-3 z-10 flex flex-wrap items-center justify-end gap-1.5">
        {toolbarExtra}
        {onToggleExplode ? (
          <button
            type="button"
            onClick={onToggleExplode}
            className={`inline-flex min-h-[40px] items-center gap-1 rounded-sm border px-2.5 py-1 text-11 font-medium transition-[transform,colors,border-color] duration-150 ease-out active:scale-[0.97] ${
              exploded
                ? 'border-violet-500 bg-ink-800 text-text-hi'
                : 'border-line bg-ink-900/90 text-text-mid hover:text-text-hi hover:border-[#3A3F54]'
            }`}
          >
            <Layers className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
            <span>{exploded ? 'Satukan' : 'Urai'}</span>
          </button>
        ) : null}

        <button
          type="button"
          onClick={onResetCamera}
          title="Reset kamera (atau ketuk ganda)"
          className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center gap-1 rounded-sm border border-line bg-ink-900/90 px-2 py-1 text-11 text-text-mid hover:text-text-hi hover:border-[#3A3F54] transition-[transform,colors,border-color] duration-150 ease-out active:scale-[0.97]"
        >
          <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
        </button>
      </div>

      {/* Canvas wrapper with CSS filter for stale/offline desaturation */}
      <div
        className="h-full w-full transition-[filter] duration-[180ms] ease-out"
        style={{
          filter:
            freshness === 'stale'
              ? 'saturate(0.5)'
              : freshness === 'offline'
                ? 'saturate(0.3) brightness(0.85)'
                : 'none',
        }}
      >
        {children({ isVisible, onUserInteract, fpsRef })}
      </div>
    </div>
  );
}
