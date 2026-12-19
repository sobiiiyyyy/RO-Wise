import { useId } from 'react';
import { CHEMIE_COLORS as K, CHEMIE_GEOMETRY as G, CHEMIE_LOCKUP_BOX, CHEMIE_MARK_BOX } from './chemieGeometry';

interface ChemieMarkProps {
  className?: string;
  /** Include the CHEMIE / WATER TECHNOLOGIES lettering. */
  lockup?: boolean;
  /** Flat brand colours with no depth (print, tiny favicons). */
  flat?: boolean;
  title?: string;
}

/** Layer offsets that build the extruded side wall, front to back. */
const DEPTH = [0.22, 0.44, 0.66, 0.88, 1.1];

/**
 * The Chemie Water Technologies drop, rendered with depth: an extruded navy side wall,
 * a lit front face, a bevel highlight along the edges facing the light, and glassy water
 * with a specular glint. Pure SVG, so it is sharp at any size and costs nothing to draw.
 */
export function ChemieMark({ className, lockup = false, flat = false, title = 'Chemie Water Technologies' }: ChemieMarkProps) {
  const id = useId().replace(/:/g, '');
  const box = lockup ? CHEMIE_LOCKUP_BOX : CHEMIE_MARK_BOX;
  const pad = flat ? 0 : 1.6;
  const viewBox = `${box.x - pad * 0.4} ${box.y - pad * 0.4} ${box.width + pad} ${box.height + pad}`;

  const solids = [G.drop, ...(lockup ? [G.wordmark, G.tagline] : [])];

  if (flat) {
    return (
      <svg viewBox={viewBox} className={className} role="img" aria-label={title}>
        <defs>
          <linearGradient id={`${id}w`} x1="0" x2="1">
            <stop offset="0" stopColor={K.aquaLight} />
            <stop offset=".5" stopColor={K.aqua} />
            <stop offset="1" stopColor={K.aquaPale} />
          </linearGradient>
        </defs>
        {solids.map((d) => (
          <path key={d.slice(0, 24)} d={d} fill={K.navy} />
        ))}
        <path d={G.water.light} fill={`url(#${id}w)`} />
        <path d={G.water.glintLine} fill={K.foam} />
        <path d={G.water.darkLine} fill="#1f6fae" opacity={0.6} />
        <path d={G.water.mid} fill={K.mid} />
        <path d={G.water.bowl} fill={K.navy} />
      </svg>
    );
  }

  return (
    <svg viewBox={viewBox} className={className} role="img" aria-label={title}>
      <defs>
        {/* Front face: lit from the upper left. */}
        <linearGradient id={`${id}face`} x1="0.1" y1="0" x2="0.9" y2="1">
          <stop offset="0" stopColor="#3a66bd" />
          <stop offset="0.45" stopColor={K.navy} />
          <stop offset="1" stopColor="#0b2353" />
        </linearGradient>
        <linearGradient id={`${id}side`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#0a1d46" />
          <stop offset="1" stopColor="#040f29" />
        </linearGradient>
        <linearGradient id={`${id}water`} x1="0" y1="0" x2="1" y2="0.4">
          <stop offset="0" stopColor="#c4ebff" />
          <stop offset="0.5" stopColor={K.aqua} />
          <stop offset="1" stopColor="#7cbfe8" />
        </linearGradient>
        <linearGradient id={`${id}bowl`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#2a56a8" />
          <stop offset="1" stopColor="#0a1f4a" />
        </linearGradient>
        <radialGradient id={`${id}glint`} cx="0.3" cy="0.25" r="0.6">
          <stop offset="0" stopColor="#ffffff" stopOpacity="0.85" />
          <stop offset="1" stopColor="#ffffff" stopOpacity="0" />
        </radialGradient>
        <clipPath id={`${id}clip`}>
          {solids.map((d) => (
            <path key={d.slice(0, 24)} d={d} />
          ))}
        </clipPath>
        <filter id={`${id}shadow`} x="-20%" y="-20%" width="140%" height="150%">
          <feDropShadow dx="0.6" dy="1.4" stdDeviation="0.9" floodColor="#04122e" floodOpacity="0.35" />
        </filter>
      </defs>

      <g filter={`url(#${id}shadow)`}>
        {/* Extruded side wall: the same outline stacked down and to the right. */}
        {DEPTH.map((o) => (
          <g key={o} transform={`translate(${o * 0.7} ${o})`}>
            {solids.map((d) => (
              <path key={d.slice(0, 24)} d={d} fill={`url(#${id}side)`} />
            ))}
            <path d={G.water.bowl} fill={`url(#${id}side)`} />
          </g>
        ))}

        {/* Front face. */}
        {solids.map((d) => (
          <path key={d.slice(0, 24)} d={d} fill={`url(#${id}face)`} />
        ))}

        {/* Bevel: a light rim on the edges that face the light, kept inside the face. */}
        <g clipPath={`url(#${id}clip)`}>
          {solids.map((d) => (
            <path
              key={d.slice(0, 24)}
              d={d}
              fill="none"
              stroke="#ffffff"
              strokeOpacity="0.5"
              strokeWidth="0.7"
              transform="translate(0.32 0.45)"
            />
          ))}
        </g>

        {/* Water: recessed glass bands with a glint. */}
        <path d={G.water.light} fill={`url(#${id}water)`} />
        <path d={G.water.glintLine} fill="#ffffff" opacity="0.95" />
        <path d={G.water.darkLine} fill="#1b64a3" opacity="0.55" />
        <path d={G.water.mid} fill={K.mid} />
        <path d={G.water.bowl} fill={`url(#${id}bowl)`} />
        <path d={G.water.light} fill={`url(#${id}glint)`} opacity="0.6" />
      </g>
    </svg>
  );
}
