# The Embroidery Studio — what the engine does, and what it must not claim

**Branch** `web/embroidery`, off `web/prototype-scope` at `8e1cb5f`.
**Measured** 2026-10-05 in `/Users/anshbaheti/costume-ai-emb`, `node v22.23.3`.

The surface has never had a design doc. `lib/embroidery.ts` carries an
excellent header and the behaviour is specified across 2,145 lines of spec, but
nothing in `docs/` describes the pipeline, the physical meaning of its tuning
constants, or the one number on screen that a workshop would misread.

Adjacent docs: `docs/palette.md` (dominant-colour extraction, which this reuses)
and `docs/composed-grid.md`. Cross-referenced rather than restated.

## Services and ports

Twenty-two sibling worktrees are live, so this run took its own stack:
`costume-postgres-emb` **60432**, `costume-redis-emb` **60379**,
`costume-minio-emb` **20900**/20901, e2e web **3170**, e2e api **3171**. No
container this session did not create was touched. `costume_web_e2e` was
dropped before the first run.

---

## 0a · The baseline

```
pnpm typecheck --force    Tasks: 9 successful, 9 total   Cached: 0 cached, 9 total
pnpm build --force        Tasks: 5 successful, 5 total   Cached: 0 cached, 5 total
```

`Cached: 0` on both: a replayed turbo log is not a verification, and nothing
typechecks `globals.css` — only a build compiles it. The web suite's line is in
the gate section below.

---

## 0b · The engine, stage by stage

Seven stages, each a separate exported function, none touching the DOM — which
is what makes every claim here checkable without a browser.

| stage | what it owns | what it assumes | what it cannot do |
|---|---|---|---|
| **resample** | `WORKING_SIZE` 512 — the longest edge the artwork is reduced to | that a stitch should be several pixels, not one | hold detail finer than ~2px; that is what `simplify` exists to drop deliberately |
| **dominant colours** | `dominantColours` — the artwork's small set of solid colours | that embroidery cannot buy a gradient, so the picture must collapse to spools | preserve a photographic gradient; it is not trying to |
| **thread assignment** | `nearestThreadKey`, `THREADS`, `threadByKey` | a FIXED vocabulary of threads, not a supplier catalogue | name a real product code — see the refusal below |
| **region map** | `buildRegions` — which pixels belong to which thread | that regions are contiguous enough to fill | separate two touching shapes of the same colour |
| **shape field** | `shapeField` — local width and the direction each piece is longest in | that a fill follows the shape, which is what a digitiser does by hand | know what the artwork *means*; it measures, it does not read |
| **stitch plan** | `buildPlan` → `StitchPlan` — every span, its thread, its angle | `PITCH`, `SPAN`, `GAUGE`, `SATIN_HALF_WIDTH` | **know where on the garment it will sit** — see 0c |
| **render** | `EmbroideryCanvas` | that a round, lit span reads as thread | produce a machine file |

The header states the governing refusal already, and it is right:

> It is a PICTURE OF EMBROIDERY, not embroidery. A machine file — DST, PES,
> EXP — is a stitch-by-stitch program with jump commands, trims, colour stops
> and a needle order, validated against a hoop. This produces none of that and
> must never be labelled as though it did.

**Verified: there is no machine-format writer in this codebase.** Searching for
DST, PES, EXP, JEF, VP3, PEC, Tajima and Barudan across the engine, the
components and `apps/api/src` returns only prose — the comments that say the
thing is not produced, and `exp` as a JWT expiry field in `auth.ts`.

---

## 0c · The physical constants, computed

`PITCH` is in working pixels. `SPAN` and `GAUGE` are **multiples of the row
spacing**, not absolutes — which is deliberate, and recorded: an absolute
thread width left cloth showing between rows on a curve, "a fringe of separate
spikes".

The engine states its own scale assumption at `SATIN_HALF_WIDTH`:

> At `WORKING_SIZE` = 512 across a chest motif of roughly 100mm, one millimetre
> is about 5 working pixels.

