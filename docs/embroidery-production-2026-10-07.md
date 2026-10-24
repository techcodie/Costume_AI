# The embroidery surface, against a production standard — 2026-10-07

The brief: make this surface so much better, check every feature by running it,
and build it to the standard of a company worth a billion dollars rather than
shipping AI slop.

So the question this document answers is not "is it nice". It is:

> **CAN A WORKSHOP EXECUTE FROM WHAT THIS SCREEN PRODUCES?**

Today, no. The reasons are specific and every one of them is measured below.

---

## Phase 0a · Baseline

```
pnpm install --frozen-lockfile   Done in 43.7s using pnpm v9.15.9
pnpm typecheck --force           Tasks: 9 successful, 9 total   Cached: 0 cached, 9 total   31.63s
pnpm build --force               Tasks: 5 successful, 5 total   Cached: 0 cached, 5 total   38.922s
node v22.23.3                    .nvmrc says 22; PATH offered Homebrew's v25
```

`Cached: 0` on both, because FULL TURBO is a replay rather than a verification.

Branch `web/embroidery-production` off `fix/costume-config-concurrency` at
`fe733b5`, confirmed clean before branching, 6 commits ahead of
`web/embroidery` as the brief states. Services `COMPOSE_PROJECT_NAME=emb2`,
Postgres 5470, Redis 6397, MinIO 9040/9041 — all four confirmed free with
`lsof` first, all three containers healthy, all named `*-emb2`. Migration 0079
is free: the highest across all 28 worktrees is 0078.

### Two things the setup turned up

**`--demo` is silently ignored on this branch.** `scripts/seed-demo.mts` does
not exist here — only `seed.mts`. `pnpm dev --demo` reported "seeding the
development org, user and project · created" and produced an org, a user and a
project with **zero characters and zero costumes**. The flag is accepted and
does nothing.

So the walk below runs against two characters and two costumes seeded by hand
for the purpose, named from the anonymised corpus vocabulary. Recorded because
the brief's setup line implies demo data that this branch cannot produce.

**The full web suite is not in this baseline, and that is a gap.** The machine
carried 29 containers and a load average between 7.6 and 18.2 throughout. The
dev server served `/embroidery` in **29.8 seconds** (the API alone taking
22.6s) during the walk. A suite run under that produces timeout-shaped failures
that need attribution rather than fixes, and attributing them costs more than
the run is worth. It is Phase 8's job and it is listed there, not quietly
dropped.

---

## Phase 0b · The walk: what every control ACTUALLY did

Driven through a real browser against the running app, reading the rendered DOM
rather than the source. Screenshots in `/tmp/emb2-before/`; raw observations in
`/tmp/emb2-before/walk2.json`. Never committed.

### The stitch count responds to ONE of four inputs

Same artwork throughout — a three-colour mark, 320×320, authored in the browser.

| control | setting | `plan.stitches` | moved? |
|---|---|---|---|
| **style** | flat / satin / puff | 1742 / 1742 / **1742** | **no** |
| **density** | low / medium / high | 890 / 1742 / 3361 | yes |
| **stitch length** | short / medium / long | 3361 / 3361 / **3361** | **no** |
| **thickness** | fine / standard / heavy | 3361 / 3361 / **3361** | **no** |
| **placement** | left-chest / sleeve / back / centre-chest | 1,742 on every one | **no** |

Only `span` and `gauge` move for stitch length and thickness; the count does
not.

**Stitch length not moving the count is a modelling error, not a labelling
one.** Sewing a fixed area with longer stitches requires FEWER of them — length
is in the denominator. A figure that ignores it cannot be a stitch count under
any definition. Density moves it correctly and in the right direction.

**Style not moving the count is correct but worth stating**: style changes the
satin/fill threshold, never the row spacing, so a design under 10.16mm wide
changes how it is drawn and not how much.

### The scale-invariance is in the product's own words

The summary renders identically for a sleeve badge and a back panel:

```
2 threads  Satin stitch  Medium density  1,742 preview stitches
```

and with three placements added:

