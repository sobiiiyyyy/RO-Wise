import type { ComponentPropsWithRef } from 'react';
import { cn } from '@/lib/cn';

interface InputProps extends ComponentPropsWithRef<'input'> {
  invalid?: boolean;
}

/**
 * React 19 passes `ref` as an ordinary prop, so react-hook-form's `register()`
 * spread works without forwardRef.
 */
export function Input({ className, invalid = false, ...props }: InputProps) {
  return (
    <input
      aria-invalid={invalid || undefined}
      className={cn(
        'h-10 w-full rounded-lg border bg-white px-3 text-sm text-ink-900 shadow-sm transition',
        'placeholder:text-ink-400 focus:outline focus:outline-2 focus:outline-offset-0',
        'dark:bg-ink-800 dark:text-ink-100',
        invalid
          ? 'border-danger focus:outline-danger'
          : 'border-ink-300 focus:outline-brand-500 dark:border-ink-600',
        'disabled:cursor-not-allowed disabled:bg-ink-100 dark:disabled:bg-ink-900',
        className
      )}
      {...props}
    />
  );
}
