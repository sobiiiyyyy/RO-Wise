# RO-Wise — Engineering Build Plan (FYP-I Mid-Semester → FYP-II)

**Project:** AI-Assisted Reverse Osmosis Water Treatment and Chemical Dosing Management System
**Team:** Yumna Mansoor (2380137), Sohaib Ahmed (2380132) — SZABIST University, Karachi
**Source of truth:** `docs/proposal_extracted.txt` (full text of `RO_Wise_FYP_Project_Proposal.docx`)
**Build window covered by this plan:** everything required to demo at **FYP-I mid-semester evaluation**

---

## 1. How this plan was derived

The proposal schedules the fall semester like this (§11 Milestones, §12 Schedule):

| Proposal activity | Semester window |
|---|---|
| Domain research & literature review | Weeks 1–3 |
| Requirements & scope finalization | Weeks 2–4 |
| Architecture, database & UI design | Weeks 4–6 |
| **Authentication & core platform** | **Weeks 6–9** |
| Water quality & chemical modules | Weeks 8–12 |
| Calculation engine & API validation | Weeks 10–15 |
| Testing FYP-I | Weeks 13–16 |

**FYP-I mid = end of Week 8** (midpoint of a 16-week semester). By that date the proposal commits
the team to: design baseline complete, PostgreSQL standing, authentication + roles working,
plant/configuration management working, and the water-quality module *begun*.

Everything in §11.2 "FYP-I Features" that lands after Week 8 is **deliberately deferred** — the
proposal itself lists "Scope becoming too large" as risk R4 and mitigates it with "prioritize core
features first".

> **Senior-dev note:** a mid evaluation is judged on a *running, coherent vertical slice*, not on
> the number of modules. Auth → plant → reading → dashboard is a story a panel can follow in five
> minutes. Six half-finished modules kill the demo.

---

## 2. Scope decision — what is built by FYP-I mid

### 2.1 IN SCOPE (the "mid slice")

| # | Capability | Proposal reference |
|---|---|---|
| 1 | Project skeleton: `frontend/`, `backend/`, `database/`, shared contracts, tooling, env management | §9 Tools/Technology, §5 Methodology |
| 2 | PostgreSQL schema v1 + versioned migrations + seed data + ERD | §11.1 "Database design and PostgreSQL setup" |
| 3 | Registration/login/logout/refresh, hashed passwords, session rotation, audit log | §11.1 "Authentication, user roles and permissions" |
| 4 | Role-based access control + per-plant membership scoping (5 roles) | §7.1 mitigation "JWT authentication, role-based authorization" |
| 5 | Multi-plant management + RO plant engineering configuration | §11.1 "RO plant and configuration management" |
| 6 | Water-quality parameter master + reading entry, history, filtering, detail view | §11.1 "Water-quality data entry and history" |
| 7 | Dashboard v1: plant selector, KPI cards, recent readings, trend chart | §11.1 "Initial dashboard and API integration" |
| 8 | Unit-conversion service (API + UI) — first instalments of the calculation engine | §11.1 "Core unit-conversion service" |
| 9 | Security hardening, test suite, API docs, demo script, mid-evaluation pack | §11.1 "Initial testing and documentation" |

### 2.2 OUT OF SCOPE for mid — deferred to **FYP-I final** (Weeks 9–16)

Chemical master data · chemical inventory/batches · validated DOSING calculation engine · RO
recovery / salt-rejection / differential-pressure calculations · advanced dashboard, monitoring &
trend analytics · configurable alerts · membrane & CIP records · cost/waste analysis · PDF/Excel
reports · Dockerised deployment · final FYP-I documentation.

### 2.3 OUT OF SCOPE for mid — deferred to **FYP-II**

RO Health Score · chemical consumption vs. baseline optimisation · dosing-pump management ·
Python/FastAPI RAG service · pgvector knowledge base · RO-AI assistant + plant-data tools · AI
evaluation & feedback · end-to-end/security/usability testing at scale · final deployment package,
user manual, final report and defence demo.

---

## 3. Architecture

### 3.1 Shape

Classic three-tier plus a thin shared-contract package. Deliberately boring: it is exactly what §5
Methodology promises, and it is what the panel will ask about.

```
Browser (React 19 + Vite + Redux Toolkit)
        │  HTTPS / JSON  (JWT access token in memory, refresh token in httpOnly cookie)
        ▼
Express 5 API  (Node 24, TypeScript, strict)
        │  routes → controllers → services → repositories
        ▼
PostgreSQL 17  (versioned SQL migrations, parameterised queries only)
```

