import type { ComponentPropsWithRef } from 'react';
import { cn } from '@/lib/cn';

interface InputProps extends ComponentPropsWithRef<'input'> {
  invalid?: boolean;
}

/** React 19 passes `ref` as a prop, so react-hook-form's `register()` spread works directly. */
export function Input({ className, invalid = false, ...props }: InputProps) {
  return (
    <input
      aria-invalid={invalid || undefined}
      className={cn(
        'h-9 w-full rounded-lg border bg-white px-3 text-sm text-ink-900 shadow-soft transition',
        'placeholder:text-ink-400 hover:border-ink-300',
        'focus:outline-none focus:ring-[3px]',
        invalid
          ? 'border-danger focus:border-danger focus:ring-danger/15'
          : 'border-ink-200 focus:border-brand-500 focus:ring-brand-500/15',
        'disabled:cursor-not-allowed disabled:bg-ink-100',
        className
      )}
      {...props}
    />
  );
}
