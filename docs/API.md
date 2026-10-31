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
| POST | `/auth/refresh` | cookie | rotates the refresh token; replay revokes the whole family |
| POST | `/auth/logout` | Bearer | revokes the refresh family |
| GET | `/auth/me` | Bearer | identity, effective permissions, plant memberships |
| PATCH | `/auth/password` | Bearer | `{ currentPassword, newPassword }`; ends every session |

```http
POST /auth/login
{ "email": "operator@ro-wise.local", "password": "RoWise@2026" }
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
| GET | `/dashboard/summary` | any authenticated | `?plantId=&days=7|30|90` — one request returns KPIs, latest per sample point, trends and recent readings |

## Calculations

| Method | Path | Permission | Notes |
|---|---|---|---|
| GET | `/calculations/units` | any authenticated | registry grouped by category |
| POST | `/calculations/convert` | `calculation:run` | `{ value, from, to }` → `{ result, category }` |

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
| `calculation:run` | ✅ | ✅ | ✅ | ✅ | ✅ |
| `audit:read` | ✅ | ✅ | — | — | — |
| `user:manage` | ✅ | — | — | — | — |
