import { formatDateTime, formatNumber } from '@/lib/format';

interface TooltipEntry {
  name?: string | number;
  value?: number | string;
  color?: string;
  dataKey?: string | number;
  payload?: Record<string, unknown>;
}

interface ChartTooltipProps {
  active?: boolean;
  label?: string | number;
  payload?: TooltipEntry[];
  /** Unit suffix per series name. */
  units?: Record<string, string>;
  labelFormatter?: (label: string) => string;
}

/** Frosted-glass tooltip shared by every chart. */
export function ChartTooltip({ active, label, payload, units = {}, labelFormatter }: ChartTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;
  const heading = labelFormatter ? labelFormatter(String(label)) : formatDateTime(String(label));

  return (
    <div className="glass min-w-48 rounded-xl border border-white/60 px-3.5 py-3 shadow-pop ring-1 ring-ink-900/5">
      <p className="mb-2 text-[11px] font-medium text-ink-500">{heading}</p>
      <ul className="space-y-1.5">
        {payload
          .filter((entry) => entry.value !== undefined && entry.value !== null)
          .map((entry) => (
            <li key={String(entry.dataKey ?? entry.name)} className="flex items-center justify-between gap-4 text-xs">
              <span className="flex items-center gap-2 text-ink-600">
                <span className="h-2 w-2 rounded-full" style={{ background: entry.color, boxShadow: `0 0 8px ${entry.color}` }} />
                {entry.name}
              </span>
              <span className="num font-semibold text-ink-900">
                {formatNumber(Number(entry.value))}
                {units[String(entry.name)] ? <span className="ml-1 font-normal text-ink-500">{units[String(entry.name)]}</span> : null}
              </span>
            </li>
          ))}
      </ul>
    </div>
  );
}
