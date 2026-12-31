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

  const labels = [
    { title: 'Feed', flow: feedFlow, tds: feedTds, colour: streams.feed },
    {
      title: 'Permeate',
      flow: feedFlow - result.concentrateFlowM3h,
      tds: permeateTds,
      colour: palette.accent[700],
    },
    {
      title: 'Concentrate',
      flow: result.concentrateFlowM3h,
      tds: result.concentrateTdsMgL ?? undefined,
      colour: palette.violet[500],
    },
  ];

  return (
    <>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="h-auto w-full"
        role="img"
        aria-label="RO mass balance diagram"
      >
        <defs>
          <linearGradient
            id="feedGrad"
            gradientUnits="userSpaceOnUse"
            x1="20"
            y1="0"
            x2={vessel.x}
            y2="0"
          >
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
        <path
          d={`M 20 ${cy} L ${vessel.x} ${cy}`}
          stroke="url(#feedGrad)"
          strokeWidth={max}
          strokeLinecap="round"
          fill="none"
        />
        <path
          d={`M 20 ${cy} L ${vessel.x} ${cy}`}
          stroke="#fff"
          strokeOpacity={0.55}
          strokeWidth={2}
          className="flow-dash"
          fill="none"
        />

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
        <rect
          x={vessel.x}
          y={vessel.y}
          width={vessel.w}
          height={vessel.h}
          rx={37}
          fill="url(#vesselGrad)"
        />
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
        <text
          className="max-sm:hidden"
          x={vessel.x + vessel.w / 2}
          y={cy + 4}
          textAnchor="middle"
          fontSize="16"
          fontWeight="600"
          fill="#fff"
        >
          {formatNumber(result.recoveryPct, 1)}% recovery
        </text>

        <g className="max-sm:hidden">
          <Label x={24} y={cy - max / 2 - 12} {...labels[0]!} />
          <Label x={W - 30} y={22} anchor="end" {...labels[1]!} />
          <Label x={W - 30} y={H - 12} anchor="end" {...labels[2]!} />
        </g>
      </svg>
      {/* On a phone the drawing is too small to hold text, so the same figures go underneath. */}
      <dl className="mt-3 divide-y divide-ink-100 border-t border-ink-100 text-[13px] sm:hidden">
        {labels.map((entry) => (
          <div key={entry.title} className="flex items-center justify-between py-2">
            <dt className="flex items-center gap-2 font-medium text-ink-800">
              <span
                aria-hidden
                className="h-2 w-2 rounded-full"
                style={{ background: entry.colour }}
              />
              {entry.title}
            </dt>
            <dd className="num text-ink-700">{streamText(entry)}</dd>
          </div>
        ))}
      </dl>
    </>
  );
}

function streamText({ flow, tds }: { flow: number; tds?: number | undefined }) {
  return [`${formatNumber(flow)} m³/h`, tds ? `${formatNumber(tds, 0)} mg/L` : '']
    .filter(Boolean)
    .join(', ');
}

function Label({
  x,
  y,
  title,
  flow,
  tds,
  colour,
  anchor = 'start',
}: {
  x: number;
  y: number;
  title: string;
  flow: number;
  tds?: number | undefined;
  colour: string;
  anchor?: 'start' | 'end';
}) {
  return (
    <text x={x} y={y} textAnchor={anchor} fontSize="13" fontWeight="600" fill={colour}>
      {title}
      <tspan dx="7" fontWeight="500" fill={palette.ink[600]}>
        {streamText({ flow, tds })}
      </tspan>
    </text>
  );
}
