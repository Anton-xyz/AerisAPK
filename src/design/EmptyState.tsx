import type { ReactNode } from 'react';
import { Inbox } from 'lucide-react';

export interface EmptyStateProps {
  title: string;
  description?: string;
  icon?: ReactNode;
  className?: string;
}

export function EmptyState({ title, description, icon, className = '' }: EmptyStateProps) {
  return (
    <div className={`aeris-card flex flex-col items-start gap-2 p-4 text-left ${className}`}>
      <div className="flex items-center gap-2 text-on-surface">
        {icon ?? <Inbox className="h-4 w-4 shrink-0 text-info" strokeWidth={1.75} aria-hidden="true" />}
        <span className="text-13 font-semibold text-on-surface">{title}</span>
      </div>
      {description ? <p className="text-12 text-on-surface-muted">{description}</p> : null}
    </div>
  );
}
