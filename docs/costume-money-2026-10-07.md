# The money — can a producer sign this off? (2026-10-07)

**Branch `web/costume-money`** off `integration/october` at `2905895`, worktree
`/Users/anshbaheti/costume-ai-money`, stack `COMPOSE_PROJECT_NAME=money`
(Postgres 5490 · Redis 6399 · MinIO 9060/9061), dev on 3500/3501, Playwright on
3600/3601. Node `v22.23.3`.

The question this document answers, and the only one: **can a producer sign off
a wardrobe budget from `/costume` and `/budget`, and can a supervisor defend
every figure on them in a production meeting?** Every number below comes from a
command run while writing the section it sits in, or says where it was carried
from. Scripts are the anonymised corpus fixture (`pdf-standard.pdf`, cast
`ALEXEI`, `MARIA`, …); no real screenplay material appears here.

`packages/**` and `apps/api/**` are Ritik's. Anything in this document that
would change them is marked **PROPOSAL** and not built.

---

## 0 · Driving it, and following every rupee

### 0.1 · What was driven

`pnpm dev --demo` on the money stack (seed tiers A–F, 14 fake analyses, 3 demo
invoices, rate card v1 `source = seed`). The driver —
`scratchpad/money/drive.mts`, a Playwright transcript generator, not a test —
signed in as the dev user and worked `/costume`, `/budget`, `/dashboard` and
`/summary` as a supervisor and then as a producer, read every money figure
through its `data-testid`, captured every `/api/*` request, then provoked the
refusals by editing the database underneath the running app and restoring it.

```
exit 0 [190s load={ 9.01 7.83 7.79 }]
15 ok / 0 failed · 12 screenshots · 83 figures · console errors: 0
```

Screenshots and the figure ledger: `/tmp/money-before/` (`01-costume-top.png`
… `12-costume-no-costumes.png`, `figures.tsv`, `results.json`, `drive.log`).
Nothing under `/tmp` is in the repository.

**A first run was lost to my own baseline.** `pnpm build --force` ran in this
worktree while `next dev` was serving from it; `next build` empties `.next`,
the dev server's chunks vanished, and `/costume` rendered unstyled and never
hydrated (`01-FAIL-_costume_loads.png` in that run: raw HTML, "Loading…").
That is not a finding about the surface. The dev stack was restarted and the
drive re-run clean; the e2e web server builds into its own `NEXT_DIST_DIR`, so
the web suite can run beside dev — a plain `pnpm build` cannot.

### 0.2 · Every figure on both pages

What each figure says (text as rendered), which endpoint field produced it,
what produced that, and whether a supervisor could defend it out loud.
`approx` = `BudgetPanel.approx()`: two significant figures, `₹…L` / `₹…Cr`
above a lakh. `exact` = `Intl.NumberFormat` to the paisa.

