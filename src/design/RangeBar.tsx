import { COLORS } from '@/design/tokens';

export interface RangeBarProps {
  label: string;
  value: number | null | undefined;
  min: number;
  max: number;
  unit?: string;
  decimals?: number;
  warnAbove?: number;
  faultAbove?: number;
  className?: string;
}

export function RangeBar({
  label,
  value,
  min,
  max,
  unit = '',
  decimals = 1,
  warnAbove,
  faultAbove,
  className = '',
}: RangeBarProps) {
  const hasValue = typeof value === 'number' && Number.isFinite(value);
  const span = max > min ? max - min : 1;
  const pct = hasValue ? Math.max(0, Math.min(100, ((value - min) / span) * 100)) : 0;

  let fillColor: string = COLORS.brandPurple;
  let dotColor: string = COLORS.brandPurple;
  if (hasValue) {
    if (faultAbove !== undefined && value >= faultAbove) {
      fillColor = COLORS.error;
      dotColor = COLORS.error;
    } else if (warnAbove !== undefined && value >= warnAbove) {
      fillColor = COLORS.warning;
      dotColor = COLORS.warning;
    }
  }

  return (
    <div className={`flex flex-col gap-2 min-w-0 ${className}`}>
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-12 text-on-surface font-normal">
          {label}
        </span>
        <span className="text-15 font-semibold tabular-nums text-on-surface">
          {hasValue ? `${value.toFixed(decimals)}${unit ? ` ${unit}` : ''}` : '—'}
        </span>
      </div>

      <div
        className="relative h-2 w-full rounded-full bg-bg overflow-visible"
        role="progressbar"
        aria-label={label}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={hasValue ? value : undefined}
      >
        {hasValue ? (
          <>
            <div
              className="h-full rounded-full transition-[width,background-color] duration-[600ms] ease-[cubic-bezier(0.22,1,0.36,1)]"
              style={{
                width: `${String(pct)}%`,
                backgroundColor: fillColor,
              }}
            />
            <span
              className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 h-3.5 w-3.5 rounded-full border-2 border-bg transition-[left,background-color] duration-[600ms] ease-[cubic-bezier(0.22,1,0.36,1)]"
              style={{ left: `${String(pct)}%`, backgroundColor: dotColor }}
            />
          </>
        ) : null}
      </div>

      <div className="flex items-center justify-between text-11 text-on-surface-muted tabular-nums">
        <span>
          {String(min)}
          {unit ? ` ${unit}` : ''}
        </span>
        <span>
          {String(max)}
          {unit ? ` ${unit}` : ''}
        </span>
      </div>
    </div>
  );
}