> 3 placements, **5,226 preview stitches** in total. Every placement reports
> the same figure because the count does not change with size — a sleeve badge
> and a back panel are both this number. It is a preview figure, not a quote.

The caveat beneath the canvas says the same:

> The stitch count above is this preview's, not a machine's: the fill is drawn
> more openly than it would be sewn, and it does not change when the design is
> scaled. Do not quote from it.

**This is honest and it is still not good enough.** The product tells the truth
about a number it then puts on screen in 14px bold beside a total. "Do not
quote from it" is a disclaimer on the only figure anybody would quote. A
billion-dollar version reports a number you CAN quote, with a tolerance.

The total is the clearest symptom: 3 × 1,742 = 5,226 is arithmetic over a
constant. A sleeve badge at scale 0.11 and a back panel at 0.44 differ by
**sixteen times in area** and contribute identically.

### What else the walk found

| | observed |
|---|---|
| empty state | correct — `emb-no-design`, `emb-no-palette`, `emb-placement-idle` all present, export disabled |
| refusal, non-image | correct and specific — "That is not an image. PNG, JPG, SVG or WebP." |
| undo / redo | correct — 3 rows → undo → 2 → redo → 3 |
| placement presets | all six apply; `custom` is reachable only by dragging and says it cannot store a side |
| thread count disagreement | the summary says **2 threads**; `data-plan` lists **3** (`white`, `blue`, `yellow`). The difference is background removal — white is the ground and is not worked. Both are right about different things, and nothing on screen says which is which |
| palette rows | render, but the walk could not address them by index; the testids are templated per row and per thread key |

### One defect found by driving, that no amount of reading would have shown

**The file input swallows a drop silently between paint and hydration.** The
studio renders server-side; the `<input type="file">` exists in the DOM before
React attaches its handler. A file set in that window produces: no canvas, no
state change, **no error**. `emb-no-design` simply stays on screen.

It cost three failed walk attempts before I stopped blaming machine load. For a
designer the window is small but the failure is the worst kind — the product
looks like it ignored them, and offers nothing to act on.

---

## Phase 0c · The physical model, derived

The brief's method, and `docs/parser-design.md` §9's: compute the physical
quantity a tuning constant implies and check it is possible.

**The entire scale rests on one sentence of prose.** `SATIN_HALF_WIDTH`'s
comment (`lib/embroidery.ts:438`) says `WORKING_SIZE` = 512 spans "a chest
motif of roughly 100mm". That gives **5.12 px/mm**. There is no px-per-mm
constant anywhere in the engine — nothing converts pixels to millimetres, so
every millimetre figure in this document is an implication of that comment
rather than a computation the code performs.

| constant | value | implies | possible? |
|---|---|---|---|
| `WORKING_SIZE` | 512 px | 100 mm field → **5.12 px/mm** | the scale, stated in prose only |
| `PITCH.low` | 7 px | 1.367 mm row spacing, 0.73 rows/mm | **3.4× more open** than tatami (~0.40 mm) |
| `PITCH.medium` | 5 px | 0.977 mm, 1.02 rows/mm | **2.4× more open** |
| `PITCH.high` | 3.6 px | 0.703 mm, 1.42 rows/mm | **1.8× more open** |
| `SPAN` × medium | 2.4 / 3.4 / 4.8 | 2.34 / 3.32 / 4.69 mm stitches | **yes** — machines sew from ~1 mm, tatami runs 3.5–4 mm |
| `GAUGE` × medium | 0.85 / 1.1 / 1.45 | 0.83 / 1.07 / 1.42 mm | **not as a thread** — 40wt is ~0.30–0.40 mm, so 2.4–4.0×. Coherent as a COVERAGE width: standard at 1.1 × pitch overlaps rows 10% |
| `SATIN_HALF_WIDTH` | 26 px | 5.08 mm half, **10.16 mm column** | **yes** — matches the ~10 mm commercial satin cap exactly, and the comment's own arithmetic |

**Two findings from the arithmetic that are not in any comment:**