| page | figure | rendered | from | produced by | defensible? | what is missing |
|---|---|---|---|---|---|---|
| /costume | Estimated wardrobe | `₹6.7L` | `budget.total` (approx) | parser cast structure × rate card v1 (seed) + buffer | **no** | the exact figure is ₹6,72,750 and nothing on the panel says this is rounded. The subtotal and buffer beside it are rounded separately: `₹5.9L + ₹88,000 = ₹6,78,000`, not `₹6.7L`. A producer adding the row they are shown gets a different number from the one in large type |
| /costume | across N costumes | `across 15 costumes` | `budget.costumesCosted`, `notCosted.length` | `deriveCostumes` | yes | — |
| /costume | Subtotal | `₹5.9L` | `budget.subtotal` (approx) | Σ tier rate | no (rounded, unmarked) | exact ₹5,85,000 |
| /costume | Buffer | `₹88,000` | `budget.buffer` (approx) | Σ per-costume `floor(rate × 1500 / 10000)` | no (rounded, unmarked) | exact ₹87,750; the panel never says 15% or where it came from |
| /costume | Wardrobe budget | `₹40L` | `rateCard.totalBudget` (approx) | a person (here: the seed) | yes as a ceiling | — |
| /costume | Remaining | `₹33L` | `budget.remaining` (approx) | `totalBudget − total` | no | exact ₹33,27,250; "remaining" against an ESTIMATE reads as money not yet spent, and nothing has been spent on this page's terms |
| /costume | rate card v1 · INR | `rate card v1 · INR` | `rateCardVersion`, `currency` | rate_cards row | yes | whose rates (the EXAMPLE RATES line carries that, two rows away) |
| /costume | EXAMPLE RATES | `EXAMPLE RATES — not this production's. Enter your own to replace them.` | `rateCardSource = seed` | rate_cards.source | yes | **"Enter your own" has no control.** `budget-enter-rates` renders only in the CANNOT ESTIMATE state; with a seeded card on screen there is no button anywhere on `/costume` that opens `RateCardForm` (driver: `buttons matching /rates/: 0`) |
| /costume | ESTIMATE tag · read-only | `read-only — corrections are not built yet` | static | — | **no** | corrections ARE built: split, join, rate entry, story-day split all write the operation log. The claim is stale and a producer reading it concludes the figure cannot be argued with |
| /costume | donut + legend | `principal 54%, supporting 34%, buffer 12%` (and the same in `aria-label`) | `byTier[].total / total`, `buffer / total` | `pct.toFixed(0)` | yes | the second rendering (aria-label) is built by the same template and agrees — checked |
| /costume | row Estimate (×15) | `₹69,000` for a ₹69,000 costume; **`₹29,000` for a ₹28,750 costume** | `costumes[].total` (approx) | tier rate + buffer | **no** | nine supporting rows print ₹29,000 each; the nine actually sum to ₹2,58,750, the printed column to ₹2,61,000. No ≈, no footnote |
| /costume | "why" lines | `principal costume 1 × ₹60,000 = ₹60,000 · subtotal ₹60,000 · buffer ₹9,000 · total ₹69,000` | `lines[]`, `subtotal`, `buffer`, `total` (exact) | tier rate | yes | the tier's own derivation (rank 2 of 8 by scenes spoken in, principalCount 3) is not on the page; a supervisor can say "principal" but not why |
| /costume | allocation | `Worn in 4 scenes — ₹17,000 allocated per scene` | `floor(total / sceneCount)` (approx) | arithmetic in the component | partly | exact ₹17,250; labelled an allocation, correctly; rounded, unmarked |
| /costume | Items | `0` on every row | `garmentCount` | the model's look (none asked in the demo) | yes | a `0` with no denominator reads as "this costume has nothing in it"; the header tooltip explains, the cell does not |
| /costume | SPENT TO DATE | `SPENT TO DATE · ALL SCRIPTS IN THIS ORGANISATION nothing spent yet` | `GET /v1/spend` → `totalUsd = null` | `usage_events` (API cost, USD, org-wide) | **no, on this page** | it sits 40 px above a rupee estimate and the word "spent" is the word a producer is looking for. With no events it says "nothing spent yet" beside `₹24,500` of invoices on the next screen. Two kinds of money, one page, one vocabulary |
| /budget | provenance line | `The estimate is counted by the parser and priced by this production's own rate card…` | static | — | **partly** | "this production's own rate card" is false under a seeded card; the EXAMPLE RATES panel below contradicts it on the same screen |
| /budget | EXAMPLE RATES | `…priced from the seeded rate card (version 1). Enter this production's own rates in the Costume Workspace…` | `rateCardSource`, `rateCardVersion` | rate_cards | yes | points at a control that does not exist (above) |
| /budget | ESTIMATED | `₹6,72,750.00` | `variance.estimateMinor` (exact) | `budget.total` | yes | not stated: buffer included, 15 costumes, 0 not costed |
| /budget | INVOICED | `₹24,500.00` | `variance.invoicedMinor` | Σ current `wardrobe_spend` rows in the rate card's currency, attached to a live change key | yes | that it excludes orphaned and foreign-currency rows is said only when those exist |
| /budget | DIFFERENCE | `-₹6,48,250.00` | `invoicedMinor − estimateMinor`, computed in the component | arithmetic | **partly** | sign unlabelled. A producer reads a minus as under budget; here it means "₹6.5L not yet invoiced", because 13 of 15 costumes have no invoice. The difference of a total against a partial is not a variance |
| /budget | COSTUMES INVOICED | `2 of 15` | `costumesInvoiced of costumesTotal` | `deriveCostumes` | yes | — |
| /budget | per-row Estimated / Invoiced / Difference | `₹28,750.00 · not invoiced · —` | `perChange[]` | as above | yes | the tier is not on the row, so two rows at ₹69,000 and ₹28,750 give no reason for the gap |
| /budget | basis | `Priced against rate card version 1 (seeded example rates). Recorded actuals are invoices only…` | `rateCardVersion`, `rateCardSource`, `records` | — | yes | the rates themselves (₹60,000 / ₹25,000 / ₹8,000, 15%) appear nowhere on `/budget` |
| /dashboard | Spent to date | `nothing spent yet · ALL SCRIPTS IN THIS ORGANISATION — not this production alone` | `GET /v1/spend` | usage_events, USD | yes | — |
| /summary | SPENT TO DATE | same meter as /costume | `GET /v1/spend` | usage_events, USD | yes (no rupees on that page) | — |

Fonts were not read reliably by the driver (its `evaluate` returned
`undefined`); from the stylesheet, `.budget__figure dd` — the `₹6.7L`
headline, subtotal, buffer, remaining — is `var(--font-serif)`, the row
estimates and "why" lines are mono, and every `/budget` amount is mono. That is
recorded for Phase 2 rather than asserted here.

### 0.3 · The refusals, provoked

