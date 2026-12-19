import type { RoPerformanceResult } from '@ro-wise/shared';
import { formatNumber } from '@/lib/format';
import { palette, streams } from '@/lib/palette';

interface RoFlowDiagramProps {
  feedFlow: number;
  feedTds?: number | undefined;
  permeateTds?: number | undefined;
  result: RoPerformanceResult;
}

/**
 * Mass-balance flow diagram. Stream widths are proportional to flow, the dashes move
 * along each stream, and the labels carry flow and TDS — the calculator's answer drawn
 * as the plant an operator would recognise.
 */
export function RoFlowDiagram({ feedFlow, feedTds, permeateTds, result }: RoFlowDiagramProps) {
  const W = 640;
  const H = 240;
  const max = 46; // stroke width for the feed
  const permeateW = Math.max(4, max * (result.recoveryPct / 100));
  const concW = Math.max(4, max - permeateW);
  const vessel = { x: 230, y: 78, w: 190, h: 74 };
  const cy = vessel.y + vessel.h / 2;

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label="RO mass balance diagram">
      <defs>
        <linearGradient id="feedGrad" gradientUnits="userSpaceOnUse" x1="20" y1="0" x2={vessel.x} y2="0">
          <stop offset="0%" stopColor={streams.feed} stopOpacity="0.25" />
          <stop offset="100%" stopColor={streams.feed} stopOpacity="0.85" />
        </linearGradient>
        <linearGradient id="vesselGrad" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0%" stopColor={palette.railRaised} />
          <stop offset="100%" stopColor={palette.rail} />
        </linearGradient>
        <filter id="flowGlow" x="-20%" y="-50%" width="140%" height="200%">
          <feGaussianBlur stdDeviation="4" />
        </filter>
      </defs>

      {/* feed */}
      <path d={`M 20 ${cy} L ${vessel.x} ${cy}`} stroke="url(#feedGrad)" strokeWidth={max} strokeLinecap="round" fill="none" />
      <path d={`M 20 ${cy} L ${vessel.x} ${cy}`} stroke="#fff" strokeOpacity={0.55} strokeWidth={2} className="flow-dash" fill="none" />

      {/* permeate (up-right) */}
      <path
        d={`M ${vessel.x + vessel.w} ${cy - 10} C ${vessel.x + vessel.w + 70} ${cy - 10}, ${vessel.x + vessel.w + 60} 58, ${W - 30} 58`}
        stroke={streams.permeate}
        strokeOpacity={0.35}
        strokeWidth={permeateW + 8}
        filter="url(#flowGlow)"
        fill="none"
      />
      <path
        d={`M ${vessel.x + vessel.w} ${cy - 10} C ${vessel.x + vessel.w + 70} ${cy - 10}, ${vessel.x + vessel.w + 60} 58, ${W - 30} 58`}
        stroke={streams.permeate}
        strokeWidth={permeateW}
        strokeLinecap="round"
        fill="none"
      />
      <path
        d={`M ${vessel.x + vessel.w} ${cy - 10} C ${vessel.x + vessel.w + 70} ${cy - 10}, ${vessel.x + vessel.w + 60} 58, ${W - 30} 58`}
        stroke="#fff"
        strokeOpacity={0.7}
        strokeWidth={2}
        className="flow-dash"
        fill="none"
      />

      {/* concentrate (down-right) */}
      <path
        d={`M ${vessel.x + vessel.w} ${cy + 10} C ${vessel.x + vessel.w + 70} ${cy + 10}, ${vessel.x + vessel.w + 60} ${H - 52}, ${W - 30} ${H - 52}`}
        stroke={streams.concentrate}
        strokeWidth={concW}
        strokeLinecap="round"
        fill="none"
      />
      <path
        d={`M ${vessel.x + vessel.w} ${cy + 10} C ${vessel.x + vessel.w + 70} ${cy + 10}, ${vessel.x + vessel.w + 60} ${H - 52}, ${W - 30} ${H - 52}`}
        stroke="#fff"
        strokeOpacity={0.6}
        strokeWidth={2}
        className="flow-dash"
        fill="none"
      />

      {/* vessel */}
      <rect x={vessel.x} y={vessel.y} width={vessel.w} height={vessel.h} rx={37} fill="url(#vesselGrad)" />
      {Array.from({ length: 9 }, (_, i) => (
        <line
          key={i}
          x1={vessel.x + 28 + i * 17}
          y1={vessel.y + 12}
          x2={vessel.x + 18 + i * 17}
          y2={vessel.y + vessel.h - 12}
          stroke={palette.accent[400]}
          strokeOpacity={0.45}
          strokeWidth={2}
        />
      ))}
      <text x={vessel.x + vessel.w / 2} y={cy + 4} textAnchor="middle" fontSize="12" fontWeight="600" fill={palette.ink[200]}>
        RO membranes · {formatNumber(result.recoveryPct, 1)}% recovery
      </text>

      {/* labels */}
      <Label x={24} y={cy - max / 2 - 12} title="Feed" lines={[`${formatNumber(feedFlow)} m³/h`, feedTds ? `${formatNumber(feedTds, 0)} mg/L` : '']} colour={streams.feed} />
      <Label
        x={W - 30}
        y={22}
        anchor="end"
        title="Permeate"
        lines={[`${formatNumber(feedFlow - result.concentrateFlowM3h)} m³/h`, permeateTds !== undefined ? `${formatNumber(permeateTds, 1)} mg/L` : '']}
        colour={palette.accent[700]}
      />
      <Label
        x={W - 30}
        y={H - 12}
        anchor="end"
        title="Concentrate"
        lines={[`${formatNumber(result.concentrateFlowM3h)} m³/h`, result.concentrateTdsMgL !== null ? `${formatNumber(result.concentrateTdsMgL, 0)} mg/L` : '']}
        colour={palette.violet[500]}
        below
      />
    </svg>
  );
}

function Label({
  x,
  y,
  title,
  lines,
  colour,
  anchor = 'start',
  below = false,
}: {
  x: number;
  y: number;
  title: string;
  lines: string[];
  colour: string;
  anchor?: 'start' | 'end';
  below?: boolean;
}) {
  const text = lines.filter(Boolean).join(' · ');
  return (
    <g>
      <text x={x} y={below ? y : y} textAnchor={anchor} fontSize="11" fontWeight="700" fill={colour} letterSpacing="0.08em">
        {title.toUpperCase()}
        <tspan dx="8" fontWeight="500" fill={palette.ink[600]} letterSpacing="0">
          {text}
        </tspan>
      </text>
    </g>
  );
}
