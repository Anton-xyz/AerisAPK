import { OctagonAlert, RotateCw } from 'lucide-react';
import { Button } from '@/design/Button';

export interface ErrorStateProps {
  title?: string;
  message: string;
  onRetry?: () => void;
  retryLabel?: string;
  className?: string;
}

export function ErrorState({
  title = 'Gagal memuat data',
  message,
  onRetry,
  retryLabel = 'Coba lagi',
  className = '',
}: ErrorStateProps) {
  return (
    <div
      role="alert"
      className={`aeris-card flex flex-col items-start gap-3 p-4 ${className}`}
    >
      <div className="flex items-start gap-2.5">
        <OctagonAlert
          className="mt-0.5 h-4 w-4 shrink-0 text-error"
          strokeWidth={1.75}
          aria-hidden="true"
        />
        <div className="flex flex-col gap-1">
          <span className="text-13 font-semibold text-on-surface">{title}</span>
          <p className="text-12 text-on-surface-muted">{message}</p>
        </div>
      </div>
      {onRetry ? (
        <Button variant="secondary" size="sm" onClick={onRetry}>
          <RotateCw className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
          <span>{retryLabel}</span>
        </Button>
      ) : null}
    </div>
  );
}
