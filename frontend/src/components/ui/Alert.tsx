import { AlertCircle, CheckCircle2, Info } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

export type AlertTone = 'info' | 'success' | 'danger';

const TONES: Record<AlertTone, { wrapper: string; icon: string; Icon: typeof Info }> = {
  info: {
    wrapper: 'border-brand-300/60 bg-brand-50/70 text-ink-800 dark:border-brand-700/50 dark:bg-brand-900/20 dark:text-ink-100',
    icon: 'text-brand-600 dark:text-brand-300',
    Icon: Info,
  },
  success: {
    wrapper: 'border-success/30 bg-success/10 text-ink-800 dark:text-ink-100',
    icon: 'text-success',
    Icon: CheckCircle2,
  },
  danger: {
    wrapper: 'border-danger/30 bg-danger/10 text-ink-800 dark:text-ink-100',
    icon: 'text-danger',
    Icon: AlertCircle,
  },
};

interface AlertProps {
  tone?: AlertTone;
  title?: string;
  children: ReactNode;
  className?: string;
}

export function Alert({ tone = 'info', title, children, className }: AlertProps) {
  const { wrapper, icon, Icon } = TONES[tone];

  return (
    <div role="status" className={cn('flex gap-3 rounded-lg border p-3', wrapper, className)}>
      <Icon className={cn('mt-0.5 h-4 w-4 shrink-0', icon)} aria-hidden />
      <div className="space-y-1 text-sm">
        {title ? <p className="font-semibold">{title}</p> : null}
        <div className="text-xs leading-relaxed">{children}</div>
      </div>
    </div>
  );
}
