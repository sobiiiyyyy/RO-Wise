import type {
  Chemical,
  InventoryTransaction,
  InventoryTransactionType,
  StockItem,
  StockUnit,
} from '@ro-wise/shared';

/* ── chemical master ──────────────────────────────────────────────────────── */

export interface ChemicalRow {
  id: string;
  code: string;
  name: string;
  category: Chemical['category'];
  manufacturer: string | null;
  product_strength_pct: number;
  density_kg_l: number;
  dose_min_mg_l: number | null;
  dose_max_mg_l: number | null;
  hazard_class: string | null;
  notes: string | null;
  is_active: boolean;
  created_at: Date;
  updated_at: Date;
}

export function toChemical(row: ChemicalRow): Chemical {
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    category: row.category,
    manufacturer: row.manufacturer,
    productStrengthPct: row.product_strength_pct,
    densityKgL: row.density_kg_l,
    doseMinMgL: row.dose_min_mg_l,
    doseMaxMgL: row.dose_max_mg_l,
    hazardClass: row.hazard_class,
    notes: row.notes,
    isActive: row.is_active,
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
  };
}

/** API field → column map. Only these columns are writable through the API. */
export const CHEMICAL_UPDATABLE_COLUMNS: Readonly<Record<string, string>> = {
  code: 'code',
  name: 'name',
  category: 'category',
  manufacturer: 'manufacturer',
  productStrengthPct: 'product_strength_pct',
  densityKgL: 'density_kg_l',
  doseMinMgL: 'dose_min_mg_l',
  doseMaxMgL: 'dose_max_mg_l',
  hazardClass: 'hazard_class',
  notes: 'notes',
  isActive: 'is_active',
};

/* ── inventory ────────────────────────────────────────────────────────────── */

export interface StockItemRow {
  plant_id: string;
  chemical_id: string;
  code: string;
  name: string;
  category: Chemical['category'];
  product_strength_pct: number;
  density_kg_l: number;
  unit: StockUnit;
  reorder_level: number;
  balance: number;
  last_receipt_at: Date | null;
  last_consumption_at: Date | null;
  consumed_30d: number;
}

export function toStockItem(row: StockItemRow): StockItem {
  const avgDaily = row.consumed_30d > 0 ? row.consumed_30d / 30 : null;
  return {
    plantId: row.plant_id,
    chemical: {
      id: row.chemical_id,
      code: row.code,
      name: row.name,
      category: row.category,
      productStrengthPct: row.product_strength_pct,
      densityKgL: row.density_kg_l,
    },
    unit: row.unit,
    reorderLevel: row.reorder_level,
    balance: Math.round(row.balance * 1000) / 1000,
    belowReorder: row.balance <= row.reorder_level,
    lastReceiptAt: row.last_receipt_at ? row.last_receipt_at.toISOString() : null,
    lastConsumptionAt: row.last_consumption_at ? row.last_consumption_at.toISOString() : null,
    avgDailyConsumption: avgDaily === null ? null : Math.round(avgDaily * 100) / 100,
    daysOfCover: avgDaily === null ? null : Math.max(0, Math.round((row.balance / avgDaily) * 10) / 10),
  };
}

export interface InventoryTransactionRow {
  id: string;
  plant_id: string;
  chemical_id: string;
  chemical_code: string;
  chemical_name: string;
  type: InventoryTransactionType;
  quantity: number;
  unit: StockUnit;
  occurred_at: Date;
  batch_number: string | null;
  supplier: string | null;
  unit_cost: number | null;
  expiry_date: string | null;
  notes: string | null;
  recorded_by: string;
  recorded_by_name: string;
  created_at: Date;
}

export function toInventoryTransaction(row: InventoryTransactionRow): InventoryTransaction {
  return {
    id: row.id,
    plantId: row.plant_id,
    chemicalId: row.chemical_id,
    chemicalCode: row.chemical_code,
    chemicalName: row.chemical_name,
    type: row.type,
    quantity: row.quantity,
    unit: row.unit,
    occurredAt: row.occurred_at.toISOString(),
    batchNumber: row.batch_number,
    supplier: row.supplier,
    unitCost: row.unit_cost,
    expiryDate: row.expiry_date,
    notes: row.notes,
    recordedBy: { id: row.recorded_by, fullName: row.recorded_by_name },
    createdAt: row.created_at.toISOString(),
  };
}

/** Converts a validated request quantity into its signed ledger effect. */
export function signedQuantity(type: InventoryTransactionType, quantity: number): number {
  if (type === 'consumption') return -Math.abs(quantity);
  if (type === 'receipt') return Math.abs(quantity);
  return quantity;
}

export interface NewInventoryTransaction {
  id: string | null;
  plantId: string;
  chemicalId: string;
  type: InventoryTransactionType;
  quantity: number;
  occurredAt: string | null;
  batchNumber: string | null;
  supplier: string | null;
  unitCost: number | null;
  expiryDate: string | null;
  notes: string | null;
  recordedBy: string;
}
