import { AlertCircle, CheckCircle2, Info } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

export type AlertTone = 'info' | 'success' | 'warning' | 'danger';

const TONES: Record<AlertTone, { wrapper: string; icon: string; Icon: typeof Info }> = {
  info: {
    wrapper: 'border-brand-200 bg-brand-50 text-ink-700',
    icon: 'text-brand-600',
    Icon: Info,
  },
  success: {
    wrapper: 'border-success/20 bg-success/5 text-ink-700',
    icon: 'text-success',
    Icon: CheckCircle2,
  },
  warning: {
    wrapper: 'border-warning/25 bg-warning/5 text-ink-700',
    icon: 'text-warning',
    Icon: AlertCircle,
  },
  danger: {
    wrapper: 'border-danger/20 bg-danger/5 text-ink-700',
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
    <div role="status" className={cn('flex gap-3 rounded-lg border p-3.5', wrapper, className)}>
      <Icon className={cn('mt-0.5 h-4 w-4 shrink-0', icon)} aria-hidden />
      <div className="space-y-1 text-sm">
        {title ? <p className="font-semibold">{title}</p> : null}
        <div className="text-xs leading-relaxed">{children}</div>
      </div>
    </div>
  );
}
