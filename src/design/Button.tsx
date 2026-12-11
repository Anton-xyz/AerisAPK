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
  const sizeClass = size === 'sm' ? 'min-h-[36px] px-3.5 py-1.5 text-12' : 'min-h-[40px] px-4 py-2 text-12';
  const variantClass =
    variant === 'primary'
      ? 'btn-violet-gradient text-[#FFFFFF] font-semibold hover:brightness-110 active:brightness-95'
      : 'bg-[#161922] border border-borderHi text-on-surface font-medium hover:bg-[#1C202B] hover:border-[#3A3F54] active:bg-[#222634]';

  return (
    <button
      type={type}
      className={`inline-flex items-center justify-center gap-2 rounded-[8px] transition-[transform,filter,background-color,border-color] duration-150 ease-out active:scale-[0.97] focus-visible:outline focus-visible:outline-2 focus-visible:outline-nav-active-dot focus-visible:outline-offset-2 disabled:opacity-[0.38] disabled:pointer-events-none ${sizeClass} ${variantClass} ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
}
