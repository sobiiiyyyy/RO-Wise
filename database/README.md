# `database/` — schema, migrations and the local PostgreSQL instance

The database is a first-class part of this repository, not an afterthought inside the backend.

```
database/
├── migrations/     versioned, forward-only SQL + a bookkeeping table
├── seeds/          idempotent demo/reference data
├── scripts/        pg.mjs (lifecycle), migrate.mjs, seed.mjs, reset.mjs
├── ERD.md          entity diagram + column dictionary
└── .pgdata/        the running cluster's data directory (git-ignored)
```

## Why a local instance instead of a system install

This machine has no PostgreSQL service, no Docker and no package manager. Installing the EDB
installer would need administrator rights. Instead `scripts/fetch-postgres.mjs` downloads the
**official PostgreSQL 17 Windows binaries** (EDB distribution) and `database/scripts/pg.mjs` runs
them as a plain user process:

- nothing is installed system-wide, nothing is registered as a Windows service
- the server binds to `127.0.0.1` only
- the whole cluster can be deleted by removing `database/.pgdata`
- the application only reads a `DATABASE_URL`, so a normal PostgreSQL install or Docker Compose
  substitutes cleanly later

⚠️ **FYP-II note:** `pgvector` (needed for the RAG knowledge base) is not included in these binaries.
The AI phase must switch to Docker or a full PostgreSQL installation. Plan for it, do not discover it.

## Roles

| Role | Purpose | Privileges |
|---|---|---|
| `postgres` | superuser, used only by lifecycle scripts and `db:console` admin work | superuser |
| `ro_wise_app` | the role the API connects with | `LOGIN`, owns its two databases, no `CREATEDB`/`CREATEROLE`, not a superuser |

The API never connects as a superuser. `PUBLIC` privileges on both databases are revoked.

Two databases exist: `ro_wise` (development) and `ro_wise_test` (used by the test suite, which
refuses to run against the development database).

## Commands

```bash
npm run db:init        # initdb + role/databases + start (idempotent)
npm run db:up          # start
npm run db:down        # fast shutdown
npm run db:status      # exit 0 when running
npm run db:console     # psql as ro_wise_app on ro_wise
npm run db:bootstrap   # recreate role/databases (safe to re-run)
npm run db:migrate     # apply pending migrations
npm run db:seed        # load seed data (idempotent)
npm run db:reset       # drop the cluster, re-init, migrate, seed
```

## Migration rules

1. Migrations are **immutable once committed**. To change the schema, add a new file.
2. One concern per file, numbered `NNNN_snake_case.sql`.
3. Every migration must be re-runnable against a database created from zero
   (`npm run db:reset` proves it).
4. The runner records a checksum per migration and refuses to run if a committed file changed —
   this catches the classic "it works on my machine" drift.

## Pathology playbook

| Symptom | Cause | Fix |
|---|---|---|
| `password authentication failed for user "ro_wise_app"` | `.env` regenerated after the cluster was created | `npm run db:bootstrap` (resyncs the role password) |
| `could not create restricted token` | `pg_ctl` blocked in a restricted process-token environment | handled: `pg.mjs` falls back to launching `postgres.exe` directly |
| Server not running after a reboot | it is a user process, not a service | `npm run db:up` (or just `npm run dev`) |
| Cluster is wedged | corrupt/unclean shutdown | `npm run db:reset` |
