import { FlaskConical } from 'lucide-react';

export interface DemoBannerProps {
  className?: string;
}

export function DemoBanner({ className = '' }: DemoBannerProps) {
  return (
    <div
      role="status"
      className={`flex items-center justify-between gap-3 bg-surface px-6 py-2 text-11 text-warning ${className}`}
    >
      <div className="flex items-center gap-2 min-w-0">
        <FlaskConical className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
        <span className="font-semibold uppercase shrink-0">DATA SIMULASI</span>
        <span className="text-on-surface truncate">
          Mode Demo aktif — nilai berasal dari generator lokal, bukan sensor alat.
        </span>
      </div>
    </div>
  );
}
