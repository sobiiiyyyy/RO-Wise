import { cn } from '@/lib/cn';

export type StatusTone = 'neutral' | 'success' | 'warning' | 'danger' | 'brand';

const TONES: Record<StatusTone, string> = {
  neutral: 'bg-ink-200/70 text-ink-700 dark:bg-ink-700/60 dark:text-ink-200',
  success: 'bg-success/15 text-success',
  warning: 'bg-warning/20 text-ink-800 dark:text-warning',
  danger: 'bg-danger/15 text-danger',
  brand: 'bg-brand-500/15 text-brand-700 dark:text-brand-300',
};

const DOTS: Record<StatusTone, string> = {
  neutral: 'bg-ink-400',
  success: 'bg-success',
  warning: 'bg-warning',
  danger: 'bg-danger',
  brand: 'bg-brand-500',
};

interface StatusPillProps {
  label: string;
  tone?: StatusTone;
  pulse?: boolean;
}

export function StatusPill({ label, tone = 'neutral', pulse = false }: StatusPillProps) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium',
        TONES[tone]
      )}
    >
      <span className={cn('h-1.5 w-1.5 rounded-full', DOTS[tone], pulse && 'animate-pulse')} />
      {label}
    </span>
  );
}
