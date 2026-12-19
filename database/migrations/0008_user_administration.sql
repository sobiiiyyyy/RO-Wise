-- 0008_user_administration.sql
-- Staff account administration (super admin creates accounts; credentials are e-mailed).
--
--   must_change_password       set when an administrator issues a temporary password;
--                              the API refuses every operation except changing it.
--   temp_password_expires_at   a temporary password is single-purpose and short-lived.
--   created_by                 who provisioned the account (accountability).

ALTER TABLE users
  ADD COLUMN IF NOT EXISTS must_change_password     boolean     NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS temp_password_expires_at timestamptz,
  ADD COLUMN IF NOT EXISTS created_by               uuid REFERENCES users (id) ON DELETE SET NULL;

COMMENT ON COLUMN users.must_change_password IS
  'True after an administrator issues a temporary password; cleared by the user''s own password change.';
COMMENT ON COLUMN users.temp_password_expires_at IS
  'Sign-in with the temporary password is refused after this instant.';
