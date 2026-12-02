import {
  AlertTriangle,
  CheckCircle2,
  MinusCircle,
  OctagonAlert,
  WifiOff,
  type LucideIcon,
} from 'lucide-react';

export type StatusKind = 'ok' | 'warn' | 'fault' | 'offline' | 'not_installed';

export interface StatusPillProps {
  status: StatusKind;
  label?: string;
  className?: string;
}

interface StatusConfig {
  icon: LucideIcon;
  defaultLabel: string;
  classes: string;
}

const STATUS_MAP: Record<StatusKind, StatusConfig> = {
  ok: {
    icon: CheckCircle2,
    defaultLabel: 'Online',
    classes: 'bg-success/10 text-success',
  },
  warn: {
    icon: AlertTriangle,
    defaultLabel: 'Stale',
    classes: 'bg-warning/10 text-warning',
  },
  fault: {
    icon: OctagonAlert,
    defaultLabel: 'Fault',
    classes: 'bg-error/10 text-error',
  },
  offline: {
    icon: WifiOff,
    defaultLabel: 'Offline',
    classes: 'bg-white/[0.04] text-on-surface-muted',
  },
  not_installed: {
    icon: MinusCircle,
    defaultLabel: 'Belum dipasang',
    classes: 'bg-white/[0.04] text-on-surface-muted',
  },
};

export function StatusPill({ status, label, className = '' }: StatusPillProps) {
  const cfg = STATUS_MAP[status];
  const Icon = cfg.icon;
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-sm px-2 py-0.5 text-11 font-medium whitespace-nowrap ${cfg.classes} ${className}`}
    >
      <Icon className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
      <span>{label ?? cfg.defaultLabel}</span>
    </span>
  );
}