**1 · The engine's own self-test fails in four of nine combinations.** `SPAN`'s
comment says "a span 2.3× its own width reads as a bead, not a stitch" and
"real satin runs roughly three to six times longer than it is wide". Because
span and gauge are both multiples of pitch, the ratio is `SPAN/GAUGE` and is
density-independent:

```
         fine    standard  heavy
short    2.82      2.18     1.66
medium   4.00      3.09     2.34
long     5.65      4.36     3.31
```

Four fall below the stated 3–6 band, and **two fall below the comment's own
2.3 bead threshold** — `short+standard` at 2.18 and `short+heavy` at 1.66. The
constants contradict the rule written directly above them.

**2 · A stale comment contradicts a live one.** The header above `PITCH` says
"'Heavy' means a 3.2px thread and nothing else". `GAUGE` is now a multiple of
pitch, so heavy is 5.22–10.15 px and can never be 3.2 px. `GAUGE`'s own comment
records the change ("It was absolute, and that was wrong"), so the two comments
in one file disagree about the same word on the same control.

### What `plan.stitches` actually counts

One element is a **SPAN** — a centre, an angle and a length — not a needle
penetration. The array is built by two pushes and **excludes the drawn outline
entirely** (reported separately as `outline`, 285 at medium).

A first reading of mine claimed the units differ from a machine's by a factor
of two, because a satin span is two penetrations. **An adversarial check found
that wrong** and the correction is the important part: the reason preview and
machine counts are not comparable is **structural, not a ratio**. These spans
are unordered and unconnected — there is no sequence, no travel between them,
no jump stitches, no tie-offs. A machine count is a count of a PATH. This is a
bag of marks. No scalar converts one into the other.

---

## Phase 0d · The harsh table

The standard is the brief's: could a workshop execute from this?

| feature | what it does | correct? | workshop-usable? | missing |
|---|---|---|---|---|
| artwork upload | reads in-browser, no round trip | yes | n/a | silently swallows a file dropped before hydration |
| palette extraction | reduces to ≤6 dominant colours | yes | n/a | — |
| thread mapping | nearest of 7 studio colours | **as a picture** | **no** | generic keys — `red`, `gold`. A karigar cannot order "Red" |
| style flat/satin/puff | changes satin threshold + render | yes | partly | does not change the count, correctly, but nothing says so |
| density | changes row spacing and the count | yes | **no** | 1.8–3.4× more open than production fill |
| stitch length | changes drawn span only | **NO** | no | the count ignores it; length belongs in the denominator |
| thickness | changes drawn width only | as a picture | no | implies a 0.83–1.42 mm thread; real is 0.30–0.40 mm |
| placement presets | six named positions | yes | **partly** | a name a tailor can be told — but no distance from any landmark |
| multiple placements | add/select/remove, stable ids | yes | **no** | every placement reports the same figure |
| undo / redo | in-session, gesture-aware | yes | n/a | — |
| garment picker | six surfaces, front/back | yes | n/a | a preview surface, not a claim about the costume |
| save / reload | config on the costume, version-guarded | yes | n/a | — |
| **export** | **writes a PNG** | yes | **NO** | it is a picture. Not DST/PES/EXP/JEF |
| stitch count | preview-density spans | **labelled honestly, wrong twice** | **NO** | ignores length and scale; a quote built on it is wrong in one direction |
| thread consumption | **absent** | — | **no** | not computed at all |
| run time | **absent** | — | **no** | not computed at all |
| colour sequence | **absent** | — | **no** | no notion of which colour is sewn first |
| spec sheet | **absent** | — | **no** | there is no page to hand a workshop |

**Four questions a workshop asks, and the count of them this surface answers
today: zero.**

1. Where does it sit, in millimetres from a named landmark?
2. In what colour sequence is it sewn?
3. How much thread does it consume?
4. How long does the machine run?

---

## What is NOT yet observed, and why

Recorded rather than quietly skipped. All three are blocked on machine
contention, not on the product:

- **save → reload → reopen**, and the deep link from a costume. The walk
  reached the save control; the dev server then took 29.8s on a page load and
  the pass timed out. The earlier concurrency work exercised this path, so it
  is carried forward as known-working rather than claimed here.
