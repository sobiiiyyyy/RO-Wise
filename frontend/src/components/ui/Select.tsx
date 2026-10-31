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
        'h-10 w-full rounded-lg border bg-white px-3 text-sm text-ink-900 shadow-sm transition',
        'focus:outline focus:outline-2 focus:outline-offset-0',
        'dark:bg-ink-800 dark:text-ink-100',
        invalid
          ? 'border-danger focus:outline-danger'
          : 'border-ink-300 focus:outline-brand-500 dark:border-ink-600',
        className
      )}
      {...props}
    >
      {children}
    </select>
  );
}
