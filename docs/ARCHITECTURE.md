# Backend architecture — layered structure

The API (`backend/src`) is organised by **layer**, one folder per responsibility. Every request
travels the same path, and each layer may only call the layer directly below it.

```
HTTP request
   │
   ▼
routes/          URL + method → middleware chain → controller        (no logic)
   │
middlewares/     authenticate, requirePermission, validateBody/Query, requestId, errorHandler
   │
validators/      Zod request schemas (re-exported from @ro-wise/shared, so the UI uses the same rules)
   │
controllers/     read req (actor, params, body) → call ONE service → shape the response   (no SQL, no rules)
   │
services/        business rules: permission + plant-scope checks, invariants, transactions, audit
   │
repositories/    SQL only, parameterised, scope expressed in WHERE clauses                 (no rules)
   │
models/          row types, row→DTO mappers, writable-column maps, domain types (Actor, Scope)
   │
config/          env (validated at boot), database pool + withTransaction
utils/           errors (AppError), response envelope, logger, password, tokens, request helpers
```

## Folder map

| Folder | Files | Rule |
|---|---|---|
| `routes/` | `index.ts` + one `*.routes.ts` per resource | Declares guards in order: `authenticate` → `requirePermission` → `validate*` → controller |
| `middlewares/` | `authenticate`, `authorize`, `validate`, `errorHandler`, `notFound`, `requestId` | Cross-cutting HTTP concerns only |
| `validators/` | `auth`, `plant`, `reading`, `chemical`, `calculation`, `dashboard` | Single import point for shared Zod schemas |
| `controllers/` | `auth`, `plant`, `reading`, `chemical`, `inventory`, `calculation`, `dashboard`, `health` | Never import a repository or `config/database` |
| `services/` | same domains + `audit.service` | Throw `AppError` only; re-check permissions so they are safe to call from anywhere |
| `repositories/` | `user`, `token`, `plant`, `reading`, `chemical`, `inventory`, `dashboard`, `audit` | Accept an optional transaction client; never throw business errors |
| `models/` | `common`, `user`, `plant`, `reading`, `chemical`, `audit` | Pure types and mappers — no I/O |
| `config/` | `env`, `dotenv`, `database` | Loaded once at boot |
| `utils/` | `errors`, `response`, `logger`, `password`, `tokens`, `request`, `authorization` | Stateless helpers |

## Worked example — recording a chemical consumption

1. `routes/inventory.routes.ts` — `POST /plants/:plantId/inventory/transactions` runs
   `authenticate` → `requirePermission('inventory:transact')` → `validateBody(createInventoryTransactionSchema)`.
2. `controllers/inventory.controller.ts#recordTransaction` builds the `Actor` and calls the service.
3. `services/inventory.service.ts#recordTransaction` re-checks the permission (adjustments need
   `inventory:configure`), confirms the plant is in scope (404 otherwise), and inside
   `withTransaction` locks the stock line, checks the balance, and inserts the ledger row.
4. `repositories/inventory.repository.ts` executes the parameterised SQL.
5. `models/chemical.model.ts` maps the row to the `InventoryTransaction` DTO.
6. `services/audit.service.ts` appends the audit row; `utils/response.ts` sends `{ data }`.

## Why layers rather than feature folders

Both are defensible. Layer folders were chosen because the panel asks *"where is the business
logic?"* and *"where is the SQL?"* — the answer is now a folder name. The cost is that one feature
touches several folders; consistent file naming (`chemical.*.ts`) keeps that navigable.
