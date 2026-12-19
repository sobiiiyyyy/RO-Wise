# Colour system — "Deep Water"

The interface colour system: what each colour means, where its values come from, and the measured
contrast of every pair the UI renders. Tokens live in `frontend/src/styles/index.css`; chart and 3D
code reads the mirror in `frontend/src/lib/palette.ts`, which `tests/palette.test.ts` keeps in sync.

## Why this palette

| Decision | Reason |
|---|---|
| **Petrol teal accent** (OKLCH hue 195) | Reads as water and treatment without being the generic SaaS blue; high recognisability on both the white canvas and the dark rail |
| **Slate neutral tinted toward the accent** (hue 225, chroma ≤ 0.021) | Grays sit in the accent's family, so borders and backgrounds never fight the teal |
| **Deep petrol rail** (`#04191f`) | The same hue family at OKLCH L 0.20 — darker and calmer than navy, lets the teal indicator glow |
| **Stream colours are fixed meanings** | Feed = indigo, permeate = teal, concentrate = violet, in every chart, the 3D model, the flow diagram and the login. Concentrate moved off amber so amber means only *warning* |
| **Status hues kept apart from the accent** | Success green is 40° from the teal (≥ 15° rule); warning amber and danger red are far from all stream hues |

## Method

Ramps were generated with `culori` in OKLCH and emitted as hex (the project's notation):

- constant hue per ramp; chroma peaks mid-ramp at the same *proportion* of each hue's own sRGB maximum
- finer steps at the light end (OKLCH L 0.972 → 0.938 → 0.888 → 0.818 …), darker steps evenly spaced
- light-end chroma capped (≤ 0.014 / 0.035 / 0.065 / 0.10) so pale surfaces never glow
- neutral uses a deeper ladder (500 at L 0.556) so secondary text clears 4.5:1 on white
- solid fill is step **600** (white text 4.65:1); hover is 700

## Ramps

| Ramp | 50 | 100 | 200 | 300 | 400 | 500 | 600 | 700 | 800 | 900 | 950 |
|---|---|---|---|---|---|---|---|---|---|---|---|
| `brand (accent)` | `#eef8f8` | `#d1f2f2` | `#a7e8e7` | `#6bd8d7` | `#2ebaba` | `#009c9d` | `#008282` | `#136d6e` | `#1c5858` | `#1f4848` | `#182e2e` |
| `ink (neutral)` | `#f6fbfd` | `#eef5f8` | `#e0e9ed` | `#cbd6da` | `#97a3a8` | `#6a757a` | `#4c575b` | `#384348` | `#202b30` | `#0e1b20` | `#020b10` |
| `indigo` | `#f5f6f8` | `#e7eaf4` | `#d1daf1` | `#b1c2f2` | `#839ff8` | `#5c7aff` | `#4760e3` | `#384dcf` | `#2a38b9` | `#212d9b` | `#16215d` |
| `violet` | `#f6f5f8` | `#ece8f4` | `#ded5f1` | `#cbb8f2` | `#b48af8` | `#9c66e8` | `#844dcd` | `#733ab9` | `#6123a4` | `#4e267f` | `#311c4d` |
| `rose` | `#f8f5f6` | `#f4e6eb` | `#f2cfdb` | `#f3abc6` | `#f96aaa` | `#db4a8e` | `#bf2e76` | `#a91565` | `#861e52` | `#6a2143` | `#42192b` |
| `green` | `#f0f8f2` | `#d9f2e0` | `#b9e7c8` | `#8ed7a7` | `#42bf79` | `#16a25f` | `#00874c` | `#137242` | `#1c5c38` | `#1f4a30` | `#182f20` |
| `amber` | `#f8f5f2` | `#f4e8dc` | `#f1d5b5` | `#edb87a` | `#dc9228` | `#bc7700` | `#9c6200` | `#83540f` | `#694618` | `#543a1b` | `#352615` |
| `red` | `#f8f5f4` | `#f4e7e6` | `#f2d1ce` | `#f3b0aa` | `#f9766f` | `#e94646` | `#cc262e` | `#b11622` | `#8c1f22` | `#6f2221` | `#451a18` |

Rail: `#04191f` · raised `#0e252c` · border `#1a3239`.

## Roles

| Role | Token | Value |
|---|---|---|
| Page background | `ink-50` | `#f6fbfd` |
| Body text | `ink-800` | `#202b30` |
| Headings | `ink-900` | `#0e1b20` |
| Secondary text, captions, units | `ink-500` | `#6a757a` |
| Icons, placeholders (decorative / exempt) | `ink-400` | `#97a3a8` |
| Borders, separators | `ink-200` / `ink-300` | `#e0e9ed` / `#cbd6da` |
| Primary action fill / hover | `brand-600` / `brand-700` | `#008282` / `#136d6e` |
| Accent text, links | `brand-700` | `#136d6e` |
| Accent subtle background | `brand-50` | `#eef8f8` |
| Focus ring | `brand-500` | `#009c9d` |
| Active nav indicator (on rail) | `brand-400` | `#2ebaba` |
| Success / warning / danger | `success` / `warning` / `danger` | `#137242` / `#9c6200` / `#cc262e` |
| Feed / permeate / concentrate series | `series-feed` / `series-permeate` / `series-concentrate` | `#5c7aff` / `#009c9d` / `#9c66e8` |

## Measured contrast

Computed from the declared token pairs (WCAG 2 ratio and APCA Lc). Thresholds: text 4.5:1 (Lc 75 body,
Lc 60 labels), UI and graphical objects 3:1.

| Pair | Foreground | Background | WCAG 2 | APCA Lc |
|---|---|---|---|---|
| white on teal-600 (primary button) | `#ffffff` | `#008282` | 4.65:1 | -77.2 |
| white on teal-700 (button hover) | `#ffffff` | `#136d6e` | 6.10:1 | -85.3 |
| teal-700 on white (links, accent text) | `#136d6e` | `#ffffff` | 6.10:1 | 80.1 |
| teal-700 on teal-50 (pill, nav) | `#136d6e` | `#eef8f8` | 5.64:1 | 74.7 |
| slate-800 on slate-50 (body text) | `#202b30` | `#f6fbfd` | 13.89:1 | 98.3 |
| slate-900 on white (headings) | `#0e1b20` | `#ffffff` | 17.55:1 | 104.4 |
| slate-600 on white | `#4c575b` | `#ffffff` | 7.44:1 | 85.9 |
| slate-500 on white (secondary text) | `#6a757a` | `#ffffff` | 4.73:1 | 72.9 |
| slate-500 on slate-50 (table header) | `#6a757a` | `#f6fbfd` | 4.54:1 | 69.9 |
| slate-400 on white (icons, placeholder) | `#97a3a8` | `#ffffff` | 2.59:1 | 50.6 |
| slate-300 on white (input border) | `#cbd6da` | `#ffffff` | 1.48:1 | 22.7 |
| slate-300 on rail (nav idle label) | `#cbd6da` | `#04191f` | 12.17:1 | -79.5 |
| slate-400 on rail (section label) | `#97a3a8` | `#04191f` | 6.98:1 | -50.3 |
| white on rail | `#ffffff` | `#04191f` | 18.04:1 | -106.8 |
| teal-400 on rail (active indicator) | `#2ebaba` | `#04191f` | 7.60:1 | -54.7 |
| indigo-300 on rail (feed label) | `#b1c2f2` | `#04191f` | 10.20:1 | -69.1 |
| violet-300 on rail (concentrate label) | `#cbb8f2` | `#04191f` | 10.03:1 | -68.3 |
| green-600 on white (success text) | `#00874c` | `#ffffff` | 4.60:1 | 71.3 |
| amber-600 on white (warning text) | `#9c6200` | `#ffffff` | 5.05:1 | 74.5 |
| red-600 on white (danger text) | `#cc262e` | `#ffffff` | 5.41:1 | 75.2 |
| white on red-600 (danger button) | `#ffffff` | `#cc262e` | 5.41:1 | -80.6 |
| green-600 on green-50 | `#00874c` | `#f0f8f2` | 4.25:1 | 65.8 |
| amber-700 on amber-50 | `#83540f` | `#f8f5f2` | 5.97:1 | 76.2 |
| indigo-500 on white (feed series) | `#5c7aff` | `#ffffff` | 3.70:1 | 64.2 |
| teal-500 on white (permeate series) | `#009c9d` | `#ffffff` | 3.36:1 | 60.5 |
| violet-500 on white (concentrate series) | `#9c66e8` | `#ffffff` | 3.83:1 | 65.5 |
| rose-500 on white (series 4) | `#db4a8e` | `#ffffff` | 3.90:1 | 65.5 |

## Findings fixed in this change

| Severity | Was | Now | Why |
|---|---|---|---|
| HIGH | Captions, units and helper text used `ink-400` on white (2.56:1) | `ink-500` (4.73:1) | Small text failed 4.5:1 |
| HIGH | Rail section labels used `ink-500` on the rail (3.81:1) | `ink-400` (6.98:1) | Small text failed 4.5:1 |
| MEDIUM | Warning text `#d97706` on white (3.19:1) | `amber-600` (5.05:1) | Warning messages failed 4.5:1 |
| MEDIUM | Success pill text on its 8 % tint (3.09:1) | `green-700` (5.34:1) | Status pill text failed 4.5:1 |
| MEDIUM | Warning pill at a 10 % tint would measure 4.42:1 | tint lowered to 7 % (≈ 4.6:1) | Keeps the pill text above 4.5:1 |
| MEDIUM | Concentrate drawn in amber, the warning colour | violet | One colour, one meaning |
| MEDIUM | 40+ hex literals in chart/3D/e-mail code | `lib/palette.ts` mirror + test | A theme change no longer misses half the UI |

## Not verified

- Rendered pairs over the translucent 3D scene and frosted tooltips (measured against their opaque bases only).
- Dark appearance — the product is light-only by design.

## Known follow-up

Components still reference ramp steps (`bg-brand-600`) rather than a full semantic tier
(`bg-accent-solid`). The stream and status colours already go through semantic tokens; moving the
rest is a mechanical rename best done in one pass with the design-system skill.
