import { useId } from 'react';
import { useCountUp } from '@/hooks/useCountUp';
import { palette } from '@/lib/palette';

interface RadialGaugeProps {
  /** Value shown in the centre. */
  value: number;
  /** Scale minimum and maximum (e.g. 90–100 % for rejection). */
  min: number;
  max: number;
  unit?: string;
  label: string;
  /** Thresholds, low→high: below `warn` is danger, below `good` is warning. */
  warn: number;
  good: number;
  decimals?: number;
  size?: number;
}

/**
 * 270° animated gauge with a gradient arc, tick marks and a glowing needle tip.
 * The arc sweeps from the previous value to the new one, so changes read as motion.
 */
export function RadialGauge({ value, min, max, unit = '%', label, warn, good, decimals = 1, size = 180 }: RadialGaugeProps) {
  const id = useId().replace(/:/g, '');
  const animated = useCountUp(value, 1200);
  const radius = size / 2 - 14;
  const circumference = 2 * Math.PI * radius;
  const sweep = 0.75; // 270°
  const fraction = Math.min(1, Math.max(0, (animated - min) / (max - min)));
  const tone = value >= good ? palette.success : value >= warn ? palette.warning : palette.danger;
  const centre = size / 2;
  const tipAngle = (135 + fraction * 270) * (Math.PI / 180);
  const tip = { x: centre + radius * Math.cos(tipAngle), y: centre + radius * Math.sin(tipAngle) };

  return (
    <div className="relative" style={{ width: size, height: size }} role="img" aria-label={`${label}: ${value.toFixed(decimals)}${unit}`}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        <defs>
          <linearGradient id={`g-${id}`} x1="0" y1="1" x2="1" y2="0">
            <stop offset="0%" stopColor={palette.accent[700]} />
            <stop offset="60%" stopColor={palette.accent[400]} />
            <stop offset="100%" stopColor={tone} />
          </linearGradient>
          <filter id={`glow-${id}`} x="-50%" y="-50%" width="200%" height="200%">
            <feGaussianBlur stdDeviation="3.5" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>
        {/* track */}
        <circle
          cx={centre}
          cy={centre}
          r={radius}
          fill="none"
          stroke={palette.ink[100]}
          strokeWidth={12}
          strokeLinecap="round"
          strokeDasharray={`${circumference * sweep} ${circumference}`}
          transform={`rotate(135 ${centre} ${centre})`}
        />
        {/* ticks */}
        {Array.from({ length: 11 }, (_, i) => {
          const a = (135 + (i / 10) * 270) * (Math.PI / 180);
          const r1 = radius - 14;
          const r2 = radius - (i % 5 === 0 ? 22 : 18);
          return (
            <line
              key={i}
              x1={centre + r1 * Math.cos(a)}
              y1={centre + r1 * Math.sin(a)}
              x2={centre + r2 * Math.cos(a)}
              y2={centre + r2 * Math.sin(a)}
              stroke={palette.ink[300]}
              strokeWidth={i % 5 === 0 ? 2 : 1}
              strokeLinecap="round"
            />
          );
        })}
        {/* value arc */}
        <circle
          cx={centre}
          cy={centre}
          r={radius}
          fill="none"
          stroke={`url(#g-${id})`}
          strokeWidth={12}
          strokeLinecap="round"
          strokeDasharray={`${circumference * sweep * fraction} ${circumference}`}
          transform={`rotate(135 ${centre} ${centre})`}
          filter={`url(#glow-${id})`}
        />
        <circle cx={tip.x} cy={tip.y} r={7} fill="#fff" stroke={tone} strokeWidth={3} filter={`url(#glow-${id})`} />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="num text-[30px] font-semibold leading-none tracking-tight text-ink-900">
          {animated.toFixed(decimals)}
          <span className="ml-0.5 text-sm font-medium text-ink-500">{unit}</span>
        </span>
        <span className="mt-1.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-ink-500">{label}</span>
      </div>
    </div>
  );
}
