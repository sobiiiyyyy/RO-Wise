# Calculation specification — unit conversion core

**Status:** Phase 7 (FYP-I mid-semester). Covers unit conversion only.
**Code:** `packages/shared/src/units.ts` (the registry and the maths), `backend/src/modules/calculations/`.
**Tests:** `backend/tests/units.test.ts` (34 vectors) + `backend/tests/calculations.test.ts`.

---

## 1. Why this document exists

The proposal commits to *"validated calculation"* and lists "incorrect engineering formulas" as the
top project risk. A calculation engine whose rules exist only inside a function is impossible to
review. This document states every conversion, its factor, and where the number came from, so a
supervisor or domain expert can check it without reading TypeScript.

---

## 2. The model

Every unit is defined by its relationship to its category's **base unit**:

```
base  = value × factor + offset          (offset is 0 for everything except temperature)
value = (base − offset) / factor
```

Two conversions compose through the base unit, so adding a unit is a one-line change and no pair of
units needs its own conversion function. That removes the whole class of bug where `bar→psi` works but
`psi→bar` was never written correctly.

**Precision:** computation is done in double precision and the result is rounded to 10 decimal places
for transport. Round-tripping is tested to 1e-9 for every category.

**What is deliberately absent:** factors are ratios, not measurements — no uncertainty is attached.

---

## 3. Registry

### 3.1 Pressure — base unit **Pa**

| Unit | Factor to Pa | Note |
|---|---|---|
| Pa | 1 | base |
| kPa | 1 000 | |
| MPa | 1 000 000 | |
| bar | 100 000 | exactly 100 kPa by definition |
| psi | 6 894.757 293 168 | exact by definition (1 lbf/in²) |
| kgf/cm² | 98 066.5 | legacy gauge unit, still common on plant instruments |

Sanity check (tested): 1 bar = 14.503 773 773 psi.

### 3.2 Flow rate — base unit **m³/s**

| Unit | Factor to m³/s | Note |
|---|---|---|
| m³/s | 1 | base |
| m³/h | 1/3600 | |
| m³/d | 1/86 400 | |
| L/s | 1/1000 | |
| L/min | 1/60 000 | |
| L/h | 1/3 600 000 | |
| gpm | 0.003 785 411 784 / 60 | US gallon; 1 gal = 3.785 411 784 L exactly |
| gpd | 0.003 785 411 784 / 86 400 | |

Sanity check (tested): 1 m³/h = 4.402 867 539 gpm — the conversion every plant engineer does mentally.

### 3.3 Concentration — base unit **mg/L**

| Unit | Factor to mg/L | Note |
|---|---|---|
| mg/L | 1 | base |
| ppm | 1 | see §4.1 |
| g/m³ | 1 | |
| mg/m³ | 0.001 | |
| µg/L | 0.001 | |
| g/L | 1 000 | |

### 3.4 Conductivity — base unit **S/m**

| Unit | Factor to S/m |
|---|---|
| S/m | 1 |
| mS/cm | 0.1 |
| mS/m | 0.001 |
| µS/cm | 0.0001 |
| µS/m | 0.000001 |

Sanity check (tested): 1 µS/cm = 100 µS/m, and 1250.4 µS/cm round-trips through mS/cm exactly.

### 3.5 Temperature — base unit **K** (the only offset category)

| Unit | Factor | Offset | Formula |
|---|---|---|---|
| K | 1 | 0 | base |
| °C | 1 | 273.15 | K = °C + 273.15 |
| °F | 5/9 | 459.67 × 5/9 | K = (°F + 459.67) × 5/9 |

Tested at the freezing point (0 °C = 32 °F), body-of-water temperatures and the RO operating range
(5–45 °C), round-tripping to 1e-9.

### 3.6 Volume — base unit **m³**

| Unit | Factor to m³ |
|---|---|
| m³ | 1 |
| L | 0.001 |
| mL | 0.000001 |
| US gal | 0.003 785 411 784 |
| imp gal | 0.004 546 09 |

### 3.7 Mass — base unit **kg**

| Unit | Factor to kg |
|---|---|
| kg | 1 |
| g | 0.001 |
| mg | 0.000001 |
| lb | 0.453 592 37 |

---

## 4. Assumptions that a reviewer should check

### 4.1 mg/L ≡ ppm

Treated as identical. This is the standard water-treatment convention, valid for the dilute aqueous
solutions RO systems handle (1 mg/L ≈ 1 ppm when density ≈ 1 kg/L). For concentrated brines the
difference becomes measurable, and a future revision should carry density explicitly. **Flagged, not
hidden.**

### 4.2 US gallons, not imperial

`gpd`/`gpm` mean **US** liquid gallons (3.785 L). Imperial gallons (4.546 L) are offered separately as
`imp gal` because the two differ by 20% and mistaking one for the other is a real field error.

