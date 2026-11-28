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
    defaultLabel: 'Fresh',
    classes: 'border-ok/35 bg-ok/10 text-ok',
  },
  warn: {
    icon: AlertTriangle,
    defaultLabel: 'Stale',
    classes: 'border-warn/35 bg-warn/10 text-warn',
  },
  fault: {
    icon: OctagonAlert,
    defaultLabel: 'Fault',
    classes: 'border-fault/40 bg-fault/10 text-fault',
  },
  offline: {
    icon: WifiOff,
    defaultLabel: 'Offline',
    classes: 'border-line bg-ink-800 text-text-mid',
  },
  not_installed: {
    icon: MinusCircle,
    defaultLabel: 'Belum dipasang',
    classes: 'border-line bg-ink-900 text-text-mid',
  },
};

export function StatusPill({ status, label, className = '' }: StatusPillProps) {
  const cfg = STATUS_MAP[status];
  const Icon = cfg.icon;
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-sm border px-2 py-0.5 text-11 font-medium tracking-[0.02em] whitespace-nowrap ${cfg.classes} ${className}`}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" strokeWidth={1.5} aria-hidden="true" />
      <span>{label ?? cfg.defaultLabel}</span>
    </span>
  );
}
