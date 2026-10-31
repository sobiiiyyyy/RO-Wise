# Toolchain — what is installed, where, and how to prove it

Running `node scripts/doctor.mjs` verifies every row of this table on the current machine.
The proposal's §9 "Tools/Technology" is the specification; this document records what actually
exists and why anything deviates.

---

## 1. Status matrix

| Proposal requirement | Installed | Version | Location | Administrator needed? |
|---|---|---|---|---|
| React.js (frontend) | ✅ npm workspace | React 19.3.1 | `frontend/` | no |
| Node.js + Express.js | ✅ | Node 24.19.0, Express 5.3.0 | `C:\Program Files\nodejs` | no |
| PostgreSQL | ✅ official binaries | **17.11** | `.tools/pg/pgsql` | no |
| pgvector | ✅ extension | **0.8.6** | `.tools/pg/pgsql/{lib,share}` | no |
| Python + FastAPI | ✅ venv | Python 3.11.9, FastAPI 0.162, uvicorn 0.54 | `ai-service/.venv` | no |
| Recharts (visualisation) | ✅ npm dependency | 3.10.1 | `frontend/` | no |
| JWT + password hashing | ✅ libraries | jose 6, Argon2id (`@node-rs/argon2`) | `backend/` | no |
| Postman (API testing) | ✅ per-user install | latest | `%LOCALAPPDATA%\Postman\Postman.exe` | no |
| Git + GitHub | ✅ | Git 2.55.0, GitHub CLI 2.103.3 | `%LOCALAPPDATA%\Programs\gh` | no |
| Docker / Docker Compose | ❌ blocked | — | — | **yes** (script provided) |
| MS Word (documentation) | ✅ already present | Office | — | no |
| Diagrams / UML | ✅ Mermaid in Markdown | — | `docs/` | no |

Supporting tools installed for development: **VS Code** with ESLint, Prettier, Tailwind CSS
IntelliSense, PostgreSQL, REST Client, Python, Ruff; **pgAdmin 4** (bundled with the PostgreSQL
distribution).

---

## 2. PostgreSQL — why it is not a "normal install"

There is no PostgreSQL service, nothing under `C:\Program Files\PostgreSQL`, no PATH entry and no
registry footprint. Instead:

1. `node scripts/fetch-postgres.mjs` downloads the official EDB **binaries** distribution (≈325 MB).
2. The archive is extracted to `.tools/pg/pgsql`.
3. `npm run db:init` runs `initdb`, creates the least-privilege `ro_wise_app` role and the
   `ro_wise` / `ro_wise_test` databases, and starts the server on `127.0.0.1:5432`.
4. The cluster's data lives in `database/.pgdata`.

**Consequences you should know:**

- It does **not** start at boot (it is not a service). `npm run dev` and `npm run db:up` start it.
- It was stopped by a session restart during development — always run `npm run db:up` (or just
  `npm run dev`) after a reboot.
- Deleting `.tools/pg` and `database/.pgdata` removes it completely.
- `pg_DUMP`/`pg_restore`/`psql` are at `.tools/pg/pgsql/bin`; they are **not** on PATH, by design
  (no collision with a future system install).

## 3. pgvector — provenance matters

`pgvector` has no official Windows build, and compiling it needs MSVC build tools plus the
PostgreSQL headers (an administrator-level install). `node scripts/install-pgvector.mjs` therefore
installs the widely used community prebuild
([andreiramani/pgvector_pgsql_windows](https://github.com/andreiramani/pgvector_pgsql_windows))
matching the exact server major version.

> ⚠️ **This binary is unofficial.** It loads into the PostgreSQL process, so it belongs in the risk
> register. When FYP-II moves to Docker, the extension comes from the official
> `pgvector/pgvector:pg17` image instead — `docker-compose.yml` is already configured for that.

Verified working: `CREATE EXTENSION vector;` returns 0.8.6, `<->` distance operators evaluate, and an
HNSW index answers a nearest-neighbour query.

## 4. Docker Desktop — the one thing that needs you

Docker Desktop requires:

1. administrator rights (the process running the harness has **Medium integrity** — not elevated),
2. the **WSL 2** and **Virtual Machine Platform** Windows features,
3. a **reboot**, and virtualisation enabled in BIOS/UEFI.

None of that can be done from a non-elevated, possibly headless session, so it is packaged as a
script instead.

**Easiest — double-click** `scripts\install-docker.cmd`. It requests elevation (UAC prompt) and
bypasses the execution policy for you.

Or from an Administrator PowerShell:

```powershell
cd "C:\Users\sohai\OneDrive\Desktop\RO=Wise"
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\install-docker.ps1
```

> PowerShell refuses unsigned `.ps1` files under `RemoteSigned`/`AllSigned` policy. Running
> `.\scripts\install-docker.ps1` directly therefore fails with *"is not digitally signed"*. The
> `-ExecutionPolicy Bypass` switch scopes the exception to that single invocation — it does not
> weaken the machine policy.

The script is two-phase and idempotent: the first run enables the Windows features and asks for a
reboot; the second installs Docker Desktop silently and starts it. Then `docker compose up -d`
brings up a PostgreSQL 17 + pgvector container on port **55432** (chosen so it never collides with
the local instance on 5432).

**Docker is not required for the FYP-I mid-semester demo.** The proposal schedules
"Dockerized deployment" for the final delivery (FYP-II WBS phase 7), and the local PostgreSQL
already provides everything the mid slice needs.

## 5. Postman

Installed per-user (207 MB, silent Squirrel installer, no admin rights) at
`%LOCALAPPDATA%\Postman\Postman.exe`. It is entirely optional for day-to-day work:

- **VS Code REST Client** — `.http` files run requests straight from the editor (installed)
- **Supertest + Vitest** — the API is already covered by automated integration tests
- **`docs/API.md`** — every endpoint, request and response documented

The first Postman launch asks for an account; a workspace is not required to send raw requests.

## 6. Python AI service

A virtual environment is created at `ai-service/.venv` so nothing pollutes the system Python:

```powershell
python -m venv ai-service\.venv
.\ai-service\.venv\Scripts\python.exe -m pip install -r ai-service\requirements.txt
```

**Installed (verified by `npm run doctor`):** FastAPI 0.162, uvicorn 0.54, pydantic 2.14 +
pydantic-settings, psycopg 3.3 (binary), pgvector 0.5, httpx.

**Deferred:** `pypdf` and `python-multipart` live in `requirements-ingest.txt`. On this connection
PyPI sustained only ~80 KB/s and pypdf's index page exceeded it, so the install was split rather than
left blocking. They are needed only when building the knowledge base in FYP-II:

```powershell
.\ai-service\.venv\Scripts\python.exe -m pip install -r ai-service\requirements-ingest.txt
```

**Deliberately not installed:** torch / sentence-transformers (2–3 GB) — only needed when the RAG
pipeline is actually built.

## 7. Reproducing this environment on another machine

```powershell
git clone <repo> ro-wise
cd ro-wise
npm install
npm run setup                        # generates .env with fresh secrets
node scripts/fetch-postgres.mjs      # 325 MB official binaries
tar -xf .tools\pg\postgresql-*.zip -C .tools\pg
npm run db:init
node scripts/install-pgvector.mjs
node scripts/install-gh.mjs          # optional
python -m venv ai-service\.venv
.\ai-service\.venv\Scripts\python.exe -m pip install -r ai-service\requirements.txt
node scripts/doctor.mjs              # expect all required checks to pass
```
