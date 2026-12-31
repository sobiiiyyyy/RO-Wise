# API reference

Base path: `/api/v1` · JSON only · all timestamps ISO-8601 with offset.

Two response envelopes, and only two:

```json
{ "data": ..., "meta": { "page": 1, "pageSize": 20, "total": 42, "totalPages": 3 } }
{ "error": { "code": "VALIDATION_FAILED", "message": "…", "details": [...], "requestId": "…" } }
```

Authentication is a Bearer access token (15 min, HS256). The refresh token lives in an `httpOnly`,
`SameSite=Strict` cookie scoped to `/api/v1/auth`; it never appears in a response body.

Status codes used consistently: `401` not authenticated · `403` authenticated but not permitted ·
`404` not found **or out of scope** (deliberately indistinguishable) · `409` state conflict ·
`422` validation · `423` account locked · `429` rate limited.

---

## Health

| Method | Path | Auth | Purpose |
|---|---|---|---|
| GET | `/health` | public | liveness + uptime |
| GET | `/health/db` | public | database reachability and latency |

## Authentication

| Method | Path | Auth | Notes |
|---|---|---|---|
| POST | `/auth/bootstrap` | public | creates the first super admin; **409 once any user exists** |
| POST | `/auth/login` | public | 10/min per IP + lockout after 5 failures |
| POST | `/auth/login/verify` | public | verifies the current six-digit code and issues a session |
| POST | `/auth/refresh` | cookie | rotates the refresh token; replay revokes the whole family |
| POST | `/auth/logout` | Bearer | revokes the refresh family |
| GET | `/auth/me` | Bearer | identity, effective permissions, plant memberships |
| PATCH | `/auth/password` | Bearer | `{ currentPassword, newPassword }`; ends every session |
| POST | `/auth/logout-all` | Bearer | revokes every session of the caller on every device |
| POST | `/auth/forgot-password` | public | `{ email }` → always the same 200, whether or not the account exists; 5 / 15 min per IP |
| POST | `/auth/forgot-password/verify` | public | `{ email, code }` → `{ resetToken, expiresInSeconds }`; 5 wrong codes kill the request |
| POST | `/auth/reset-password` | public | `{ resetToken, newPassword }`; single-use token, ends every session |

All `/auth/*` responses carry `Cache-Control: no-store`.

### Password recovery

```http
POST /auth/forgot-password        { "email": "operator@ro-wise.local" }
→ 200 { "data": { "message": "If that e-mail belongs to an RO-Wise account…",
                  "resendAfterSeconds": 60, "expiresInSeconds": 600 } }

POST /auth/forgot-password/verify { "email": "operator@ro-wise.local", "code": "482913" }
→ 200 { "data": { "resetToken": "…", "expiresInSeconds": 600 } }
→ 400 INVALID_CODE   (wrong, expired, used, or unknown e-mail — one message for all)

POST /auth/reset-password         { "resetToken": "…", "newPassword": "…" }
→ 200, or 422 WEAK_PASSWORD (token is NOT consumed, so the user can try another password)
→ 401 TOKEN_INVALID  (expired or already used)
```

| Code | Status | Meaning |
|---|---|---|
| `INVALID_CODE` | 400 | Verification code wrong, expired or exhausted |
| `WEAK_PASSWORD` | 422 | Common, sequential, contains name/e-mail, or one of the last 5 passwords |
| `SESSION_TIMEOUT` | 401 | Refresh refused: idle or absolute session limit reached |

```http
POST /auth/login
{ "email": "operator@ro-wise.local", "password": "RoWise@2026" }
200 { "data": { "challengeId": "<uuid>", "delivery": "local" } }

POST /auth/login/verify
{ "challengeId": "<uuid>", "code": "<six digits>" }
→ 200 { "data": { "accessToken": "...", "expiresIn": 900, "user": { "permissions": ["plant:read", …] } } }
   Set-Cookie: ro_wise_rt=…; HttpOnly; SameSite=Strict; Path=/api/v1/auth
```

## Plants

| Method | Path | Permission | Notes |
|---|---|---|---|
| GET | `/plants` | any authenticated | scoped list; `?search=&status=&page=&pageSize=` |
| POST | `/plants` | `plant:create` | creator becomes the plant's manager |
| GET | `/plants/:id` | scope | 404 if not yours |
| PATCH | `/plants/:id` | `plant:update` | status changes restricted to super admin |
| DELETE | `/plants/:id` | `plant:archive` | soft delete |
| GET | `/plants/:id/members` | scope | |
| POST | `/plants/:id/members` | `plant:members:manage` | `{ userId, role }` |
| PATCH | `/plants/:id/members/:userId` | `plant:members:manage` | `{ role }`; last-manager rule → 409 |
| DELETE | `/plants/:id/members/:userId` | `plant:members:manage` | last-manager rule → 409 |

## Water quality

| Method | Path | Permission | Notes |
|---|---|---|---|
| GET | `/water-quality/parameters` | any authenticated | parameter master (17 rows) |
| GET | `/water-quality/readings` | scope | `?plantId=&samplePoint=&status=&from=&to=&page=` |
| POST | `/water-quality/readings` | `reading:create` | header + measurements in one transaction |
| GET | `/water-quality/readings/:id` | scope | 404 if not yours |
| PATCH | `/water-quality/readings/:id` | `reading:update` | **draft only**; final → 409 |
| POST | `/water-quality/readings/:id/void` | `reading:void` | `{ reason }` (≥ 5 chars) |

```http
POST /water-quality/readings
{
  "plantId": "…", "samplePoint": "permeate",
  "sampledAt": "2026-11-01T03:00:00.000Z", "status": "final",
  "items": [ { "parameterId": "…", "value": 7.1, "unit": "SU" } ]
}
```