### 3.2 Repository layout

```
RO-Wise/
├── docs/                     # proposal, plan, ERD, API spec, demo script, test evidence
├── database/                 # the database is a first-class folder, not a backend subfolder
│   ├── migrations/           # 0001_init.sql … versioned, forward-only
│   ├── seeds/                # idempotent demo/seed data
│   ├── scripts/              # pg / migrate / seed / reset
│   ├── ERD.md                # Mermaid ER diagram + column dictionary
│   └── README.md
├── backend/
│   ├── src/
│   │   ├── config/           # env schema (zod), dotenv loader, error codes
│   │   ├── db/               # pool, transaction helper, health probe
│   │   ├── middleware/       # auth, rbac, validate, rateLimit, error, requestId
│   │   ├── modules/          # one folder per bounded context
│   │   ├── lib/              # jwt, password, logger, pagination, response envelope
│   │   ├── app.ts            # express app factory (testable, no listen)
│   │   └── server.ts         # bootstrap only
│   └── tests/                # unit + integration (supertest against app factory)
├── frontend/
│   ├── src/
│   │   ├── app/              # store, router, providers, layout, guards
│   │   ├── features/         # auth, plants, water-quality, dashboard, calculations
│   │   ├── components/ui/    # primitives: Button, Input, Table, Card, Modal…
│   │   ├── hooks/            # useAppDispatch, usePermission, usePlantScope
│   │   └── lib/              # api client, formatters, constants
│   └── tests/
├── packages/shared/          # zod schemas + enums + types shared by BOTH tiers
├── scripts/                  # postgres fetch, env bootstrap, orchestration
└── package.json              # npm workspaces + root scripts
```

**Why `packages/shared`:** one Zod schema validates the payload on the client *and* on the server,
and its `z.infer` type is used by both. Requirements get written once. This is the single biggest
line-count saver in the plan.

### 3.3 Backend layering rules (enforced in review)

| Layer | May do | May not do |
|---|---|---|
| route | declare path, middlewares, handler | contain logic |
| controller | parse request, call service, shape response | touch SQL |
| service | domain rules, transactions, authorisation checks | know about `req`/`res` |
| repository | SQL only, returns typed rows | contain business rules |

Every service is unit-testable with a mocked repository; every repository is integration-testable
against the real schema.

### 3.4 Backend runs TypeScript natively

Node 24 strips types at load time, so there is **no backend build step**: `node src/server.ts` runs
`src/**/*.ts` directly, and `tsc --noEmit` is the type gate. This is why the codebase avoids
`enum` (uses `const` objects + union types) — `erasableSyntaxOnly` enforces it.

---

## 4. Technology decisions & rationale

| Concern | Choice | Why (and what we rejected) |
|---|---|---|
| Frontend | React 19 + Vite 7 + TypeScript strict | Vite over CRA (dead); strict TS catches half the bugs before runtime |
| Server state | **Redux Toolkit + RTK Query** | RTK Query deletes hand-written thunks/loading flags/cache invalidation — roughly 60% less client code. Rejected: raw `axios` + `useEffect` (duplication, stale data) |
| Client state | Redux slices **only** for UI/auth-session state | The #1 Redux bloat is mirroring server data into slices. We forbid it. |
| Styling | Tailwind 4 + small primitive library | Utilities per component ≈ less CSS to maintain; tokens keep it consistent |
| Forms | react-hook-form + shared Zod schema | Zero re-validation code; same schema as the API |
| Backend | Express 5 + TypeScript strict | Ubiquitous, well understood by the panel, huge ecosystem |
| Validation | Zod (single schema, both tiers) | Runtime + compile-time safety from one definition |
| DB | PostgreSQL 17 | Proposal mandate; real constraints, transactions, `numeric`, partial indexes |
| DB access | `pg` pool + hand-written SQL in repositories | Keeps SQL visible → easier to defend in viva. Rejected: Prisma (hides SQL, schema lives outside `database/`) |
| Migrations | small custom runner over `database/migrations/*.sql` | No ORM lock-in; fully transparent |
| Auth | Argon2id + JWT access (15 min) + rotating refresh (7 d, httpOnly cookie) | Short-lived access token limits blast radius; rotation + reuse detection catches stolen refresh tokens |
| Logging | pino + per-request `requestId`, redaction | Structured, redactable, greppable |
| Testing | Vitest + Supertest + React Testing Library (happy-dom) | One runner across tiers = less config |
| Docs | Markdown + Mermaid | Renders in the repo and on GitHub |