So **5.12 px/mm**, and at `medium`/`standard` settings:

| constant | value | implies | real-world | verdict |
|---|---|---|---|---|
| `PITCH` medium | 5 px | **0.98 mm** row spacing (~10 rows/cm) | fill rows run ~0.4 mm (~25/cm) | **~2.4× more open than real** |
| `SPAN` medium | 3.4 × pitch = 17 px | **3.3 mm** stitch length | fills commonly 2–4 mm | **plausible** |
| `GAUGE` standard | 1.1 × pitch = 5.5 px | **1.07 mm** laid thread width | 40wt thread lays ~0.4 mm | **~2.7× thicker than real** |
| `SATIN_HALF_WIDTH` | 26 px | **5.1 mm** half-width → **10.2 mm** column | satin splits above ~10–12 mm | **correct, and the engine computed it** |
| `WORKING_SIZE` | 512 px | 100 mm motif at 5.12 px/mm | — | consistent with the above |

**The brief's hypothesis that `SATIN_HALF_WIDTH` might be "three times too
wide" does not hold.** 26 px is 10.2 mm, which is exactly the width at which a
real satin column has to be split, and the comment beside it shows the working.
Nothing here is changed; this phase computes and records.

**`PITCH` and `GAUGE` being ~2.4× coarse is a deliberate trade, not a bug.**
`WORKING_SIZE`'s own comment says it is "big enough that a stitch is a stitch
rather than a pixel". At true density, rows would be 2 px apart and the preview
would be mush. Legibility over fidelity is the right call for a preview — and
it has one consequence that is **not** currently labelled.

### The consequence: the stitch count is not a machine stitch count

The Studio renders, in bold beside the thread count and style:

```
3 threads · 3D Puff stitch · Medium density · 3,135 stitches
```

That figure is honest about the plan — its comment is right that "every figure
comes off the plan that was actually drawn". But a **workshop quotes on stitch
count**, and this number is wrong as a machine figure for two independent
reasons, both in one direction.

**1 · It counts preview stitches.** Rows are ~2.4× more open than real fill, so
the count is low by roughly that factor.

**2 · It does not change when the design is scaled.** `buildPlan(region,
palette, settings)` takes no placement, and `EmbroiderySettings` has no scale.
Placement is applied at render. So the same artwork moved from `sleeve`
(`scale: 0.11`) to `back` (`scale: 0.44`) — a 4× linear, **16× area** change —
reports the **same** stitch count. A real one scales with area.

This is the embroidery form of `design/README.md` departure 2. The AI does not
cost the wardrobe because its itemisation measured half an outfit and a
systematic error does not average out. A stitch count that is low by a constant
factor and invariant under scale is the same failure in a different unit: a
tailor who quotes against it under-quotes, always, in one direction.

The export control already says *"Preview PNG — not a DST/PES machine file."*
The **count carries no such qualifier**, and it is the figure most likely to be
read off the screen and repeated down a phone.

---

## 0d · The prototype's customizer, cross-read

`sec-report-page` was left to this task by the previous one. Measured inside
it: `pin` 190, `drag` 61, `embroider` 54, `annot` 33, `canvas` 33, `tool` 28,
`stitch` 17, plus draggable, undo, redo, mousedown, mousemove.

| capability | built? | data behind it |
|---|---|---|
| multiple pinned placements on one garment | **yes, as of `fix/costume-config-concurrency`** | `placements` is an array of identified placements; 0076 converted the single `placement`. Was blocked on the concurrency hole, which is now closed |
| drag to position | **no** — presets plus sliders | none needed; it is a number already in `Placement` |
| undo / redo | **no** | none needed if in-session |
| tool modes (colour / fabric / size / modify / note) | **no** | colour and size map to existing controls; "modify" and "note" map to nothing |
| annotations pinned to the image | **no** | **no `annotations` table**, verified absent |

---

## 0e · What the tests already guarantee

