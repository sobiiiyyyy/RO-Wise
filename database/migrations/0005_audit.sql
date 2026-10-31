-- 0005_audit.sql
-- Audit trail and configurable settings.
--
-- Audit rows are append-only by construction: no UPDATE/DELETE grant is given to
-- the application role in a production deployment, and the table deliberately has
-- no trigger to mutate it later.

CREATE TABLE IF NOT EXISTS audit_logs (
  id          bigserial PRIMARY KEY,
  user_id     uuid        REFERENCES users (id) ON DELETE SET NULL,
  action      text        NOT NULL,
  entity_type text        NOT NULL,
  entity_id   uuid,
  plant_id    uuid        REFERENCES plants (id) ON DELETE SET NULL,
  ip          inet,
  user_agent  text,
  metadata    jsonb       NOT NULL DEFAULT '{}'::jsonb,
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS audit_logs_plant_time_idx ON audit_logs (plant_id, created_at DESC);
CREATE INDEX IF NOT EXISTS audit_logs_user_time_idx  ON audit_logs (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS audit_logs_action_idx     ON audit_logs (action);
CREATE INDEX IF NOT EXISTS audit_logs_entity_idx     ON audit_logs (entity_type, entity_id);

COMMENT ON TABLE audit_logs IS
  'Who did what, to which record, from where. Written for auth events, user/plant administration and reading lifecycle changes.';

-- Key/value settings with JSON payloads: thresholds, feature flags and other
-- values that must be tunable without a deployment. Values are validated by the
-- application, not by the schema.
CREATE TABLE IF NOT EXISTS app_settings (
  key         citext PRIMARY KEY,
  value       jsonb       NOT NULL,
  description text,
  updated_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TRIGGER app_settings_set_updated_at
  BEFORE UPDATE ON app_settings
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
