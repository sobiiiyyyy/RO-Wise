import { z } from 'zod';
import type { InventorySummary } from './chemicals.ts';
import type { ReadingSummary, SamplePoint } from './water-quality.ts';

/**
 * Dashboard contracts.
 *
 * The summary is deliberately one request: a dashboard that fires six queries to
 * draw four cards is slower than the screen it replaces, and every extra round trip
 * is another chance to render a half-populated page.
 */

export const DASHBOARD_WINDOWS = [7, 30, 90] as const;
export type DashboardWindow = (typeof DASHBOARD_WINDOWS)[number];

export const dashboardQuerySchema = z.object({
  plantId: z.uuid().optional(),
  days: z.coerce
    .number()
    .int()
    .refine((value): value is DashboardWindow => (DASHBOARD_WINDOWS as readonly number[]).includes(value), {
      message: 'Window must be 7, 30 or 90 days',
    })
    .default(30),
});

export type DashboardQuery = z.infer<typeof dashboardQuerySchema>;

export interface DashboardPlant {
  id: string;
  code: string;
  name: string;
  designRecoveryPct: number | null;
}

export interface DashboardKpis {
  /** Plants the caller can reach; the dashboard is per-plant but this frames the selector. */
  plantsInScope: number;
  readingsInWindow: number;
  drafts: number;
  voided: number;
  /** Individual measurements outside their plausibility bounds. */
  outOfRange: number;
  /** Distinct parameters recorded in the window. */
  parametersRecorded: number;
}

export interface LatestMeasurement {
  code: string;
  name: string;
  value: number;
  unit: string;
  withinRange: boolean;
}

export interface LatestReadingByPoint {
  samplePoint: SamplePoint;
  sampledAt: string;
  status: 'draft' | 'final' | 'void';
  measurements: LatestMeasurement[];
}

export interface TrendPoint {
  sampledAt: string;
  value: number;
}

export interface TrendSeries {
  parameter: { code: string; name: string; unit: string };
  samplePoint: SamplePoint;
  points: TrendPoint[];
}

/**
 * Observed membrane performance from the latest final/draft feed and permeate TDS.
 * Recovery needs flows, which readings do not yet carry, so only rejection is shown.
 */
export interface DashboardPerformance {
  feedTdsMgL: number;
  permeateTdsMgL: number;
  saltRejectionPct: number;
  saltPassagePct: number;
  feedSampledAt: string;
  permeateSampledAt: string;
}

export interface DashboardSummary {
  plant: DashboardPlant | null;
  windowDays: number;
  generatedAt: string;
  kpis: DashboardKpis;
  latestByPoint: LatestReadingByPoint[];
  trends: TrendSeries[];
  recentReadings: ReadingSummary[];
  /** Null when either feed or permeate TDS is missing. */
  performance?: DashboardPerformance | null;
  /** Chemical stock position for the selected plant. */
  inventory?: InventorySummary;
}

/**
 * Parameters the dashboard trends, by sample point. Feed and permeate TDS side by
 * side is the clearest single picture of whether the membranes are behaving: the gap
 * between them is the rejection the plant is actually achieving.
 */
export const DASHBOARD_TRENDS: { code: string; samplePoint: SamplePoint }[] = [
  { code: 'TDS', samplePoint: 'raw_feed' },
  { code: 'TDS', samplePoint: 'permeate' },
  { code: 'COND', samplePoint: 'permeate' },
];
