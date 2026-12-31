# Demonstration script — FYP-I mid-semester

**Target: 8 minutes.** Everything below is live against the real database; nothing is mocked.
Rehearse it once end to end before the evaluation.

---

## Before the session (5 minutes of setup)

```powershell
cd "C:\dev\RO-Wise"
npm run db:up          # PostgreSQL (not a Windows service — it does not auto-start)
npm run db:reset       # optional: wipes everything and restores the demo dataset and accounts
npm run dev            # API :4000 + web :5173
node scripts/doctor.mjs # optional: 13/13 proves the environment
```

Open <http://localhost:5173>. Accounts (all use `RoWise@2026`):

| User | Role | Sees |
|---|---|---|
| `manager@ro-wise.local` | Manager User — plant manager of both plants | 2 plants |
| `operator@ro-wise.local` | Operator User — operator of RW-KHI-01 | 1 plant |
| `admin@ro-wise.local` | Admin User — super admin | everything |

**Every sign-in asks for a 6-digit code.** Accounts on `@ro-wise.local` get no e-mail; read the code on
the PC (use the address you are signing in with):

```powershell
Get-Content "$env:USERPROFILE\.ro-wise-demo-mail\manager@ro-wise.local.txt"
```

Accounts with a real address get it by e-mail. Test that first with `npm run mail:test -- you@example.com`.
Change any address in **Staff → Edit**, or your own in **Staff → Change e-mail**.

---

## 1. The problem and the shape of the solution (45 s)

> "RO plants record water quality, chemical dosing and maintenance across spreadsheets, lab sheets
> and paper logs. RO-Wise centralises the operational record and puts validated calculations on top
> of it. This semester delivers the operational core: identity, plants, water quality, dashboard and
> the first calculation service."

Show the login screen. Point at the subtext: **access is limited to authorised personnel and every
attempt is audited.**

## 2. Sign in as the operator (45 s)

Sign in as `operator@ro-wise.local`.

> "Sign-in issues a 15-minute access token held in memory and a refresh token in an httpOnly cookie.
> The token is never in localStorage — an XSS payload cannot lift it."

Open DevTools → Application → Local Storage: **empty**. That is the visible proof.

## 3. Role and scope (1 min)

On the dashboard, point at:
- **4 permissions**, all inherited from plant membership — the global role grants none.
- **1 plant** — RW-KHI-01.

> "Authorisation has two layers: what you may do, and which records you may touch. Hiding the *New
> plant* button is courtesy; the API enforces the same permission."

Sidebar shows **only** Dashboard, Plants, Water quality, Unit converter — no Administration.

## 4. Plants (1 min)

Go to **Plants**. One row: RW-KHI-01, groundwater, 50 m³/h, 65% recovery design.

Click the member count → the members dialog opens: Bilal (plant manager), Sana (engineer), Imran
(operator).

> "A plant must always keep at least one manager. Try to remove the last one and the API refuses with
> 409 — we test exactly that."

Log out, sign in as **manager**, and show **2 plants**. Then open the second plant (`RW-SIT-02`) by
URL while signed in as the operator if there is time — it returns **404, not 403**, because a 403
would confirm the plant exists.

## 5. Water quality — the core (2 min)

Go to **Water quality** as the operator. 48 readings in scope.

> "Every reading belongs to a plant and a sample point, and a final reading is immutable — corrections
> are a void plus a new record. That is what makes the register evidence rather than a spreadsheet."

Click **Record reading**:
1. Sample point: **Permeate**.
2. Add **pH**, type `7.2`.
3. Add **Total Dissolved Solids**, type `35`.
4. Save final reading. → toast, new row at the top.

Now show validation. Click **Record reading** again:
1. Add pH and type `140`.
2. Save. → **"pH of 140 is above the plausible maximum (14)"**.

> "The form checks what it can, but the API is the authority — this rule holds even if someone calls the
> endpoint directly."

Open a reading → measurements with their plausible range and an **In range / Out of range** pill.

## 6. Immutability and the audit trail (45 s)

As **manager**, open a final reading → **Void reading** → reason "Sample container contaminated during
collection". The record stays, marked `void`, with its measurements intact.

> "Nothing is deleted. The mistake and its correction both stay in the record."

Optional: `npm run db:console` → `SELECT action, created_at FROM audit_logs ORDER BY id DESC LIMIT 5;`

## 7. Dashboard (1 min)

Go to **Dashboard** as the manager.

- 34 readings in 30 days, 1 draft, 2 voided, 17 parameters.
- **Feed versus permeate TDS** chart: 1217 mg/L → 43 mg/L.
- Say the number: **"that is 96.5% salt rejection"** — computed from the records on screen.

> "Voided readings are excluded from 'latest by sample point' but still counted in the activity totals
> — a voided record is not current water quality."

Switch the window 7 → 30 → 90 days; the counts move.

## 8. Unit converter (45 s)

**Unit converter** → Pressure → `15.5` bar → psi → **224.81 psi** (the plant's design pressure).

> "This is the first instalment of the calculation engine. Gauge readings arrive in bar, lab results in
> mg/L, vendor curves in m³/h or gpm. Converting by hand is where unit mistakes enter an operation."

Mention `docs/CALC_SPEC.md`: every factor, its source, and an explicit list of what is **not**
implemented — dosing and recovery — with the reason: those encode engineering values that need
manufacturer documentation and domain-expert review before they ship.

## 9. Engineering evidence (1 min)

```powershell
npm run verify          # secrets → typecheck → lint → 168 tests → build
npm run db:verify       # 22 schema checks, including constraint violations that must fail
node scripts/doctor.mjs # 13/13 environment checks
```

> "108 of those tests are backend integration tests against a real PostgreSQL database. The security
> ones that matter: cross-plant access returns 404, a rotated refresh token revokes its whole family,
> and an operator cannot void a reading."

---

## Likely questions and short answers

| Question | Answer |
|---|---|
| Why not Docker for the demo? | PostgreSQL runs from official binaries as a user process — no admin rights. Docker is installed and verified (`docker compose up -d`), but the deployment path is FYP-II. |
| Is the AI built? | No — and deliberately not. It is FYP-II; the model choice is recorded as an open decision in `TOOLCHAIN.md §6.1`. |
| Where are the dosing calculations? | Not shipped. Unvalidated dosing numbers are a safety risk; `CALC_SPEC.md §6` states what is pending and why. |
| How do you know the numbers are right? | 34 conversion vectors with fixed values *and* round-trips; dashboard aggregates verified against a seeded dataset; a 96.5% rejection that matches the feed/permeate readings on screen. |
| What stops one plant's data leaking to another? | Scope is a SQL predicate, not an `if` in a controller, and there is a test per endpoint. |

## If something breaks

| Symptom | Fix |
|---|---|
| Login says "cannot reach the server" | API is down: `npm run dev` |
| Database errors | `npm run db:up`, then `npm run db:seed` |
| Demo data changed by a previous run | `npm run db:reset` (30 seconds, rebuilds from zero) |
