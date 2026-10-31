-- 0001_extensions.sql
-- Baseline objects every other migration depends on.
--
-- Deliberately minimal: PostgreSQL 13+ ships gen_random_uuid() in core, so
-- pgcrypto is not needed, and an extension that is not installed cannot block the
-- whole migration chain. citext is a *trusted* extension, which means the
-- database owner (the application role) may create it without superuser rights.

CREATE EXTENSION IF NOT EXISTS citext;

-- Shared updated_at trigger. One function, attached per table, instead of the
-- application remembering to set updated_at in every UPDATE statement.
CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

COMMENT ON FUNCTION set_updated_at() IS
  'BEFORE UPDATE trigger: stamps updated_at with the transaction timestamp.';
