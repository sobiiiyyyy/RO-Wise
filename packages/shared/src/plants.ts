import { z } from 'zod';
import { PLANT_ROLES, type PlantRole } from './roles.ts';
import { paginationSchema } from './pagination.ts';

/**
 * Plant contracts.
 *
 * Field names are camelCase on the wire and snake_case in SQL; the repository is the
 * only place that translates, so neither the UI nor the database vocabulary leaks
 * into the other.
 */

export const FEED_SOURCES = [
  'groundwater',
  'surface',
  'seawater',
  'municipal',
  'wastewater',
  'mixed',
] as const;
export type FeedSource = (typeof FEED_SOURCES)[number];

export const PLANT_STATUSES = ['active', 'commissioning', 'archived'] as const;
export type PlantStatus = (typeof PLANT_STATUSES)[number];

export const FEED_SOURCE_LABELS: Record<FeedSource, string> = {
  groundwater: 'Groundwater (borehole)',
  surface: 'Surface water (canal/river)',
  seawater: 'Seawater',
  municipal: 'Municipal supply',
  wastewater: 'Wastewater / reuse',
  mixed: 'Mixed sources',
};

export const PLANT_STATUS_LABELS: Record<PlantStatus, string> = {
  active: 'Active',
  commissioning: 'Commissioning',
  archived: 'Archived',
};

// A plant code is a short human key (RW-KHI-01): letters, digits and dashes only, so
// it stays safe in URLs, logs and exported filenames.
const plantCode = z
  .string()
  .trim()
  .min(2, 'Code must be at least 2 characters')
  .max(20, 'Code must be at most 20 characters')
  .regex(/^[A-Za-z0-9-]+$/, 'Use letters, digits and dashes only');

/**
 * Empty string → undefined before coercion.
 *
 * Without this, an untouched optional number input arrives as '' and `z.coerce.number()`
 * turns it into 0 — which then fails `.positive()` and blocks submission. A blank
 * field must mean "not supplied", not "zero".
 */
const emptyToUndefined = (value: unknown) =>
  value === '' || value === null || value === undefined ? undefined : value;

const positive = (max: number, label: string) =>
  z.preprocess(
    emptyToUndefined,
    z.coerce
      .number()
      .positive(`${label} must be greater than zero`)
      .max(max, `${label} looks implausible (max ${max})`)
      .optional()
  );

const optionalInt = (min: number, max: number, label: string) =>
  z.preprocess(
    emptyToUndefined,
    z.coerce
      .number()
      .int()
      .min(min, `${label} must be at least ${min}`)
      .max(max)
      .optional()
  );

const optionalDecimal = (min: number, max: number, minMessage: string, maxMessage: string) =>
  z.preprocess(
    emptyToUndefined,
    z.coerce.number().min(min, minMessage).max(max, maxMessage).optional()
  );

export const createPlantSchema = z.object({
  code: plantCode,
  name: z.string().trim().min(2, 'Name is too short').max(120),
  location: z.string().trim().max(200).optional(),
  feedSource: z.enum(FEED_SOURCES).default('groundwater'),

  designCapacityM3h: positive(100_000, 'Design capacity'),
  designRecoveryPct: z.preprocess(
    emptyToUndefined,
    z.coerce
      .number()
      .gt(0, 'Recovery must be greater than zero')
      .lt(100, 'Recovery must be below 100%')
      .optional()
  ),
  designPressureBar: positive(200, 'Design pressure'),
  designTemperatureC: optionalDecimal(
    -5,
    80,
    'Temperature is implausibly low',
    'Temperature is implausibly high'
  ),

  stages: optionalInt(1, 4, 'Stages'),
  vesselsTotal: optionalInt(1, 200, 'Vessels'),
  membranesPerVessel: optionalInt(1, 20, 'Membranes per vessel'),
  membraneModel: z.string().trim().max(80).optional(),

  notes: z.string().trim().max(2000).optional(),
});

export type CreatePlantInput = z.infer<typeof createPlantSchema>;

export const updatePlantSchema = createPlantSchema
  .partial()
  .extend({ status: z.enum(PLANT_STATUSES).optional() })
  // A plant always needs a name and a code; `.partial()` is for the rest.
  .refine((value) => Object.keys(value).length > 0, { message: 'No changes supplied' });

export type UpdatePlantInput = z.infer<typeof updatePlantSchema>;

export const plantListQuerySchema = paginationSchema.extend({
  search: z.string().trim().max(80).optional(),
  status: z.enum(PLANT_STATUSES).optional(),
});

export type PlantListQuery = z.infer<typeof plantListQuerySchema>;

export const addMemberSchema = z.object({
  userId: z.uuid('Select a user'),
  role: z.enum(PLANT_ROLES),
});

export type AddMemberInput = z.infer<typeof addMemberSchema>;

export const updateMemberSchema = z.object({
  role: z.enum(PLANT_ROLES),
});

export type UpdateMemberInput = z.infer<typeof updateMemberSchema>;

/* ── response shapes ─────────────────────────────────────────────────────────── */

export interface Plant {
  id: string;
  code: string;
  name: string;
  location: string | null;
  feedSource: FeedSource;
  designCapacityM3h: number | null;
  designRecoveryPct: number | null;
  designPressureBar: number | null;
  designTemperatureC: number | null;
  stages: number | null;
  vesselsTotal: number | null;
  membranesPerVessel: number | null;
  membraneModel: string | null;
  status: PlantStatus;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
  /** The caller's own role on this plant; null for a super administrator without a membership. */
  myRole: PlantRole | null;
  memberCount: number;
}

export interface PlantMember {
  userId: string;
  email: string;
  fullName: string;
  role: PlantRole;
  addedAt: string;
}
