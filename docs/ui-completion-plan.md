# The UI as one thing — audit and plan

**Branch** `web/ui-completion`, off `integration/all` at `222fe13`.
**Measured** 2026-10-03, in the worktree `/Users/anshbaheti/costume-ai-ui`, on
`node v22.23.3` (`.nvmrc` says 22).

This document is Phase 0 of the consolidation task: the baseline, the audit, and
the plan the later phases execute against. **No code changed in the commit that
introduced it.**

---

## 0 · What this task is

Twenty-three routes were built by a dozen sessions over three weeks, each
appending to one stylesheet. The task is to make them one thing. It is a
**consolidation**, so the risk is not "will it look good" but "will the passing
web suite still pass" — and every phase runs the suite before and after.

### Services and ports used

Twenty sibling worktrees are live and most of the obvious ports are held, so
this run took its own:

| service | container | host port |
|---|---|---|
| Postgres | `costume-postgres-ui` | **57432** |
| Redis | `costume-redis-ui` | **57379** |
| MinIO | `costume-minio-ui` | **17900** / 17901 |
| e2e web | — | **3140** (`E2E_WEB_PORT`) |
| e2e api | — | **3141** (`E2E_API_PORT`) |

`3100`/`3101` were free but are the suite's defaults, so a sibling starting a run
mid-way would have collided; 3140/3141 isolates this run instead. No container
this session did not create was touched. `costume_web_e2e` was dropped before the
first run — on a fresh Postgres it did not exist, so no foreign migration ledger
was inherited.

---

## 0a · The baseline

Everything below is this turn's output, not a carried-forward figure.

`pnpm typecheck --force`:

```
 Tasks:    9 successful, 9 total
Cached:    0 cached, 9 total
  Time:    17.148s
```

`Cached: 0 cached` is the point — a replayed log would not be a verification.

`pnpm build`:

```
 Tasks:    5 successful, 5 total
Cached:    4 cached, 5 total
  Time:    21.269s
```

`pnpm --filter @costume/web test`:

```
  824 passed (23.8m)
EXIT=0
```

`pnpm test:no-skips` — the enumeration guard, which is the one that would catch
a spec file that throws at import and therefore runs nothing:

```
  packages/screenplay-parser: 21 files, 236 tests, 0 skipped
  packages/llm: 4 files, 178 tests, 0 skipped
  packages/db: 8 files, 517 tests, 0 skipped
  apps/api: 54 files, 865 tests, 0 skipped
  apps/web: 77 spec files, 824 tests collected, 0 skipped

  every test file produced a result, and nothing skipped
```

**GATE 0 is met.** 824 passed, 77 spec files, 0 skipped — identical to the
known-good figures in the brief. There is no deviation to resolve, so everything
downstream starts from a verified green and any later red is this task's own.

---

## 0b · The twenty-three routes

Counted from disk, not from a list:

```
find apps/web/app -name 'page.tsx' | wc -l   ->  23
```

`State` is measured in the **component**, not `page.tsx`, because the pages are
server components that delegate. `L/E/F` = loading / empty / failed, by
`data-testid`.

| route | owns the content | L | E | F | prefix | chrome | in model-claims | in sideways | in unreadable |
|---|---|:-:|:-:|:-:|---|:-:|:-:|:-:|:-:|
| `/` | — (6-line redirect to `/scene`) | — | — | — | — | none | – | – | – |
| `/scene` | `SceneStudio` (1658) | 1 | 1 | 7 | `scene` | shell | yes | yes | yes |
| `/summary` | `SummaryPage` (535) + `NoBreakdown` | 0 | 0† | 0† | `summary` | shell | yes | yes | yes |
| `/costume` | `CostumeWorkspace` (437) | 0 | 0 | 2 | `workspace` | shell | yes | yes | yes |
| `/history` | `HistoryPage` (265) + `NoBreakdown` | 0 | 1 | 1 | `history` | shell | yes | yes | yes |
| `/cast` | `CastPage` (189) | 0 | 2 | 0 | `cast` | shell | yes | yes | yes |
| `/characters` | inline (server) | – | – | – | `roster` | shell | yes | **no** | yes |
| `/characters/[id]` | `CostumeEditor` (718) | 0 | 0 | 1 | `editor` | shell | **no** | **no** | **no** |
| `/measurements` | inline (server) | – | – | – | `sizes` | shell | yes | **no** | yes |
| `/measurements/specs` | `MeasurementSpecList` (315) | 0 | 1 | 0 | `editor` | shell | **no** | **no** | **no** |
| `/measurements/specs/[id]` | `MeasurementSpecEditor` (3224) | 0 | 0 | 0 | `editor` | shell | **no** | **no** | **no** |
| `/projects` | `ProductionSwitcher` (199) | 0 | 0 | 1 | `psw`/`phx` | shell | yes | **no** | yes |
| `/dashboard` | `DashboardPage` (523) + `NoBreakdown` | 0 | 1 | 0† | `dash` | shell | yes | yes | **no** |
| `/budget` | `BudgetingPage` (299) + `NoBreakdown` | 0 | 0† | 0† | `budgeting` | shell | yes | yes | **no** |
| `/vendors` | `VendorDirectory` (377) | 1 | 1 | 2 | `vendir` | shell | yes | yes | **no** |
| `/moodboards` | `MoodboardsWorkspace` (418) | 0 | 1 | 2 | `moodboards` | shell | yes | yes | **no** |
| `/houses` | `ProductionHouses` (362) | 1 | 1 | 2 | `phx` | shell | yes | yes | **no** |
| `/settings` | `SettingsPanel` (265) | 1 | 2 | 2 | `cfg` | shell | yes | yes | **no** |
| `/embroidery` | `EmbroideryStudio` (1347) | 0 | 0 | 2 | `emb` | shell | **no** | **no** | **no** |
| `/breakdown/print` | inline (461) | – | – | – | `bd`/`print` | **print** | yes | – | – |
| `/breakdown/print/character` | inline (367) | – | – | – | `bd`/`print` | **print** | yes | – | – |
| `/measurements/specs/[id]/print` | inline (599) | – | – | – | `spec`/`print` | **print** | **no** | – | – |
| `…/costumes/[costumeId]/sheet` | inline (615) | – | – | – | `sheet`/`print` | **print** | **no** | – | – |

