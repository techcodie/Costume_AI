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
| thread mapping | nearest of 10 studio colours | **as a picture** | **no** | generic keys — `red`, `gold`. A karigar cannot order "Red" |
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

## Still to come

Phases 1–9 append here. Phase 1 is the stitch count made defensible, because
it is the number a workshop would quote on and it is currently wrong in two
independent ways.
