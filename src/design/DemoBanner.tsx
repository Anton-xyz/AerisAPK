import { FlaskConical } from 'lucide-react';

export interface DemoBannerProps {
  className?: string;
}

export function DemoBanner({ className = '' }: DemoBannerProps) {
  return (
    <div
      role="status"
      className={`flex items-center justify-between gap-3 border-b border-warn/40 bg-warn/10 px-4 py-1.5 text-11 text-warn ${className}`}
    >
      <div className="flex items-center gap-2 min-w-0">
        <FlaskConical className="h-3.5 w-3.5 shrink-0" strokeWidth={1.5} aria-hidden="true" />
        <span className="font-mono font-medium uppercase tracking-[0.08em] shrink-0">
          DATA SIMULASI
        </span>
        <span className="text-text-mid truncate">
          Mode Demo aktif — nilai berasal dari generator lokal, bukan sensor alat.
        </span>
      </div>
    </div>
  );
}
