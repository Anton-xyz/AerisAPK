export type StatusKind = 'ok' | 'warn' | 'fault' | 'offline' | 'not_installed';

export interface StatusPillProps {
  status: StatusKind;
  label?: string;
  className?: string;
}

interface StatusConfig {
  defaultLabel: string;
  dotClass: string;
  textClass: string;
}

const STATUS_MAP: Record<StatusKind, StatusConfig> = {
  ok: {
    defaultLabel: 'Online',
    dotClass: 'bg-success',
    textClass: 'text-success',
  },
  warn: {
    defaultLabel: 'Stale',
    dotClass: 'bg-warning',
    textClass: 'text-warning',
  },
  fault: {
    defaultLabel: 'Fault',
    dotClass: 'bg-error',
    textClass: 'text-error',
  },
  offline: {
    defaultLabel: 'Offline',
    dotClass: 'bg-on-surface-muted',
    textClass: 'text-nav-active-label',
  },
  not_installed: {
    defaultLabel: 'Belum dipasang',
    dotClass: 'bg-on-surface-muted',
    textClass: 'text-on-surface-muted',
  },
};

export function StatusPill({ status, label, className = '' }: StatusPillProps) {
  const cfg = STATUS_MAP[status];
  return (
    <span
      className={`inline-flex items-center gap-1.5 text-11 font-medium whitespace-nowrap ${cfg.textClass} ${className}`}
    >
      <span
        className={`h-1.5 w-1.5 rounded-full shrink-0 ${cfg.dotClass} ${
          status === 'ok' ? 'animate-live-breath' : ''
        }`}
        aria-hidden="true"
      />
      <span>{label ?? cfg.defaultLabel}</span>
    </span>
  );
}
