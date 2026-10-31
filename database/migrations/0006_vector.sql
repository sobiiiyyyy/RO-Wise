-- 0006_vector.sql
-- pgvector — the vector store the FYP-II RAG knowledge base will use.
--
-- Why a migration and not a one-off install step: `db:reset` drops schema public
-- CASCADE, which takes every extension with it. Anything the application expects to
-- exist must be re-creatable from the migration chain, or a rebuild silently loses it.
--
-- The extension is optional at this stage (FYP-I does not use embeddings yet) and is
-- not present on every machine — the community Windows build has to be installed
-- separately. So the creation is guarded: a missing extension prints a notice instead
-- of failing the migration and blocking the whole schema.

DO $$
BEGIN
  CREATE EXTENSION IF NOT EXISTS vector;
  RAISE NOTICE 'pgvector ready';
EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'pgvector not available on this server — skipping (needed from FYP-II phase S6)';
END
$$;
