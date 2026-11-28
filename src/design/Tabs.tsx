import type { ReactNode } from 'react';

export interface TabItem<T extends string = string> {
  id: T;
  label: string;
  icon?: ReactNode;
}

export interface TabsProps<T extends string = string> {
  items: ReadonlyArray<TabItem<T>>;
  value: T;
  onChange: (next: T) => void;
  className?: string;
}

export function Tabs<T extends string = string>({
  items,
  value,
  onChange,
  className = '',
}: TabsProps<T>) {
  return (
    <div
      role="tablist"
      className={`flex items-center border-b border-line overflow-x-auto ${className}`}
    >
      {items.map((item) => {
        const active = item.id === value;
        return (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => {
              onChange(item.id);
            }}
            className={`relative flex items-center gap-1.5 px-3 py-2.5 text-13 font-medium whitespace-nowrap transition-colors duration-150 ease-out focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-violet-300 ${
              active ? 'text-text-hi' : 'text-text-mid hover:text-text-hi'
            }`}
          >
            {item.icon}
            <span>{item.label}</span>
            {active ? (
              <span
                aria-hidden="true"
                className="absolute inset-x-0 bottom-0 h-[2px] bg-metallic-violet"
              />
            ) : null}
          </button>
        );
      })}
    </div>
  );
}
