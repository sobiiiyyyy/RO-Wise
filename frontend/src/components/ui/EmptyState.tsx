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
    <div className="flex flex-col items-center justify-center gap-3 rounded-[var(--radius-card)] border border-dashed border-ink-300 bg-white px-6 py-12 text-center">
      <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-ink-100 text-ink-500">
        {icon ?? <Inbox className="h-5 w-5" aria-hidden />}
      </span>
      <div>
        <p className="text-sm font-semibold text-ink-800">{title}</p>
        {description ? <p className="mt-1 max-w-sm text-xs text-ink-500">{description}</p> : null}
      </div>
      {action}
    </div>
  );
}
