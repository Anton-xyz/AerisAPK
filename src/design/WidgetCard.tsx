import type { ReactNode } from 'react';
import type { FreshnessState } from '@/design/Metric';
import { StatusPill, type StatusKind } from '@/design/StatusPill';

export type WidgetCardStatus = FreshnessState | 'invalid' | 'fault' | 'ok' | 'warn';
export type WidgetCardSize = 'compact' | 'default' | 'hero';

export interface WidgetCardProps {
  label: string;
  value?: number | string | null;
  unit?: string;
  decimals?: number;
  status?: WidgetCardStatus;
  statusLabel?: string;
  ageLabel?: string;
  subtitle?: string;
  size?: WidgetCardSize;
  surface?: 'matte' | 'glass';
  children?: ReactNode;
  className?: string;
}

const STATUS_META: Record<WidgetCardStatus, { kind: StatusKind; label: string }> = {
  fresh: { kind: 'ok', label: 'Terbaru' },
  ok: { kind: 'ok', label: 'Normal' },
  stale: { kind: 'warn', label: 'Data Lama' },
  warn: { kind: 'warn', label: 'Perhatian' },
  offline: { kind: 'offline', label: 'Mati / Offline' },
  not_installed: { kind: 'not_installed', label: 'Belum dipasang' },
  invalid: { kind: 'fault', label: 'Bermasalah' },
  fault: { kind: 'fault', label: 'Gangguan' },
};

function formatWidgetValue(
  value: number | string | null | undefined,
  decimals: number | undefined,
  status: WidgetCardStatus | undefined,
): string {
  if (status === 'not_installed' || status === 'invalid') {
    return '—';
  }
  if (value === null || value === undefined || value === '') {
    return '—';
  }
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return '—';
    return decimals !== undefined ? value.toFixed(decimals) : String(value);
  }
  return value;
}

export function WidgetCard({
  label,
  value,
  unit,
  decimals,
  status,
  statusLabel,
  ageLabel,
  subtitle,
  size = 'default',
  surface: _surface = 'matte',
  children,
  className = '',
}: WidgetCardProps) {
  const statusMeta = status ? STATUS_META[status] : null;
  const formatted = formatWidgetValue(value, decimals, status);
  const isDimmed =
    status === 'stale' ||
    status === 'offline' ||
    status === 'not_installed' ||
    status === 'invalid';

  const surfaceClass = 'aeris-card';

  return (
    <section
      className={`${surfaceClass} p-4 flex flex-col justify-between gap-2 min-w-0 ${className}`}
    >
      <div className="flex items-start justify-between gap-2 min-w-0">
        <span className="text-12 text-on-surface font-normal leading-4">
          {label}
        </span>
        {statusMeta ? (
          <StatusPill
            status={statusMeta.kind}
            label={statusLabel ?? statusMeta.label}
            className="shrink-0"
          />
        ) : null}
      </div>

      {value !== undefined ? (
        <div className="flex items-baseline gap-1 min-w-0">
          <span
            className={`font-sans font-semibold tabular-nums leading-[28px] truncate ${
              size === 'hero' ? 'text-28' : 'text-20'
            } ${
              isDimmed || formatted === '—' ? 'text-on-surface-muted' : 'text-on-surface'
            }`}
          >
            {formatted}
          </span>
          {unit && formatted !== '—' ? (
            <span className="text-12 font-normal text-on-surface-muted shrink-0">{unit}</span>
          ) : null}
        </div>
      ) : null}

      {children ? <div className="min-w-0">{children}</div> : null}

      {subtitle || (ageLabel && (status === 'stale' || status === 'offline')) ? (
        <div className="flex items-center justify-between gap-2 text-11 text-on-surface-muted tabular-nums min-w-0">
          <span className="truncate">{subtitle ?? ''}</span>
          {ageLabel && (status === 'stale' || status === 'offline') ? (
            <span className={status === 'stale' ? 'text-warning shrink-0' : 'text-on-surface-muted shrink-0'}>
              {ageLabel}
            </span>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
