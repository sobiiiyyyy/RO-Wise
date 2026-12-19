-- 0007_chemicals_inventory.sql
-- Chemical master data and basic per-plant inventory (proposal §11.1, FYP-I).
--
-- Design:
--   • chemicals            global product master (one row per product as supplied)
--   • plant_chemicals      which chemicals a plant stocks, in which unit, with a reorder level
--   • inventory_transactions  append-only ledger; the balance is SUM(quantity), never a stored number
--
-- Quantities are stored signed (receipt +, consumption −, adjustment ±) so a balance is
-- one aggregate and a ledger can be audited line by line.

CREATE TABLE IF NOT EXISTS chemicals (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code                  citext        NOT NULL UNIQUE,
  name                  text          NOT NULL,
  category              text          NOT NULL CHECK (category IN
                          ('antiscalant', 'biocide', 'acid', 'alkali', 'coagulant',
                           'dechlorinator', 'cleaning', 'other')),
  manufacturer          text,
  product_strength_pct  numeric(6, 3) NOT NULL CHECK (product_strength_pct > 0 AND product_strength_pct <= 100),
  density_kg_l          numeric(6, 4) NOT NULL CHECK (density_kg_l BETWEEN 0.5 AND 3),
  dose_min_mg_l         numeric(10, 3) CHECK (dose_min_mg_l >= 0),
  dose_max_mg_l         numeric(10, 3) CHECK (dose_max_mg_l > 0),
  hazard_class          text,
  notes                 text,
  is_active             boolean       NOT NULL DEFAULT true,
  created_by            uuid          REFERENCES users (id) ON DELETE SET NULL,
  created_at            timestamptz   NOT NULL DEFAULT now(),
  updated_at            timestamptz   NOT NULL DEFAULT now(),
  CONSTRAINT chemicals_dose_range CHECK (
    dose_min_mg_l IS NULL OR dose_max_mg_l IS NULL OR dose_min_mg_l <= dose_max_mg_l
  )
);

CREATE TRIGGER chemicals_set_updated_at
  BEFORE UPDATE ON chemicals
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE INDEX IF NOT EXISTS chemicals_category_idx ON chemicals (category) WHERE is_active;

COMMENT ON COLUMN chemicals.product_strength_pct IS
  'Active content of the product as supplied, % w/w. Used to convert an active-basis dose to product mass.';
COMMENT ON COLUMN chemicals.dose_min_mg_l IS
  'Supplier-stated dose range (reference only). The application never recommends a dose on its own.';

CREATE TABLE IF NOT EXISTS plant_chemicals (
  plant_id       uuid          NOT NULL REFERENCES plants (id) ON DELETE CASCADE,
  chemical_id    uuid          NOT NULL REFERENCES chemicals (id) ON DELETE RESTRICT,
  unit           text          NOT NULL DEFAULT 'kg' CHECK (unit IN ('kg', 'L')),
  reorder_level  numeric(14, 3) NOT NULL DEFAULT 0 CHECK (reorder_level >= 0),
  created_at     timestamptz   NOT NULL DEFAULT now(),
  updated_at     timestamptz   NOT NULL DEFAULT now(),
  PRIMARY KEY (plant_id, chemical_id)
);

CREATE TRIGGER plant_chemicals_set_updated_at
  BEFORE UPDATE ON plant_chemicals
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE IF NOT EXISTS inventory_transactions (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  plant_id      uuid          NOT NULL,
  chemical_id   uuid          NOT NULL,
  type          text          NOT NULL CHECK (type IN ('receipt', 'consumption', 'adjustment')),
  quantity      numeric(14, 3) NOT NULL CHECK (quantity <> 0),
  occurred_at   timestamptz   NOT NULL DEFAULT now(),
  batch_number  text,
  supplier      text,
  unit_cost     numeric(14, 4) CHECK (unit_cost >= 0),
  expiry_date   date,
  notes         text,
  recorded_by   uuid          NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
  created_at    timestamptz   NOT NULL DEFAULT now(),
  -- A transaction can only exist for a chemical the plant actually stocks.
  FOREIGN KEY (plant_id, chemical_id) REFERENCES plant_chemicals (plant_id, chemical_id) ON DELETE CASCADE,
  -- Sign must agree with the type; only an adjustment may go either way.
  CONSTRAINT inventory_transactions_sign CHECK (
    (type = 'receipt' AND quantity > 0) OR
    (type = 'consumption' AND quantity < 0) OR
    (type = 'adjustment')
  )
);

CREATE INDEX IF NOT EXISTS inventory_transactions_stock_idx
  ON inventory_transactions (plant_id, chemical_id, occurred_at DESC);

COMMENT ON TABLE inventory_transactions IS
  'Append-only chemical stock ledger. Balance = SUM(quantity) per (plant, chemical).';