### 4.1 Local database — the environment problem, solved

This machine has **no PostgreSQL, no Docker, no winget/choco**, and an EDB installer would need
administrator rights. Instead the project downloads the **official PostgreSQL 17 Windows binaries**
(EDB distribution), extracts them to `.tools/pg`, and runs them as a plain user process on
`127.0.0.1:5432` — no Windows service, no admin, no system-wide side effects.

- `npm run db:init` → `initdb` + application role + databases + start
- `npm run db:up` / `db:down` / `db:status` / `db:console`
- The application only ever reads a `DATABASE_URL` derived from `PG_*`, so a standard PostgreSQL
  install or Docker Compose later is a configuration change, not a code change.
- ⚠️ **FYP-II:** `pgvector` is not part of these binaries. The RAG phase must switch to Docker or a
  full install — flagged now so nobody is surprised in spring.

---

## 5. Data model v1 (mid scope)

Eleven tables, normalised, soft-delete aware, audit-trailed.

```mermaid
erDiagram
  users ||--o{ refresh_tokens : owns
  users ||--o{ plant_members : "is member"
  plants ||--o{ plant_members : "has members"
  plants ||--o{ water_quality_readings : receives
  water_quality_readings ||--|{ water_quality_items : contains
  water_quality_parameters ||--o{ water_quality_items : "measured as"
  users ||--o{ water_quality_readings : records
  users ||--o{ audit_logs : generates

  users { uuid id PK
          citext email UK
          text password_hash
          text full_name
          text global_role
          text status
          int failed_attempts
          timestamptz locked_until }
  refresh_tokens { uuid id PK
                   uuid user_id FK
                   text token_hash UK
                   uuid family_id
                   timestamptz expires_at
                   timestamptz revoked_at }
  plants { uuid id PK
           citext code UK
           text name
           text feed_source
           numeric design_capacity_m3h
           numeric design_recovery_pct
           text status }
  water_quality_parameters { uuid id PK
                             citext code UK
                             text canonical_unit
                             numeric min_allowed
                             numeric max_allowed }
  water_quality_readings { uuid id PK
                           uuid plant_id FK
                           text sample_point
                           timestamptz sampled_at
                           text status }
  water_quality_items { uuid id PK
                        uuid reading_id FK
                        uuid parameter_id FK
                        numeric value
                        text unit }
  audit_logs { uuid id PK
               uuid user_id FK
               text action
               text entity_type
               uuid entity_id
               inet ip
               jsonb metadata }
```

Key deliberate choices:

- `numeric`, never `float`, for every measured or computed engineering value.
- `citext` for e-mail/codes so uniqueness is case-insensitive.
- Readings are **immutable once `final`**; corrections create a `void` + a new reading (audit
  requirement in §7.1). `draft` rows stay editable.
- Indexes: `(plant_id, sampled_at DESC)` for history, `(plant_id, sample_point)`, partial index on
  non-void readings.

---

## 6. Roles & permission matrix

Global role decides *system* reach; plant membership decides *data* reach. Deny by default.

| Permission | super_admin | plant_manager | engineer | operator | viewer |
|---|:--:|:--:|:--:|:--:|:--:|
| Manage users (system-wide) | ✅ | — | — | — | — |
| Create / archive plant | ✅ | — | — | — | — |
| Edit plant configuration | ✅ | ✅ | — | — | — |
| Manage plant members | ✅ | ✅ | — | — | — |
| View plant & dashboard | ✅ | ✅ own | ✅ own | ✅ own | ✅ own |
| Create water-quality reading | ✅ | ✅ | ✅ | ✅ | — |
| Edit own **draft** reading | ✅ | ✅ | ✅ | ✅ | — |
| Void a final reading | ✅ | ✅ | — | — | — |
| Run unit conversions | ✅ | ✅ | ✅ | ✅ | ✅ |
| Read audit log | ✅ | ✅ own plant | — | — | — |

Permissions are strings (`reading:create`) in one constant map, enforced by `requirePermission()`
middleware **and re-checked in the service layer** against plant membership. Route guards alone are
a classic IDOR hole — a user with `reading:read` must still not read another plant's rows. There is
an explicit integration test for exactly this.

