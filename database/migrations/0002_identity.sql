-- 0002_identity.sql
-- Users, sessions.
--
-- Roles are stored as text with a CHECK constraint rather than a PostgreSQL
-- enum: adding a value to an enum requires ALTER TYPE and cannot run inside some
-- transaction contexts, whereas extending a CHECK constraint is a one-line
-- migration. The canonical list lives in packages/shared/src/roles.ts.

CREATE TABLE IF NOT EXISTS users (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email               citext      NOT NULL UNIQUE,
  password_hash       text        NOT NULL,
  full_name           text        NOT NULL,
  global_role         text        NOT NULL DEFAULT 'user'
                                  CHECK (global_role IN ('super_admin', 'user')),
  status              text        NOT NULL DEFAULT 'active'
                                  CHECK (status IN ('active', 'inactive')),
  failed_attempts     integer     NOT NULL DEFAULT 0 CHECK (failed_attempts >= 0),
  locked_until        timestamptz,
  last_login_at       timestamptz,
  password_changed_at timestamptz NOT NULL DEFAULT now(),
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now(),
  deleted_at          timestamptz,
  CONSTRAINT users_full_name_not_blank CHECK (length(btrim(full_name)) > 0)
);

COMMENT ON COLUMN users.failed_attempts IS
  'Consecutive failed logins; reset on success. Drives account lockout.';
COMMENT ON COLUMN users.locked_until IS
  'Login is refused while now() < locked_until.';

CREATE INDEX IF NOT EXISTS users_global_role_idx
  ON users (global_role) WHERE deleted_at IS NULL;

CREATE TRIGGER users_set_updated_at
  BEFORE UPDATE ON users
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- Refresh tokens are stored hashed: a database leak must not hand out sessions.
-- family_id groups one login chain so a detected replay revokes the whole chain.
CREATE TABLE IF NOT EXISTS refresh_tokens (
  id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id              uuid        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  token_hash           text        NOT NULL UNIQUE,
  family_id            uuid        NOT NULL,
  expires_at           timestamptz NOT NULL,
  revoked_at           timestamptz,
  replaced_by_token_id uuid        REFERENCES refresh_tokens (id) ON DELETE SET NULL,
  ip                   inet,
  user_agent           text,
  created_at           timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS refresh_tokens_user_idx   ON refresh_tokens (user_id);
CREATE INDEX IF NOT EXISTS refresh_tokens_family_idx ON refresh_tokens (family_id);
CREATE INDEX IF NOT EXISTS refresh_tokens_live_idx
  ON refresh_tokens (user_id) WHERE revoked_at IS NULL;

COMMENT ON TABLE refresh_tokens IS
  'Rotating refresh tokens. token_hash = SHA-256 of the opaque token; reuse of a '
  'rotated token triggers revocation of every token in the same family_id.';
