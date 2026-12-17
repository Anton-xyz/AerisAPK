import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { Sun } from 'lucide-react';
import type { LedAnimationMode } from '@/data/schema';

const LED_ANIMATIONS: ReadonlyArray<{ readonly mode: LedAnimationMode; readonly label: string }> = [
  { mode: 'meteor', label: 'Meteor' },
  { mode: 'breathing', label: 'Breathing' },
  { mode: 'solid', label: 'Solid' },
  { mode: 'scanner', label: 'Scanner' },
  { mode: 'rainbow', label: 'Rainbow' },
  { mode: 'off', label: 'Mati' },
];

export interface LiquidGlassLedSliderProps {
  readonly value: number;
  readonly animation?: LedAnimationMode;
  readonly disabled?: boolean;
  readonly statusHint?: string;
  readonly onDragStart?: () => void;
  readonly onChange: (nextValue: number) => void;
  readonly onChangeEnd?: (finalValue: number) => void;
  readonly onAnimationChange?: (mode: LedAnimationMode) => void;
  readonly onBlockedInteract?: () => void;
}

const MIN_BRIGHTNESS = 0;
const MAX_BRIGHTNESS = 255;

function clampBrightness(val: number): number {
  if (!Number.isFinite(val)) return MIN_BRIGHTNESS;
  return Math.max(MIN_BRIGHTNESS, Math.min(MAX_BRIGHTNESS, Math.round(val)));
}

