import { HelpCircle, OctagonAlert } from 'lucide-react';
import type { Phase, PhaseDetail } from '@/data/schema';

export interface PhaseIndicatorProps {
  phase: Phase;
  phaseDetail?: PhaseDetail | 'unknown' | 'fault';
  className?: string;
}

const ORDERED_PHASES: ReadonlyArray<{ key: Phase; label: string }> = [
  { key: 'capture', label: 'Absorb' },
  { key: 'regeneration', label: 'Regen' },
  { key: 'isolation', label: 'Pendinginan' },
  { key: 'harvest', label: 'Harvest' },
  { key: 'idle', label: 'Istirahat' },
];

const ORDERED_DETAIL_PHASES: ReadonlyArray<{
  key: 'absorb' | 'regen' | 'cooling' | 'harvest' | 'rest';
  label: string;
}> = [
  { key: 'absorb', label: 'Absorb' },
  { key: 'regen', label: 'Regen' },
  { key: 'cooling', label: 'Cooling' },
  { key: 'harvest', label: 'Harvest' },
  { key: 'rest', label: 'Rest' },
];

export function PhaseIndicator({ phase, phaseDetail, className = '' }: PhaseIndicatorProps) {
  const effectiveFault = phaseDetail === 'fault' || (phaseDetail === undefined && phase === 'fault');
  const effectiveUnknown =
    phaseDetail === 'unknown' || (phaseDetail === undefined && phase === 'unknown');

  if (effectiveFault) {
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

  if (effectiveUnknown) {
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

  if (phaseDetail !== undefined) {
    const normalized = phaseDetail === 'standby' ? 'idle' : phaseDetail;
    return (
      <div
        className={`grid grid-cols-5 gap-1 rounded-[8px] bg-bg border border-outline-nav p-1 ${className}`}
        role="list"
        aria-label="Urutan 5 fase siklus"
      >
        {ORDERED_DETAIL_PHASES.map((step) => {
          const isActive = step.key === normalized;
          return (
            <div
              key={step.key}
              role="listitem"
              aria-current={isActive ? 'step' : undefined}
              className={`relative flex items-center justify-center rounded-[6px] px-1 py-1.5 text-center transition-colors duration-150 ease-out min-w-0 ${
                isActive
                  ? 'btn-violet-gradient text-[#FFFFFF] font-semibold'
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

  return (
    <div
      className={`grid grid-cols-5 gap-1 rounded-[8px] bg-bg border border-outline-nav p-1 ${className}`}
      role="list"
      aria-label="Urutan 5 fase siklus"
    >
      {ORDERED_PHASES.map((step) => {
        const isActive = step.key === phase;
        return (
          <div
            key={step.key}
            role="listitem"
            aria-current={isActive ? 'step' : undefined}
            className={`relative flex items-center justify-center rounded-[6px] px-1 py-1.5 text-center transition-colors duration-150 ease-out min-w-0 ${
              isActive
                ? 'btn-violet-gradient text-[#FFFFFF] font-semibold'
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