| provoked how | /costume | /budget | verdict |
|---|---|---|---|
| **no rate card** — `delete from rate_cards` under the running app, restored after | `CANNOT ESTIMATE … 15 costumes and 0 garments are waiting on rates. [Enter this production's rates]`; no total rendered; the USD meter still renders | `CANNOT COMPARE … What is recorded: ₹24,500.00 invoiced across 2 of 15 costumes.`; no ESTIMATED, no DIFFERENCE | correct on both. Two blemishes: "0 garments are waiting on rates" is a count with no denominator and garments are not a costing input any more; and `/budget` sums the invoices "in the rate card's currency" with `rateCard?.currency ?? 'INR'` — with no card there is no currency to match, and the fallback is a guess that happens to be right for the seed |
| **span no longer exists** — an INR invoice on `c:ALEXEI:p:0000…` | n/a | `1 invoice named a costume that no longer exists … Worth ₹9,999.00, and not included in any figure above.` INVOICED unchanged at ₹24,500.00 | correct; counted, named, excluded |
| **currency mismatch** — a USD invoice on a live change key | n/a | `1 invoice is in a currency this rate card does not use. They are not converted and not included…` | correct; and the USD row is also excluded from `costumesInvoiced` (still `2 of 15`) |
| **no looks** | the seeded state: `Items 0` on every row, total unchanged | n/a | correct — the model never priced anything; the garment column is description only |
| **no costumes** — `text-single-scene.txt` uploaded (0 scenes with cast), driven, deleted via `DELETE /v1/scripts/:id` (200) | `NOTHING COSTED YET · across 0 costumes` | **`ESTIMATED ₹0.00 · INVOICED ₹0.00 · DIFFERENCE ₹0.00 · 0 of 0`** | **`/budget` fails.** Three money figures of zero and a coverage of `0 of 0` for a draft that has no wardrobe to cost; `/costume` refuses the same state in words. The note under it — "Costumes appear once the breakdown has been analysed" — is also wrong: costumes derive from the parse, and this draft has nothing to derive from |

### 0.4 · The four inherited honesty problems, checked against the drive

1. **The AI does not cost the wardrobe.** Held. Every "why" line is
   `<tier> costume 1 × rate`; `garmentCount` is 0 on all 15 rows and the total
   is unchanged by it; the demo seeds no looks and the total is still complete.
2. **The rates are not this production's.** Held, with the two gaps above: the
   `/budget` provenance sentence says "this production's own rate card" over a
   seeded card, and "Enter your own" names a control that is not there.
3. **Two kinds of money on one page.** Still there. `/costume` renders the
   org-wide USD meter (`SpendMeter`, `CostumeWorkspace.tsx:287`) above the
   rupee panel (`:403`); `/budget` correctly renders no USD. Nothing in the type
   system separates paise from dollars: both are `number`.
4. **`deriveCostumes` is the source of every costume count.** Held on both
   pages (`costumesTotal`, `costumesCosted`, `across N costumes`).

### 0.5 · Baseline, before any change

All on `2905895` (the branch point), this worktree, this evening; durations
and the one-minute load beside every count. Everything forced; no cache.

| suite | runner line | duration · load |
|---|---|---|
| `pnpm typecheck --force` | `Tasks: 9 successful, 9 total` · `Cached: 0 cached, 9 total` | 34s · 11.52 |
| `pnpm build --force` | `Tasks: 5 successful, 5 total` · `Cached: 0 cached, 5 total` | 33s · 13.15 |
| `@costume/db` | `Test Files  8 passed (8)` · `Tests  537 passed (537)` | 12s · 12.29 |
| `@costume/api` | `Test Files  56 passed (56)` · `Tests  887 passed (887)` | 90s · 8.73 |
| `@costume/screenplay-parser` | `Test Files  21 passed (21)` · `Tests  236 passed (236)` | 6s · 9.47 |
| `@costume/llm` | `Test Files  8 passed (8)` · `Tests  216 passed (216)` | 1s · 9.47 |
| `@costume/web` (3600/3601) | `8 failed` · `860 passed (1.0h)` | 3743s · 11.36 at the end (one-minute load peaked at 29.20 during the run) |

Machine state at the start: 32 containers, 31 worktrees, load 10.15 (1 min)
beside two other sessions' stacks.

**The eight web reds, attributed before anything was touched** (evidence
copied to `/tmp/money-red-0/` — 16 entries — before any re-run; nothing was
re-run):

| # | spec | error text | reading |
|---|---|---|---|
| 1–3 | `body-deformation.spec.ts:238, :261, :289` | `Error: write CONNECT_TIMEOUT localhost:5490` at `fixtures.ts:145` (`seedOrg`'s first insert) | the Postgres connection itself timed out; host load at that moment 20–29 with two other sessions' suites running. Load, not the surface. techcodie's area: reported, not re-run |
| 4 | `body-deformation.spec.ts:322` | `Test timeout of 90000ms exceeded` · `page.goto: net::ERR_ABORTED` | the same window; timeout-shaped. techcodie's: reported |
| 5 | `body-measurement-deformation.spec.ts:320` | `Timeout 15000ms exceeded while waiting on the predicate` | timeout-shaped, same window. techcodie's: reported |
| 6 | `class-prefixes-are-registered.spec.ts:120` | `globals.css defines a class family the registry does not name` → `["money", "signoff"]` | **mine, and not a baseline finding**: this test reads the SOURCE stylesheet at run time, and my Phase 2–4 edits landed in the working tree while the baseline ran. Fixed by registering both families (§2.4); the runner line below is the proof |
| 7 | `measurement-specs.spec.ts:1348` | `page.waitForResponse: Test timeout of 90000ms exceeded` | timeout-shaped, same window. techcodie's: reported |
| 8 | `reachability.spec.ts:417` | `a route exists that nothing in this file scans signed out` → `["/budget/sign-off"]` | **mine, same cause as 6**: the route directory appeared mid-run. Fixed by listing the route (§4) |

So the baseline for the money surfaces is green; two reds were caused by
the next phases arriving early, and five are a loaded host's timeouts on
somebody else's surface. The three suites that are "must not move" (parser,
llm, corpus) are re-run in the gate (§7) and compared to these lines.