- **the costume sheet's embroidery section**, for the same reason.
- **the image export**, byte-level.
- **the full web suite** — Phase 8.

---

## Phase 0 corrections

Two numbers in the tables above were wrong when written and are corrected in
place rather than left standing with a footnote:

- **"nearest of 10 studio colours"** — `THREADS` holds **7**, counted from the
  source. An invented number in a document whose whole argument is that this
  surface must not render invented numbers.
- **the stitch-count reading** was revised by Phase 1's amendment: no scalar
  converts a bag of unordered marks into a machine stitch count, so the figure
  is not made "defensible with a tolerance". It is renamed to what it counts.

---

## Phase 2 · Density under placement, and what each colour costs

### The question Phase 1 left open, and the answer

Phase 1 made every figure scale with the placement. The decomposition was
exact and it exposed something worse than the bug it fixed:

```
area scales       16x   from a sleeve badge (0.11) to a back panel (0.44)
surface thread     4x   because it was derived from the preview's span lengths
=> stitch density falls 16x as the design grows
```

Two readings were possible and only one of them is a defect.

**(a) INTENDED** — a design placed larger is a design re-digitised more
openly, and thread per unit area genuinely falls.

**(b) A LEAK** — density is a property of the stitching, not of the size, and
the model was losing it.

**THE ENGINE CARRIES ITS OWN TIEBREAKER AND IT SAYS (b).** `SATIN_CAP_MM` is
10mm because commercial practice stops satin there and tatami-fills anything
wider; `SATIN_HALF_WIDTH` is derived from it. `buildPlan` decides satin in
DESIGN pixels and takes no placement, so the cap is only tested in the one
place it cannot bind. Measured at every preset:

| preset | placed width | widest satin column | against a 10mm cap |
|---|---|---|---|
| sleeve | 53 mm | 5.4 mm | ok |
| left chest | 77 mm | 7.8 mm | ok |
| custom | 134 mm | 13.7 mm | **1.4x over** |
| centre chest | 163 mm | 16.6 mm | **1.7x over** |
| back | 211 mm | 21.4 mm | **2.1x over** |

**THAT TABLE IS CONDITIONED ON A 512-PIXEL DESIGN, and the first version of it
did not say so** — which is this branch's own fault committed one more time: a
figure printed without the assumption that produced it. The column depends on
the artwork's pixel width as well as the placement, so the same five presets
against the 320-pixel test artwork give 8.6mm, 12.5mm and 34.3mm instead.

Driving the product is what caught it: the screen said **12.5 mm** at left
chest where the table predicted 7.8. **The rule, which is artwork-independent
and is the thing worth knowing:**

```
natural size = plan.width x MM_PER_PX          the design at the engine's scale
satin column = 10.156mm x (placed / natural)
```

**So the cap is passed whenever a design is placed above 98.5% of its own
natural size** — which most presets do. Verified to the printed digit at five
points across two artwork sizes. **The two provenances are different and are
labelled**, because "the screen said" and "the engine computed" are not the
same claim and only the first of them is evidence about the product:

| artwork | natural | placed | closed form | observed | where from |
|---|---|---|---|---|---|
| 320 px | 62.5 mm | 53 mm (sleeve) | 8.61 mm | 8.61, no note | rendered on screen |
| 320 px | 62.5 mm | 77 mm (left chest) | 12.51 mm | **12.50** | rendered on screen |
| 320 px | 62.5 mm | 211 mm (back) | 34.29 mm | **34.30** | rendered on screen |
| 512 px | 100 mm | 53 mm | 5.38 mm | 5.40 | `measureDesign`, no browser |
| 512 px | 100 mm | 211 mm | 21.43 mm | 21.40 | `measureDesign`, no browser |

The 320-pixel rows are the running product, read out of the DOM; the 512-pixel
rows are the engine called directly, which is where the original preset table
came from and is exactly why it did not know about resolution.

