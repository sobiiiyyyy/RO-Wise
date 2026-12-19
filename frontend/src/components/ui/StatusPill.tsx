import { cn } from '@/lib/cn';

export type StatusTone = 'neutral' | 'success' | 'warning' | 'danger' | 'brand';

const TONES: Record<StatusTone, string> = {
  neutral: 'bg-ink-100 text-ink-600 ring-ink-200',
  success: 'bg-success/8 text-success ring-success/20',
  warning: 'bg-warning/[0.07] text-warning ring-warning/25',
  danger: 'bg-danger/8 text-danger ring-danger/20',
  brand: 'bg-brand-50 text-brand-700 ring-brand-200',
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
        'inline-flex items-center gap-1.5 whitespace-nowrap rounded-md px-2 py-0.5 text-[11px] font-medium ring-1 ring-inset',
        TONES[tone]
      )}
    >
      <span className={cn('h-1.5 w-1.5 rounded-full', DOTS[tone], pulse && 'animate-pulse')} />
      <span className="first-letter:uppercase">{label}</span>
    </span>
  );
}
