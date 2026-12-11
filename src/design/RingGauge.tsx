import { useId } from 'react';
import { COLORS } from '@/design/tokens';

export type RingGaugeStatus = 'normal' | 'ok' | 'warn' | 'fault' | 'offline';

export interface RingGaugeProps {
  /** Percentage from 0 to 100. Null/undefined renders empty track + '—'. */
  value: number | null | undefined;
  centerText?: string;
  label: string;
  sublabel?: string;
  status?: RingGaugeStatus;
  size?: number;
  className?: string;
}

export function RingGauge({
  value,
  centerText,
  label,
  sublabel,
  status = 'normal',
  size = 132,
  className = '',
}: RingGaugeProps) {
  const gradId = useId();
  const hasValue = typeof value === 'number' && Number.isFinite(value);
  const clamped = hasValue ? Math.max(0, Math.min(100, value)) : 0;

  const strokeWidth = 10;
  const radius = 50;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - clamped / 100);

  const solidStroke =
    status === 'ok'
      ? COLORS.ok
      : status === 'warn'
        ? COLORS.warn
        : status === 'fault'
          ? COLORS.fault
          : status === 'offline'
            ? COLORS.textLo
            : `url(#${gradId})`;

  const displayCenter = centerText ?? (hasValue ? `${String(Math.round(clamped))}%` : '—');

  return (
    <div className={`flex flex-col items-center gap-2 ${className}`}>
      <div
        className="relative flex items-center justify-center"
        style={{ width: size, height: size }}
        role="img"
        aria-label={`${label}: ${displayCenter}`}
      >
        <svg viewBox="0 0 120 120" className="h-full w-full -rotate-90" aria-hidden="true">
          <defs>
            <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor={COLORS.violet700} />
              <stop offset="55%" stopColor={COLORS.violet500} />
              <stop offset="100%" stopColor={COLORS.violet300} />
            </linearGradient>
          </defs>
          <circle
            cx="60"
            cy="60"
            r={radius}
            fill="none"
            stroke={COLORS.line}
            strokeWidth={strokeWidth}
          />
          {hasValue && clamped > 0 ? (
            <circle
              cx="60"
              cy="60"
              r={radius}
              fill="none"
              stroke={solidStroke}
              strokeWidth={strokeWidth}
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={dashOffset}
              className="transition-[stroke-dashoffset] duration-[600ms] ease-[cubic-bezier(0.22,1,0.36,1)]"
            />
          ) : null}
        </svg>

        <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-3">
          <span
            className={`font-mono text-20 font-medium tabular-nums leading-none ${
              hasValue ? 'text-text-hi' : 'text-text-mid'
            }`}
          >
            {displayCenter}
          </span>
          {sublabel ? (
            <span className="mt-1 font-mono text-11 text-text-mid truncate max-w-full">
              {sublabel}
            </span>
          ) : null}
        </div>
      </div>

      <span className="text-11 uppercase tracking-[0.08em] text-text-mid font-medium text-center">
        {label}
      </span>
    </div>
  );
}
