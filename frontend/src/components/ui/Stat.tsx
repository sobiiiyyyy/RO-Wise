import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';
import { useCountUp } from '@/hooks/useCountUp';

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

type KpiTone = 'success' | 'warning' | 'neutral';

/** Figures side by side in one panel; on a phone, one line each. */
export function StatStrip({ children, label }: { children: ReactNode; label?: string }) {
  return (
    <dl
      aria-label={label}
      className="divide-y divide-ink-100 rounded-[var(--radius-card)] border border-ink-200/80 bg-white shadow-soft sm:flex sm:divide-x sm:divide-y-0"
    >
      {children}
    </dl>
  );
}

interface KpiTileProps {
  title: string;
  value: ReactNode;
  unit?: string;
  tone?: KpiTone;
  footer?: ReactNode;
  caption?: string;
}

/** One figure in a StatStrip: the number, what it means, and whether it needs attention. */
export function KpiTile({ title, value, unit, tone = 'neutral', footer, caption }: KpiTileProps) {
  return (
    <div className="flex items-center justify-between gap-4 px-4 py-3 sm:flex-1 sm:flex-col sm:items-start sm:gap-1.5 sm:px-5 sm:py-4">
      <dt className="min-w-0 text-[13px] font-medium text-ink-600">
        {title}
        {caption ? <span className="block text-[11px] font-normal text-ink-500">{caption}</span> : null}
      </dt>
      <dd className="flex shrink-0 flex-wrap items-center justify-end gap-x-3 gap-y-1 sm:justify-start">
        <span
          className={cn(
            'num order-last flex items-baseline gap-1 text-2xl font-semibold leading-none tracking-tight sm:order-none sm:text-[28px]',
            tone === 'warning' ? 'text-warning' : 'text-ink-900'
          )}
        >
          {typeof value === 'number' ? <AnimatedNumber value={value} /> : value}
          {unit ? <span className="text-sm font-medium text-ink-500">{unit}</span> : null}
        </span>
        {footer ? <span className="text-xs text-ink-500">{footer}</span> : null}
      </dd>
    </div>
  );
}
