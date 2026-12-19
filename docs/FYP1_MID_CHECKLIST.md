# FYP-I — evidence pack (mid-semester + FYP-I final scope)

Maps every capability claimed in the proposal (§11.1 "FYP-I Features") to something a reviewer can
inspect or run. Nothing here is asserted without an artefact behind it.

**Build state:** `npm run verify` green — 200 tests (161 backend, 39 frontend), typecheck, lint,
secret scan and production build. `db:verify` 28/28.

> **Update (Nov 2026):** every proposal §11.1 item is now delivered. The two gaps recorded at
> mid-semester — chemical master data / inventory and the dosing + RO calculation engine — were
> built (phases F1–F3), and the backend was restructured into explicit layer folders
> (`docs/ARCHITECTURE.md`).

---

## 1. Proposal §11.1 → delivered

| # | Proposal requirement | Status | Evidence |
|---|---|---|---|
| 1 | Problem and domain analysis with literature review | ✅ earlier deliverable | `docs/proposal_extracted.txt` |
| 2 | System requirements and use-case definition | ✅ | this plan, `docs/PLAN_FYP1_MID.md` §2, §6, §7 |
| 3 | UI/UX wireframes and system architecture | ✅ | `docs/PLAN_FYP1_MID.md` §3, running application |
| 4 | Database design and PostgreSQL setup | ✅ | 6 migrations, 10 tables, pgvector extension, `database/ERD.md`, `npm run db:verify` (22 checks) |
| 5 | Authentication, user roles and permissions | ✅ | **+ staff administration**: super admin creates accounts, credentials e-mailed over SMTP, forced password change at first sign-in, 72 h expiry, `users.test.ts` (10), `UsersPage.test.tsx` (4). Previously: 6 auth endpoints, Argon2id, rotating refresh, `backend/tests/auth.test.ts` (20), `rbac.test.ts` (7) |
| 6 | RO plant and configuration management | ✅ | plant CRUD + membership, `plants.test.ts` (21), `PlantsPage.test.tsx` (6) |
| 7 | Water-quality data entry and history | ✅ | reading entry/history/filters/void, `readings.test.ts` (18), `ReadingsPage.test.tsx` (5) |
| 8 | Chemical master data and basic inventory | ✅ | migration 0007 (3 tables, ledger sign CHECK), `/chemicals`, `/plants/:id/inventory`, `chemicals.test.ts` (16), `ChemicalsPage.test.tsx` (3), **Chemicals & stock** page |
| 9 | Core unit-conversion service | ✅ | 30 units / 7 categories, `units.test.ts` (34), `calculations.test.ts` (9), `ConverterPage.test.tsx` (5) |
| 10 | Initial validated dosing and RO calculation engine | ✅ | recovery, rejection/passage, CF, concentrate TDS, ΔP, TMP, flux, dosing → pump L/h, kg/day, days of stock; `ro-calculations.test.ts` (10 hand-worked cases), `CalculatorsPage.test.tsx` (3), formulas + sources in `docs/CALC_SPEC.md` §6 |
| 11 | Initial dashboard and API integration | ✅ | `/dashboard/summary` (now with observed salt rejection + stock alerts), `dashboard.test.ts` (7), `DashboardPage.test.tsx` (5) |
| 12 | Initial testing and documentation | ✅ | this document, `docs/API.md`, `docs/TESTING.md`, `docs/DEMO_SCRIPT.md` |