Rejections: unknown parameter · wrong unit · value outside the plausible bounds · timestamp > 5 min in
the future · same plant+point+time already recorded (409) · no measurements · plant out of scope (404).

## Dashboard

| Method | Path | Permission | Notes |
|---|---|---|---|
| GET | `/dashboard/summary` | any authenticated | `?plantId=&days=7|30|90` — one request returns KPIs, latest per sample point, trends, recent readings, observed salt rejection (`performance`) and chemical stock position (`inventory`) |

## Staff accounts (administration)

| Method | Path | Permission | Notes |
|---|---|---|---|
| GET | `/users` | `user:manage` | `?search=&status=&globalRole=&page=` — accounts with their plant roles |
| POST | `/users` | `user:manage` | `{ email, fullName, globalRole, plants: [{ plantId, role }] }` — server generates a temporary password and e-mails it; returned **only** if the e-mail fails |
| GET | `/users/:id` | `user:manage` | |
| PATCH | `/users/:id` | `user:manage` | `{ email?, fullName?, globalRole?, status? }`; a new e-mail or deactivation revokes all sessions; a new e-mail also voids codes sent to the old address and notifies both; an address in use, or your own e-mail → 409; cannot deactivate/demote yourself or the last super admin → 409 |
| POST | `/users/me/email` | `user:manage` | `{ newEmail, currentPassword }` — sends a code to the new address; nothing changes yet |
| POST | `/users/me/email/verify` | `user:manage` | `{ challengeId, code }` — switches the e-mail and ends every session; 5 attempts, 10 minutes |
| POST | `/users/:id/reset-credentials` | `user:manage` | new temporary password, e-mailed; old password and sessions die |

A temporary password expires after `TEMP_PASSWORD_TTL_HOURS` (default 72) → `401 CREDENTIALS_EXPIRED`.
Until it is changed, every non-auth route answers `403 PASSWORD_CHANGE_REQUIRED`.

## Chemicals (master data)

| Method | Path | Permission | Notes |
|---|---|---|---|
| GET | `/chemicals` | `chemical:read` | `?search=&category=&includeInactive=true&page=&pageSize=` |
| POST | `/chemicals` | `chemical:manage` | code, name, category, strength % w/w, density kg/L, supplier dose range; duplicate code → 409 |
| GET | `/chemicals/:id` | `chemical:read` | |
| PATCH | `/chemicals/:id` | `chemical:manage` | partial; dose range re-checked against stored values |
| DELETE | `/chemicals/:id` | `chemical:manage` | soft delete (`isActive=false`) — ledgers keep pointing at it |

## Plant inventory

| Method | Path | Permission | Notes |
|---|---|---|---|
| GET | `/plants/:plantId/inventory` | `inventory:read` + scope | balance, reorder flag, 30-day average use, days of cover |
| POST | `/plants/:plantId/inventory` | `inventory:configure` | `{ chemicalId, unit: kg|L, reorderLevel }` — start stocking a chemical |
| PATCH | `/plants/:plantId/inventory/:chemicalId` | `inventory:configure` | `{ reorderLevel }` |
| GET | `/plants/:plantId/inventory/transactions` | `inventory:read` + scope | ledger; `?chemicalId=&type=&page=` |
| POST | `/plants/:plantId/inventory/transactions` | `inventory:transact` (adjustment: `inventory:configure`) | `{ chemicalId, type: receipt|consumption|adjustment, quantity, batchNumber?, supplier?, unitCost?, expiryDate? }`; consumption beyond balance → 409 |

## Calculations

| Method | Path | Permission | Notes |
|---|---|---|---|
| GET | `/calculations/units` | any authenticated | registry grouped by category |
| POST | `/calculations/convert` | `calculation:run` | `{ value, from, to }` → `{ result, category }` |
| POST | `/calculations/ro-performance` | `calculation:run` | flows (m³/h), TDS (mg/L), pressures (bar), elements → recovery, rejection, passage, CF, concentrate TDS, ΔP, TMP, flux |
| POST | `/calculations/dosing` | `calculation:run` | `{ chemicalId? , flowM3h, doseMgL, doseBasis, productStrengthPct?, densityKgL?, solutionStrengthPct, operatingHoursPerDay, stockKg?, pricePerKg? }` → pump L/h and mL/min, kg/day, days of stock, cost/day, warnings outside the supplier range |

Cross-category and unknown units return 422 with a message naming the quantities involved.

---

## Permissions

A user's effective permissions are their global role plus every plant membership role. Reads are
scoped by membership; writes require a permission **and** pass the scope check.

| Permission | super_admin | plant_manager | engineer | operator | viewer |
|---|:--:|:--:|:--:|:--:|:--:|
| `plant:create` / `plant:archive` | ✅ | — | — | — | — |
| `plant:update` | ✅ | ✅ | — | — | — |
| `plant:members:manage` | ✅ | ✅ | — | — | — |
| `reading:create` / `reading:update` | ✅ | ✅ | ✅ | ✅ | — |
| `reading:void` | ✅ | ✅ | — | — | — |
| `calculation:run` | ✅ | ✅ | ✅ | ✅ | — |
| `chemical:read` / `inventory:read` | ✅ | ✅ | ✅ | ✅ | ✅ |
| `chemical:manage` | ✅ | ✅ | ✅ | — | — |
| `inventory:transact` | ✅ | ✅ | ✅ | ✅ | — |
| `inventory:configure` | ✅ | ✅ | — | — | — |
| `audit:read` | ✅ | ✅ | — | — | — |
| `user:manage` | ✅ | — | — | — | — |
