import { z } from 'zod';
import { paginationSchema } from './pagination.ts';

/**
 * Water-quality contracts.
 *
 * A reading is a header (which plant, which sample point, when) plus N measurements.
 * The measurements are validated against the plant's parameter master, not against
 * hard-coded lists, so adding a parameter is a data change rather than a deployment.
 */

export const SAMPLE_POINTS = [
  'raw_feed',
  'after_pretreatment',
  'permeate',
  'concentrate',
  'product',
] as const;

export type SamplePoint = (typeof SAMPLE_POINTS)[number];

export const SAMPLE_POINT_LABELS: Record<SamplePoint, string> = {
  raw_feed: 'Raw feed',
  after_pretreatment: 'After pretreatment',
  permeate: 'Permeate',
  concentrate: 'Concentrate',
  product: 'Final product',
};

export const READING_STATUSES = ['draft', 'final', 'void'] as const;
export type ReadingStatus = (typeof READING_STATUSES)[number];

export const READING_STATUS_LABELS: Record<ReadingStatus, string> = {
  draft: 'Draft',
  final: 'Final',
  void: 'Voided',
};

/** Units the parameter master may use. Phase 7 adds conversion between them. */
export const MEASUREMENT_UNITS = [
  'mg/L',
  'uS/cm',
  'NTU',
  'SU',
  'degC',
  'mV',
  '%/min',
] as const;

export type MeasurementUnit = (typeof MEASUREMENT_UNITS)[number];

/**
 * A reading may not be timestamped further into the future than this. It exists to
 * catch clock drift and fat-fingered dates, not to be a hard scheduling rule.
 */
export const MAX_FUTURE_MINUTES = 5;

const isoDateTime = z.iso.datetime({ offset: true });

export const readingItemSchema = z.object({
  parameterId: z.uuid('Select a parameter'),
  // Coerce so a value coming from an <input> string works, but reject NaN/Infinity.
  value: z.coerce
    .number()
    .refine((value) => Number.isFinite(value), 'Value must be a number'),
  unit: z.string().trim().min(1, 'Unit is required').max(20),
});

export type ReadingItemInput = z.infer<typeof readingItemSchema>;

export const createReadingSchema = z.object({
  plantId: z.uuid('Select a plant'),
  samplePoint: z.enum(SAMPLE_POINTS),
  sampledAt: isoDateTime,
  status: z.enum(['draft', 'final']).default('final'),
  notes: z.string().trim().max(1000).optional(),
  items: z
    .array(readingItemSchema)
    .min(1, 'Record at least one parameter')
    .max(40, 'A reading cannot hold more than 40 parameters'),
});

export type CreateReadingInput = z.infer<typeof createReadingSchema>;

export const updateReadingSchema = z
  .object({
    status: z.literal('final').optional(),
    sampledAt: isoDateTime.optional(),
    notes: z.string().trim().max(1000).optional(),
    items: z.array(readingItemSchema).min(1).max(40).optional(),
  })
  .refine((value) => Object.keys(value).length > 0, { message: 'No changes supplied' });

export type UpdateReadingInput = z.infer<typeof updateReadingSchema>;

export const voidReadingSchema = z.object({
  reason: z
    .string()
    .trim()
    .min(5, 'Give a reason of at least 5 characters')
    .max(500, 'Reason is too long'),
});

export type VoidReadingInput = z.infer<typeof voidReadingSchema>;

export const readingListQuerySchema = paginationSchema.extend({
  plantId: z.uuid().optional(),
  samplePoint: z.enum(SAMPLE_POINTS).optional(),
  status: z.enum(READING_STATUSES).optional(),
  from: isoDateTime.optional(),
  to: isoDateTime.optional(),
});

export type ReadingListQuery = z.infer<typeof readingListQuerySchema>;

/* ── response shapes ─────────────────────────────────────────────────────────── */

export interface WaterQualityParameter {
  id: string;
  code: string;
  name: string;
  category: 'physical' | 'chemical' | 'operational';
  canonicalUnit: string;
  minAllowed: number | null;
  maxAllowed: number | null;
  decimals: number;
  displayOrder: number;
}

export interface ReadingSummary {
  id: string;
  plantId: string;
  plantCode: string;
  plantName: string;
  samplePoint: SamplePoint;
  sampledAt: string;
  status: ReadingStatus;
  notes: string | null;
  voidReason: string | null;
  recordedBy: { id: string; fullName: string };
  itemCount: number;
}

export interface ReadingItem {
  parameterId: string;
  code: string;
  name: string;
  unit: string;
  value: number;
  minAllowed: number | null;
  maxAllowed: number | null;
  /** False when the recorded value sits outside the parameter's plausibility bounds. */
  withinRange: boolean;
}

export interface ReadingDetail extends ReadingSummary {
  items: ReadingItem[];
}