**Remaining honest limits (FYP-II by the proposal's own split):** net driving pressure and
normalised performance, per-reading flow/pressure capture, consumption-vs-baseline, cost/waste
analysis, alerts, membrane/CIP, reports and the AI assistant. Items 1–3 are documentation
deliverables whose evidence is the docs folder, not code.

---

## 2. Security controls — implemented and tested

| Control | Where | Proof |
|---|---|---|
| Argon2id password hashing (m=19 MiB, t=2, p=1) | `backend/src/lib/password.ts` | `tokens.test.ts` — different salts, corrupt hash → false |
| Access token 15 min, HS256, in memory only | `lib/tokens.ts`, `features/auth/authSlice.ts` | `LoginPage.test.tsx` — localStorage and sessionStorage stay empty |
| Refresh token opaque, stored as SHA-256 | `lib/tokens.ts`, migration 0002 | `tokens.test.ts` — hash never contains the token |
| Rotation with family revocation on replay | `auth.service.ts` | `auth.test.ts` — replay revokes the successor too |
| Cookie `HttpOnly; SameSite=Strict; Path=/api/v1/auth` | `auth.controller.ts` | live login through the Vite proxy |
| Account lockout after 5 failures | `auth.service.ts` | `auth.test.ts` — 5th attempt returns 423 |
| No user enumeration | `auth.service.ts` (decoy hash) | `auth.test.ts` — identical status and message for unknown e-mail |
| Password change ends every session | `auth.service.ts` | `auth.test.ts` — old refresh token dead, old password fails |
| Deny-by-default route permission | `middleware/authorize.ts` | `rbac.test.ts` — 401 vs 403 distinction |
| Plant scope in SQL, not in an `if` | `plants.repository.ts`, `readings.repository.ts` | 404 for foreign plant in `plants.test.ts`, `readings.test.ts` |
| Reading immutable once final | `readings.service.ts` | `readings.test.ts` — edit returns 409 directing to void |
| Void requires a reason, enforced by CHECK | migration 0004 | `db:verify` — constraint rejects a void without a reason |
| Audit trail for the whole lifecycle | `lib/audit.ts`, `audit_logs` | asserted in `auth.test.ts`, `plants.test.ts`, `readings.test.ts` |
| Security headers, CORS allow-list, rate limits | `backend/src/app.ts` | `health.test.ts` (headers), live preflight check |
| Secrets never committed | `.gitignore`, `scripts/check-secrets.mjs` | runs first in `npm run verify`; `// secrets-allow` marks fixtures |
| Parameterised SQL only | all repositories | code review — no string interpolation of input |

---

## 3. Dependency audit

```
npm audit --omit=dev   →  found 0 vulnerabilities
npm audit              →  17 (15 moderate, 2 critical) — all in devDependencies
```

**Triage:** every finding is in the development tool chain — `vitest` → `tinypool` (test worker pool)
and `eslint` → `minimatch`. None is imported by the API or the web bundle, so none is reachable at
runtime or shipped to a deployment.

**Remediation:** `npm audit fix --force` moves `vitest` to v5, a breaking major. This is scheduled with
the FYP-I final test pass rather than mid-semester, where a test-runner migration would risk the suite
that is currently green. Recorded here so the decision is visible rather than silent.

---

## 4. What was verified, and how

| Layer | Command | Result |
|---|---|---|
| Schema | `npm run db:verify` | 22/22 — 10 tables, 4 indexes, numeric types, 5 constraints that must reject bad data |
| Reproducibility | `npm run db:reset` twice | identical counts (5 users, 2 plants, 96 readings, 1632 measurements) |
| API | `npm test --workspace @ro-wise/backend` | 135 tests across auth, RBAC, plants, readings, dashboard, calculations |
| UI | `npm test --workspace @ro-wise/frontend` | 33 tests — auth, guards, plants, readings, dashboard, converter |
| Quality gate | `npm run verify` | secrets → typecheck → lint → tests → build |
| Environment | `node scripts/doctor.mjs` | 13/13 |

Test database isolation is enforced: the suite refuses to run against any database whose name does not
end in `_test` (`backend/tests/helpers/db.ts`). This exists because it was violated once during
development and truncated the development data.

---

## 5. Deferred work, with reasons

| Deferred | Reason | Phase |
|---|---|---|
| ~~Chemical master data and inventory~~ | **Delivered** | F1 ✅ |
| ~~Dosing calculation engine~~ | **Delivered** — engineer supplies the dose; engine converts and warns outside the supplier range | F2 ✅ |
| ~~Recovery %, salt rejection %, ΔP~~ | **Delivered** as a calculator; per-reading flow capture moves to FYP-II | F3 ✅ |
| Monitoring analytics, alerts, health score | Depend on the calculation outputs above | FYP-II S1–S2 |
| Membrane/CIP, cost and waste, PDF/Excel reports | Independent modules with their own data | FYP-II S3–S5 |
| AI/RAG assistant | FYP-II S6; the model is an open decision recorded in `TOOLCHAIN.md §6.1` | FYP-II S6 |

---

## 6. Known limitations a reviewer may probe

1. **No per-reading flow or pressure.** The RO calculator takes flows and pressures as inputs and the
   dashboard shows observed rejection from TDS, but readings do not yet store flow, so recovery is not
   trended automatically. First schema change of FYP-II.
2. **Units are per reading, not converted on entry.** A reading records the unit the analyst used; the
   conversion service exists but is not yet applied to stored measurements.
3. **Add-member UI takes a user id** rather than a searchable picker — the picker needs the
   administration module (FYP-I final). Membership management itself is complete and tested.
4. **Access tokens cannot be revoked before expiry** (15 min). That is the standard JWT trade-off;
   refresh tokens are revocable, and a password change ends all sessions.
5. **Dev-only audit findings** as described in §3.

---

## 7. Sign-off checklist

- [x] Clean start: `npm run db:up && npm run db:reset && npm run dev`
- [x] Login, silent refresh, lockout, logout, password change
- [x] Five roles enforced; cross-plant access returns 404
- [x] Plant CRUD with configuration; last-manager safeguard
- [x] Reading entry with the full validation matrix; history with filters; void with reason
- [x] Dashboard with KPIs and a feed/permeate trend
- [x] Unit conversion with a written specification
- [x] `npm run verify` green; `db:verify` 22/22; `doctor` 13/13
- [x] No secret in the repository; no production dependency vulnerability
- [ ] Demo rehearsed end to end — `docs/DEMO_SCRIPT.md`