---

## 1 · Trace of the total

Doc only. The trace is `scratchpad/money/trace.mts` run over the captured
`/v1/scripts/:id/budget` payload; it asserts the arithmetic's own
impossibilities BEFORE printing a table (CLAUDE.md: a measurement that can
produce a row the rule cannot is measuring something else), and it printed:

```
rate card v1 INR source=seed principalCount=3 bufferBps=1500 totalBudget=₹40,00,000 tiers: principal ₹60,000 · supporting ₹25,000 · incidental ₹8,000

character → costume-scenes (from the views) → tier:
  ALEXEI      6 scenes  principal
  MARIA       4 scenes  principal
  SERGEI      3 scenes  principal
  VIKTORIA    3 scenes  supporting
  DUBROV      3 scenes  supporting
  YEVGENI     2 scenes  supporting
  OSIPOV      2 scenes  supporting
  PETYA       2 scenes  supporting

Σ subtotal ₹5,85,000 · Σ buffer ₹87,750 (1500 bps effective vs 1500 stated; per-costume floors) · total ₹6,72,750
  principal   6 costumes × (₹60,000 + buffer ₹9,000) = ₹4,14,000
  supporting  9 costumes × (₹25,000 + buffer ₹3,750) = ₹2,58,750
  incidental  0 costumes × (₹8,000 + buffer ₹1,200) = ₹0
  perScene: 11 scenes, Σ ₹6,72,750 + unallocated ₹0 = total ✓ (allocation; rendered nowhere)

what /costume prints (approx, 2 sig figs) vs the figure:
  total            ₹6.7L        exact ₹6,72,750
  subtotal         ₹5.9L        exact ₹5,85,000
  buffer           ₹88,000      exact ₹87,750
  remaining        ₹33L         exact ₹33,27,250
  wardrobe budget  ₹40L         exact ₹40,00,000
  Σ rows exact ₹6,72,750 · Σ rows as printed ₹6,75,000 · printed subtotal ₹5.9L + printed buffer ₹88,000 = ₹6,78,000 vs printed total ₹6.7L
  a row of ₹28,750 prints as ₹29,000

ALL IMPOSSIBILITIES HELD
```

### 1.1 · The chain, link by link

1. **Parser → cast structure.** `standings()` (`apps/api/src/budget/tiers.ts`)
   counts, per speaking character, the scenes they speak in — one vote per
   scene — and ranks most-seen first, ties by first appearance, then by name.
   Nothing from a model. (`SERGEI` and `VIKTORIA` both speak in 3 scenes;
   `SERGEI` ranks 3rd because he appears first — rank 3 is the last principal
   seat, so the tie-break is load-bearing on this script.)
2. **Cast → tier.** `principalCount` (3, entered on the rate card — the script
   has no natural break below the lead) makes ranks 1–3 `principal`; a
   character who speaks in exactly one scene is `incidental` (none here);
   everyone else `supporting`. The tier belongs to the CHARACTER: all six
   `ALEXEI`/`MARIA`/`SERGEI` costumes are principal, including the four worn in
   one scene. Asserted: no character's costumes sit in two tiers.
3. **Tier → line.** One line per costume, `1 × rate[tier]`, from
   `rate_cards` v1. Asserted on all 15: one line, units 1, rate = tier rate,
   subtotal = rate, no garment line.
4. **Buffer.** Per costume, `floor(subtotal × 1500 / 10000)` — ₹9,000 and
   ₹3,750, no rounding loss on these rates; asserted equal to the stated bps
   on every row and in sum (the floor is per costume, so on other rates the
   effective bps can fall below the stated — the trace prints both).
5. **Sums.** `total = Σ subtotal + Σ buffer`; `byTier` sums to the total and
   its costume counts sum to `costumesCosted`; `costumesCosted + notCosted =
   15 derived`; no tier subtotal exceeds the total; `perScene` sums to the
   total exactly with `unallocated = 0`, every entry `kind: 'allocation'`,
   over the 11 distinct scene rows the costumes cover; `remaining =
   totalBudget − total`. All asserted.
6. **Per-scene multiplication.** `perScene` is an allocation in the payload
   and is rendered nowhere on either page (grep: no consumer of `perScene` in
   `apps/web`); the only per-scene figure on screen is the "why" footer, which
   divides and says so.
