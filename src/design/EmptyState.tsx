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
    <div
      className={`flex flex-col items-start gap-2 rounded border border-line bg-ink-900 p-4 text-left ${className}`}
    >
      <div className="flex items-center gap-2 text-text-mid">
        {icon ?? <Inbox className="h-4 w-4 shrink-0" strokeWidth={1.5} aria-hidden="true" />}
        <span className="text-13 font-medium text-text-hi">{title}</span>
      </div>
      {description ? <p className="text-13 text-text-mid">{description}</p> : null}
    </div>
  );
}
