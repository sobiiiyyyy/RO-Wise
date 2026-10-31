import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

interface StatProps {
  label: string;
  value: ReactNode;
  hint?: string;
  className?: string;
}

export function Stat({ label, value, hint, className }: StatProps) {
  return (
    <div className={cn('flex flex-col gap-1', className)}>
      <span className="text-xs font-medium uppercase tracking-wider text-ink-500 dark:text-ink-400">
        {label}
      </span>
      <span className="font-mono text-lg font-semibold text-ink-900 dark:text-ink-50">
        {value}
      </span>
      {hint ? <span className="text-xs text-ink-500 dark:text-ink-400">{hint}</span> : null}
    </div>
  );
}
