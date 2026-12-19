-- 0009_account_recovery.sql
-- Self-service password recovery and password hygiene.
--
--   password_reset_requests   one-time e-mailed verification codes (stored as HMAC, never
--                             in clear), attempt-limited, short-lived, single-use; a verified
--                             code is exchanged for a reset token (also stored hashed)
--   password_history          previous password hashes, so a reset cannot reinstate an old one

CREATE TABLE IF NOT EXISTS password_reset_requests (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id            uuid        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  code_hash          text        NOT NULL,
  expires_at         timestamptz NOT NULL,
  attempts           smallint    NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  verified_at        timestamptz,
  reset_token_hash   text UNIQUE,
  reset_expires_at   timestamptz,
  consumed_at        timestamptz,
  invalidated_at     timestamptz,
  ip                 inet,
  user_agent         text,
  created_at         timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS password_reset_requests_user_idx
  ON password_reset_requests (user_id, created_at DESC);

COMMENT ON TABLE password_reset_requests IS
  'E-mailed one-time codes for password recovery. code_hash = HMAC-SHA256(code); a request is live while not verified/consumed/invalidated and now() < expires_at.';

CREATE TABLE IF NOT EXISTS password_history (
  id            bigserial PRIMARY KEY,
  user_id       uuid        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  password_hash text        NOT NULL,
  created_at    timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS password_history_user_idx ON password_history (user_id, created_at DESC);
