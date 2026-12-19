/**
 * Colour values for code that cannot read CSS custom properties — Recharts (SVG
 * attributes), three.js materials and the gauge's SVG gradients.
 *
 * Every value here MIRRORS a token in styles/index.css; `tests/palette.test.ts` fails
 * if the two drift apart. Change the token there first, then here.
 */
export const palette = {
  accent: { 300: '#6bd8d7', 400: '#2ebaba', 500: '#009c9d', 600: '#008282', 700: '#136d6e' },
  ink: { 100: '#eef5f8', 200: '#e0e9ed', 300: '#cbd6da', 400: '#97a3a8', 500: '#6a757a', 600: '#4c575b', 800: '#202b30' },
  indigo: { 300: '#b1c2f2', 400: '#839ff8', 500: '#5c7aff' },
  violet: { 300: '#cbb8f2', 400: '#b48af8', 500: '#9c66e8' },
  rose: { 500: '#db4a8e' },
  rail: '#04191f',
  railRaised: '#0e252c',
  success: '#137242',
  warning: '#9c6200',
  danger: '#cc262e',
} as const;

/** Process streams — the same three colours everywhere a stream is drawn. */
export const streams = {
  feed: palette.indigo[500],
  permeate: palette.accent[500],
  concentrate: palette.violet[500],
  /** Brighter variants for glowing on the dark rail / 3D scene. */
  feedGlow: palette.indigo[400],
  permeateGlow: palette.accent[400],
  concentrateGlow: palette.violet[400],
} as const;

/** Categorical series for multi-product charts, in order of use. */
export const categorical = [
  palette.accent[600],
  palette.indigo[500],
  palette.violet[500],
  palette.rose[500],
  palette.ink[500],
  palette.accent[300],
] as const;

/** Chart chrome. */
export const chartChrome = {
  grid: palette.ink[100],
  axis: palette.ink[200],
  tick: palette.ink[500],
  cursor: palette.accent[600],
} as const;
