import type { ReactNode } from 'react';

export interface PanelProps {
  title?: string;
  rightSlot?: ReactNode;
  children: ReactNode;
  className?: string;
}

export function Panel({ title, rightSlot, children, className = '' }: PanelProps) {
  return (
    <section className={`rounded border border-line bg-ink-900 min-w-0 ${className}`}>
      {title || rightSlot ? (
        <header className="flex items-center justify-between gap-2 border-b border-line px-4 py-2.5">
          {title ? (
            <h2 className="text-11 font-medium uppercase tracking-[0.08em] text-text-mid truncate">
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
