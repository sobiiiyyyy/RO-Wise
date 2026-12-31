import { z } from 'zod';
import { paginationSchema } from './pagination.ts';

/**
 * Chemical master data and plant inventory contracts (FYP-I "chemical master data
 * and basic inventory").
 *
 * Master data is global: one record per product, maintained by engineers. Inventory
 * is per plant: a plant stocks a subset of chemicals, and its balance is the sum of
 * an append-only transaction ledger — never a mutable number someone can overwrite.
 */

export const CHEMICAL_CATEGORIES = [
  'antiscalant',
  'biocide',
  'acid',
  'alkali',
  'coagulant',
  'dechlorinator',
  'cleaning',
  'other',
] as const;
export type ChemicalCategory = (typeof CHEMICAL_CATEGORIES)[number];

export const CHEMICAL_CATEGORY_LABELS: Record<ChemicalCategory, string> = {
  antiscalant: 'Antiscalant',
  biocide: 'Biocide',
  acid: 'Acid (pH correction)',
  alkali: 'Alkali (pH correction)',
  coagulant: 'Coagulant / flocculant',
  dechlorinator: 'Dechlorinator (SBS)',
  cleaning: 'CIP cleaning chemical',
  other: 'Other',
};

export const STOCK_UNITS = ['kg', 'L'] as const;
export type StockUnit = (typeof STOCK_UNITS)[number];

const emptyToUndefined = (value: unknown) =>
  value === '' || value === null || value === undefined ? undefined : value;

const optionalNumber = <T extends z.ZodType>(schema: T) => z.preprocess(emptyToUndefined, schema.optional());
const optionalText = (max: number) =>
  z.preprocess(emptyToUndefined, z.string().trim().max(max).optional());

const chemicalCode = z
  .string()
  .trim()
  .min(2, 'Code must be at least 2 characters')
  .max(20, 'Code must be at most 20 characters')
  .regex(/^[A-Za-z0-9-]+$/, 'Use letters, digits and dashes only');

const chemicalBase = z.object({
  code: chemicalCode,
  name: z.string().trim().min(2, 'Name is required').max(120),
  category: z.enum(CHEMICAL_CATEGORIES),
  manufacturer: optionalText(120),
  productStrengthPct: z.coerce
    .number()
    .positive('Strength must be greater than zero')
    .max(100, 'Strength cannot exceed 100 %'),
  densityKgL: z.coerce
    .number()
    .min(0.5, 'Density looks implausible (min 0.5 kg/L)')
    .max(3, 'Density looks implausible (max 3 kg/L)'),
  doseMinMgL: optionalNumber(z.coerce.number().min(0).max(10_000)),
  doseMaxMgL: optionalNumber(z.coerce.number().positive().max(10_000)),
  hazardClass: optionalText(60),
  notes: optionalText(2000),
});

const doseRangeValid = (value: { doseMinMgL?: number | undefined; doseMaxMgL?: number | undefined }) =>
  value.doseMinMgL === undefined || value.doseMaxMgL === undefined || value.doseMinMgL <= value.doseMaxMgL;

export const createChemicalSchema = chemicalBase.refine(doseRangeValid, {
  message: 'Minimum dose cannot exceed maximum dose',
  path: ['doseMinMgL'],
});
export type CreateChemicalInput = z.infer<typeof createChemicalSchema>;

export const updateChemicalSchema = chemicalBase
  .partial()
  .extend({ isActive: z.boolean().optional() })
  .refine(doseRangeValid, { message: 'Minimum dose cannot exceed maximum dose', path: ['doseMinMgL'] })
  .refine((value) => Object.keys(value).length > 0, { message: 'Nothing to update' });
export type UpdateChemicalInput = z.infer<typeof updateChemicalSchema>;

export const chemicalListQuerySchema = paginationSchema.extend({
  search: z.string().trim().max(100).optional(),
  category: z.enum(CHEMICAL_CATEGORIES).optional(),
  includeInactive: z
    .enum(['true', 'false'])
    .optional()
    .transform((value) => value === 'true'),
});
export type ChemicalListQuery = z.infer<typeof chemicalListQuerySchema>;

