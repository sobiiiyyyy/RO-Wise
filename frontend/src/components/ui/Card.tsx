import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

interface CardProps {
  children: ReactNode;
  className?: string;
}

export function Card({ children, className }: CardProps) {
  return (
    <div
      className={cn(
        'rounded-xl border border-ink-200/80 bg-white/80 p-5 shadow-sm backdrop-blur',
        'dark:border-ink-700/80 dark:bg-ink-800/70',
        className
      )}
    >
      {children}
    </div>
  );
}

interface CardHeaderProps {
  title: string;
  description?: string;
  action?: ReactNode;
}

export function CardHeader({ title, description, action }: CardHeaderProps) {
  return (
    <div className="mb-4 flex items-start justify-between gap-4">
      <div>
        <h2 className="text-sm font-semibold tracking-wide text-ink-900 dark:text-ink-100">
          {title}
        </h2>
        {description ? (
          <p className="mt-1 text-xs text-ink-500 dark:text-ink-400">{description}</p>
        ) : null}
      </div>
      {action}
    </div>
  );
}
