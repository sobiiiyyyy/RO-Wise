-- 0004_water_quality.sql
-- Laboratory records.
--
-- Measurements use numeric, never float: a conductivity of 1250.4 must round-trip
-- exactly, and float arithmetic on dosing inputs produces the kind of drift that
-- shows up in a viva as "the calculator and the app disagree".

CREATE TABLE IF NOT EXISTS water_quality_parameters (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code           citext      NOT NULL UNIQUE,
  name           text        NOT NULL,
  category       text        NOT NULL
                             CHECK (category IN ('physical', 'chemical', 'operational')),
  canonical_unit text        NOT NULL,
  min_allowed    numeric(12, 4),
  max_allowed    numeric(12, 4),
  decimals       smallint    NOT NULL DEFAULT 2 CHECK (decimals BETWEEN 0 AND 6),
  display_order  smallint    NOT NULL DEFAULT 0,
  is_active      boolean     NOT NULL DEFAULT true,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT water_quality_parameters_range CHECK (
    min_allowed IS NULL OR max_allowed IS NULL OR min_allowed < max_allowed
  )
);

CREATE TRIGGER water_quality_parameters_set_updated_at
  BEFORE UPDATE ON water_quality_parameters
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

COMMENT ON COLUMN water_quality_parameters.min_allowed IS
  'Plausibility bound, not a compliance limit: values outside it are rejected as data-entry errors.';

CREATE TABLE IF NOT EXISTS water_quality_readings (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  plant_id     uuid        NOT NULL REFERENCES plants (id) ON DELETE CASCADE,
  sample_point text        NOT NULL
                           CHECK (sample_point IN
                             ('raw_feed', 'after_pretreatment', 'permeate', 'concentrate', 'product')),
  sampled_at   timestamptz NOT NULL,
  recorded_by  uuid        NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
  status       text        NOT NULL DEFAULT 'draft'
                           CHECK (status IN ('draft', 'final', 'void')),
  void_reason  text,
  notes        text,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now(),
  deleted_at   timestamptz,
  -- A voided record must say why; an active record must not.
  CONSTRAINT water_quality_readings_void_reason CHECK (
    (status = 'void' AND void_reason IS NOT NULL AND length(btrim(void_reason)) > 0)
    OR (status <> 'void' AND void_reason IS NULL)
  )
);

-- One reading per plant + sample point + timestamp. Voided rows are excluded so a
-- correction can reuse the timestamp; a partial index keeps that expressible.
CREATE UNIQUE INDEX IF NOT EXISTS water_quality_readings_unique_idx
  ON water_quality_readings (plant_id, sample_point, sampled_at)
  WHERE status <> 'void' AND deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS water_quality_readings_history_idx
  ON water_quality_readings (plant_id, sampled_at DESC)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS water_quality_readings_point_idx
  ON water_quality_readings (plant_id, sample_point);

CREATE TRIGGER water_quality_readings_set_updated_at
  BEFORE UPDATE ON water_quality_readings
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

COMMENT ON TABLE water_quality_readings IS
  'Immutable once status = final: corrections are a void + a new reading, so history is never rewritten.';

CREATE TABLE IF NOT EXISTS water_quality_items (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reading_id   uuid   NOT NULL REFERENCES water_quality_readings (id) ON DELETE CASCADE,
  parameter_id uuid   NOT NULL REFERENCES water_quality_parameters (id) ON DELETE RESTRICT,
  value        numeric(12, 4) NOT NULL,
  unit         text   NOT NULL,
  created_at   timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT water_quality_items_unique UNIQUE (reading_id, parameter_id)
);

CREATE INDEX IF NOT EXISTS water_quality_items_parameter_idx
  ON water_quality_items (parameter_id);

COMMENT ON COLUMN water_quality_items.unit IS
  'Unit as entered. Stored per item so a historic record keeps the unit it was recorded in.';
