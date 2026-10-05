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
| multiple pinned placements on one garment | **no** — `Placement` is singular | the design blob could hold an array; that is Phase 1's question |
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
| 2 | **Multiple placements on one garment** | **BUILD SCOPED** | the design blob can hold an array, and the API normalises it. But it widens a stored shape — Phase 1 |
| 3 | **What a workshop can be handed** — thread list, colour sequence, placement in mm | **BUILD SCOPED** | `THREADS`, `threadKeys` and `Placement` all exist; the mm figure needs the scale assumption stated |
| 4 | **Drag to position, beside the presets** | **BUILD** | `Placement.x/y` are already numbers; nothing new is stored |
| 5 | **Undo / redo, in session** | **BUILD SCOPED** | in-memory only. A history that survives a reload is a different feature with a storage cost |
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

### But the lost update is real, and it is not mine to fix

`EmbroideryStudio.tsx:554` records it:

> The config is READ BACK before it is written, because `PATCH /costumes/:id`
> replaces `config` wholesale rather than merging.

That read-back makes the Studio safe against *itself*. It does not make two
surfaces safe against *each other*. `CostumeEditor` builds its payload the same
way — spreading the costume it loaded — so:

1. a designer opens the costume editor; its copy of `config` is read
2. somebody saves an embroidery design on the same costume
3. the designer saves a fabric change
4. **the embroidery design is gone**, and nothing says so

The symptom is an absence, which this repo has recorded four times over as the
dangerous kind: nothing errors, and a missing design looks like one that was
never made.

**The fix belongs to Ritik.** It is `apps/api`: either a merging PATCH, or an
optimistic-concurrency check that REFUSES a stale write rather than winning it.
Of the two, refusing is the better fit here — a merge would silently resolve a
genuine conflict between two people's intentions, where a refusal tells the
second writer their copy is stale. This is proposed, not built, and is in the
Ritik-review list.

**What this task does instead:** nothing that widens the stored shape without
that fix. Capability 2 — multiple placements — would turn a single `Placement`
into an array, which both enlarges the blob and increases the odds of two
people editing one costume. It is therefore scoped out of this task and named,
rather than built on a storage path with a known hole.
