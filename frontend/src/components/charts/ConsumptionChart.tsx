import { useMemo, useState } from 'react';
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { ConsumptionSeries } from '@ro-wise/shared';
import { cn } from '@/lib/cn';
import { ChartTooltip } from './ChartTooltip';
import { categorical, chartChrome, palette } from '@/lib/palette';

const PALETTE = categorical;

const shortDate = (value: string) =>
  new Date(`${value}T00:00:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });

/** Daily chemical consumption. Not stacked: products are measured in kg or L, which do not add up. */
export function ConsumptionChart({ data, height = 260 }: { data: ConsumptionSeries; height?: number }) {
  const [focus, setFocus] = useState<string | null>(null);

  // Today reads zero until someone logs it, which drew a cliff at the end of every line.
  const points = useMemo(() => {
    const last = data.points.at(-1);
    const logged = last && data.series.some((entry) => (last.values[entry.chemicalId] ?? 0) > 0);
    return logged ? data.points : data.points.slice(0, -1);
  }, [data]);

  const rows = useMemo(
    () =>
      points.map((point) => {
        const row: Record<string, number | string> = { date: point.date };
        for (const entry of data.series) row[entry.name] = point.values[entry.chemicalId] ?? 0;
        return row;
      }),
    [data, points]
  );
  const units = Object.fromEntries(data.series.map((entry) => [entry.name, entry.unit]));

  return (
    <div>
      <div className="mb-3 flex flex-wrap gap-2">
        {data.series.map((entry, index) => {
          const colour = PALETTE[index % PALETTE.length] as string;
          const dimmed = focus !== null && focus !== entry.name;
          return (
            <button
              key={entry.chemicalId}
              type="button"
              onMouseEnter={() => setFocus(entry.name)}
              onMouseLeave={() => setFocus(null)}
              onFocus={() => setFocus(entry.name)}
              onBlur={() => setFocus(null)}
              onClick={() => setFocus(entry.name)}
              className={cn(
                'inline-flex items-center gap-2 rounded-full border border-ink-200 bg-white px-3 py-1 text-xs font-medium text-ink-700 transition-opacity',
                dimmed && 'opacity-40'
              )}
            >
              <span className="h-2 w-2 rounded-full" style={{ background: colour, boxShadow: `0 0 8px ${colour}` }} />
              {entry.name}
              <span className="text-ink-500">({entry.unit})</span>
            </button>
          );
        })}
      </div>
      <div style={{ height }} className="w-full">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={rows} margin={{ top: 8, right: 8, bottom: 0, left: -10 }}>
            <defs>
              {data.series.map((entry, index) => {
                const colour = PALETTE[index % PALETTE.length] as string;
                return (
                  <linearGradient key={entry.chemicalId} id={`use-${index}`} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={colour} stopOpacity={0.25} />
                    <stop offset="100%" stopColor={colour} stopOpacity={0} />
                  </linearGradient>
                );
              })}
            </defs>
            <CartesianGrid vertical={false} stroke={chartChrome.grid} strokeDasharray="4 6" />
            <XAxis dataKey="date" tickFormatter={shortDate} tick={{ fontSize: 11, fill: chartChrome.tick }} tickLine={false} axisLine={{ stroke: chartChrome.axis }} minTickGap={24} />
            <YAxis tick={{ fontSize: 11, fill: chartChrome.tick }} tickLine={false} axisLine={false} width={44} />
            <Tooltip content={<ChartTooltip units={units} labelFormatter={shortDate} />} cursor={{ stroke: palette.ink[400], strokeDasharray: '4 4' }} />
            {data.series.map((entry, index) => {
              const colour = PALETTE[index % PALETTE.length] as string;
              const dimmed = focus !== null && focus !== entry.name;
              return (
                <Area
                  key={entry.chemicalId}
                  type="monotone"
                  dataKey={entry.name}
                  stroke={colour}
                  strokeWidth={dimmed ? 1 : 2}
                  strokeOpacity={dimmed ? 0.25 : 1}
                  fill={`url(#use-${index})`}
                  fillOpacity={dimmed ? 0.15 : 1}
                  animationDuration={1200}
                  animationBegin={index * 120}
                />
              );
            })}
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