---

## 7. API surface v1

Base path `/api/v1`. Envelope: `{ data, meta? }` / `{ error: { code, message, details?, requestId } }`.

| Method & path | Purpose | Access |
|---|---|---|
| `GET /health`, `GET /health/db` | liveness / DB connectivity | public |
| `POST /auth/bootstrap` | create first super_admin (only while `users` is empty) | public, one-shot |
| `POST /auth/login` | e-mail + password → access token + refresh cookie | public, rate-limited |
| `POST /auth/refresh` | rotate refresh token, issue new access token | cookie |
| `POST /auth/logout` | revoke refresh family | authenticated |
| `GET /auth/me` | user + permissions + plant memberships | authenticated |
| `PATCH /auth/password` | change own password (revokes other sessions) | authenticated |
| `GET/POST /users`, `PATCH /users/:id` | user administration | super_admin |
| `GET/POST /plants` | list (scoped, paginated, searchable) / create | per matrix |
| `GET/PATCH/DELETE /plants/:id` | detail / update / archive | per matrix |
| `GET/POST /plants/:id/members`, `DELETE …/:userId` | membership CRUD | plant_manager+ |
| `GET /water-quality/parameters` | parameter master | authenticated |
| `GET /water-quality/readings` | filter by plant, point, date range; paginated | authenticated + scope |
| `POST /water-quality/readings` | create reading + items in one transaction | operator+ |
| `GET /water-quality/readings/:id` | detail with items + parameter metadata | authenticated + scope |
| `PATCH /water-quality/readings/:id` | edit draft only | operator+ |
| `POST /water-quality/readings/:id/void` | void with reason | plant_manager+ |
| `GET /dashboard/summary?plantId=` | KPIs + latest readings + trend series | authenticated + scope |
| `GET /calculations/units`, `POST /calculations/convert` | conversion registry / validated convert | authenticated |
| `GET /audit-logs` | filtered audit trail | admin / plant_manager |

Cross-cutting: `requestId`, structured access logs, 404/500 handlers, CORS allow-list, `helmet`,
`express-rate-limit` (global 300/min + stricter on `/auth/*`), 1 MB JSON body cap.

---

## 8. Security controls (built in from Phase 0, not bolted on)

| Threat | Control | Where |
|---|---|---|
| Credential theft from DB | Argon2id hashing, per-user salt, no plaintext anywhere | `lib/password.ts` |
| Token replay | Access JWT 15 min; refresh rotated every use, family revoked on reuse | `modules/auth` |
| XSS token theft | Access token **in memory only** (never `localStorage`); refresh token `httpOnly` + `Secure` + `SameSite=Strict` | `features/auth` |
| CSRF | Refresh endpoint requires a custom header; no cookie-authenticated mutations | `auth` routes |
| Brute force | Per-IP and per-account rate limit, progressive lockout after 5 failures | `middleware/rateLimit`, `users.locked_until` |
| Authorisation bypass (IDOR) | Permission check **and** plant-scope check inside services + integration tests | `plants`, `water-quality` |
| SQL injection | Parameterised queries only; no string concatenation of user input | repositories |
| Injection / bad payloads | Zod validation at the boundary; whitelist of units and enums | `middleware/validate` |
| Privilege escalation | Role changes restricted to `super_admin`; users cannot edit their own role; audit-logged | `users` |
| Information disclosure | Generic auth errors, no stack traces to clients, pino redaction of headers/passwords | `errorHandler`, `logger` |
| Clickjacking / sniffing / CSP | `helmet`: CSP, `X-Frame-Options`, `noSniff`, HSTS in production | `app.ts` |
| Secret leakage | `env.ts` Zod-validated at boot (fail fast), `.env` git-ignored, `.env.example` committed | `config/env.ts` |
| Repudiation | `audit_logs` for login, logout, failed login, user/plant CRUD, reading create/void, role change | `middleware/audit` |
| Dependency risk | `npm audit` in the verify pipeline, lockfile committed | root |

Documented as out of scope for a student project: WAF, mTLS, transparent encryption, SIEM,
breach-list password checks.

---

## 9. Coding techniques that keep the codebase small and scalable

1. **Contract-first, one schema.** Zod object in `packages/shared` → API validation, form
   validation, TS types, OpenAPI later. Zero drift.
