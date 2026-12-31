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
        'h-9 w-full select-chevron appearance-none rounded-lg border bg-white pl-3 pr-8 text-sm text-ink-900 shadow-soft transition',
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
