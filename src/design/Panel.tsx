import type { ReactNode } from 'react';

export interface PanelProps {
  title?: string;
  rightSlot?: ReactNode;
  children: ReactNode;
  className?: string;
}

export function Panel({ title, rightSlot, children, className = '' }: PanelProps) {
  return (
    <section className={`aeris-card min-w-0 ${className}`}>
      {title || rightSlot ? (
        <header className="flex items-center justify-between gap-2 px-4 pt-4 pb-2">
          {title ? (
            <h2 className="text-12 font-medium text-on-surface truncate">
              {title}
            </h2>
          ) : (
            <span />
          )}
          {rightSlot ? <div className="shrink-0">{rightSlot}</div> : null}
        </header>
      ) : null}
      <div className="p-4">{children}</div>
    </section>
  );
}
