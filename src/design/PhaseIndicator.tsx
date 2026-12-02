import { HelpCircle, OctagonAlert } from 'lucide-react';
import type { Phase } from '@/data/schema';

export interface PhaseIndicatorProps {
  phase: Phase;
  className?: string;
}

const ORDERED_PHASES: ReadonlyArray<{ key: Phase; label: string }> = [
  { key: 'idle', label: 'Idle' },
  { key: 'capture', label: 'Capture' },
  { key: 'isolation', label: 'Isolation' },
  { key: 'regeneration', label: 'Regen' },
  { key: 'harvest', label: 'Harvest' },
];

export function PhaseIndicator({ phase, className = '' }: PhaseIndicatorProps) {
  if (phase === 'fault') {
    return (
      <div
        className={`flex items-center gap-2 rounded-sm bg-error/10 px-3 py-2 text-error ${className}`}
        role="status"
      >
        <OctagonAlert className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
        <div className="flex flex-col">
          <span className="text-11 font-normal">Fase Sistem</span>
          <span className="text-13 font-semibold">FAULT — Gangguan terdeteksi</span>
        </div>
      </div>
    );
  }

  if (phase === 'unknown') {
    return (
      <div
        className={`flex items-center gap-2 rounded-sm bg-bg px-3 py-2 text-on-surface-muted ${className}`}
        role="status"
      >
        <HelpCircle className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
        <div className="flex flex-col">
          <span className="text-11 font-normal">Fase Sistem</span>
          <span className="text-13 font-medium">UNKNOWN — Menunggu status fase</span>
        </div>
      </div>
    );
  }

  return (
    <div
      className={`grid grid-cols-5 gap-1 rounded-full bg-bg p-1 ${className}`}
      role="list"
      aria-label="Urutan fase operasi"
    >
      {ORDERED_PHASES.map((step) => {
        const isActive = step.key === phase;
        return (
          <div
            key={step.key}
            role="listitem"
            aria-current={isActive ? 'step' : undefined}
            className={`relative flex items-center justify-center rounded-full px-1 py-1.5 text-center transition-colors duration-200 ease-out min-w-0 ${
              isActive
                ? 'bg-nav-active-dot text-surface-nav font-semibold'
                : 'text-on-surface-muted font-medium'
            }`}
          >
            <span className="truncate text-11">{step.label}</span>
          </div>
        );
      })}
    </div>
  );
}
