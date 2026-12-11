import { useEffect, useRef, useState, type ReactNode } from 'react';

function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

export interface PageTransitionProps {
  children: ReactNode;
  className?: string;
}

/** Smooth Apple-ease crossfade + 8px vertical lift on route change. */
export function PageTransition({ children, className = '' }: PageTransitionProps) {
  return <div className={`animate-aeris-page ${className}`}>{children}</div>;
}

export interface StaggerItemProps {
  index?: number;
  children: ReactNode;
  className?: string;
}

/** Staggered card reveal (45ms per index, 10px lift) for initial page mount. */
export function StaggerItem({ index = 0, children, className = '' }: StaggerItemProps) {
  return (
    <div
      className={`animate-aeris-card ${className}`}
      style={{ animationDelay: `${String(Math.min(index, 8) * 45)}ms` }}
    >
      {children}
    </div>
  );
}

export interface ScrollRevealProps {
  children: ReactNode;
  className?: string;
}

/** Lightweight IntersectionObserver reveal (once, -40px bottom margin) for below-the-fold cards. */
export function ScrollReveal({ children, className = '' }: ScrollRevealProps) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [visible, setVisible] = useState(() => prefersReducedMotion());

  useEffect(() => {
    if (visible) return;
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      setVisible(true);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry?.isIntersecting) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { rootMargin: '0px 0px -40px 0px', threshold: 0.01 },
    );
    observer.observe(el);

    return () => {
      observer.disconnect();
    };
  }, [visible]);

  return (
    <div
      ref={ref}
      className={`transition-[opacity,transform] duration-[440ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
        visible ? 'opacity-100 translate-y-0 scale-100' : 'opacity-0 translate-y-[8px] scale-[0.992]'
      } ${className}`}
    >
      {children}
    </div>
  );
}

export interface LiveValueProps {
  valueKey: string | number | null | undefined;
  children: ReactNode;
  className?: string;
}

/** Subtle GPU opacity tick when telemetry value updates, preserving tabular-nums layout. */
export function LiveValue({ valueKey, children, className = '' }: LiveValueProps) {
  const prevRef = useRef(valueKey);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (prevRef.current !== valueKey) {
      prevRef.current = valueKey;
      setTick((t) => t + 1);
    }
  }, [valueKey]);

  return (
    <span
      key={tick}
      className={`inline-block tabular-nums ${tick > 0 ? 'animate-value-flash' : ''} ${className}`}
    >
      {children}
    </span>
  );
}
