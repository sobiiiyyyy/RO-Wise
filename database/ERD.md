# Database — entity diagram and design notes

Schema version **0006**. Ten tables, plus an optional `vector` extension (migration 0006) for the FYP-II knowledge base. Rebuild from zero with `npm run db:reset`; prove it with
`node database/scripts/verify.mjs` (22 checks: structure, constraints, triggers, cascades).

---

## 1. Entity relationship diagram

```mermaid
erDiagram
    users ||--o{ refresh_tokens : "owns sessions"
    users ||--o{ plant_members : "is assigned"
    users ||--o{ water_quality_readings : records
    users ||--o{ audit_logs : generates
    plants ||--o{ plant_members : "has members"
    plants ||--o{ water_quality_readings : receives
    plants ||--o{ audit_logs : scopes
    water_quality_readings ||--|{ water_quality_items : contains
    water_quality_parameters ||--o{ water_quality_items : "measured as"

    users {
        uuid id PK
        citext email UK
        text password_hash
        text full_name
        text global_role "super_admin | user"
        text status "active | inactive"
        int failed_attempts
        timestamptz locked_until
        timestamptz last_login_at
        timestamptz deleted_at
    }

    refresh_tokens {
        uuid id PK
        uuid user_id FK
        text token_hash UK
        uuid family_id "rotation chain"
        timestamptz expires_at
        timestamptz revoked_at
        uuid replaced_by_token_id FK
        inet ip
    }

    plants {
        uuid id PK
        citext code UK
        text name
        text feed_source
        numeric design_capacity_m3h
        numeric design_recovery_pct
        numeric design_pressure_bar
        smallint stages
        smallint vessels_total
        smallint membranes_per_vessel
        text membrane_model
        text status
        timestamptz deleted_at
    }

    plant_members {
        uuid id PK
        uuid plant_id FK
        uuid user_id FK
        text role "plant_manager | engineer | operator | viewer"
    }

    water_quality_parameters {
        uuid id PK
        citext code UK
        text name
        text category
        text canonical_unit
        numeric min_allowed
        numeric max_allowed
        smallint decimals
    }

    water_quality_readings {
        uuid id PK
        uuid plant_id FK
        text sample_point
        timestamptz sampled_at
        uuid recorded_by FK
        text status "draft | final | void"
        text void_reason
        timestamptz deleted_at
    }

    water_quality_items {
        uuid id PK
        uuid reading_id FK
        uuid parameter_id FK
        numeric value
        text unit
    }

    audit_logs {
        bigint id PK
        uuid user_id FK
        text action
        text entity_type
        uuid entity_id
        uuid plant_id FK
        inet ip
        jsonb metadata
    }

    app_settings {
        citext key PK
        jsonb value
        text description
    }
```

`schema_migrations` (runner bookkeeping) is intentionally omitted: it is infrastructure, not domain.

---

## 2. Design decisions worth defending in a viva

| Decision | Why |
|---|---|
| **`text` + `CHECK` instead of PostgreSQL enums** | Adding an enum value needs `ALTER TYPE`, which cannot run in every transaction context. Extending a CHECK is a one-line migration. The canonical lists live in `packages/shared/src/roles.ts`, so the API and the database agree. |
| **`numeric`, never `float`** | A conductivity of 1250.4 must round-trip exactly. Binary floats drift, and drift in dosing inputs becomes "the app disagrees with my calculator". |
| **`gen_random_uuid()` with no extension** | Built into PostgreSQL 13+. `pgcrypto` is therefore not required, removing a superuser dependency from the migration chain. |
| **`citext` for email and codes** | Uniqueness must be case-insensitive. `citext` solves it in the schema instead of in every query with `lower()`. |
| **Readings immutable once `final`** | Corrections are a `void` + a new reading. History is never rewritten, which is what an audit trail means. |
| **Partial unique index on `(plant_id, sample_point, sampled_at)`** | Blocks accidental duplicates without preventing a correction: voided rows are excluded from the index. |
| **Void requires a reason, enforced by CHECK** | A void with no justification is worse than no void at all. |
| **`updated_at` via one trigger function** | The application cannot forget to set it, and there is exactly one implementation. |
| **`ON DELETE CASCADE` readings → items** | A reading without measurements is meaningless; an item surviving its reading is corruption. Verified by test. |
| **`recorded_by` uses `ON DELETE RESTRICT`** | A user who recorded data cannot be deleted; deactivate them instead. Operational records must keep provenance. |
| **Plant config on `plants`, not `plant_configs`** | Every field is 1:1 and always read together. Versioned configurations, if ever needed, become their own table. |
| **Audit log append-only** | No update path in the application role's grants; nothing may rewrite history. |