export interface Chemical {
  id: string;
  code: string;
  name: string;
  category: ChemicalCategory;
  manufacturer: string | null;
  productStrengthPct: number;
  densityKgL: number;
  doseMinMgL: number | null;
  doseMaxMgL: number | null;
  hazardClass: string | null;
  notes: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

/* ── inventory ──────────────────────────────────────────────────────────────── */

export const INVENTORY_TRANSACTION_TYPES = ['receipt', 'consumption', 'adjustment'] as const;
export type InventoryTransactionType = (typeof INVENTORY_TRANSACTION_TYPES)[number];

export const INVENTORY_TRANSACTION_LABELS: Record<InventoryTransactionType, string> = {
  receipt: 'Receipt (delivery)',
  consumption: 'Consumption',
  adjustment: 'Stock-take adjustment',
};

export const addStockItemSchema = z.object({
  chemicalId: z.uuid('Choose a chemical'),
  unit: z.enum(STOCK_UNITS).default('kg'),
  reorderLevel: z.coerce.number().min(0, 'Reorder level cannot be negative').max(1_000_000).default(0),
});
export type AddStockItemInput = z.infer<typeof addStockItemSchema>;

export const updateStockItemSchema = z.object({
  reorderLevel: z.coerce.number().min(0).max(1_000_000),
});
export type UpdateStockItemInput = z.infer<typeof updateStockItemSchema>;

const isoDateTime = z.iso.datetime({ offset: true });

export const createInventoryTransactionSchema = z
  .object({
    /** Chosen by the client when the form opens, so a repeated save is recorded only once. */
    id: z.uuid().optional(),
    chemicalId: z.uuid('Choose a chemical'),
    type: z.enum(INVENTORY_TRANSACTION_TYPES),
    /** Receipts and consumptions are positive; an adjustment may be negative. */
    quantity: z.coerce
      .number()
      .finite()
      .refine((value) => value !== 0, 'Quantity cannot be zero')
      .refine((value) => Math.abs(value) <= 1_000_000, 'Quantity looks implausible'),
    occurredAt: isoDateTime.optional(),
    batchNumber: optionalText(60),
    supplier: optionalText(120),
    unitCost: optionalNumber(z.coerce.number().min(0).max(1_000_000)),
    expiryDate: z.preprocess(emptyToUndefined, z.iso.date().optional()),
    notes: optionalText(1000),
  })
  .refine((value) => value.type === 'adjustment' || value.quantity > 0, {
    message: 'Quantity must be positive for receipts and consumption',
    path: ['quantity'],
  });
export type CreateInventoryTransactionInput = z.infer<typeof createInventoryTransactionSchema>;

/** Random v4 UUID. `crypto.randomUUID` is missing on phones and on plain-http pages. */
export function newTransactionId(): string {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (slot) => {
    const digit = Math.floor(Math.random() * 16);
    return (slot === 'x' ? digit : (digit & 3) | 8).toString(16);
  });
}

export const inventoryTransactionQuerySchema = paginationSchema.extend({
  chemicalId: z.uuid().optional(),
  type: z.enum(INVENTORY_TRANSACTION_TYPES).optional(),
});
export type InventoryTransactionQuery = z.infer<typeof inventoryTransactionQuerySchema>;

export interface StockItem {
  plantId: string;
  chemical: Pick<Chemical, 'id' | 'code' | 'name' | 'category' | 'productStrengthPct' | 'densityKgL'>;
  unit: StockUnit;
  reorderLevel: number;
  balance: number;
  belowReorder: boolean;
  lastReceiptAt: string | null;
  lastConsumptionAt: string | null;
  /** Average consumption per day over the last 30 days, in the stock unit. */
  avgDailyConsumption: number | null;
  /** balance ÷ avg daily consumption. */
  daysOfCover: number | null;
}

export interface InventoryTransaction {
  id: string;
  plantId: string;
  chemicalId: string;
  chemicalCode: string;
  chemicalName: string;
  type: InventoryTransactionType;
  /** Signed effect on the balance: receipts +, consumption −, adjustments ±. */
  quantity: number;
  unit: StockUnit;
  occurredAt: string;
  batchNumber: string | null;
  supplier: string | null;
  unitCost: number | null;
  expiryDate: string | null;
  notes: string | null;
  recordedBy: { id: string; fullName: string };
  createdAt: string;
}

export interface InventorySummary {
  items: number;
  belowReorder: number;
}

/* ── consumption analytics ─────────────────────────────────────────────────── */

export const consumptionQuerySchema = z.object({
  days: z.coerce.number().int().min(7).max(90).default(30),
});
export type ConsumptionQuery = z.infer<typeof consumptionQuerySchema>;

export interface ConsumptionSeries {
  days: number;
  series: { chemicalId: string; code: string; name: string; unit: StockUnit }[];
  /** One row per calendar day, oldest first; `values[chemicalId]` = quantity consumed that day. */
  points: { date: string; values: Record<string, number> }[];
}