export function LiquidGlassLedSlider({
  value,
  animation = 'meteor',
  disabled = false,
  statusHint,
  onDragStart,
  onChange,
  onChangeEnd,
  onAnimationChange,
  onBlockedInteract,
}: LiquidGlassLedSliderProps) {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const draggingRef = useRef(false);
  const rafIdRef = useRef<number | null>(null);
  const pendingClientXRef = useRef<number>(0);
  const [isDragging, setIsDragging] = useState(false);
  const latestValueRef = useRef(clampBrightness(value));

  const clampedValue = clampBrightness(value);
  latestValueRef.current = clampedValue;
  const ratio = clampedValue / MAX_BRIGHTNESS;
  const percent = ratio * 100;
  const percentLabel = Math.round(percent);

  useEffect(() => {
    return () => {
      if (rafIdRef.current !== null) {
        window.cancelAnimationFrame(rafIdRef.current);
      }
    };
  }, []);

  const valueFromClientX = (clientX: number): number => {
    const track = trackRef.current;
    if (!track) return latestValueRef.current;
    const rect = track.getBoundingClientRect();
    if (rect.width <= 0) return latestValueRef.current;
    const normalized = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    return clampBrightness(normalized * MAX_BRIGHTNESS);
  };

  const handlePointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (disabled) {
      onBlockedInteract?.();
      return;
    }
    e.preventDefault();
    draggingRef.current = true;
    setIsDragging(true);
    onDragStart?.();
    e.currentTarget.setPointerCapture(e.pointerId);
    const next = valueFromClientX(e.clientX);
    latestValueRef.current = next;
    onChange(next);
  };

  const handlePointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current || disabled) return;
    pendingClientXRef.current = e.clientX;
    if (rafIdRef.current !== null) return;
    rafIdRef.current = window.requestAnimationFrame(() => {
      rafIdRef.current = null;
      if (!draggingRef.current) return;
      const next = valueFromClientX(pendingClientXRef.current);
      if (next !== latestValueRef.current) {
        latestValueRef.current = next;
        onChange(next);
      }
    });
  };

  const finishDrag = (e: PointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current) return;
    draggingRef.current = false;
    setIsDragging(false);
    if (rafIdRef.current !== null) {
      window.cancelAnimationFrame(rafIdRef.current);
      rafIdRef.current = null;
    }
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    const finalVal = valueFromClientX(e.clientX);
    latestValueRef.current = finalVal;
    onChange(finalVal);
    onChangeEnd?.(finalVal);
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (disabled) {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        onBlockedInteract?.();
      }
      return;
    }
    let next: number | null = null;
    const step = e.shiftKey ? 15 : 5;
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
      next = clampBrightness(clampedValue + step);
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
      next = clampBrightness(clampedValue - step);
    } else if (e.key === 'Home') {
      next = MIN_BRIGHTNESS;
    } else if (e.key === 'End') {
      next = MAX_BRIGHTNESS;
    }
    if (next !== null) {
      e.preventDefault();
      latestValueRef.current = next;
      onChange(next);
      onChangeEnd?.(next);
    }
  };

  return (
    <section
      style={{
        background: 'rgba(255, 255, 255, 0.03)',
        border: '1px solid rgba(255, 255, 255, 0.06)',
        backdropFilter: 'blur(20px)',
        WebkitBackdropFilter: 'blur(20px)',
        borderRadius: '16px',
        padding: '16px',
      }}
      className="flex flex-col gap-3"
    >
      <div className="flex items-center justify-between gap-2">
        <span
          style={{ color: 'rgba(255, 255, 255, 0.72)', fontWeight: 500 }}
          className="text-12 font-medium truncate"
        >
          Kontrol LED
        </span>
        <span
          style={{ color: 'rgba(255, 255, 255, 0.80)', fontWeight: 500 }}
          className="text-12 font-medium tabular-nums shrink-0"
        >
          {String(percentLabel)}%
        </span>
      </div>

      <div
        ref={trackRef}
        role="slider"
        tabIndex={disabled ? -1 : 0}
        aria-label="Kontrol LED"
        aria-valuemin={MIN_BRIGHTNESS}
        aria-valuemax={MAX_BRIGHTNESS}
        aria-valuenow={clampedValue}
        aria-disabled={disabled}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={finishDrag}
        onPointerCancel={finishDrag}
        onKeyDown={handleKeyDown}
        style={{
          height: '38px',
          borderRadius: '9999px',
          border: 'none',
          background: 'rgba(255, 255, 255, 0.08)',
          boxShadow: 'inset 0 1px 3px rgba(0, 0, 0, 0.45)',
          overflow: 'hidden',
          touchAction: 'none',
          opacity: disabled ? 0.5 : 1,
          transform: `scale(${isDragging ? '1.015' : '1'})`,
          transition: 'transform 180ms cubic-bezier(0.22, 1, 0.36, 1)',
          willChange: 'transform',
        }}
        className={`relative w-full select-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-nav-active-dot focus-visible:outline-offset-2 ${
          disabled ? 'cursor-not-allowed' : 'cursor-pointer'
        }`}
      >
        <div
          aria-hidden="true"
          style={{
            position: 'absolute',
            top: 0,
            bottom: 0,
            left: 0,
            width: '100%',
            background:
              'linear-gradient(90deg, rgba(255, 255, 255, 0.65) 0%, rgba(255, 255, 255, 0.92) 100%)',
            borderRadius: '9999px',
            border: 'none',
            boxShadow:
              clampedValue > 0
                ? `0 0 ${String(Math.round(ratio * 18))}px rgba(255, 255, 255, ${(0.18 + 0.22 * ratio).toFixed(2)})`
                : 'none',
            transformOrigin: 'left center',
            transform: `scaleX(${String(ratio)})`,
            transition: isDragging
              ? 'none'
              : 'transform 280ms cubic-bezier(0.22, 1, 0.36, 1), color 180ms ease',
            willChange: 'transform',
            pointerEvents: 'none',
          }}
        />

        <div
          aria-hidden="true"
          style={{
            position: 'absolute',
            top: 0,
            bottom: 0,
            left: '12px',
            display: 'flex',
            alignItems: 'center',
            pointerEvents: 'none',
          }}
        >
          <Sun
            size={15}
            strokeWidth={2}
            style={{
              color: percent > 12 ? '#0b0f19' : 'rgba(255, 255, 255, 0.65)',
              transform: `rotate(${String(Number((ratio * 240).toFixed(1)))}deg) scale(${isDragging ? '1.15' : '1'})`,
              filter:
                percent > 25
                  ? `drop-shadow(0 0 ${String(Math.round(ratio * 8))}px rgba(255, 255, 255, ${(0.35 * ratio).toFixed(2)}))`
                  : 'none',
              transition: isDragging
                ? 'none'
                : 'transform 280ms cubic-bezier(0.22, 1, 0.36, 1), color 180ms ease',
              willChange: 'transform',
            }}
          />
        </div>
      </div>

      <div
        role="group"
        aria-label="Mode Animasi LED"
        className="grid grid-cols-3 sm:grid-cols-6 gap-2"
      >
        {LED_ANIMATIONS.map(({ mode, label }) => {
          const isActive = animation === mode;
          return (
            <button
              key={mode}
              type="button"
              aria-pressed={isActive}
              onClick={() => {
                if (disabled) {
                  onBlockedInteract?.();
                  return;
                }
                onAnimationChange?.(mode);
              }}
              className={`inline-flex items-center justify-center min-h-[40px] px-2.5 py-1.5 rounded-[8px] text-12 truncate transition-[transform,filter,background-color,border-color] duration-150 ease-out active:scale-[0.97] focus-visible:outline focus-visible:outline-2 focus-visible:outline-nav-active-dot focus-visible:outline-offset-2 ${
                isActive
                  ? 'btn-violet-gradient border border-transparent text-[#FFFFFF] font-semibold hover:brightness-110 active:brightness-95'
                  : 'bg-[#161922] border border-borderHi text-on-surface font-medium hover:bg-[#1C202B] hover:border-[#3A3F54] active:bg-[#222634]'
              } ${disabled ? 'opacity-[0.38] cursor-not-allowed' : 'cursor-pointer'}`}
            >
              {label}
            </button>
          );
        })}
      </div>

      {statusHint ? (
        <p style={{ color: 'rgba(255, 255, 255, 0.55)' }} className="text-10">
          {statusHint}
        </p>
      ) : null}
    </section>
  );
}