7. **Rounding, on screen only.** The API is exact to the paisa. `approx()` on
   `/costume` rounds to two significant figures at every site independently —
   total, subtotal, buffer, remaining, each row, each allocation — so the
   printed parts do not sum to the printed whole, and a ₹28,750 costume is
   shown as ₹29,000. `/budget` prints exact figures. This is the one place
   the chain breaks, and it breaks in the renderer.

### 1.2 · What the trace cannot assert from the payload

- That `standings()` ranked the characters the way the trace infers from the
  costume views — the API returns no `cast` field, so the ranking is
  reconstructed from scene counts and checked for consistency, not read. The
  sign-off page (Phase 4) must get it from the API or say it is inferred.
- That `principalCount = 3` is anything but the seed's choice; the brief and
  the seed both say it is a number somebody picked.

---

## 2 · Every money figure carries its provenance

### 2.1 · The mechanism

One component, `apps/web/components/MoneyFigure.tsx`, renders every rupee
and every dollar on `/costume`, `/budget` and the sign-off sheet, and it
cannot render a figure without saying what it is:

| attribute | values | on screen as |
|---|---|---|
| `data-money` | `estimate` · `invoiced` · `difference` · `ceiling` · `api-spend` | the label beside the figure (Estimated, Invoiced, Ceiling − estimate, API SPEND) |
| `data-currency` | the rate card's ISO code · `USD` | the basis line (`… · INR`), the fenced USD region's eyebrow |
| `data-scope` | `script` · `org` | "from the parse × rate card vN" vs "WHOLE ORGANISATION" |
| `data-basis` | `exact` · `approx` | `≈` before a rounded figure, and **the exact figure printed beside it** |
| `data-exact` | the integer minor units | what a test sums |

Because the facts are attributes as well as words, a test audits a whole
page rather than a component: every text node containing `₹` or `$` must
sit inside an element carrying `data-money` and `data-currency`, and no
such element may contain both symbols (`money-provenance.spec.ts`, the
`AUDIT` walker; the sidebar's `₹` nav glyph is excluded by `nav`). A figure
rendered around the component is a figure the audit catches.

### 2.2 · Every render site, grepped

`grep -rn '₹\|\$\|toFixed(4)\|money(\|approx(' apps/web/components apps/web/app --include='*.tsx'`
before the change found these sites; what happened to each:

| site | was | now |
|---|---|---|
| `BudgetPanel` headline total | `approx()` alone, serif | `MoneyFigure basis=approx` → `≈ ₹6.7L` with `₹6,72,750 exactly` beneath, mono |
| `BudgetPanel` subtotal / buffer / remaining / wardrobe budget | each `approx()` on its own — parts not summing to the whole | exact; buffer labelled `(15% per costume)`; "Remaining" → **"Ceiling − estimate"**; "Wardrobe budget" → "(ceiling, entered)" |
| `BudgetPanel` row estimate × N | `approx()` — ₹29,000 for ₹28,750 | exact, with the **tier** under it (`data-tier`) |
| `BudgetPanel` "why" lines, subtotal, buffer, total | exact `money()` | `MoneyFigure`; buffer line says `(15%, floored)` |
| `BudgetPanel` allocation per scene | `approx()` | exact |
| `BudgetPanel` version line | `rate card v1 · INR` | **basis line**: `ESTIMATE · 15 costumes from the parse × rate card v1 (EXAMPLE RATES) + 15% buffer · INR`, with `data-rate-source` / `data-rate-version` / `data-currency` |
| `BudgetPanel` look quote `$0.0000` | template string | `MoneyFigure kind=api-spend` + "of API spend" |
| `BudgetPanel` donut `aria-label` | percentages (not money) | unchanged — checked equal to the legend |
| `BudgetingPage` estimated / invoiced / difference / per row / orphans | `money()` 2 dp | `MoneyFigure fractionDigits=2`; difference carries `data-sign` and the word (§2.3) |
| `BudgetingPage` provenance sentence | "this production's own rate card", always | conditional on `rateCardSource`; names the currency; says dollars are not on the page |
| `SpendMeter` (shared: `/scene`, `/summary`, `/costume`) | `$x.xxxx` template | `MoneyFigure kind=api-spend`; the wrapper carries `data-money/currency/scope`; **no visible change** (Ritik list) |
| `CostumeWorkspace` around the meter | bare | a fenced region: `API SPEND · USD · WHOLE ORGANISATION — … Not wardrobe money` |
| `DashboardPage` spend tile | template | `MoneyFigure kind=api-spend` |
| `CostumeDetail` (estimate, lines) and `SpendLedger` (invoices) | `Intl.NumberFormat` inline | **not touched** — a parallel session's file; listed in §8 |
| `SceneStudio` cost lines | template | **not touched** — Ritik's; listed in §8 |
| the breakdown print pages | no money | not touched, by the brief |

### 2.3 · What the words say now

- `read-only — corrections are not built yet` → `corrected by split, join and
  the rate card — every change is logged`. The old sentence was false.
- `EXAMPLE RATES — … Enter your own to replace them.` now has a control in
  the panel header in every state: **Replace the example rates** / **Enter
  this production's rates** / **Update rates (vN+1)** (`budget-rates`,
  opens `RateCardForm`). `budget-enter-rates` under CANNOT ESTIMATE stays.
