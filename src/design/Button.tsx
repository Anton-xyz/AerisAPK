import type { ButtonHTMLAttributes, ReactNode } from 'react';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary';
  size?: 'sm' | 'md';
  children: ReactNode;
}

export function Button({
  variant = 'secondary',
  size = 'md',
  className = '',
  type = 'button',
  children,
  ...rest
}: ButtonProps) {
  const sizeClass = size === 'sm' ? 'min-h-[40px] px-4 py-2 text-12' : 'min-h-[48px] px-5 py-2.5 text-13';
  const variantClass =
    variant === 'primary'
      ? 'bg-nav-active-dot text-surface-nav font-semibold hover:brightness-105 active:brightness-95'
      : 'bg-surface text-on-surface font-medium hover:bg-white/[0.08] active:bg-white/[0.12]';

  return (
    <button
      type={type}
      className={`inline-flex items-center justify-center gap-2 rounded-full transition-all duration-200 ease-out focus-visible:outline focus-visible:outline-2 focus-visible:outline-nav-active-dot focus-visible:outline-offset-2 disabled:opacity-[0.38] disabled:pointer-events-none ${sizeClass} ${variantClass} ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
}