2. **RTK Query owns all server state.** One `apiSlice` with `tagTypes`, per-feature
   `injectEndpoints`. A new module adds one file and inherits caching, dedupe, retries, optimistic
   updates and invalidation.
3. **Slices own only what the server does not.** `auth` (token/user), `ui` (active plant, sidebar).
   Anything else is a bug.
4. **Single-flight refresh via listener middleware.** One 401 → one refresh → replay all queued
   requests. ~35 lines replaces per-request `if (401) {…}` code everywhere.
5. **Schema-driven CRUD.** A `DataTable` + `FormRenderer` pair driven by field descriptors, so the
   fourth CRUD screen costs ~40 lines instead of ~400.
6. **Primitive component library** → consistency and no copy-pasted markup.
7. **Typed hooks + memoised selectors** → permission logic exists in exactly one place.
8. **Typed errors.** Services throw `AppError` with a stable code from one enum; the client maps
   codes to messages. No ad-hoc `throw new Error('...')`.
9. **Transactions for multi-row writes** (reading + items, member + audit) via `withTransaction()`.
10. **Migrations immutable once committed**; a schema change is a new file. Seeds idempotent.
11. **Predictable naming:** `modules/<context>/<context>.{routes,controller,service,repository,schema}.ts`.
12. **`npm run verify`** = typecheck → lint → test → build. A phase is not done until it is green.

---

## 10. The build phases

Each phase is: **write code → run it → test it → prove it works → only then the next phase.**
"Run it" always means an actual command with observed output.

### Phase 0 — Project foundation & toolchain ✅ *(complete)*

npm workspaces; Express factory + env schema + pino + error envelope + `/health` + `/health/db`;
PostgreSQL 17 binaries fetched, extracted, initialised and managed by `database/scripts/pg.mjs`;
Vite + React + Tailwind + Redux store + RTK Query API slice; `.env` bootstrap with generated
secrets; ESLint/Prettier; `npm run verify`.

**Provable:** `npm run dev` → SPA on :5173, API on :4000, PostgreSQL on :5432, `/health/db`
returns `PostgreSQL 17.11`; **12 tests green**; production build succeeds.

### Phase 1 — Database foundation, schema v1 & seed data ✅ *(complete)*

Delivered: `0001_extensions` → `0005_audit` (5 migrations, 10 tables), a checksum-guarded runner with
an advisory lock, idempotent seeds (17 parameters + deterministic demo data), `database/ERD.md`, and
`db:verify` (22 checks: 16 structural + 6 behavioural, run inside a rolled-back transaction).

**Evidence:** two consecutive `db:reset` runs produced identical counts
(5 users, 2 plants, 96 readings, 1 632 measurements); `db:verify` 22/22 after both rebuilds.
Deviation from plan: `pgcrypto` dropped (`gen_random_uuid()` is core since PG13, so no superuser
dependency), parameters 17 not 14, readings 96 not ~120 (16 dates × 3 points × 2 plants).

### Phase 2 — Authentication, sessions & RBAC (backend) ✅ *(complete)*

Delivered: Argon2id hashing (m=19 MiB, t=2, p=1), HS256 access tokens (15 min), opaque refresh
tokens stored as SHA-256 with rotation + family revocation on replay, self-closing `/auth/bootstrap`,
progressive lockout, password change that ends every session, audit events for the whole lifecycle,
`authenticate` + `requirePermission` middleware, and 38 auth/RBAC/token tests.

**Evidence:** 46 backend tests pass; live curl run shows login → `/me`, 401 `UNAUTHENTICATED` with no
token, 401 `TOKEN_INVALID` for a tampered token, and byte-identical errors for a wrong password and an
unknown e-mail.

Three defects found and fixed while testing (worth recording, they are the kind that ship silently):
1. `env.ts` reloading `.env` overwrote `NODE_ENV`, so a "test" run executed as development.
2. The same reload defeated the test-database override — tests truncated the **development** database.
   Fixed with a named `RO_WISE_DATABASE_URL` override plus a guard that refuses to truncate any
   database whose name does not end in `_test`.
3. `@node-rs/argon2` exports `Algorithm` as an ambient const enum, unusable under
   `verbatimModuleSyntax`; the Argon2id id is pinned with the reason documented.

### Phase 3 — Frontend shell, Redux architecture & auth UX

### Phase 3 — Frontend shell, Redux architecture & auth UX ✅ *(complete)*

