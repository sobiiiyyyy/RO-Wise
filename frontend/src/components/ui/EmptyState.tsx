import type { ReactNode } from 'react';
import { Inbox } from 'lucide-react';

interface EmptyStateProps {
  title: string;
  description?: string;
  action?: ReactNode;
  icon?: ReactNode;
}

export function EmptyState({ title, description, action, icon }: EmptyStateProps) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-ink-300 px-6 py-10 text-center dark:border-ink-600">
      <span className="text-ink-400">{icon ?? <Inbox className="h-6 w-6" aria-hidden />}</span>
      <div>
        <p className="text-sm font-medium text-ink-800 dark:text-ink-100">{title}</p>
        {description ? (
          <p className="mt-1 text-xs text-ink-500 dark:text-ink-400">{description}</p>
        ) : null}
      </div>
      {action}
    </div>
  );
}
