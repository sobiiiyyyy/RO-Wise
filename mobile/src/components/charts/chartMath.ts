/** Pure geometry helpers for the SVG trend chart. Kept free of React so they can be unit-tested. */

export interface XY {
  x: number;
  y: number;
}

export interface TrendPointInput {
  sampledAt: string;
  value: number;
}

export interface ChartPadding {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface TrendSeriesGeometry {
  points: XY[];
  path: string;
  areaPath: string;
}

export interface TrendGeometry {
  series: TrendSeriesGeometry[];
  gridY: number[];
  domain: { min: number; max: number };
}

/** Pads the value range so series never touch the top or bottom edge. */
export function computeDomain(values: number[]): { min: number; max: number } {
  if (values.length === 0) return { min: 0, max: 1 };
  const min = Math.min(...values);
  const max = Math.max(...values);
  if (min === max) {
    const pad = Math.abs(min) * 0.1 || 1;
    return { min: min - pad, max: max + pad };
  }
  const pad = (max - min) * 0.14;
  return { min: min - pad, max: max + pad };
}

/** Catmull-Rom → cubic Bézier path: smooth without overshooting wildly. */
export function smoothPath(points: XY[]): string {
  if (points.length === 0) return '';
  const first = points[0]!;
  if (points.length === 1) return `M ${first.x} ${first.y}`;

  let d = `M ${first.x} ${first.y}`;
  for (let i = 0; i < points.length - 1; i += 1) {
    const p0 = points[i - 1] ?? points[i]!;
    const p1 = points[i]!;
    const p2 = points[i + 1]!;
    const p3 = points[i + 2] ?? p2;
    const c1x = p1.x + (p2.x - p0.x) / 6;
    const c1y = p1.y + (p2.y - p0.y) / 6;
    const c2x = p2.x - (p3.x - p1.x) / 6;
    const c2y = p2.y - (p3.y - p1.y) / 6;
    d += ` C ${c1x.toFixed(2)} ${c1y.toFixed(2)}, ${c2x.toFixed(2)} ${c2y.toFixed(2)}, ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`;
  }
  return d;
}

export function closeArea(path: string, points: XY[], baselineY: number): string {
  if (points.length === 0) return '';
  const first = points[0]!;
  const last = points[points.length - 1]!;
  return `${path} L ${last.x} ${baselineY} L ${first.x} ${baselineY} Z`;
}

/** Projects every series onto one shared time/value plane so the gap is honest. */
export function buildTrendGeometry(
  series: TrendPointInput[][],
  width: number,
  height: number,
  padding: ChartPadding = { top: 12, right: 10, bottom: 10, left: 10 }
): TrendGeometry {
  const nonEmpty = series.filter((points) => points.length > 0);
  const values = nonEmpty.flatMap((points) => points.map((point) => point.value));
  const times = nonEmpty.flatMap((points) => points.map((point) => new Date(point.sampledAt).getTime()));
  const domain = computeDomain(values);
  const minT = times.length > 0 ? Math.min(...times) : 0;
  const maxT = times.length > 0 ? Math.max(...times) : 1;

  const innerW = Math.max(1, width - padding.left - padding.right);
  const innerH = Math.max(1, height - padding.top - padding.bottom);
  const baselineY = height - padding.bottom;

  const projected = nonEmpty.map((points) => {
    const sorted = [...points].sort(
      (a, b) => new Date(a.sampledAt).getTime() - new Date(b.sampledAt).getTime()
    );
    const mapped: XY[] = sorted.map((point, index) => {
      const t = new Date(point.sampledAt).getTime();
      const xRatio =
        maxT === minT
          ? sorted.length === 1
            ? 0.5
            : index / (sorted.length - 1)
          : (t - minT) / (maxT - minT);
      const yRatio = (point.value - domain.min) / (domain.max - domain.min);
      return {
        x: padding.left + xRatio * innerW,
        y: padding.top + (1 - yRatio) * innerH,
      };
    });
    const path = smoothPath(mapped);
    return { points: mapped, path, areaPath: closeArea(path, mapped, baselineY) };
  });

  return {
    series: projected,
    gridY: [0.25, 0.5, 0.75].map((fraction) => padding.top + fraction * innerH),
    domain,
  };
}