Delivered: auth slice (access token in memory only), RTK Query base slice with single-flight refresh,
route guards (`RequireAuth` + `RequirePermission`), permission-filtered navigation, login page on the
shared Zod schema, application layout, 12 UI primitives, and a dashboard showing identity, effective
permissions and plant scope.

**Evidence:** 12 frontend tests (form validation, redirect-when-anonymous, 403 page, refresh-on-401
with exactly one refresh for two concurrent 401s, token absent from localStorage); live login through
the Vite proxy returns a cookie with `HttpOnly; SameSite=Strict; Path=/api/v1/auth`.

### Phase 4 — Plant & configuration management (full-stack)

### Phase 4 — Plant & configuration management (full-stack) ✅ *(complete)*

Delivered: plant CRUD with full RO configuration, membership management with the last-manager
safeguard, scope enforced **in SQL** (`EXISTS` against `plant_members`), plants register UI with
create/edit modal and members dialog, permission-aware actions.

**Evidence:** 21 backend tests + 6 frontend tests. Live: manager sees 2 plants, operator sees 1,
a foreign plant returns 404 `NOT_FOUND` (not 403 — no existence disclosure), the last-manager
removal returns 409, and an in-scope edit succeeds.

Bugs found and fixed during the phase:
1. `findPlantById` had **no scope filter** — any authenticated user could read any plant by id. The
   cross-plant test existed precisely to catch this and did.
2. The list endpoint's count query bound an unused parameter (`bind message supplies 1 parameters`)
   — fixed by building each query's placeholders with an explicit offset.
3. Optional numeric fields in the shared plant schema coerced an empty string to `0`, then failed
   `.positive()`, so the create form could never submit. Empty now means "not supplied".

### Phase 5 — Water-quality records (full-stack) ✅ *(complete)*

Delivered: reading entry with dynamic parameter rows (per-parameter unit and plausible range shown
inline), server-side validation matrix, history with plant/point/status filters, detail view flagging
out-of-range values, and void-with-reason. Final readings are immutable.

**Evidence:** 18 backend tests + 5 frontend tests. Live: an operator recorded a 2-parameter product
reading; a pH of 140 was rejected with *"pH of 140 is above the plausible maximum (14)"*; a repeat of
the same plant/point/time returned 409; an operator's void was 403 while a manager's succeeded and the
record survived as `void` with its measurements intact.

Validation enforced server-side (not merely in the form): plant scope, known sample point, no future
timestamp, known parameter, canonical unit, plausible bounds, no duplicate parameter, no duplicate
reading, and one measurement minimum.

Bugs found and fixed: a placeholder-offset error made the reading list 500 (the select had no join
parameter, so its numbering started at 1, not 2); two test assertions were wrong, not the code.

### Phase 6 — Dashboard v1 ✅ *(complete)*

Delivered: `GET /dashboard/summary` (one request returning plant, KPIs, latest reading per sample
point, trend series and recent readings), and a dashboard UI with plant selector, 7/30/90-day window,
four KPI cards, a Recharts feed-vs-permeate trend, latest-by-point cards and a recent-readings list.

**Evidence:** 7 backend tests + 5 frontend tests. Live against the seeded plant: 34 readings in 30
days (1 draft, 2 voided), 17 parameters, three trend series of 11 points each, and a computed salt
rejection of **96.5%** (feed 1217 mg/L → permeate 43 mg/L). An invalid window returns 422.

Design notes: voided readings are excluded from "latest per sample point" but still counted in the
KPI — presenting a voided record as current water quality would be a factual error. Trends are
oldest-first because a chart that plots time backwards is worse than no chart.

### Phase 7 — Unit-conversion service & calculation core seed ✅ *(complete)*

Delivered: one shared conversion registry (7 categories, 30 units, factor/offset model), `GET
/calculations/units`, `POST /calculations/convert`, the converter UI, and `docs/CALC_SPEC.md` with
every factor and its source.

**Evidence:** 34 registry/vector tests + 9 API tests + 5 UI tests. Live: 1 bar = 14.503773773 psi,
25 °C = 77 °F, 1 m³/h = 4.4028675393 gpm, 1850 µS/cm = 1.85 mS/cm, and the plant's 15.5 bar design
pressure = 224.81 psi. A cross-category request returns 422 naming both quantities.

Two bugs found by the tests: the flow category declared `m3/s` as its base unit without defining it
(a "base unit" that is not a member is a fiction the maths silently depends on), and the
cross-category error path looked up a *unit* as a *category key*, so the message said "unknown".