`embroidery-studio.spec.ts` is 1,658 lines against a 1,347-line component.
That ratio is the specification: the behaviour lives in the spec.

**`embroidery-vocabularies-agree.spec.ts` is the one to understand before
touching anything.** Six closed sets — style, density, stitch length,
thickness, garment, placement preset — are written down twice: in the web
client, where they become controls, and in `apps/api/src/routes/costumes.ts`,
where they decide what may be stored. The API cannot import from the web app,
so the promise in both files' comments was the entire mechanism.

The drift is silent, and that is what makes the guard matter:

> `oneOf` does not REFUSE an unknown value. It returns the fallback.

So a seventh garment added to the studio and not to the API is not a 400 — it
is a design that silently saves as `tshirt`. **Any capability in Phase 3 that
widens one of those six sets must widen both sides, or this guard fails — and
if it somehow does not, the design saves as something the designer did not
choose.**

---

## 0f · Classification

Ranked by what a costume designer or a workshop would notice.

| # | work | verdict | what backs it |
|---|---|---|---|
| 1 | **Say what the stitch count is** | **BUILD** | nothing new; the engine already knows. See Phase 2 |
| 2 | **Multiple placements on one garment** | **BUILT** | `placements`, each with a minted id, capped at 12. Built only after the lost update was fixed, which is what it was waiting on |
| 3 | **What a workshop can be handed** — thread list, colour sequence, placement in mm | **BUILD SCOPED** | `THREADS`, `threadKeys` and `Placement` all exist; the mm figure needs the scale assumption stated |
| 4 | **Drag to position, beside the presets** | **BUILD** | `Placement.x/y` are already numbers; nothing new is stored |
| 5 | **Undo / redo, in session** | **BUILT** | over the placements, in memory, cleared when the document changes. A history that survives a reload is still a different feature with a storage cost |
| 6 | **Tool modes** | **DO NOT BUILD** | "colour" and "size" duplicate controls that exist; "modify" and "note" map to no operation |
| 7 | **Annotations** | **DO NOT BUILD** | no `annotations` table, verified absent. They would have to live in the design blob, which makes a drawing surface out of a settings record |
| 8 | **A machine-format writer (DST/PES)** | **DO NOT BUILD** | a real digitising step, a new dependency, and the one thing this surface is careful to say it does not do |

---

## Phase 1 · Where a design lives

**Decision: it stays in `costumes.config` jsonb. No migration, no 0076.**

The repo has reasoned both ways in writing, and the distinguishing test is
already stated at `routes/costumes.ts:49` — alongside the counter-precedent, by
name:

> The contrast is `specification_poms`, which is five tables precisely because
> its values ARE individually addressable. Nothing here is: no query will ever
> ask "which costumes use gold thread" without also wanting the whole design.

**Tested rather than taken on trust.** `threadKeys` *is* stored in the blob
(`routes/costumes.ts:118`), so "which costumes use gold thread" is answerable
today by a jsonb containment query, with a GIN index if it ever needs one. The
question the brief offers as the argument for columns turns out to be served by
the existing shape. The measurement case is genuinely different: a POM value is
read, graded and compared one at a time, and five tables earned their place.

### The lost update was real. It is now FIXED on `fix/costume-config-concurrency`

**This section recorded an open defect and is superseded.** The original text is
in the history; what follows is what was actually done, on a branch that is a
PROPOSAL because the fix is in `apps/api`, which is Ritik's.

The defect, as this document first described it: the Studio's read-back makes it
safe against *itself* and not against `CostumeEditor`, which builds its payload
the same way.

1. a designer opens the costume editor; its copy of `config` is read
2. somebody saves an embroidery design on the same costume
3. the designer saves a fabric change
4. **the embroidery design is gone**, and nothing says so

**It was demonstrated before it was fixed.** A test interleaving two writers over
one costume passed while asserting the erasure: both writes returned 200 and the
design was gone from the row. CLAUDE.md is explicit that a guard nobody has
watched fail is untested, and that applies to the defect as much as the guard.