A workshop handed a 34mm satin column does not sew it; it **re-digitises that
area as a fill**, and re-digitising preserves density. So (a) describes
something nobody does, and the 16x fall was a leak.

The unit test now asserts the closed form across **two** region sizes, because
one size cannot tell a rule about placement from a rule about placement and
resolution — and would have agreed with either. It also asserts that 0.16 of
the chest is under the cap at 512px and over it at 320px, so the second
resolution is doing work rather than being present.

`measureDesign` now holds `pitchMm`, `spanMm` and `gaugeMm` at their real
millimetre values and derives everything from the area actually covered:

```
coveredMm2      = (pixels with coverage > 0) x mmPerPx²     exact, from the mask
totalSurfaceMm  = coveredMm2 / pitchMm                      rows pitch apart
totalSpans      = coveredMm2 / (pitchMm x spanMm)
```

Covered area comes from the **mask** and not from Σ(span x gauge), which
double-counts wherever a shape is worked in more than one direction. The total
is exact; the per-colour split is an apportionment by each thread's share of
Σ(span length) and is labelled as one.

### The cap is now enforced where it applies

Carried on every measurement as `satinColumnMm` and `exceedsSatinCap`, and
surfaced on screen beside the placement presets — the control that decides the
scale — with the measured column in it.

**A WARNING AND NOT A REFUSAL**, and the distinction is the workshop's own. The
design is makeable; the thread and area figures survive, because they follow
the covered area and the row spacing rather than whether a region was drawn as
satin or as fill. What does not survive is the **drawing**: the preview shows
columns at a width nobody sews, and saying so is the whole job.

### What each colour costs, in the two parts a shop treats differently

Beside every worked thread row, and under the all-colours total. Read off the
running product at left chest, not composed for this document:

```
3.61 m of blue
2.26 m on the face, plus 1.36 m through the cloth
679 spans · 2,204 mm² covered

0.69 m of yellow
0.43 m on the face, plus 0.26 m through the cloth
130 spans · 420 mm² covered
```

- **the surface path is exact** given the placed size. Rows `pitchMm` apart
  across a covered area means row length IS area / pitch, and the mask gives
  the area to the pixel. Nothing in it is assumed.
- **the penetration allowance is an assumption**, and a coarse one: four
  fabric thicknesses per span at `FABRIC_MM` = 0.5mm, a mid-weight woven. A
  drill is thicker, a shirting thinner, and the shop knows which it is cutting.

Printed as one figure a workshop cannot discount the half it knows better than
we do. The **total is split too** — leaving it as one mixed figure while each
row prints two is the 94-row provenance scar exactly: a reader who has learned
from the rows that thread comes in two parts reads an unqualified total as the
exact one.

The assumption is named **once**, beneath the rows, because it is the same
assumption on every row.

### One word, two quantities — found by reading the screen, not the model

Measured on the running product at left chest, with the per-colour rows in
place:

```
summary strip      512 spans
blue row           679 spans
yellow row         130 spans
```

**Three numbers, one word, and every one of them honest about a different
quantity.** The summary was printing `plan.stitches.length` — the marks the
PREVIEW drew — while the rows printed the span count the modelled density
implies. Nothing on screen distinguished them, and a reader comparing a row to
the total would conclude one of the two was broken.

This repo's recurring scar is two spellings of one fact. This is the inverse
and it is worse: **one spelling of two facts.**

The preview's own mark count is no longer rendered anywhere. Every span figure
is the modelled one, and that closed Phase 0's headline defect as a side
effect — the figure now moves with the placement, so each placement row
carries its own and the total is a sum rather than a constant times a row
count. Read off the product:

```
3 placements, 7,738 spans in total
  6,120 spans
    809 spans
    809 spans
```

6,120 + 809 + 809 = 7,738. The span column is what those rows printed; the
placements behind it are identified by SCALE from the per-preset readings above
rather than read off these rows — 6,120 is the only figure a 0.44 back panel
produces and 809 the only one a 0.16 chest preset does, and `addPlacement`
takes the first free preset, so the two 809s are the left and right chest. Before this it was `512 x 3 = 1,536`, and the note
beneath had to explain why a sleeve badge and a back panel took identical work.

