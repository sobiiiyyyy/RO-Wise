import { useState } from 'react';
import {
  Area,
  Brush,
  CartesianGrid,
  ComposedChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { cn } from '@/lib/cn';
import { ChartTooltip } from './ChartTooltip';
import { chartChrome, palette } from '@/lib/palette';

export interface TrendSeriesDef {
  key: string;
  colour: string;
  axis: 'left' | 'right';
  unit: string;
  /** Second parameter on the same stream: same hue, dashed. */
  dashed?: boolean;
}

interface TrendChartProps {
  data: Record<string, number | string>[];
  series: TrendSeriesDef[];
  height?: number;
}

const shortDate = (value: string) => new Date(value).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });

/**
 * Water-quality trend: glowing gradient areas that draw in on load, a legend that
 * toggles series on and off, a frosted tooltip with a crosshair, and a brush along
 * the bottom to zoom into any stretch of the window.
 */
export function TrendChart({ data, series, height = 300 }: TrendChartProps) {
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const units = Object.fromEntries(series.map((entry) => [entry.key, entry.unit]));

  function toggle(key: string) {
    setHidden((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else if (next.size < series.length - 1) next.add(key); // keep at least one visible
      return next;
    });
  }

  return (
    <div>
      <div className="mb-3 flex flex-wrap gap-2" role="group" aria-label="Toggle series">
        {series.map((entry) => {
          const off = hidden.has(entry.key);
          return (
            <button
              key={entry.key}
              type="button"
              aria-pressed={!off}
              onClick={() => toggle(entry.key)}
              className={cn(
                'inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-medium transition-all',
                off
                  ? 'border-ink-200 bg-white text-ink-400'
                  : 'border-transparent bg-ink-900 text-white shadow-sm hover:bg-ink-800'
              )}
            >
              <span
                className="h-2 w-2 rounded-full transition-all"
                style={{ background: off ? palette.ink[300] : entry.colour, boxShadow: off ? 'none' : `0 0 10px ${entry.colour}` }}
              />
              {entry.key}
            </button>
          );
        })}
      </div>

      <div style={{ height }} className="w-full">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={data} margin={{ top: 10, right: 4, bottom: 0, left: -6 }}>
            <defs>
              {series.map((entry, index) => (
                <linearGradient key={entry.key} id={`trend-fill-${index}`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={entry.colour} stopOpacity={0.32} />
                  <stop offset="70%" stopColor={entry.colour} stopOpacity={0.04} />
                  <stop offset="100%" stopColor={entry.colour} stopOpacity={0} />
                </linearGradient>
              ))}
              <filter id="trend-glow" x="-10%" y="-30%" width="120%" height="160%">
                <feGaussianBlur stdDeviation="3" result="blur" />
                <feMerge>
                  <feMergeNode in="blur" />
                  <feMergeNode in="SourceGraphic" />
                </feMerge>
              </filter>
            </defs>
            <CartesianGrid vertical={false} stroke={chartChrome.grid} strokeDasharray="4 6" />
            <XAxis
              dataKey="sampledAt"
              tick={{ fontSize: 11, fill: chartChrome.tick }}
              tickLine={false}
              axisLine={{ stroke: chartChrome.axis }}
              tickFormatter={shortDate}
              minTickGap={28}
            />
            <YAxis yAxisId="left" tick={{ fontSize: 11, fill: chartChrome.tick }} tickLine={false} axisLine={false} width={52} />
            <YAxis yAxisId="right" orientation="right" tick={{ fontSize: 11, fill: chartChrome.tick }} tickLine={false} axisLine={false} width={40} />
            <Tooltip
              content={<ChartTooltip units={units} />}
              cursor={{ stroke: chartChrome.cursor, strokeWidth: 1, strokeDasharray: '4 4', strokeOpacity: 0.5 }}
            />
            {series.map((entry, index) =>
              hidden.has(entry.key) ? null : (
                <Area
                  key={entry.key}
                  yAxisId={entry.axis}
                  type="monotone"
                  dataKey={entry.key}
                  name={entry.key}
                  stroke={entry.colour}
                  strokeWidth={2.5}
                  strokeDasharray={entry.dashed ? '6 4' : undefined}
                  fill={entry.axis === 'left' ? `url(#trend-fill-${index})` : 'none'}
                  dot={false}
                  activeDot={{ r: 5, strokeWidth: 3, stroke: '#fff', fill: entry.colour, style: { filter: `drop-shadow(0 0 6px ${entry.colour})` } }}
                  style={{ filter: 'url(#trend-glow)' }}
                  connectNulls
                  animationDuration={1400}
                  animationEasing="ease-out"
                  animationBegin={index * 180}
                />
              )
            )}
            {data.length > 6 ? (
              <Brush
                dataKey="sampledAt"
                height={22}
                travellerWidth={8}
                stroke={palette.accent[300]}
                fill={palette.ink[100]}
                tickFormatter={shortDate}
              />
            ) : null}
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