† Handled, but at a level the testid scan does not see — see §2.

**Chrome is already uniform, and that is the headline correction.** All 18
non-print routes mount the identical wrapper. Measured:

```
18  <div className="shell"
18  <main className="main"
18  <header className="page-head">
```

Zero variance. And the CSS behind it is a single rule each:

```
95:.shell { display: flex; min-height: 100vh; }
96:.main  { flex: 1; min-width: 0; padding: var(--space-2xl) var(--space-3xl); }
191:.page-head { margin-bottom: var(--space-2xl); }
```

one responsive override (`554`, `595`), and no per-page override anywhere.

### Narrowest tested width, per route

There is no per-route width. Two specs own the subject — `narrow-window.spec.ts`
(390px, and `BREAKPOINT + 1`) and `responsive-surfaces.spec.ts` (sweeps
`[1440, 1280, 1024, 900, 768]`) — and `no-page-scrolls-sideways.spec.ts` tests 11
routes at **one** width, 900. The other 13 specs that call `setViewportSize` do
it incidentally.

---

## 0c · The prefix registry

```
grep -oE '^\s*\.[a-z][a-z0-9]*' apps/web/app/globals.css | tr -d ' .' | sort -u | wc -l
  ->  96
```

**Ninety-six**, not "30+". The brief's list is the largest thirty by a different
measure; I could not reproduce its exact figures from either the CSS or the TSX,
so every number here is rule-start counts in `globals.css` with the command above.

The top of the distribution, with the component that owns it:

| prefix | rules | owner | distinct surface? |
|---|--:|---|---|
| `bodysim` | 167 | `BodySimulationPanel` | yes |
| `emb` | 128 | `EmbroideryStudio` + 2 | yes — **out of scope this task** |
| `bodypt` | 102 | `BodyPointCanvas` + 2 | yes |
| `actorws` | 79 | `ActorReferenceWorkspace` + 4 | yes |
| `budget` | 72 | `BudgetPanel`, `app/budget` + 2 | **pair** with `budgeting` |
| `print` | 62 | the four print surfaces | yes |
| `scene` | 57 | `ScenePanel`, `app/scene` | yes |
| `bodyphoto` | 57 | `ActorBodySimulator` | yes |
| `spec` | 53 | spec print + 2 | yes |
| `book` | 45 | `ScriptBook` | yes |
| `panel` | 40 | **23 files** | **generic — the real finding** |
| `bd` | 40 | the two breakdown prints | yes |
| `bodyref` | 34 | `ReferencePersonCanvas` + 1 | overlaps `bodypt` |
| `dash` | 33 | `DashboardPage` | yes |
| `summary` | 32 | **9 files** | generic-ish |
| `nav` | 32 | `Sidebar` | yes |
| `record` | 31 | `CostumeRecord` | yes |
| `canvas` | 31 | 3 canvases | shared, legitimately |
| `phx` | 26 | `ProductionHouses` + 3 | yes |
| `budgeting` | 25 | `BudgetingPage` | **pair** with `budget` |

and a long tail: **57 of the 96 prefixes own fewer than 10 rules each**.

Two findings the brief predicted, and one it did not:

- **`budget` (72) / `budgeting` (25) is a real pair.** Two sessions named one
  subject twice. `budget` is shared by `BudgetPanel`, `app/budget/page.tsx` and
  `CostumeRecord`; `budgeting` belongs only to `BudgetingPage`. Merge direction:
  `budgeting` → `budget`, because `budget` is the route name and the older,
  wider-used half.
- **`panel` (40 rules, 23 files) is the generic doing several jobs** — it is the
  shared card shell (`panel--empty`, `panel--error`, `panel--session`,
  `panel__eyebrow`, `panel__headline`, `panel__detail`). That is not a naming
  accident, it is the state vocabulary of §2, and it should be **kept and
  documented** rather than split.