### 4.3 Offset units are not ratios

You cannot scale a temperature difference the way you scale a flow. Converting `Δ°C → Δ°F` (a
difference) requires a factor of 1.8 with **no offset**, which this registry does not model. Phase
F3 will need a separate difference-conversion path if any calculation uses temperature deltas.

---

## 5. API contract

```http
GET  /api/v1/calculations/units
POST /api/v1/calculations/convert    { "value": 1, "from": "bar", "to": "psi" }
```

Success:
```json
{ "data": { "value": 1, "result": 14.503773773, "from": "bar", "to": "psi", "category": "pressure" } }
```

Failure — unknown unit or cross-category (HTTP 422):
```json
{ "error": { "code": "VALIDATION_FAILED", "message": "bar and mg/L measure different quantities" } }
```

Conversion requires the `calculation:run` permission, which every plant role holds.

---

## 6. RO performance and dosing engine (FYP-I final)

Implemented in `packages/shared/src/ro-calculations.ts` as pure functions, exposed by
`POST /calculations/ro-performance` and `POST /calculations/dosing`, and used by the
**RO & dosing** page. Every impossible input returns a typed failure (HTTP 422) — the engine never
returns NaN or Infinity.

### 6.1 RO performance

| Output | Formula | Source |
|---|---|---|
| Concentrate flow Qc | Qf − Qp | mass balance |
| Recovery R | Qp ÷ Qf × 100 | DuPont FilmTec Technical Manual; AWWA M46 |
| Concentration factor | 1 ÷ (1 − R) | Wilf 2005 |
| Salt rejection | (1 − Cp ÷ Cf) × 100 | DuPont FilmTec Technical Manual |
| Salt passage | Cp ÷ Cf × 100 | DuPont FilmTec Technical Manual |
| Concentrate TDS | (Qf·Cf − Qp·Cp) ÷ Qc | salt mass balance |
| Differential pressure ΔP | Pfeed − Pconcentrate | AWWA M46 |
| Trans-membrane pressure (simplified) | (Pf + Pc) ÷ 2 − Pp | Baker 2012 |
| Average flux | Qp × 1000 ÷ (elements × area per element), L/m²·h | DuPont FilmTec Technical Manual |
| Salt kept out of permeate | Qp × (Cf − Cp) × 24 ÷ 1000, kg/day | mass balance |

Units: flow m³/h, concentration mg/L (TDS), pressure bar. Rejection uses TDS as a proxy for
conductivity-based rejection — stated on the page. Net driving pressure is **not** calculated: it
needs osmotic-pressure estimation per stage, which belongs to FYP-II performance normalisation.

### 6.2 Dosing

The engineer supplies the dose; the engine converts it. It never proposes a dose (proposal risk R1).

```
active g/h      = dose (mg/L) × Q (m³/h)                1 mg/L × 1 m³ = 1 g
product kg/h    = dose × Q ÷ 1000                        dose "as product"
                = dose × Q ÷ 1000 ÷ (strength / 100)     dose "as active"
product L/h     = product kg/h ÷ density (kg/L)
pump L/h        = product L/h ÷ (day-tank solution % / 100)
pump mL/min     = pump L/h × 1000 ÷ 60
kg/day          = product kg/h × operating hours
days of stock   = stock kg ÷ kg/day
cost/day        = kg/day × price per kg
```

Strength and density come from the chemical master data unless the caller overrides them (e.g. a
batch certificate). A dose outside the supplier's stated range returns a **warning**, not an error:
the range is supplier guidance, and the decision stays with qualified staff.

### 6.3 Still deliberately not implemented

| Not built | Why | When |
|---|---|---|
| Net driving pressure, normalised permeate flow / salt passage | Needs osmotic pressure and temperature-correction factors per membrane model | FYP-II (monitoring & analytics) |
| Per-reading flows and stage pressures in the log | Schema change to readings; the calculator takes them as inputs for now | FYP-II |
| Consumption vs expected baseline, cost and waste analysis | Needs a history of dosing calculations against the ledger | FYP-II |

---

## 7. Verification

```bash
npm test --workspace @ro-wise/backend -- tests/units.test.ts
```

plus `tests/ro-calculations.test.ts` (10 hand-worked reference cases for the RO and dosing
formulas) and the endpoint tests in `tests/chemicals.test.ts`.

34 unit tests: registry integrity (unique symbols, base unit present, identity conversion), fixed vectors
per category, round-trips, and the two failure modes (unknown unit, cross-category).

Two kinds of test are needed and both are present: **fixed vectors** catch a wrong factor that still
round-trips (a ratio error is invisible to a round trip), and **round-trips** catch asymmetric
factor/offset mistakes.