**Optimistic concurrency, not a merging PATCH** — and the deciding evidence was
in the code rather than in the argument. `costumeConfigForWrite` in
`apps/web/lib/api.ts` re-sends the `embroidery` key along with everything else,
and the Studio reads the costume back before writing. So BOTH clients already
transmit the whole config from their own load-time snapshots, and a merge cannot
repair a stale copy of every key — it would have looked like a fix and not been
one. A merge would also have broken the existing test asserting that `config`
replaces, which exists because clearing a colour has to be expressible.

`updated_at` rides out as `version`. Required when `config` is sent rather than
optional: a token honoured by writers that send it and ignored by writers that
do not leaves exactly the hole it was added to close. Absent is 400, stale is
409, and the 409 carries `currentVersion` and the list of keys that changed.

**No migration was needed for the fix.** `costumes.updated_at` already existed
with `DEFAULT now() NOT NULL`, confirmed by grepping forward from its migration
for any `DROP`/`ALTER COLUMN` and finding none.

**One limit, recorded rather than smoothed over:** the UPDATE sets `updated_at`
with `now()`, which is transaction start time at microsecond resolution. Two
writes whose transactions begin in the same microsecond would mint the same
token. Separate transactions make that vanishingly unlikely and nothing makes it
impossible.

### And the capability this was blocking is built

**Capability 2 — multiple placements — was scoped out of the embroidery task
precisely because it would widen a stored shape with a known concurrency hole.**
The hole is closed, so it is built: `config.embroidery.placements` is a
non-empty array, each entry carrying a minted id, and migration 0076 converted
the rows that held a single `placement`.

The id is minted and never derived from a position, which is the whole reason
the field exists — a placement is added, removed and reordered while somebody
works, and CLAUDE.md records what addressing one by position costs in four
separate shapes. `normalizeEmbroidery` still accepts the legacy `placement` on
INPUT, because cleaning the data and fixing the write path are two jobs: 0038
cleaned the vocabulary rows while the seed carried on re-creating them, and
every development database looked right.

---

## Phase 2 · What the stitch plan claims

**It is a preview, and the screen now says so in both places it is read.**

The export control already carried *"Preview PNG — not a DST/PES machine
file."* That is the right sentence in the wrong place for the **count**, which
is read off the summary and repeated down a phone. The count now says
`preview stitches` where it is rendered, and the caption adds what that means:
the fill is drawn more openly than it would be sewn, it does not change when
the design is scaled, do not quote from it.

### What a workshop can honestly be handed

Classified rather than assumed. The engine already computes all of these.

| candidate | honest? | why |
|---|---|---|
| **The thread list, by name** | **yes** | `THREADS` is a fixed vocabulary with real names, and every row already renders the spool name beside its swatch |
| **The colour sequence and each thread's share** | **yes** | `workedShare(i)` is computed from the plan actually drawn |
| **The placement, as a named preset** | **yes** | "Left chest" is a thing a tailor can be told over the phone, which a coordinate is not |
| **A stitch count** | **no, not as a machine figure** | see above — low by ~2.4× and invariant under scale |
| **A run time** | **no** | it would be derived from the stitch count and inherits both errors |
| **The placement in millimetres** | **not yet** | the engine assumes a ~100mm motif, but `Placement.scale` is a fraction of a garment whose real width nobody has entered. A figure in mm would be arithmetic over an assumed garment size |
| **A thread product code** | **no** | `THREADS` is a fixed vocabulary, not a supplier catalogue. A key that looks like a product code and is not one is the invented-number failure in a new costume |

The last two are the useful refusals. A placement in millimetres looks like the
most workshop-ready figure on this list and is the one that would be wrong
first, because the garment's real width is not a thing this product knows.

---

## Phase 4 · The canvas

