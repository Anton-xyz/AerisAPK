import { useEffect, useRef, useState } from 'react';
import { StatusPill, type StatusKind } from '@/design/StatusPill';

export type FreshnessState = 'fresh' | 'stale' | 'offline' | 'not_installed';

export interface MetricProps {
  label: string;
  value: number | string | null | undefined;
  unit?: string;
  decimals?: number;
  freshness: FreshnessState;
  ageLabel?: string;
  size?: 'md' | 'lg' | 'xl';
  className?: string;
}

const FRESHNESS_TO_STATUS: Record<FreshnessState, { kind: StatusKind; label: string }> = {
  fresh: { kind: 'ok', label: 'Fresh' },
  stale: { kind: 'warn', label: 'Stale' },
  offline: { kind: 'offline', label: 'Offline' },
  not_installed: { kind: 'not_installed', label: 'Belum dipasang' },
};

const SIZE_CLASSES: Record<NonNullable<MetricProps['size']>, string> = {
  md: 'text-20',
  lg: 'text-28',
  xl: 'text-44',
};

function formatMetricValue(
  value: number | string | null | undefined,
  decimals: number | undefined,
): string {
  if (value === null || value === undefined || value === '') {
    return '—';
  }
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return '—';
    return decimals !== undefined ? value.toFixed(decimals) : String(value);
  }
  return value;
}

export function Metric({
  label,
  value,
  unit,
  decimals,
  freshness,
  ageLabel,
  size = 'lg',
  className = '',
}: MetricProps) {
  const formatted = freshness === 'not_installed' ? '—' : formatMetricValue(value, decimals);
  const prevRef = useRef<string>(formatted);
  const [flashKey, setFlashKey] = useState(0);

  useEffect(() => {
    if (prevRef.current !== formatted && formatted !== '—') {
      prevRef.current = formatted;
      setFlashKey((k) => k + 1);
    } else {
      prevRef.current = formatted;
    }
  }, [formatted]);

  const statusMeta = FRESHNESS_TO_STATUS[freshness];
  const isDimmed =
    freshness === 'stale' || freshness === 'offline' || freshness === 'not_installed';

  return (
    <div className={`flex flex-col gap-1.5 min-w-0 ${className}`}>
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <span className="text-11 uppercase tracking-[0.08em] text-text-mid font-medium">
          {label}
        </span>
        <div className="flex items-center gap-2">
          {ageLabel && freshness === 'stale' ? (
            <span className="font-mono text-11 text-warn tabular-nums">{ageLabel}</span>
          ) : null}
          <StatusPill status={statusMeta.kind} label={statusMeta.label} />
        </div>
      </div>

      <div className="flex items-baseline gap-1.5 min-w-0">
        <span
          key={flashKey}
          className={`font-mono font-medium tabular-nums tracking-tight ${SIZE_CLASSES[size]} ${
            isDimmed ? 'text-text-mid' : 'text-text-hi'
          } ${flashKey > 0 ? 'animate-value-flash' : ''}`}
        >
          {formatted}
        </span>
        {unit && formatted !== '—' ? (
          <span className="font-mono text-13 text-text-mid shrink-0">{unit}</span>
        ) : null}
      </div>
    </div>
  );
}
