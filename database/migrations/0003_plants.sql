-- 0003_plants.sql
-- RO plants, their engineering configuration and membership.
--
-- Configuration lives on `plants` rather than a separate plant_configs table:
-- every field is 1:1 with the plant and always read together, so a join would
-- add cost and indirection for no benefit. If a plant ever needs *versioned*
-- configurations (design vs. as-built), that becomes its own table later.

CREATE TABLE IF NOT EXISTS plants (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code                  citext      NOT NULL UNIQUE,
  name                  text        NOT NULL,
  location              text,

  -- feed water source: drives which pretreatment assumptions are sensible
  feed_source           text        NOT NULL DEFAULT 'groundwater'
                                    CHECK (feed_source IN
                                      ('groundwater', 'surface', 'seawater', 'municipal', 'wastewater', 'mixed')),

  -- design envelope (the baseline every later performance calculation compares against)
  design_capacity_m3h   numeric(10, 2) CHECK (design_capacity_m3h > 0),
  design_recovery_pct   numeric(5, 2)  CHECK (design_recovery_pct > 0 AND design_recovery_pct < 100),
  design_pressure_bar   numeric(6, 2)  CHECK (design_pressure_bar > 0),
  design_temperature_c  numeric(5, 2)  CHECK (design_temperature_c > -5 AND design_temperature_c < 80),

  -- train arrangement
  stages                smallint CHECK (stages BETWEEN 1 AND 4),
  vessels_total         smallint CHECK (vessels_total > 0),
  membranes_per_vessel  smallint CHECK (membranes_per_vessel > 0),
  membrane_model        text,

  status                text        NOT NULL DEFAULT 'active'
                                    CHECK (status IN ('active', 'commissioning', 'archived')),
  notes                 text,
  created_by            uuid        REFERENCES users (id) ON DELETE SET NULL,
  created_at            timestamptz NOT NULL DEFAULT now(),
  updated_at            timestamptz NOT NULL DEFAULT now(),
  deleted_at            timestamptz,
  CONSTRAINT plants_name_not_blank CHECK (length(btrim(name)) > 0)
);

CREATE INDEX IF NOT EXISTS plants_status_idx ON plants (status) WHERE deleted_at IS NULL;

CREATE TRIGGER plants_set_updated_at
  BEFORE UPDATE ON plants
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

COMMENT ON COLUMN plants.design_recovery_pct IS
  'Design permeate/feed flow ratio in percent. Actual recovery is computed from readings and compared to this.';

-- Membership is what scopes every operational query: a user sees a plant only
-- through a row here, unless they are super_admin.
CREATE TABLE IF NOT EXISTS plant_members (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  plant_id   uuid        NOT NULL REFERENCES plants (id) ON DELETE CASCADE,
  user_id    uuid        NOT NULL REFERENCES users (id)  ON DELETE CASCADE,
  role       text        NOT NULL
                         CHECK (role IN ('plant_manager', 'engineer', 'operator', 'viewer')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT plant_members_unique UNIQUE (plant_id, user_id)
);

CREATE INDEX IF NOT EXISTS plant_members_user_idx  ON plant_members (user_id);
CREATE INDEX IF NOT EXISTS plant_members_plant_idx ON plant_members (plant_id);

CREATE TRIGGER plant_members_set_updated_at
  BEFORE UPDATE ON plant_members
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

COMMENT ON TABLE plant_members IS
  'Per-plant role. Combined with users.global_role it produces the effective permission set.';
