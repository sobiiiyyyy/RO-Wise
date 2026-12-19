import type { ComponentPropsWithRef, ReactNode } from 'react';
import { cn } from '@/lib/cn';

interface SelectProps extends ComponentPropsWithRef<'select'> {
  invalid?: boolean;
  children: ReactNode;
}

export function Select({ className, invalid = false, children, ...props }: SelectProps) {
  return (
    <select
      aria-invalid={invalid || undefined}
      className={cn(
        'h-9 w-full appearance-none rounded-lg border bg-white bg-[length:14px] bg-[right_0.6rem_center] bg-no-repeat pl-3 pr-8 text-sm text-ink-900 shadow-soft transition',
        "bg-[url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%2364748b' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E\")]",
        'hover:border-ink-300 focus:outline-none focus:ring-[3px]',
        invalid
          ? 'border-danger focus:border-danger focus:ring-danger/15'
          : 'border-ink-200 focus:border-brand-500 focus:ring-brand-500/15',
        className
      )}
      {...props}
    >
      {children}
    </select>
  );
}