## 3. Indexes and why each exists

| Index | Serves |
|---|---|
| `water_quality_readings_unique_idx` | duplicate prevention (partial: `status <> 'void'`) |
| `water_quality_readings_history_idx` | `(plant_id, sampled_at DESC)` — the history screen |
| `water_quality_readings_point_idx` | filter by sample point |
| `water_quality_items_parameter_idx` | trend queries per parameter |
| `plant_members_user_idx` / `_plant_idx` | the scope check on every request |
| `refresh_tokens_family_idx` | revoke a whole rotation chain |
| `refresh_tokens_live_idx` | count/list active sessions |
| `audit_logs_plant_time_idx` / `_user_time_idx` / `_action_idx` / `_entity_idx` | audit screens and incident review |

## 4. Seeded reference data

**17 water-quality parameters**, plausibility-bounded (`min_allowed`/`max_allowed` are data-quality
guards, *not* regulatory limits):

| Code | Parameter | Unit | Typical range |
|---|---|---|---|
| PH | pH | SU | 0–14 |
| TEMP | Temperature | degC | 0–60 |
| TURB | Turbidity | NTU | 0–50 |
| COND | Conductivity | uS/cm | 0–100 000 |
| TDS | Total dissolved solids | mg/L | 0–70 000 |
| HARD | Total hardness (as CaCO₃) | mg/L | 0–5 000 |
| ALK | Total alkalinity (as CaCO₃) | mg/L | 0–2 000 |
| CA | Calcium (as CaCO₃) | mg/L | 0–2 000 |
| MG | Magnesium (as CaCO₃) | mg/L | 0–1 000 |
| NA | Sodium | mg/L | 0–30 000 |
| CL | Chloride | mg/L | 0–40 000 |
| SO4 | Sulfate | mg/L | 0–5 000 |
| SILICA | Silica (as SiO₂) | mg/L | 0–200 |
| CL2 | Free chlorine | mg/L | 0–10 |
| FE | Iron | mg/L | 0–50 |
| ORP | ORP | mV | −500–1 200 |
| SDI | Silt density index | %/min | 0–10 |

**Demo dataset** (deterministic — same numbers on every machine):

| Entity | Count |
|---|---|
| users (one per role) | 5 |
| plants (groundwater + surface) | 2 |
| memberships | 5 |
| readings (45 days, 3 sample points) | 96 |
| measurements | 1 632 |

Demo password: `RoWise@2026` — change it before any demonstration.

## 5. Command reference

```bash
npm run db:migrate     # apply pending migrations
npm run db:migrate:status   # show applied vs pending
npm run db:seed        # reference data + demo data (idempotent)
npm run db:reset       # drop, migrate, seed — from zero
npm run db:verify      # 22 structural + behavioural checks
```

## 6. Conventions for new migrations

1. One concern per file, `NNNN_snake_case.sql`, four-digit prefix.
2. Never edit an applied migration — the runner stores a checksum and will refuse.
3. Must work against an empty database (`db:reset` proves it).
4. Always `IF NOT EXISTS` for tables and indexes so partial reruns stay safe.
5. Add a `COMMENT ON` for anything whose purpose is not obvious from its name.

---

## Chemicals and inventory (migration 0007, FYP-I final)

```mermaid
erDiagram
  chemicals ||--o{ plant_chemicals : "stocked as"
  plants ||--o{ plant_chemicals : stocks
  plant_chemicals ||--o{ inventory_transactions : ledger
  users ||--o{ inventory_transactions : records
```

| Table | Purpose | Key rules |
|---|---|---|
| `chemicals` | Global product master: code, category, strength % w/w, density kg/L, supplier dose range, hazard class | `0 < strength ≤ 100`, `0.5 ≤ density ≤ 3`, `dose_min ≤ dose_max`; soft-deactivated, never deleted |
| `plant_chemicals` | Which chemicals a plant stocks, the counting unit (kg / L) and reorder level | PK `(plant_id, chemical_id)` |
| `inventory_transactions` | Append-only stock ledger; balance = `SUM(quantity)` | FK to `plant_chemicals`; sign CHECK: receipt > 0, consumption < 0, adjustment ±; index `(plant_id, chemical_id, occurred_at DESC)` |

Why a ledger and not a `balance` column: a stored number can be overwritten without trace; a ledger
can be audited line by line, and the API locks the stock line (`SELECT … FOR UPDATE`) so two
concurrent consumptions cannot drive the balance negative.
