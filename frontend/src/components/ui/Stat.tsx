import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';
import { useCountUp } from '@/hooks/useCountUp';
import { TiltCard } from './TiltCard';

/** A number that counts up to its value; integers stay integers. */
export function AnimatedNumber({ value, decimals }: { value: number; decimals?: number }) {
  const places = decimals ?? (Number.isInteger(value) ? 0 : 1);
  const current = useCountUp(value);
  return <>{current.toLocaleString(undefined, { minimumFractionDigits: places, maximumFractionDigits: places })}</>;
}

interface StatProps {
  label: string;
  value: ReactNode;
  unit?: string;
  hint?: ReactNode;
  className?: string;
}

export function Stat({ label, value, unit, hint, className }: StatProps) {
  return (
    <div className={cn('flex flex-col gap-1', className)}>
      <span className="text-[11px] font-medium uppercase tracking-[0.08em] text-ink-500">{label}</span>
      <span className="num flex items-baseline gap-1 text-[28px] font-semibold leading-none tracking-tight text-ink-900">
        {value}
        {unit ? <span className="text-sm font-medium text-ink-500">{unit}</span> : null}
      </span>
      {hint ? <span className="text-xs text-ink-500">{hint}</span> : null}
    </div>
  );
}

type KpiTone = 'brand' | 'success' | 'warning' | 'danger' | 'neutral';

const KPI_ICON: Record<KpiTone, string> = {
  brand: 'bg-brand-50 text-brand-600 ring-brand-100',
  success: 'bg-success/10 text-success ring-success/15',
  warning: 'bg-warning/10 text-warning ring-warning/20',
  danger: 'bg-danger/10 text-danger ring-danger/15',
  neutral: 'bg-ink-100 text-ink-600 ring-ink-200',
};

const KPI_BAR: Record<KpiTone, string> = {
  brand: 'bg-brand-500',
  success: 'bg-success',
  warning: 'bg-warning',
  danger: 'bg-danger',
  neutral: 'bg-ink-300',
};

interface KpiTileProps {
  title: string;
  value: ReactNode;
  unit?: string;
  icon: ReactNode;
  tone?: KpiTone;
  footer?: ReactNode;
  caption?: string;
}

/** Headline metric tile: one number, what it means, and whether it needs attention. Tilts toward the pointer. */
export function KpiTile({ title, value, unit, icon, tone = 'brand', footer, caption }: KpiTileProps) {
  return (
    <TiltCard className="h-full overflow-hidden rounded-[var(--radius-card)] border border-ink-200/80 bg-white p-4 shadow-soft sm:p-5">
      <span aria-hidden className={cn('absolute inset-x-0 top-0 h-0.5', KPI_BAR[tone])} />
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[13px] font-medium text-ink-600">{title}</p>
          {/* Always keep the line, so the numbers in a row of tiles line up. */}
          <p className="mt-0.5 line-clamp-2 min-h-4 text-[11px] text-ink-500 sm:line-clamp-1">{caption}</p>
        </div>
        <span
          className={cn('hidden h-9 w-9 shrink-0 items-center justify-center rounded-lg ring-1 min-[420px]:flex', KPI_ICON[tone])}
          style={{ transform: 'translateZ(24px)' }}
        >
          {icon}
        </span>
      </div>
      <p
        className="num mt-4 flex items-baseline gap-1 text-[30px] font-semibold leading-none tracking-tight text-ink-900"
        style={{ transform: 'translateZ(18px)' }}
      >
        {typeof value === 'number' ? <AnimatedNumber value={value} /> : value}
        {unit ? <span className="text-sm font-medium text-ink-500">{unit}</span> : null}
      </p>
      {footer ? <div className="mt-3 flex items-center justify-between gap-2 text-xs text-ink-500">{footer}</div> : null}
    </TiltCard>
  );
}