**Deliberately excluded:** dosing, recovery and salt-rejection formulas — they encode engineering
values that need manufacturer documentation and domain-expert review (proposal risk R1), and are
scheduled for FYP-I final phases F2/F3. `CALC_SPEC.md` §6 states this rather than leaving it implied.

### Phase 8 — Hardening, documentation & mid-evaluation pack ✅ *(complete)*

Delivered: `docs/API.md` (every endpoint, permission and error code), `docs/DEMO_SCRIPT.md` (8-minute
walkthrough with likely questions), `docs/FYP1_MID_CHECKLIST.md` (proposal §11.1 → evidence, security
matrix, limitations), `docs/TESTING.md` (strategy, isolation rules, tooling gotchas), updated README
and ERD.

**Security review:** `npm audit --omit=dev` → **0 vulnerabilities**; all 17 findings are dev-only
(vitest → tinypool, eslint → minimatch) and are triaged in the checklist with the reason the fix is
deferred to the FYP-I final pass. Secret scan clean across 163 files.

**Bugs found while verifying the pack** (both would have broken a fresh setup):
1. `db:reset` silently destroyed the pgvector extension — dropping schema `public` CASCADE takes
   extensions with it, and nothing recreated one that needs a superuser. Added migration
   `0006_vector.sql` plus extension creation in the superuser bootstrap, so a rebuild restores it.
   Confirmed: rebuild → `vector=0.8.6` → `db:verify` 22/22.
2. A backtick inside a template literal comment made `pg.mjs` a syntax error.
3. `reset.mjs` passed `"pg.mjs bootstrap"` as one filename, so the bootstrap step always failed.

**Done when:** a clean clone runs from the README alone — verified by `db:reset` from zero,
`npm run verify` green and `doctor` 13/13.

### 10.1 Dependency graph

```
P0 ─▶ P1 ─▶ P2 ─▶ P4 ─▶ P5 ─▶ P6 ─▶ P8
             └──▶ P3 ──┘        └──▶ P7 ──┘
```

P3 can start as soon as P2 exposes `/auth/me`; P7 depends only on P2/P3 and can be pulled forward.

### 10.2 Test strategy

| Level | Tool | Covers | Target |
|---|---|---|---|
| Unit | Vitest | password, jwt, scopes, conversions, validation | ≥ 90% on `lib/`, `calculations/` |
| Integration | Vitest + Supertest + real PG | every route: status, envelope, RBAC, scope, transactions | every route happy + 403/404/422 |
| Component | RTL (happy-dom) | forms, tables, guards, empty/error states | all interactive components |
| Contract | shared Zod schemas | client/server payload agreement | implicit |
| Manual | `docs/DEMO_SCRIPT.md` | browser walkthrough, keyboard, edge cases | every phase |
| E2E | Playwright *(optional, P8)* | login → plant → reading → dashboard | 1 smoke spec |

Coverage gate: backend ≥ 75% overall, ≥ 90% for auth + calculations. We do not chase 100%.

---

## 11. Risks specific to this build

| Risk | Impact | Mitigation |
|---|---|---|
| Over-scoping the mid demo | Nothing finishes | Hard scope cut in §2; P7 is the only optional phase |
| Environment friction (no PG/Docker) | Build stalls | PostgreSQL binaries bootstrap (§4.1), one command |
| OneDrive folder + `node_modules` | Slow installs, file locks, **observed file reversion during this build** | `.gitignore`, git checkpoints each phase; **move the project to `C:\dev\RO-Wise` before FYP-II** |
| Formula credibility questioned | Marks lost | No dosing formula ships before domain review; `CALC_SPEC.md` cites sources |
| Auth edge cases (refresh loops) | Demo failure | Single-flight refresh with explicit test; hard-refresh test in P3 |
| Time spent on UI polish | Late core features | Primitives first; no bespoke screens |

---

## 12. Issues I would fix in the proposal before submission

1. **"desktop-based" vs "web-based" contradiction** — §2 Objective and §6 Scope say *desktop-based*;
   §1, §5 and §9 all describe a web application (React/Express/PostgreSQL, Docker). Pick **web-based**
   and correct the wording; a reviewer will notice.
2. **Missing non-functional requirements** — no availability, performance, usability or retention
   figures. Add a short NFR table (p95 API < 300 ms, 50 plants, 5 concurrent users, RPO 24 h).
