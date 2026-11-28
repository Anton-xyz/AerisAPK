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
        className={`flex items-center gap-2 rounded border border-fault/50 bg-fault/10 px-3 py-2 text-fault ${className}`}
        role="status"
      >
        <OctagonAlert className="h-4 w-4 shrink-0" strokeWidth={1.5} aria-hidden="true" />
        <div className="flex flex-col">
          <span className="text-11 uppercase tracking-[0.08em] font-medium">Fase Sistem</span>
          <span className="font-mono text-13 font-medium">FAULT — Gangguan terdeteksi</span>
        </div>
      </div>
    );
  }

  if (phase === 'unknown') {
    return (
      <div
        className={`flex items-center gap-2 rounded border border-line bg-ink-800 px-3 py-2 text-text-mid ${className}`}
        role="status"
      >
        <HelpCircle className="h-4 w-4 shrink-0" strokeWidth={1.5} aria-hidden="true" />
        <div className="flex flex-col">
          <span className="text-11 uppercase tracking-[0.08em] font-medium">Fase Sistem</span>
          <span className="font-mono text-13">UNKNOWN — Menunggu status fase</span>
        </div>
      </div>
    );
  }

  return (
    <div
      className={`grid grid-cols-5 gap-1 rounded border border-line bg-ink-950 p-1 ${className}`}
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
            className={`relative flex items-center justify-center rounded-sm px-1 py-1.5 text-center transition-colors duration-150 ease-out min-w-0 ${
              isActive ? 'bg-metallic-violet text-text-hi font-medium' : 'bg-ink-900 text-text-mid'
            }`}
          >
            <span className="truncate text-11 tracking-[0.03em]">{step.label}</span>
          </div>
        );
      })}
    </div>
  );
}