- **The long tail is the actual debt.** 57 prefixes under 10 rules is what a
  registry is for; no single merge fixes it, and a guard that stops the 97th
  arriving unregistered is worth more than renaming any of the 96.

---

## 0d · The breakpoint decision

```
grep -E '@media' apps/web/app/globals.css | grep -oE '[0-9]+px' | sort -n | uniq -c
   1 600px   1 700px   1 720px   1 860px   3 900px
   2 1100px  2 1180px  1 1250px  1 1280px  1 1700px
```

**Ten distinct widths** across 16 width-based queries (plus 2 `print` and 3
`prefers-reduced-motion`, which are not breakpoints). The brief says twelve; its
own enumeration lists ten, and ten is what is on disk.

Almost every one of the sixteen does a single job: collapse a multi-column grid
to one column, at whatever width *that* session's grid got cramped.

### The four

| chosen | device class | what it does | absorbs |
|---|---|---|---|
| **700px** | large phone landscape / small tablet | everything to one column | 600, 720 |
| **900px** | tablet portrait (iPad 820) | content grids collapse; **the rail becomes a top bar** | 860, 900×3 |
| **1280px** | small laptop (MacBook 13") | two-pane editors step down; the hover place-list becomes a static block | 1100×2, 1180 (`.editor__panes`), 1250 |
| **1700px** | large desktop | the garment grid takes a fourth column | — (kept) |

**Revised during 3c, from 1180 to 1280.** The plan first chose 1180, which
would have meant mapping `1250` and `1280` DOWNWARD. A breakpoint moved down
degrades *later*, so the band between the old and new value keeps a
multi-column grid in a narrower space than the session that wrote it accepted —
and for `.places` at 1181–1250 that band is a hover popover that was made
static precisely because it overflows. Every reassignment now goes UP, which
can only give content more room.

### The one width that is not a breakpoint

`.grid__cells` steps from three columns to two at **1180**, and that number
turned out to be arithmetic rather than a choice. It is pinned from both sides:

- **below** — three columns under ~1180 put the cell under the 240px floor
  `composed-grid.spec.ts` asserts. The stylesheet records the measurement three
  lines above the query: *"At 1100 the 3-column cell is ~234px"*.
- **above** — a column-count boundary inside 1280–1440 makes widening the
  window *shrink* the cell, because adding a column always shrinks every cell
  at the point it is added. Mapping it to 1280 with the rest produced exactly
  that, and the suite caught it:
  `widening 1280 -> 1440 shrank the cell from 412px to 324px`.

So it cannot be consolidated in either direction, and the honest conclusion is
that it was never a breakpoint — it is a computed constant that happens to be
spelled as a media query. The brief's framing of the twelve as "ad-hoc" is
wrong about this one. It is allow-listed **by name** in
`breakpoints-are-the-chosen-four.spec.ts`, with the arithmetic, so a *second*
stray width still fails.

Measured after the restore, from the test's own output:

```
[grid] cell size: 1280->271px (3 col), 1366->299px (3 col), 1440->324px (3 col)
```

fixed column count, monotonically increasing, every band clear of the floor.

### The one reassignment that changes behaviour, and why it is right

`860` is not an arbitrary number. `narrow-window.spec.ts` records its
justification — "where the rail costs more than a third of the window" — and
that computes: the rail is `--nav-width: 272px`, a third of the window is
**816px**, and `272/860 = 31.6%`. So the constant was derived, not guessed, and
CLAUDE.md's rule is to compute the quantity before changing it.

It still holds at 900: `272/900 = 30.2%`, still about a third.

**And moving it to 900 removes a genuine defect rather than tidying one away.**
Between 861px and 900px today, the shell has *not* collapsed, so a full 272px
rail sits beside a content column of 589–628px — and that band is exactly what
the three separate `900px` content queries were written to work around. One
breakpoint at 900 collapses the rail and the content grids together and the
awkward 40px band stops existing.

`narrow-window.spec.ts` is parameterised on `const BREAKPOINT = 860`, so it
follows the change in one edit rather than needing its assertions rewritten.

**And the direction is the safe one.** At exactly 900px today the rail has not
collapsed, so the content column is 628px; after the change the rail is a strip
and the content gets all 900px. More room, not less — so a reassignment that
could only reduce sideways overflow, which is the hard rule
`no-page-scrolls-sideways.spec.ts` asserts at precisely that width.

The 860 block carries a long justification whose heading reads *"BELOW 860px THE
SHELL STACKS"* and which measures the failure at 390px. **The prose is rewritten
in the same commit as the value.** A comment stating 860 above a query saying 900
is two spellings of one fact, disagreeing — which is the thing this repo bans
everywhere else.

**Retired:** 600, 720, 860, 1100, 1250 (five values, all mapped above).
**Kept:** 700, 900, 1280, 1700 — plus 1180, which is not a breakpoint.

---

## 0e · Ranked by user-visible consequence

Ranked by what a costume supervisor would notice, not by effort.

### A supervisor notices

1. **`/embroidery` is in none of the three route-scanning specs** —
   not `no-model-claims`, not `reachability`'s width sweep, not
   `no-page-scrolls-sideways`. A 1,347-line route with no honesty scan over it
   is the one place a model claim could appear unchallenged. **Fixing the
   coverage is in scope even though redesigning the feature is not.**
2. **`no-page-scrolls-sideways` covers 11 of 23 routes at one width.** The hard
   rule is that no page body ever scrolls sideways; it is currently asserted for
   under half the product, and never below 900px. `/characters`,
   `/measurements`, `/projects`, `/embroidery`, `/characters/[id]` and the four
   print surfaces are unasserted.
3. **`GarmentGrid`'s image alt makes a different claim from its button.** The
   `<img alt={g.unit}>` is the button's accessible name, while its `title` reads
   `Open {g.label} — prompt, record and provenance`. `unit` and `label` are not
   the same fact. This is the merge-checkbox defect again, on a different
   surface.
4. ~~**Four states are rendered but not assertable.**~~ **CORRECTED IN PHASE 2
   — one, not four.** This finding was measured with a regex over testid
   *names* containing `empty|none|nothing|failed|error`, which is a proxy for
   "is this state assertable" and came apart on every component that names its
   testids after its own subject. `BudgetingPage` carries
   `budgeting-cannot-compare`, `budgeting-no-costumes`, `budgeting-uninvoiced`,
   `budgeting-orphans` and `budgeting-wrong-currency`;
   `MeasurementSpecEditor` carries `no-poms`, `untagged-note` and
   `spec-status`; `CostumeDetail` carries `detail-scenes-failed` and renders
   its empty beside a testid'd count. The single real gap was
   `MeasurementSpecList`'s create-failure div, which had none. Fixed in
   Phase 2 as `spec-create-error`.

   A second proxy failure in the same audit, recorded for the same reason: the
   routes handling a failed read were found by grepping for `lib/proxy`'s
   `unreadable()` helper, and `/embroidery` and `/measurements/specs` both
   test `!result.ok` directly. They were briefly written up as defects and are
   in fact correct, each carrying an explicit comment ("A 500 IS NOT AN EMPTY
   CAST").

### Not findings, having been checked

Each of these is in the brief and does not survive measurement. They are recorded
because "checked and sound" is a result, and because otherwise each gets
re-raised by the next reader.

- **`aria-disabled` appearing once is correct, not a gap.** A native
  `<button disabled>` is already announced as unavailable; `aria-disabled` is
  needed only where there is no native attribute to carry it. Measured: **143**
  native disabled controls (102 `<button>`, 21 `<input>`, 17 `<select>`, 3
  `<option>`), **zero** `disabled` on a non-form element, and **one** clickable
  non-button in the whole application — `SceneCard.tsx:270`, a
  `stopPropagation` wrapper that is not itself a control. The single
  `aria-disabled` is on the Sidebar's hrefless SOON items, which is exactly the
  case that requires it. Adding 142 more would be redundant markup that no
  screen reader benefits from.
- **Keyboard and focus are substantially handled.** 29 `:focus-visible` rules,
  including a recorded argument at `globals.css:2241` for suppressing plain
  `:focus` and styling only `:focus-visible`. Keyboard handlers exist on all
  five canvas surfaces: `BodyPointCanvas`, `ActorReferenceWorkspace`,
  `BodySimulationPanel`, `EmbroideryCanvas`, `ReferencePersonCanvas`.
- **The palette row-key defect is already fixed.** `PalettePanel.tsx:567` keys
  on `c.rid`, a minted row id. Six `${i}-${content}` keys remain elsewhere
  (`ScenePanel:158`, `:305`, `ScriptBook:157`, `SceneQuickLook:119`,
  `GarmentImages:727`, `PalettePanel:683`) and every one is over **read-only
  script content**, never a field anybody types into — so none is the recorded
  bug. Left alone deliberately: changing them is behaviour-neutral churn with
  real regression risk in the book's pagination.
- **All ten `<img>` tags carry `alt`.** `EmbroideryStudio:790`'s `alt=""` with
  `aria-hidden="true"` is **correct** — the button already renders a visible
  `{g.label}`, so exposing the image would announce it twice.

### Only a developer notices

5. **96 class prefixes, no registry, no guard.** 57 own fewer than ten rules.
   Nothing stops the 97th.
6. **18 copies of identical shell boilerplate.** ~10 lines each. One place to
   change beats eighteen — but see §1: this is maintainability, not a
   consistency fix, because the eighteen already agree exactly.
7. **No parity test between `lib/tokens.ts` and the `:root` block.** CLAUDE.md
   names them one shared surface and mirrored by hand. `COLOR`, `SIZE`, `SPACE`
   and `RADIUS` are essentially unconsumed by components (6 files import the
   file, for `MOOD`, `COPY` and `LAYOUT`), so the two can drift with nothing
   noticing. **This is the highest-value guard available in this task.**
8. **`budget`/`budgeting` duplicate prefix.**
9. **Ten breakpoints where four would do.**
10. **`app/page.tsx` comment reads "Only one screen is built."** Twenty-three
    are. A stale comment, in the file whose whole job is the redirect.

---

## The premises in the brief, checked

The brief asked for its figures to be verified rather than re-derived. Most
verified; four did not, and two were understated.

| brief | measured | verdict |
|---|---|---|
| `globals.css` 6,823 lines | 6,823 | **exact** |
| 375 comment blocks | 417 `/*` | differs by measure |
| 30+ class prefixes | **96** | **understated** |
| 12 breakpoints | **10** | overstated (its own list has 10) |
| `layout.tsx` does not render Sidebar; 23 pages mount their own | confirmed; **18** mount it, 4 print and `/` correctly do not | **refined** |
| "no two pages agree on page padding / heading rhythm / content column" | all 18 use the identical `shell`/`main`/`page-head`, one CSS rule each, zero overrides | **false** |
| 11 hardcoded hex across 6 files | **8**, one of which is inside a comment arguing against hex | overstated — see §3d |
| empty states ABSENT in Dashboard/Summary/History/MeasurementsForm/CostumeDetail | `NoBreakdown` already supplies three distinguished states to 4 routes; `SummaryPage` has `Unknown`/`CANNOT ESTIMATE`; Dashboard and History each have an empty testid | **largely false** — see §2 |
| 13 `<img>`, 10 `alt=`, up to three with no accessible name | **15 matches, 10 real `<img>` tags, 10 with `alt`** — none missing | **false** |
| `aria-disabled` once | once, `Sidebar.tsx:52` | count **exact**, inference **wrong** — see §0e |
| 16 specs `setViewportSize` at 390/400×4/640/900×2/1000/1280×2/1400/1440/1700 | identical | **exact** |
| dark mode absent and that is correct | confirmed | **exact** |
| 21 sibling worktrees | 20 | minor |
| `integration/all` 127 ahead of `origin/main` | 127 | **exact** |

---

## The plan

### Phase 1 — one page shell

Extract `<PageShell active title crumb>` owning the `shell` div, `Sidebar`,
`DevBanner`, `page-head` and the `main` column. Move the 18 routes onto it.

**Honest framing, which the Phase 1 commit message must carry:** this is *not*
fixing inconsistent padding, because there is none. The eighteen pages already
render byte-identical chrome against one CSS rule. What it buys is one place to
change instead of eighteen, and one place for the responsive collapse to live.
That is worth doing and it is a smaller claim than the brief makes.

**Explicitly not owned by the shell:** the four print routes (they must never
acquire a sidebar), `/`'s redirect, the crumb's *content* (page-specific and
carrying real state — `NOT SIGNED IN`, `COULD NOT BE READ`, a draft count — so
it stays a prop), and `Sidebar`'s `?script=` carrying.

`apps/web/README.md`'s standing instruction not to extract a shared component
library rests on "one page is built" and asks for the second and third use case.
There are 18 of this one. The condition is satisfied, not overridden, and the
commit message says so.

### Phase 2 — the state vocabulary

**Reduced from the brief, deliberately.** The brief asks for one empty-state
component to be built. It already exists: `components/NoBreakdown.tsx`
distinguishes `no-scripts` / `draft-not-analysed` / `failed`, its failure copy
reads *"This is a failed request, not a statement about your scripts"*, it
renders a denominator rather than a bare zero, and it is mounted by `/summary`,
`/history`, `/dashboard` and `/budget`. `tests/unreadable-is-not-empty.spec.ts`
already asserts empty-is-not-failed across 8 routes **by actually making the
database unreachable**, with a non-vacuity guard.

Building a second one would duplicate it. So Phase 2 is:

- add the missing `data-testid`s so the states that exist become assertable
  (`BudgetingPage`, `MeasurementSpecList`, `MeasurementSpecEditor`,
  `CostumeDetail`);
- extend `unreadable-is-not-empty.spec.ts` to the routes it does not cover,
  honouring its own rule that the list is enumerated so a new page of that shape
  fails until somebody decides what it renders;
- change no copy and no behaviour.

Refusals stay refusals: `/cast`'s "here to be READ", `CANNOT ESTIMATE` on
`/costume` and `/budget`, `CANNOT COMPARE` in `BudgetingPage`,
`vasg-unanchored`. A stub that looks capable is what quietly becomes the real
thing.

### What Phase 2 actually did, and the defect it found in the guard

The scan went from 8 routes to 16 — every route that reads a list. Every one of
the eight added **already rendered the right thing**, which is the reason to add
them rather than a reason not to: the behaviour was correct and nothing asserted
it, which is the state `/summary` was in immediately before it broke.

Adding `/embroidery` turned the guard red **on its own disclaimer**:

```
Expected pattern: not /no cast yet/i
Received: "… Nothing is shown rather than an empty list, because a production
           with no cast yet looks the same as one that failed to load."
```

That sentence is the careful denial — it exists to say an empty cast and a
failed load are different things. Rewording it to quiet the scan would delete a
disclaimer to satisfy a test that exists to protect disclaimers, which is the
scar already written on `no-model-claims.spec.ts`.

The guard was selecting on a **proxy**: "does the page contain an empty-claim",
for the premise "does the page assert, anywhere other than in its own refusal,
that the user has nothing". Those coincided for eight routes by luck of wording.
The scan now subtracts the marker element, and the subtraction was **proved in
both directions** rather than asserted — a planted phrase outside the refusal
fires, a planted phrase existing only inside it stays quiet. The `/summary`
crumb defect is still caught, because the crumb is in `page-head`, inside
`main` and outside the panel.

**Found and NOT fixed, because fixing it is a behaviour change:**
`MoodboardsWorkspace.refresh()` does `if (!response.ok) return;` — a failed
refresh is swallowed, so a board created after the API goes down silently never
appears. It is NOT the empty-versus-failed defect (the page's server-side first
load is correct and renders `ApiUnreachable`); it leaves the list **stale**
rather than falsely empty. Deciding what it should render instead is a design
decision, so it is recorded here rather than taken.

### Phase 3 — the stylesheet, one sub-step per commit

- **3a** registry comment block + an **enumeration-based** guard (never
  count-based), plus the `tokens.ts`↔`:root` parity guard from finding 8.
- **3b** `budgeting` → `budget`.
- **3c** ten breakpoints → the four in §0d.
- **3d** the 8 hex literals: justify in place. One is in a comment; five are
  `var(--token, #fallback)` or `token('--x', '#fallback')`, which is the correct
  defensive form for a canvas that needs a resolved colour; two are canvas and
  SVG-filter fills. **None is an undisciplined colour**, so the work is comments,
  not replacement.
- `pnpm build` after every sub-step. `globals.css` is not typechecked and a
  splice error once rode through nine green typecheck runs.

### Phases 4–6

Phase 4 walks the routes in §0e order. Phase 5 applies the four breakpoints and
extends `no-page-scrolls-sideways` to all 23 routes at all four widths — the
largest single coverage gain available here, and the one the hard rule demands.

**Phase 6 is reduced**, for the reasons in §0e: the `aria-disabled` sweep the
brief asks for would add 142 redundant attributes to controls that already
announce correctly. What is left is real but small — the `GarmentGrid` alt
mismatch, a re-check that the mood colours still clear 4.5:1 after any change,
and `/embroidery` joining the scans. If the keyboard sweep over the canvas
surfaces turns up a control that cannot be reached, that is a behaviour change
and gets recorded rather than made.

### Refused up front

- **No new dependency.** Nothing here needs one.
- **No redesign of embroidery.** It is audited, shelled, made responsive and
  made accessible like everything else; the 3,234-line feature is its own task.
- **No `design/` edits.** It is a reference.
- **No behaviour or copy change** anywhere. If a route needs one to be
  finishable, it is recorded and left.

---

# What actually happened

Written at the end of the run. Every figure below came from a command in the
session that produced it; where a number is carried forward, it says so.

## The before/after table

| measured | before | after | command behind it |
|---|---|---|---|
| `globals.css` lines | 6,823 | **6,987** | `wc -l` |
| routes on disk | 23 | **24** (Content Types) | `find … -name page.tsx \| wc -l` |
| class families | 96, unregistered | **97, registered and guarded** | rule-start extraction + `class-prefixes-are-registered.spec.ts` |
| width breakpoints | 10 distinct, 16 queries | **4 chosen** (700/900/1280/1700) **+ 1 computed constant** (1180) | `@media` extraction + `breakpoints-are-the-chosen-four.spec.ts` |
| page shell | 18 pages mount their own | **1** `PageShell` | `grep -c '<PageShell'` |
| hex literals in TSX | 8, three of them wrong | **2**, both justified and guarded | `no-hardcoded-colour.spec.ts` |
| `tokens.ts` ↔ `:root` | nothing compared them | **guarded**, 4 vocabulary-only exemptions named | `tokens-mirror-the-stylesheet.spec.ts` |
| empty-is-not-failed | 8 routes | **17 routes** | `unreadable-is-not-empty.spec.ts` |
| sideways-scroll rule | 11 routes, **1 width** | **19 routes, 4 widths** | `no-page-scrolls-sideways.spec.ts` |
| model-claim scan | 16 routes | **17 routes** | `no-model-claims.spec.ts` |
| mood colour contrast | claimed to clear 4.5:1 | **2 of 7 do not** — measured | `mood-contrast.spec.ts` |
| web suite | 824 passed, 77 spec files | **836 passed, 82 spec files**, 0 skipped | the runner's own line |

## Defects found

Nine, of which six were fixed and three are left with the reason.

| # | what | where | state |
|---|---|---|---|
| 1 | a class family nothing styles — a div announcing itself as a controls row, laying its button out in default block flow | `CostumeDetail.tsx:431` | **fixed** |
| 2 | `var(--mood-melancholic, …)` read a custom property that does not exist; the hex was always the value | `BudgetPanel.tsx:119` | **fixed** |
| 3 | three `token()` fallbacks drifted from their tokens — including `#ffffff` where `--surface` is warm paper | `ActorBodySimulator.tsx:349-351` | **fixed** |
| 4 | the empty-claim scan matched its own disclaimer, pressuring the next person to delete a true sentence | `unreadable-is-not-empty.spec.ts` | **fixed** |
| 5 | a create-failure panel with no test id, so nothing could assert it | `MeasurementSpecList.tsx:141` | **fixed** |
| 6 | `pnpm dev` waited 90s on a container from 2026-08-26 and blamed the database | `scripts/dev.mts:280` | **fixed** |
| 7 | `pnpm dev` set three of the five login variables, so the API refused to boot | `scripts/dev.mts` | **fixed** |
| 8 | a failed refresh is swallowed, so a board created after the API goes down never appears | `MoodboardsWorkspace.tsx:72-78` | **left** — what it should render instead is a design decision |
| 9 | a place badge renders its number bare while the tooltip beside it renders the same numbering as `#n`, and the numbering is fabricated from an index when the API omits it | `BudgetPanel.tsx:239,252` | **left** — a partially applied marker, and the fix is a claim change |
| 10 | an image's `alt` was the button's accessible name and made a different claim from its visible label — they coincide for an ordinary garment and diverge on a collective, the case the grid exists for | `GarmentGrid.tsx:343` | **fixed** |
| 11 | the only table in the product with no scrolling ancestor; at 700px it took the whole document sideways | `app/projects/page.tsx:105` | **fixed** |
| 12 | `.table-scroll` had no print override, so a wide table would have been **clipped on paper** rather than scrolled — found because fixing 11's shape for the screen would have introduced it on the print routes | `globals.css`, print block | **fixed** |

Numbers 11 and 12 are the argument for Phase 5 in one line. The sweep went from
11 routes at one width to 19 at four, and it found an unguarded table on
`/projects` immediately, a second on `/content` — a page written an hour
earlier — and then a latent print defect in the fix itself.

## Phase 4, which turned out to be verification

The brief asks for a per-route walk checking four things. Two of them are
satisfied **app-wide by construction**, and measuring that was faster and more
conclusive than walking 24 routes:

```
inline fontFamily in any .tsx                 0
inline style= with off-scale px spacing       0
```

Nothing is styled inline, so "the type families are correct" and "spacing is on
the 4px scale" are properties of `globals.css` and `tokens.ts` rather than of
any route — and both are now guarded (`tokens-mirror-the-stylesheet`,
`class-prefixes-are-registered`).

The third, "the prefix is registered", became a test in 3a rather than a walk.

The fourth, **no invented number**, is the one with content. Provenance lines
are present on all four derived surfaces — `budgeting-provenance`,
`story-days-provenance`, `dashboard-provenance`, `summary-provenance` — and six
specs assert provenance already. The `#` position marker is applied at all six
sites that render a scene position, including the `aria-label` whose mismatch
CLAUDE.md records as a past defect; that one is fixed.

One finding, recorded above as defect 9: `BudgetPanel` renders a place badge
bare while the tooltip beside it marks the same numbering `#n`, and fabricates
that numbering from an index when the API omits `places`. Left, because the fix
changes what the page claims.

**So Phase 4 produced one defect and no edits**, and that is the honest result
rather than a thin one: the per-route checks were already true, and three of the
four are now enforced by tests instead of by a reader's attention.

## Behaviour changes refused

- **`budget` / `budgeting` not merged.** Four selectors collide and no pair is
  equivalent; `.budgeting__table`'s `min-width: max-content` is the mechanism
  behind the no-sideways-scroll rule and `.budget__table` has none.
- **`analyse` / `analyze` not merged.** The same word twice, both inside
  `SceneStudio.tsx` — Ritik's surface, so the rename is his call.
- **The mood palette not repainted.** `tense` at 3.80:1 and `laughter` at
  4.13:1 miss the 4.5:1 AA bar for 12.5px text. `MOOD` is in `lib/tokens.ts`,
  which CLAUDE.md names a shared surface where changing a token's meaning "is
  not a solo decision". Measured, guarded, and left to decide.
- **`RADIUS.pill` not deleted.** 999px in the token module of a sharp-cornered
  product. Reported; `tokens.ts` is shared.
- **Embroidery not redesigned.** In scope for the audit, the shell, the scans
  and the states; the 3,234-line feature is its own task.

## For Ritik

| what | why it is his |
|---|---|
| `analyse` / `analyze` in `SceneStudio.tsx` | Scene Studio |
| `RADIUS.pill`, and the two mood colours below AA | `lib/tokens.ts` is a shared surface |
| `scripts/dev.mts` — two fixes | shared tooling, not his named area, but he runs it |

Nothing under `packages/**` or `apps/api/**` was touched.

## A join that is not made, and is cheap to make

Found while answering a question about reference images rather than by the
audit, and recorded because it is the smallest real feature left on this
surface.

**Two things that both work do not meet.** `MoodboardsWorkspace` holds
reference images a person uploaded, on a board bound to a character.
`PalettePanel`, mounted on the Costume Workspace, takes an image, decodes it
IN THE BROWSER, extracts its dominant colours by median-cut — deterministic,
no model call, no cost, and its comment is explicit that the image "is decoded
in the browser and never sent anywhere" — and maps each colour to the nearest
term in the costume vocabulary.

But `PalettePanel` has its own file input. So the same picture is uploaded
twice, once to the board and once to the palette, and the board's copy feeds
nothing.

"Use this board image for the palette" connects two existing surfaces, needs no
new dependency and no external service, and makes a demonstrable path:
reference image to costume colours to the costume record. It is also the
foundation any image-source feature would build on — a Pinterest import, were
one ever built, would land in Moodboards and then travel this same join rather
than needing a path of its own.

**And the hard half is worth naming beside it.** Colour can be taken from a
photograph today. SHAPE cannot: fitting a garment onto the measurement croquis
needs a garment ASSET with geometry — the six the embroidery studio draws — not
a photograph. Turning a picture into one of those is either a manual "which of
these six is it" step, which is small, or segmentation, which is a different
project.

## What embroidery needs next

`EmbroideryStudio.tsx` 1,347 lines · `lib/embroidery.ts` 1,077 ·
`EmbroideryCanvas.tsx` 521 · `EmbroideryPlacement.tsx` 289 — 3,234 total. Three
specs. No API module of its own (it rides on `routes/costumes.ts`) and no
migration of its own (it rides on 0072).

What this pass left undone there:

1. **It is on the shell and in the scans, and nothing more.** `/embroidery`
   joined `no-page-scrolls-sideways` at four widths and the outage scan; it is
   still absent from `no-model-claims`, which wants a decision about what the
   studio may claim about thread reduction.
2. **`emb` owns 128 rules across three components** — the second-largest family
   in the stylesheet, and the only large one with no single owning component.
3. **Its only two state markers are write errors** (`emb-upload-error`,
   `emb-restore-error`). There is no read-failure state inside the studio; the
   route's refusal comes from the page above it.
4. **`#e8e2d6`**, the fabric fill, is the one hex literal left in the feature.
   Justified, not a token, and correct as it stands.

---

# The gate

Phase 7, run in CI's order on this tree. Every line below is the runner's own
output from that run.

```
install          pnpm install --frozen-lockfile        EXIT=0
typecheck        pnpm typecheck --force                EXIT=0   Tasks: 9 successful, Cached: 0
build            pnpm build                            EXIT=0
test             pnpm test                             EXIT=0   Tasks: 9 successful
no-skips         pnpm test:no-skips                    EXIT=0
no-empty-tasks   pnpm test:no-empty-tasks              EXIT=0
corpus           pnpm corpus                           EXIT=0
corpus:lint      pnpm corpus:lint                      EXIT=0
corpus:mutate    pnpm corpus:mutate                    EXIT=0
```

`Cached: 0 cached` on the forced typecheck is the point: a replayed log is not
a verification.

## Against the figures this task was told to compare with

| package | expected | measured | |
|---|---|---|---|
| `screenplay-parser` | 236 | **236** | unchanged, and it had to be — `packages/` was never touched |
| `llm` | 178 | **178** | unchanged |
| `db` | 517 | **517** | unchanged |
| `api` | 865 | **865** | unchanged |
| `web` | 824 / 77 files / 0 skipped | **836 / 82 files / 0 skipped** | +12 tests, +5 spec files, all added here |

```
  packages/screenplay-parser: 21 files, 236 tests, 0 skipped
  packages/llm: 4 files, 178 tests, 0 skipped
  packages/db: 8 files, 517 tests, 0 skipped
  apps/api: 54 files, 865 tests, 0 skipped
  apps/web: 82 spec files, 836 tests collected, 0 skipped

  every test file produced a result, and nothing skipped
  every one of 5 turbo tasks has an implementer

  boundary   P 1.000  R 1.000  F1 1.000   (tp 352  fp 0  fn 0)
  character  P 1.000  R 1.000  F1 1.000   (tp 521  fp 0  fn 0)
CORPUS GREEN — boundaries, characters, hard assertions and per-scene fields
CORPUS LINT CLEAN
GUARDED: 19 of 23, 4 allowlisted gap(s), 0 unexpected
```

`19 of 23, 4 allowlisted, 0 unexpected` is **unchanged**. An unchanged
allowlisted gap is not a finding; a new one would have been.

## The slim job

A detached throwaway worktree, installed without optional dependencies, so the
parser is exercised with no native canvas available:

```
pnpm install --frozen-lockfile --no-optional   EXIT=0
ok: canvas absent
pnpm corpus                                     EXIT=0
  boundary   F1 1.000      character  F1 1.000
CORPUS GREEN
```

The worktree was removed afterwards.

## What was NOT run, and is not claimed

**GitHub CI.** It has been payment-blocked since 2026-09-17 and this task was
told explicitly not to gate on it. Nothing here is a substitute for it: the
remote pipeline differs in a cold install, absent services, absent gitignored
fixtures and a slower machine. Local green is local green.

**Nothing is pushed.** The branch `web/ui-completion` sits on top of
`integration/all`, which is itself unpushed.