Sleeve to back, every figure: **15.96x** against an area ratio of 16.

| | sleeve (53 mm) | back (211 mm) | ratio |
|---|---|---|---|
| thread, all colours | 2.04 m | 32.56 m | 15.96 |
| on the face | 1.27 m | 20.32 m | 16.00 |
| through the cloth | 0.77 m | 12.24 m | 15.90 |
| spans | 383 | 6,120 | 15.98 |
| stitched area | 1,240 mm² | 19,846 mm² | 16.00 |

Two tests were **inverted** rather than deleted, and both carry a comment
saying so: they asserted that every placement row printed the same figure, and
that the total was `planned x 2`. Both were accurate descriptions of a defect.
A diff that turns `toContain` into `not` without an explanation is
indistinguishable from somebody making a failing test pass.

A further guard is exhaustive rather than per-site: **no number anywhere on the
screen is labelled a stitch.** It matches on a DIGIT before the word, because
the sentence a word-scan would hit is the careful one — *"There is no machine
stitch count here"* — and a guard that pressures the next person into deleting
a true disclaimer is arguing for the wrong side in the right uniform. The
pattern is checked against that sentence, and against `1,742 preview stitches`,
before it is used.

### One defect this phase created, and the test that catches it

`perThread` is sorted by thread length descending, so entry 0 is not palette
row 0. The obvious repair — match the row on `threadKey` — is **also wrong**:
two palette colours can be nearest the same spool, and the studio already knew
it, because `threadCount` dedupes the keys to count spools. A key-matched row
renders its neighbour's thread length, silently, and only on designs where the
collision happens — correct in every environment it would be written in.

So `ThreadConsumption` carries `planThreadIndex`, which `buildPlan` builds with
`palette.map` and which therefore IS the palette row index. And because two
rows CAN order one cone, the row says so: *"one cone, two lines. Add them
before ordering."*

### Verification

Every assertion was watched fail. Three defects planted one at a time, each
caught by exactly the one test written for it and by no other:

| plant | what it changed | result |
|---|---|---|
| **A** | row figures matched on `threadKey` | `two colours on one cone keep their own figures` red — *both rows now report the same length for one cone*, 3.61 m twice |
| **B** | the cap note rendered whenever a design existed | `the satin cap is announced where it is passed and nowhere else` red on the sleeve's `toBeHidden` |
| **C** | surface thread back on the preview's spans | `every figure grows with the area` red — *row 1 scaled by 8.4x*, the mixture of a 4x surface and a 16x penetration |

Both files restored byte-exactly after each plant (`cmp`, clean).

```
tests/stitch-model-is-physical.spec.ts        10 passed (1.1m)
tests/embroidery-studio.spec.ts
tests/embroidery-placements.spec.ts
tests/embroidery-deep-link.spec.ts
tests/embroidery-vocabularies-agree.spec.ts   70 passed (4.3m)
tests/embroidery-thread-figures.spec.ts        7 passed (1.0m)
```

The 70 were run against the rewritten `measureDesign` before the UI changes;
they are re-run in Phase 8 against the finished tree.

### What a workshop can now be told, and what it still cannot

Of the four questions Phase 0d said this surface answered **zero** of:

| | |
|---|---|
| Where does it sit, in millimetres from a named landmark? | **still no** — the placed SIZE is in millimetres; the offset from a landmark is not. Phase 4 |
| In what colour sequence is it sewn? | **still no** — a sequence is a path, and there is no path. Phase 3 decides what can honestly be said |
| How much thread does it consume? | **yes**, per colour, split into an exact part and an assumed one |
| How long does the machine run? | **still no, and deliberately** — run time is a function of a path |

---

## Still to come

Phases 3–9 append here. Phase 3 is thread identity: the keys are `red` and
`gold`, and a karigar cannot order "Red". **It does not invent thread codes** —
a fabricated Madeira or Isacord number is the invented-data failure wearing a
workshop's clothes.
