import { useEffect, useRef, useState } from 'react';
import deerWalkMascot from '@/assets/deer-walk-transparent.gif';

export interface AerisBotAvatarProps {
  readonly size?: number;
  readonly online?: boolean;
  readonly isThinking?: boolean;
  readonly isOpen?: boolean;
  readonly interactiveHover?: boolean;
  readonly className?: string;
}

const MAX_BODY_TILT_DEG = 5;
const IDLE_RESET_MS = 3200;

export function AerisBotAvatar({
  size = 64,
  isThinking = false,
  interactiveHover = false,
  className = '',
}: AerisBotAvatarProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const idleTimerRef = useRef<number | null>(null);
  const bounceTimerRef = useRef<number | null>(null);

  const [hovered, setHovered] = useState(false);
  const [clickedBounce, setClickedBounce] = useState(false);
  const [bodyTiltDeg, setBodyTiltDeg] = useState(0);

  useEffect(() => {
    return () => {
      if (bounceTimerRef.current !== null) {
        window.clearTimeout(bounceTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!interactiveHover || typeof window === 'undefined') return;

    const scheduleIdleReset = () => {
      if (idleTimerRef.current !== null) {
        window.clearTimeout(idleTimerRef.current);
      }
      idleTimerRef.current = window.setTimeout(() => {
        setBodyTiltDeg(0);
      }, IDLE_RESET_MS);
    };

    const handlePointerMove = (e: PointerEvent) => {
      if (e.pointerType === 'touch') {
        setBodyTiltDeg(0);
        return;
      }

      const clientX = e.clientX;
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
      }

      rafRef.current = window.requestAnimationFrame(() => {
        const el = containerRef.current;
        if (!el) return;
        const rect = el.getBoundingClientRect();
        const cx = rect.left + rect.width / 2;
        const dx = clientX - cx;
        const tiltRatio = Math.max(-1, Math.min(1, dx / 260));
        setBodyTiltDeg(Number((tiltRatio * MAX_BODY_TILT_DEG).toFixed(2)));
        scheduleIdleReset();
      });
    };

    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
      }
      if (idleTimerRef.current !== null) {
        window.clearTimeout(idleTimerRef.current);
      }
    };
  }, [interactiveHover]);

  const handleClickReaction = () => {
    if (!interactiveHover) return;
    setClickedBounce(true);
    if (bounceTimerRef.current !== null) {
      window.clearTimeout(bounceTimerRef.current);
    }
    bounceTimerRef.current = window.setTimeout(() => {
      setClickedBounce(false);
    }, 220);
  };

  const effectiveTilt = isThinking ? -4 : interactiveHover ? bodyTiltDeg : 0;
  const scaleTransform = clickedBounce
    ? 'scale(1.1, 0.92)'
    : interactiveHover && hovered
      ? 'scale(1.08)'
      : 'scale(1)';
  const floatTransform = isThinking ? 'translateY(-2px)' : 'translateY(0px)';

  return (
    <div
      ref={containerRef}
      onMouseEnter={() => {
        if (interactiveHover) setHovered(true);
      }}
      onMouseLeave={() => {
        if (interactiveHover) setHovered(false);
      }}
      onClick={handleClickReaction}
      style={{ width: size, height: size }}
      className={`relative flex items-center justify-center select-none overflow-visible ${className}`}
      aria-hidden="true"
    >
      {interactiveHover ? (
        <span
          className={`pointer-events-none absolute inset-1 rounded-full bg-gradient-to-br from-[#7dd3fc]/30 to-[#5eead4]/25 blur-md transition-opacity duration-300 ${
            hovered || clickedBounce || isThinking ? 'opacity-100' : 'opacity-0'
          }`}
        />
      ) : null}

      <img
        src={deerWalkMascot}
        alt=""
        draggable={false}
        style={{
          width: size,
          height: size,
          transform: `${floatTransform} rotate(${String(effectiveTilt)}deg) ${scaleTransform}`,
        }}
        className={`relative h-full w-full object-contain transition-transform duration-300 ease-out drop-shadow-[0_4px_12px_rgba(125,211,252,0.28)] ${
          isThinking ? 'brightness-110' : ''
        }`}
      />
    </div>
  );
}

export default AerisBotAvatar;
