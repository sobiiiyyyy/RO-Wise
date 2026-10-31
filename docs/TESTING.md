# Testing strategy

## The pyramid, as actually built

| Level | Tool | Count | What it protects |
|---|---|---|---|
| Unit | Vitest | 43 | pure logic: password hashing, token signing, unit conversion, permission sets |
| Integration | Vitest + Supertest + real PostgreSQL | 92 | every route: status codes, envelopes, RBAC, plant scope, transactions, audit rows |
| Component | React Testing Library (happy-dom) | 33 | forms, guards, tables, empty and error states, request payloads |
| Schema | `database/scripts/verify.mjs` | 22 checks | tables, indexes, types, and constraints that must *reject* bad data |
| Contract | shared Zod schemas | — | one schema validates the form and the API, so drift is impossible |

Total: **168 automated tests** plus 22 schema checks.

---

## Why integration tests dominate

The bugs this project actually produced were integration bugs, not logic bugs:

- `findPlantById` had no scope filter → any user could read any plant (IDOR)
- the test suite truncated the **development** database because an env override lost to the config file
- a count query bound an unused parameter → 500 on every list request
- empty optional number fields coerced to `0`, so a form could never submit

None of those would have been caught by a unit test with mocks. They are caught by hitting a real
database through the real middleware stack.

---

## Isolation rules

1. **The test database is never the development database.** `backend/tests/setup.ts` points the app at
   `ro_wise_test` and refuses to continue if the name does not end in `_test`.
2. **`resetOperationalData()` re-checks this at runtime** and throws rather than truncating a database
   whose name does not end in `_test`. This guard exists because the rule was broken once.
3. **Reference data is preserved.** Parameters and settings are part of the schema's meaning, so the
   test bootstrap loads `database/seeds/001_reference.sql` rather than deleting it.
4. **Fixtures bypass the API.** Creating a user via the endpoint would make every test depend on the
   login code under test; helper functions insert directly instead.
5. **Files run sequentially.** `fileParallelism: false` — one PostgreSQL database, no cross-file races.

---

## Conventions

- Assert on the **error code**, never the prose: `expect(body.error.code).toBe('CONFLICT')`.
- A test that asserts a rejection must also assert *why*, or it will pass when the feature breaks in a
  different way.
- Every security rule gets a **negative** test: foreign plant → 404, operator void → 403, edited final
  reading → 409.
- Time-dependent tests build timestamps relative to `Date.now()`; none hard-code a date.
- Mocks live only at the network boundary (`globalThis.fetch`). Nothing mocks the database.

---

## Running

```bash
npm test                              # all workspaces
npm test --workspace @ro-wise/backend  # API only
npm test --workspace @ro-wise/backend -- tests/auth.test.ts   # one file
npm run test:coverage                  # with coverage
npm run verify                         # secrets + typecheck + lint + tests + build
```

## Tooling notes worth knowing

- **happy-dom, not jsdom.** jsdom supplies its own `AbortSignal`, which Node's `Request` rejects
  ("Expected signal to be an instance of AbortSignal") — and RTK Query builds a `Request` for every
  call. Tests would fail before reaching `fetch`.
- **RTK Query passes `fetch` a `Request` object**, so a stub must read `input.method` and await
  `input.clone().text()`; `init.method` is undefined and the body is not in `init`.
- **`fetch` is resolved at call time** in `app/api.ts`; capturing it at module load would ignore stubs.
- **Test passwords carry `// secrets-allow`**, which the secret scanner honours for that line only.