- `15 costumes and 0 garments are waiting on rates` → `15 costumes from the
  parse are waiting on rates`. Garments are not a costing input.
- `DIFFERENCE -₹6,48,250.00` → the same figure with **`under estimate — 13
  of 15 costumes have no invoice yet`** beneath it (`data-sign="under"`), on
  the page and on each row.
- `/budget` for a draft with no cast: `ESTIMATED ₹0.00 · INVOICED ₹0.00 ·
  DIFFERENCE ₹0.00 · 0 of 0` → **NOTHING TO COST**, `data-state="no-costumes"`,
  zero `[data-money]` elements, and the wrong sentence ("Costumes appear
  once the breakdown has been analysed") replaced with the true one (a costume
  is a speaking character's span; this draft has none).

### 2.4 · Mono

`.money` is `var(--font-mono)`, `tabular-nums`; the `/costume` headline was
`var(--font-serif)` (`.budget__figure dd`) and now renders through `.money`.
Appended at the end of `globals.css`, tokens grepped first (one definition
each in the first `:root`), prefixes `.money`, `.spend-region`, `.signoff`,
`.budget__row-tier`, `.budget__rates`, `.budgeting__sign` grepped as free;
`pnpm build` after the CSS change is in the gate (§7).

---

## 3 · Two currencies, structurally separated

`apps/web/lib/money.ts`: two branded numbers.

```ts
export type WardrobeMinor = number & { readonly [MONEY_BRAND]: 'wardrobe-minor' };
export type ApiUsd       = number & { readonly [MONEY_BRAND]: 'api-usd' };
```

Constructors brand at the edge (`wardrobeMinor()` throws on a non-integer —
a fractional paisa means somebody divided before branding; `apiUsd()` on a
non-finite). Arithmetic takes one brand (`addWardrobe`, `subtractWardrobe`,
`sumWardrobe`, `addApiUsd`); formatting takes one brand
(`formatWardrobe`, `formatWardrobeApprox`, `formatApiUsd`). There is no
function from one brand to the other, deliberately: the API refuses to
convert an invoice in another currency and this file offers no path either.

**The refusing test** is `apps/web/lib/money.refusals.ts`, compiled by
`pnpm typecheck` (`tsc --noEmit` over every `.ts` in the app): seven
`@ts-expect-error` lines — rupees + dollars, dollars + rupees, a cross-ledger
difference, a dollar list summed as wardrobe, a bare `number` added to
rupees, rupees printed as dollars, dollars printed as rupees. It fails in
both directions: if any of those ever compiles, TypeScript reports an unused
`@ts-expect-error` and the typecheck goes red. Verified by giving `ApiUsd`
the wardrobe brand locally and running `tsc --noEmit`:

```
lib/money.refusals.ts(27,1): error TS2578: Unused '@ts-expect-error' directive.
lib/money.refusals.ts(30,1): error TS2578: Unused '@ts-expect-error' directive.
lib/money.refusals.ts(33,1): error TS2578: Unused '@ts-expect-error' directive.
lib/money.refusals.ts(36,1): error TS2578: Unused '@ts-expect-error' directive.
lib/money.refusals.ts(42,1): error TS2578: Unused '@ts-expect-error' directive.
lib/money.refusals.ts(45,1): error TS2578: Unused '@ts-expect-error' directive.
```

— six of the seven lines, which is right: the seventh (a bare `number`
added to rupees) is refused by the brand being there at all, not by the two
brands differing. Restored; the file compiles clean with the brands apart.

**On the page**, the same separation is observable: `money-provenance.spec.ts`
asserts no `[data-money]` element contains both `₹` and `$`, that the
wardrobe panel's text contains no `$`, that `/budget`'s text contains no `$`,
and that the USD meter on `/costume` sits inside `api-spend-region` with
`data-currency="USD"`.

**What is not separated, and whose it is** (PROPOSAL, `apps/api`):
`routes/spend.ts:355` picks the comparison currency with
`rateCard?.currency ?? 'INR'`. With no rate card the fallback is a guess
that happens to match the seed; a production invoicing in another currency
with no card yet would see its own invoices counted as "wrong currency". The
honest value with no card is "no currency to compare in" — `null`, and the
CANNOT COMPARE branch reporting invoices by currency rather than summing
one. Noted for Ritik in §8, not changed.

---

## 4 · The producer sign-off sheet

`/budget/sign-off?script=<id>` — `apps/web/app/budget/sign-off/page.tsx`,
server-rendered, mounts no `PageShell` (so no sidebar prints), reads
`/v1/scripts/:id/budget`, `/variance`, `/spend`, `/v1/orgs/current` and the
production house at print time and re-derives nothing. Reached from
`/budget` ("Open the sign-off sheet") and from the print button's back link.

What is on it, top to bottom:

1. the production house, the SAMPLE DATA note on a demo org, the title;
2. the **kind line**: `ESTIMATE AGAINST EXAMPLE RATES — not this
   production's, and not a quotation.` / `ESTIMATE — this production's own
   rates, and not a quotation.` / `NO RATE CARD — nothing on this sheet is
   costed.` (`data-rate-source`);
3. the meta: script and scene count; **Printed** date, labelled as the
   moment the figures were read and not a decision date; **rate card**
   version · source · currency; the three **per-costume rates**; **principals
   counted** (and that it was entered, and the one-scene rule); the **buffer**
   rate and that it is floored per costume; the **ceiling** when entered;
4. the figures a producer initials: estimated (exact, with `N of M costumes
   costed · subtotal + buffer`), invoiced to date (with `k of M costumes carry
   an invoice`), invoiced − estimated with the sign in words and "`j` costumes
   have no invoice yet, so this is not a variance", ceiling − estimate;
5. **by tier**: tier · costumes · rate each · buffer each · tier total, and a
   total row — every row carries `data-costumes` and `data-total`, so the
   test sums them against the headline;
6. **by character**: character · tier · costumes · scenes · estimated ·
   invoiced (or `not invoiced`) · difference in words; total row;
7. **not in the figures above**, counted with denominators even at zero:
   invoices recorded · attached to a current costume · naming a costume that
   no longer exists (worth ₹…, excluded) · in another currency (not
   converted); costumes not costed `k of M` with reasons; a line saying the
   model's garment descriptions are descriptions only;
8. pencil lines — Producer / Date / Costume supervisor / Date — no name
   printed that nobody signed;
9. the footer: parser cast structure × the named rate card, no model, an
   estimate and not a quotation, no dollars on this sheet.

Signed out → `NoSessionPrint` (no password field, in the reachability
sweep's print list); API down → `ApiUnreachable`; no script → a refusal; no
rate card → the sheet with **CANNOT ESTIMATE**, no `[data-money]`, and the
invoice counts still printed. The breakdown print pages were not touched.

---

## 5 · The surface

The brief asked for one commit per piece. Honestly: every piece below
landed inside the Phase 2 commit (`5b025bc`) and the Phase 4 commit
(`245e191`), because each is a few lines in a file those commits rewrote,
and each is named in its commit message. Splitting them afterwards would
have meant rewriting history the gate had already been run on.

| piece | what |
|---|---|
| three states, every money surface | `/costume`: loaded / `budget-unavailable` / CANNOT ESTIMATE / NOTHING COSTED YET; `/budget`: ok / `cannot_compare` / **`no-costumes`** / `NoBreakdown` gaps; sign-off: ok / cannot-estimate / no-script / unreachable / no-session |
| keyboard | the rates button, the sign-off link and the print/back buttons are real buttons and links; the driver's tab walk reaches `budget-expand` after the nav and panel controls; no figure is a focus trap |
| tokens | every token in the appended CSS grepped in the first `:root` (`§2.4`); build after the CSS change in the gate |
| mood colour as mono text, never a filled chip | `.budget__estimate-tag` (was white on grey) and `.budget__seeded` (was on a warn background) are overridden at the end of `globals.css` to outlined / transparent mono text; the sign-off kind line is coloured mono text |
| declined ≠ not analysed, money edition | `not invoiced` ≠ `₹0.00`; `NOTHING TO COST` ≠ `₹0.00`; `CANNOT ESTIMATE` ≠ `₹0`; `nothing spent yet` (API) is fenced from the wardrobe and says USD |

---

## 6 · Driving it again

The same driver, extended with the new surfaces (the sign-off sheet, the
rates control, the no-cast and no-rate-card refusals on every page), against
the same demo seed. Two after-runs, both recorded:

```
first:  exit 0 [693s load={ 10.06 15.07 14.00 }]  15 ok / 2 failed · 15 screenshots · 106 figures · console errors: 0
second: exit 0 [308s load={ 7.44 10.34 13.12 }]   17 ok / 0 failed · 16 screenshots · 117 figures · console errors: 0
```

The first run's two FAILs were the host, not the page: `/dashboard`
`page.goto` at 60 s and the fixture upload's `scene-count` at 90 s, both
while the e2e suite was running on the same machine (its `next dev` was
recompiling under it). The upload that step left behind was removed through
`DELETE /v1/scripts/:id` → 200 and the database checked back to the seed
(1 rate card · 3 invoices · 1 script) before the second run, which is the
one `/tmp/money-after/` holds (16 PNGs, `figures.tsv`, `results.json`,
`drive.log`).

### 6.1 · Before / after, figure by figure

| figure | before | after |
|---|---|---|
| /costume headline | `₹6.7L` | `≈₹6.7L` + `₹6,72,750 exactly` |
| /costume subtotal · buffer · remaining · ceiling | `₹5.9L · ₹88,000 · ₹33L · ₹40L` — did not add up | `₹5,85,000 · ₹87,750 · ₹33,27,250 · ₹40,00,000`; buffer labelled `(15% per costume)`; "Remaining" is now "Ceiling − estimate" |
| /costume version line | `rate card v1 · INR` | `ESTIMATE · 15 costumes from the parse × rate card v1 (EXAMPLE RATES) + 15% buffer · INR` |
| /costume rows (supporting) | `₹29,000` | `₹28,750 supporting` |
| /costume rows (principal) | `₹69,000` | `₹69,000 principal` |
| /costume "why" buffer line | `buffer ₹9,000` | `buffer (15%, floored) ₹9,000` |
| /costume allocation (MARIA, 4 scenes) | `₹17,000` | `₹17,250` |
| /costume read-only claim | `read-only — corrections are not built yet` | `corrected by split, join and the rate card — every change is logged` |
| /costume rates control, ok state | none (`buttons matching /rates/: 0`) | `Replace the example rates` → `rate-card-form` opened |
| /costume CANNOT ESTIMATE | `15 costumes and 0 garments are waiting on rates` | `15 costumes from the parse are waiting on rates` |
| /costume USD meter | bare, 40 px above the rupees | inside `API SPEND · USD · WHOLE ORGANISATION — … Not wardrobe money` |
| /budget provenance | `priced by this production's own rate card` (false under the seed) | `priced by example rates — not this production's … Every amount is in INR; API spend in dollars is not on this page` |
| /budget ESTIMATED | `₹6,72,750.00` | `₹6,72,750.00 15 costumes · rate card v1 · EXAMPLE RATES` |
| /budget DIFFERENCE | `-₹6,48,250.00` | `-₹6,48,250.00 under estimate — 13 of 15 costumes have no invoice yet` |
| /budget rows with an invoice | `-₹51,700.00` | `-₹51,700.00 under estimate` |
| /budget, no cast | `ESTIMATED ₹0.00 · INVOICED ₹0.00 · DIFFERENCE ₹0.00 · 0 of 0` | `NOTHING TO COST.` — `[data-money]` count 0 |
| /budget → sheet | none | `Open the sign-off sheet` |
| /budget/sign-off | did not exist | 3 tier rows summing to `₹6,72,750` · 8 character rows summing to `₹6,72,750` · `2 of 15 costumes carry an invoice` · `Invoices recorded on this draft: 3 · attached 3 · orphaned 0 · other currency 0` · `Costumes not costed: 0 of 15` · nav elements 0 · toolbar hidden under print · `$` on sheet 0 |
| /budget/sign-off, no rate card | — | `NO RATE CARD — nothing on this sheet is costed.` · `CANNOT ESTIMATE.` · counts still printed |
| refusals (no rates / orphan / USD invoice) | correct | unchanged, and the orphan and wrong-currency lines now print their amounts through `MoneyFigure` |

Fonts: the driver's `evaluate` still returns `undefined` for computed styles
(a Playwright-string quirk the body driver shares); the stylesheet rule
`.money { font-family: var(--font-mono) }` and the `/budget` amounts
(`.budgeting__amount`, mono before and after) are what holds it, and
`money-provenance.spec.ts` asserts `data-basis`/`data-exact` rather than a
font.

### 6.2 · Tests for everything new

`money-provenance.spec.ts` (4 tests) and `money-sign-off.spec.ts` (4 tests),
written to the disciplines the brief lists; what each holds is in §2.1,
§3 and §4. Three runs on 3600/3601 after the full baseline had freed the
ports, every red captured before the next run:

| run | command | runner line | duration · load | reds, attributed |
|---|---|---|---|---|
| 1 | the two money specs + `class-prefixes`, `reachability`, `wardrobe-spend`, `workspaces`, `failure-visibility`, `summary-figures`, `no-page-scrolls-sideways`, `tokens-mirror` | `10 failed` · `58 passed (21.6m)` | 1297s · 21.61 | 3 × mine: the audit walker read Next's inline `<script>` payload (`self.__next_f.push(…$…)`) as a currency symbol — fixed by skipping `script/style/noscript/template` text; 7 × `scene-count never appeared … data-phase parsing` with no error panel, every one 1.2–1.6 min, while the after-drive was parsing on the dev API at load 21 — load, re-run below. Captured `/tmp/money-red-1` |
| 2 | the two money specs + `summary-figures`, `wardrobe-spend`, `workspaces` | `3 failed` · `23 passed (9.8m)` | 587s · 13.79 | all three in `money-provenance`: `net::ERR_NETWORK_IO_SUSPENDED`, `write CONNECT_TIMEOUT localhost:5490`, `scene-count never appeared`. `pmset -g log`: `03:08:14 Entering Sleep state due to 'Clamshell Sleep'`, wake `03:08:26`, inside the run. The sign-off spec, `summary-figures`, `wardrobe-spend` and `workspaces` passed. Captured `/tmp/money-red-2` |
| 3 | `money-provenance.spec.ts` alone | `4 passed (1.3m)` | 83s · 12.61 | — |

So every suite the change touches has been green in this turn, two of them
only after a loaded or sleeping host let them run; the gate (§7) runs the
whole web suite once more on the committed tree.