**It scales, and when zoomed the frame scrolls.** `fit` is computed from a
ResizeObserver on the stage, so the drawing never exceeds its container; the
zoomed case is `overflow: auto` with `align-items: safe center`. The `safe` is
load-bearing and was already there — with plain `center` an overflowing child
clips on both sides and cannot be scrolled back to, which is the defect this
surface's twin had when a zoom transform put the body simulator's controls out
of reach.

**One real gap, fixed:** the `<canvas>` had no role and no accessible name, so
the element holding the entire design was a blank to a screen reader. It now
carries `role="img"` and a name that follows the view.

**Already right, checked rather than assumed:** thread colour is never the only
distinction (every swatch is `aria-hidden` with the spool name beside it, and
the picker buttons name the thread and its share); `/embroidery` is already in
the four-width sweep; the layout collapses 3 → 2 → 1 column at 1280 and 900;
and the single hardcoded hex is allow-listed by name with its reason.

---

## Capabilities, and what became of each

| capability | verdict | reason |
|---|---|---|
| Say what the stitch count is | **BUILT** | the engine already knew; nothing new was computed |
| Name the canvas | **BUILT** | one element, the whole design, no accessible name |
| Multiple placements on one garment | **BUILT LATER** | scoped out here because it widens the stored blob over a storage path with a known concurrency hole. Both were then done in order on `fix/costume-config-concurrency`: the hole first, the capability second |
| Drag to position | **NOT BUILT** | `Placement.x/y` are already editable by sliders, which are also the keyboard-accessible path. Drag is a second input to the same numbers, not a capability |
| Undo / redo, in session | **NOT BUILT** | real but minor beside the above |
| Tool modes | **DO NOT BUILD** | "colour" and "size" duplicate existing controls; "modify" and "note" map to no operation |
| Annotations | **DO NOT BUILD** | no `annotations` table, verified absent. They would make a drawing surface out of a settings record |
| A machine-format writer | **DO NOT BUILD** | a real digitising step and a new dependency, and the one thing this surface is careful to say it does not do |

---

## For Ritik

| what | why it is his |
|---|---|
| **The lost update on `costumes.config`** | **FIXED on `fix/costume-config-concurrency`, as a PROPOSAL** — optimistic concurrency on a `version` token, 400 when absent, 409 when stale. The merge option was rejected on evidence: both clients already transmit the whole config from load-time snapshots, so a merge cannot repair a stale copy of every key |
| **`placements` as the stored shape**, and migration **0076** | `packages/db` and `apps/api`. The single `placement` becomes a non-empty array of identified placements. The migration was run against planted rows rather than reasoned about: a legacy placement converts, an already-converted row is not double-wrapped, and a costume with `embroidery: null` is untouched |
| **The 11 normaliser tests** | `apps/api/test/embroidery-placements.test.ts`. They exist because the placements change passed all 869 api tests on its first run without one of them touching it — which is not reassurance, it is absent coverage |
| **A placement-aware plan**, if a real stitch count is ever wanted | `buildPlan` would need the placement scale and a garment's real width. That is a change to what the engine is for, not a bug in it |

**That sentence is corrected rather than deleted, because it was true when it
was written.** The embroidery task touched nothing under `packages/**` and only
READ `apps/api/**`. The concurrency branch changes both deliberately, which is
why every commit that touches them opens with `PROPOSAL` and why none of them is
proposed for merge today.

### Two questions carried forward, still unanswered

Both predate this branch and neither is mine to settle:

| question | why it is still open |
|---|---|
| Should the legacy `scene_id` columns from 0070 and 0075 be dropped? | Nothing reads either. 0075 kept `costumes.scene_id` deliberately, matching 0070, on the grounds that dropping a column is a bigger and less reversible step than the bug required. The argument has not changed; it is just still waiting |
| Should a wire field called `sceneId` keep that name now it carries a `p:` key? | `scene_key as scene_id` keeps every client working, which is why it was done that way. But the name now says "a row id" about a value that is deliberately not one, and a new reader has no way to know. Renaming it is a breaking change to a shape clients already use |

---

## Adjacent docs