3. **§11.1 lists "initial validated dosing engine" but §12 schedules it Weeks 10–15** — past the mid
   point. Reword §11.1 as "*unit conversion at mid; dosing validated in the second half*", otherwise
   the mid marking scheme is unsatisfiable.
4. **No acceptance criteria** — milestones state deliverables but not "done" tests. §10 of this plan
   can be lifted into the SRS.
5. **Reference [10] is vague** (OpenAI docs for RAG). Cite a specific RAG paper (Lewis et al., 2020,
   *Retrieval-Augmented Generation for Knowledge-Intensive NLP Tasks*).
6. **No data-backup or retention statement** although risk R5 mentions backups — add one line to the
   deployment section.
7. **pgvector is absent from the deployment section** — note the `CREATE EXTENSION vector` dependency
   so spring work is not blocked.

---

## 13. Roadmap after mid — FYP-I final (Weeks 9–16)

| Phase | Deliverable | Depends on |
|---|---|---|
| F1 | Chemical master data (chemicals, dosing points, pump specs) + inventory (batches, stock movements, reorder levels, expiry) | P1, P4 |
| F2 | Dosing calculation engine — dose mg/L → g/h → L/h → pump %/stroke; solution strength, density, purity; unit-safe, documented, domain-reviewed | P7, F1 |
| F3 | RO performance calculations — recovery %, salt rejection %, concentration factor, NDP, differential pressure | P7 |
| F4 | Dashboard v2 + initial monitoring — multi-parameter trends, expected vs actual, drill-down | P6, F2/F3 |
| F5 | API validation hardening, calculation test vectors, FYP-I report + demo package | all |

**Why deferred:** F1–F3 encode *engineering* values that must be validated against manufacturer
documentation and a domain expert (proposal risk R1). Shipping unvalidated dosing numbers to a panel
is worse than shipping none.

## 14. Roadmap — FYP-II (Spring)

| Phase | Deliverable | Notes |
|---|---|---|
| S1 | Configurable alerts & notifications (thresholds, hysteresis, dedupe) | needs `app_settings` + a job runner |
| S2 | RO Health Score / operational condition indicator | composite model over F2/F3 output; document weights |
| S3 | Chemical consumption vs expected baseline, cost & waste analysis | needs F2 + inventory |
| S4 | Membrane registry, maintenance & CIP records, schedules | independent module, high demo value |
| S5 | PDF & Excel reports (server-side render + template) | needs S1–S4 data |
| S6 | **AI/RAG**: FastAPI service, knowledge-base curation, pgvector embeddings, retrieval + citations, assistant UI, controlled plant-data tools, evaluation & feedback | needs `vector` extension + Docker/full PG |
| S7 | E2E, security, usability and performance testing; Dockerised deployment; final report, manual, defence demo | last |

**Sequencing note:** S6 is the highest-risk phase. Start knowledge-base curation in parallel with
F1–F3 (content work, not code) so spring engineering time goes to retrieval quality.

---

## 15. Definition of Done — FYP-I mid evaluation

- [ ] `npm ci && npm run db:reset && npm run dev` works from a clean checkout, documented in README.
- [ ] PostgreSQL schema v1 with migrations, seeds, ERD and column dictionary.
- [ ] Login, silent refresh, logout, password change, lockout — all demonstrated.
- [ ] Five roles enforced, with an automated cross-plant access test proving isolation.
- [ ] Multi-plant management with full RO configuration; membership administration.
- [ ] Water-quality reading entry with validation, history, filtering, detail, void-with-audit.
- [ ] Dashboard v1 rendering live aggregated data.
- [ ] Unit-conversion service with ≥ 40 passing tests and a formula specification.
- [ ] `npm run verify` green: typecheck, lint, full test suite, production build.
- [ ] Security checklist signed off: hashing, token rotation, helmet, rate limits, no secrets in repo.
- [ ] `docs/DEMO_SCRIPT.md` rehearsed; evidence table mapping each §11.1 item to a screen or test.

---

## 16. Open decisions

1. ~~Local PostgreSQL strategy~~ — **decided:** official PostgreSQL 17 binaries under `.tools/pg`,
   no admin, managed by `database/scripts/pg.mjs`.
2. ~~Mid scope~~ — **decided:** full slice, P0–P8.
3. **Project location** — OneDrive reverted files during this build. Moving to `C:\dev\RO-Wise`
   before FYP-II is strongly recommended.