`docs/palette.md` describes the dominant-colour extraction this engine reuses;
`docs/composed-grid.md` describes the garment grid. Neither is wrong about
embroidery — both predate it and neither mentions it — so there is nothing to
correct, only this document to point at.

---

# The gate

Phase 5, in CI's order. Every line is the runner's own output from that run.

```
install          pnpm install --frozen-lockfile    EXIT=0
typecheck        pnpm typecheck --force            EXIT=0   Cached: 0 cached, 9 total
build            pnpm build --force                EXIT=0   Cached: 0 cached, 5 total
test             pnpm test                         EXIT=0
no-skips         pnpm test:no-skips                EXIT=0
no-empty-tasks   pnpm test:no-empty-tasks          EXIT=0
corpus           pnpm corpus                       EXIT=0
corpus:lint      pnpm corpus:lint                  EXIT=0
corpus:mutate    pnpm corpus:mutate                EXIT=0
```

## Against the Phase 0 baseline

| package | baseline | after | |
|---|---|---|---|
| `screenplay-parser` | 236 | **236** | unchanged, and it had to be — `packages/` was never touched |
| `llm` | 178 | **178** | unchanged |
| `db` | 517 | **517** | unchanged |
| `api` | 865 | **865** | unchanged |
| `web` | 845 / 84 files | **848 / 84 files** | +3 tests, all added here |

```
  packages/screenplay-parser: 21 files, 236 tests, 0 skipped
  packages/llm: 4 files, 178 tests, 0 skipped
  packages/db: 8 files, 517 tests, 0 skipped
  apps/api: 54 files, 865 tests, 0 skipped
  apps/web: 84 spec files, 848 tests collected, 0 skipped

  every test file produced a result, and nothing skipped
  every one of 5 turbo tasks has an implementer

  boundary   P 1.000  R 1.000  F1 1.000   (tp 352  fp 0  fn 0)
  character  P 1.000  R 1.000  F1 1.000   (tp 521  fp 0  fn 0)
CORPUS GREEN · CORPUS LINT CLEAN
GUARDED: 19 of 23, 4 allowlisted gap(s), 0 unexpected
```

`19 of 23, 4 allowlisted, 0 unexpected` is unchanged. The three new tests are
in `embroidery-studio.spec.ts`, so the spec-file count did not move.

## The slim job

```
pnpm install --frozen-lockfile --no-optional   EXIT=0
ok: canvas absent
pnpm corpus                                     EXIT=0
  boundary F1 1.000      character F1 1.000     CORPUS GREEN
```

Detached throwaway worktree, removed afterwards.

## What was NOT run, and is not claimed

**GitHub CI.** Payment-blocked, and this task was told not to gate on it.
Nothing local substitutes for a cold install on a slower machine with absent
services.

**Nothing is pushed.** `web/embroidery` sits on `web/prototype-scope`, which
sits on `web/ui-completion`, which sits on `integration/all` — none pushed.

## One incident in the doing, recorded because the lesson generalises

**`EmbroideryStudio.tsx` was corrupted to 859,990 lines by a scripted edit, and
recovered byte-exactly.** `src[src.index(A):src.index(B)]` with B occurring
BEFORE A yields `''` rather than erroring, and `str.replace('', text)` inserts
`text` between every character — 85,813 copies through an 85,812-character file,
which is what made the reconstruction exact. Nothing was deleted, so stripping
the injected string restored the original.

**The lesson: no index-slicing for edits.** Match on literal strings and assert
the match count, which is what every other edit in this branch does.

## Defects found and not fixed

| defect | where | why it is left |
|---|---|---|
| **Lost update on `costumes.config`** | **FIXED, awaiting Ritik's review** | still `apps/api`, so it is a PROPOSAL on a branch rather than a merge. Demonstrated before it was fixed: the interleaving test passed while asserting the erasure |
| **The stitch count is not placement-aware** | `buildPlan` takes no placement | Making it so changes what the engine is for. It is now LABELLED rather than silently wrong, which is the honest interim state |
