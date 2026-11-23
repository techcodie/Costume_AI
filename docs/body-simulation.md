# Body simulation and measurement

**Status: BUILT.** The largest surface in the product — five components
(11,265 lines: `BodySimulationPanel.tsx` 3,748, `MeasurementSpecEditor.tsx`
3,165, `ActorReferenceWorkspace.tsx` 2,653, `BodyPointCanvas.tsx` 1,128,
`MeasurementCanvas.tsx` 571), eleven `lib/body-*.ts` modules (4,627 lines),
and 23 e2e spec files (14,342 lines) — and, until this document, the only
major one with no design doc. Every count above came from `wc -l` and `ls`
run on this branch on 2026-09-30, against `origin/main` at `0a42692`.

**Re-measured for Update 5, Prompt 14 (22 November 2026, `wc -l` and `ls` on
`web/u5-14-body-and-fit`).** Body-simulation work requested by techcodie. The
seven components C.5 of that pack names are 11,796 lines (`BodySimulationPanel.tsx`
1,652 — the figure maths moved out to `lib/body-figure.ts` — `ActorReferenceWorkspace.tsx`
3,462, `MeasurementSpecEditor.tsx` 3,285, `BodyPointCanvas.tsx` 1,301,
`MeasurementCanvas.tsx` 845, `ActorBodySimulator.tsx` 903, `ReferencePersonCanvas.tsx`
348); `components/body/` adds 10 files (1,855 lines); `lib/body-*.ts` is 17 modules
(7,295 lines). The body suite is the explicit list behind `pnpm --filter @costume/web
test:body` (§9.5): 40 spec files, 18,919 lines.

**Read §7 as a separate document glued to the end of this one.** It describes
five database tables that exist only on `integration/teacher-demo`, a branch
39 commits ahead of `origin/main`. Nothing in §7 is on main. Nothing in §1–§6
depends on it, and nothing in §7 should be read back into them.

---

## 1 · What this is

A costume department needs three things from this surface: an actor's real
body measurements, a garment's own size chart (graded across sizes, with
tolerances a tailor can work to), and a way to *see* what either implies
before fabric is cut. A fitting starts by photographing the actor and marking
body landmarks on the photo, or simply by typing numbers a tailor already
took — either way the values land in one object, a `measurement_specification`,
whether it describes a generic garment or one character's own body. From
there, two things happen with no re-measurement: a schematic croquis redraws
itself at the new numbers, so a supervisor can see the shape a 96cm chest
implies before anything is cut; and, separately, the actor's own uploaded
photograph can be projected to a hypothetical measurement, always shown beside
the untouched original and never in place of it. A recurring costume piece —
the jacket worn in three scenes — is tracked once, with its own per-region
ease allowance, so the plot for scene 27 and the plot for scene 12 name the
same jacket rather than two jackets that happen to share a name.

---

## 2 · The data model

Eleven tables on `origin/main` (`packages/db/src/schema.ts`), all reachable
from one `measurement_specifications` row. None of them is keyed on anything
a script re-parse regenerates — one exception, §2.2, found while writing this.

| table | one row is | identity | re-parse dependent? |
|---|---|---|---|
| `character_measurements` | one character's body: height, weight, ten dimensions | `characterId`, unique — one row per character | No — `characters.id` is upserted on `(project_id, normalized)` every re-parse (`apps/api/src/persist.ts:198`, `on conflict … do update`), never deleted and reinserted |
| `measurement_specifications` | one size chart — a garment's, or (when `characterId` is set and there is one size label) a single character's own set | own uuid | Its own id: no. Its optional `sceneId`: **yes — §2.2** |
| `pom_definitions` | the org-wide library of measurement types a spec can draw on ("Chest", "Sleeve length") | own uuid, unique per `(orgId, code)` | No — org-scoped, no script involved |
| `specification_poms` | one measured point in one spec: a base value, a grade, a tolerance, and — if placed — two points on the sketch or two anchors on the actor photo | own uuid, unique per `(specificationId, pomDefinitionId)` when named | No — spec-scoped only |
| `specification_pom_values` | one cell: one POM at one size, calculated or hand-overridden | own uuid, unique per `(specificationPomId, sizeLabel)` | No |
| `specification_calibrations` | what one real centimetre is, on one view's reference photo | own uuid, unique per `(specificationId, view)` | No |
| `garment_identities` | one recurring costume piece — "the leather jacket" — project-scoped, no measurements of its own | own uuid | No — project-scoped, no scene or character link at all |
| `garment_identity_ease` | one piece's own per-region ease override | own uuid, unique per `(identityId, bodyRegion)` | No |
| `specification_garments` | one garment worn in one scene's costume — a layer, optionally pointing at a `garment_identities` row | own uuid | No |
| `specification_ease_overrides` | one region's hand-set ease, for one garment or for a spec's un-split legacy garment | own uuid, partial-unique per garment or per spec | No |

A "point" and a "region" are not separate entities anywhere in this list — a
point is a pair of numeric columns on `specification_poms` (grid coordinates
`startX/Y, endX/Y`, or actor-photo anchors `anchorAx/Ay, anchorBx/By`,
normalised 0–1, never both on one row), and a region is `bodyRegion`, a
CHECK-constrained text column (eleven values on main — `neck`, `shoulder`,
`chest`, `waist`, `hip`, `sleeve`, `inseam`, `thigh`, `knee`, `ankle`,
`length`) shared verbatim between `pom_definitions`, `specification_poms`,
`specification_ease_overrides` and `garment_identity_ease`.

### 2.1 · What is not a row at all, on main

Four things a person places by hand have no column today. Each says so on its
own face rather than letting a reload be the first anyone hears of it:

| what | lives in | on reload |
|---|---|---|
| a landmark dragged off its default (one of 22 `BodyPointId`s) | React state in `ActorReferenceWorkspace` | "Landmarks are not saved yet — a reload returns them to the standard positions." |
| a curve bend | same | "Curves are not saved yet — a reload returns them to their natural shape." |
| a custom point (id shaped `custom-<32 hex chars>`, minted client-side by `mintCustomPointId()` — 16 random bytes via `crypto.getRandomValues`, never derived from the label) | same | "Custom points are not saved yet — a reload removes them. The specification has nowhere to store them so far." |
| a reference person's photo, marks and face region | same | "The reference, its marks and its face region are not saved — a reload clears them." |

All four are named, verbatim, in §7 as exactly what the five in-flight
migrations add.

### 2.2 · The one stored reference that does not survive a re-parse

`measurement_specifications.sceneId` is nullable and `ON DELETE SET NULL`
(`packages/db/src/schema.ts:774`). It points at `scenes.id`. `characters` rows
are upserted (§2's first row), but `scenes` rows are not: they are deleted and
reinserted WHOLE on every re-parse of a script, in the same transaction that
writes the new parse (`apps/api/src/reparse.ts:196`,
`` delete from scenes where script_id = ${input.scriptId}::uuid ``, run after
matching and before the new scenes are inserted). So a measurement
specification linked to a scene loses that link, silently, the next time
anyone re-parses the script it was made against. Nothing errors — the FK does
exactly what `ON DELETE SET NULL` says — and nothing on screen would say a
link that was there yesterday is gone today, because a `NULL` written by that
trigger and a `NULL` because nobody ever linked a scene read identically.

This is the exact shape CLAUDE.md's identity rule names: a stored reference to
a row a re-parse regenerates. It differs from the `costume_looks` incidents
that rule describes only in blast radius — `locationNote` is free text,
independent of `sceneId` by the column's own design, so a fitting still says
*where* it happened even after this. What is lost is which scene it is filed
under, not the fitting itself. **Found while writing this document, not
fixed** — see the report this document shipped with.

---

## 3 · The pipeline — a number becomes a body, three different ways

**The single most useful fact in this document: there is no one pipeline.**
Three independent implementations turn a measurement into something drawn on
screen. Two are reached through `ActorReferenceWorkspace`'s five tabs
(`type ActorMode = 'photo' | 'simulation' | 'body' | 'points' | 'reference'`),
the third is embedded directly in `MeasurementSpecEditor`. Reaching for the
wrong one is the likeliest way to lose an afternoon here. This is verified by
import, not by description: `grep -n "from '.*body-engine'\|from
'.*body-deform'" apps/web/components/BodySimulationPanel.tsx` returns
nothing — the croquis a costume supervisor actually looks at shares no code
with the engine described first, below.

### 3.1 · The general engine — `points` and `reference` tabs

```
typed cm ──▶ body-measurements.ts ──▶ body-engine.ts ──▶ body-deform.ts ──▶ SVG outline
             (validate, bind to a POM)   (measurements + shape    (skeleton graph,
                                          → width drivers,         landmark influence,
                                          → the vertical axis)     actual positions)
```

`lib/body-measurements.ts` owns validation and **storage binding**. A typed
value is checked against a sanity range (`readMeasurement`), rounded to one
decimal to match `specification_poms.base_value_cm`'s own precision, and —
the load-bearing decision — bound to whichever `specification_poms` row
already carries that body region (`bindMeasurements`), rather than kept as a
second number beside it. Three of the ten defined measurements (height, upper
bust, under bust) have nowhere to bind to on main, because `BodyRegion` has no
slot for them; §7's 0068 is what gives them one.

`lib/body-engine.ts` owns turning measurements (plus any Phase-2 shape
sliders) into WIDTH DRIVERS: a ratio against the standard body, anchored at
specific landmarks, with a reach. It also owns the vertical axis — stature,
leg length, and the torso that absorbs whatever the other two leave, all
converted through one centimetres-per-unit scale so the head never drifts
when a leg changes (a bug it once was — §6). For a circumference it computes
the front-view width a photograph could honestly show, via an explicit
ellipse-perimeter formula, never by claiming a width equals a circumference.

`lib/body-deform.ts` owns the actual geometry: a 22-landmark skeleton as a
weighted graph, one Dijkstra pass per region to build an influence table (a
raised-cosine falloff with exactly zero reach past a named distance — "the
legs are unaffected by a chest change" is an equality here, not a threshold),
and the placement itself — a paired landmark moves outward, a centre landmark
stays on the axis while the silhouette around it moves. It also draws the
outline, as Catmull-Rom splines through the deformed landmarks.

Consumers: `BodyPointCanvas.tsx` (the `points` tab, where landmarks are
placed and dragged) and `lib/body-reference.ts` (the `reference` tab, where a
photo's marks become proportions, then measurements, read by this same
engine for a preview).

### 3.2 · The fitting croquis — `simulation` mode, and inside `MeasurementSpecEditor` directly

**Since Update 5, Prompt 14a, the croquis's figure lives in `lib/body-figure.ts`,
shared with the Body view (§9).** Still three pipelines, not four: the Body view
draws with the croquis's own model (`drawBody`), so a character's figure and the
fitting croquis cannot disagree about what a 102 cm chest looks like. The panel
below keeps the garments, the ease and the controls; the maths it used to hold
inline (`BASELINES`, `SECTION_ASPECT`, `computeScales` → `scalesFromBody`,
`buildFigure`) is imported.

`BodySimulationPanel.tsx` is a second, self-contained implementation of
"measurement changed, body redrawn" — its own baselines per body kind
(`BASELINES`), its own per-region cross-section shape (`SECTION_ASPECT`), its
own five-point limb profiles, its own knee and ankle handling. It shares no
code with §3.1 except the measurement *values* themselves
(`SpecificationPom[]`, passed in as a prop).

It is the one a costume supervisor actually spends time on: rendered both as
`MeasurementSpecEditor`'s own "Simulation" section and, via the `simulation`
render prop, as `ActorReferenceWorkspace`'s "Fitting" tab (confirmed by
reading `MeasurementSpecEditor.tsx:2013`, where `simulation={(view) =>
<BodySimulationPanel .../>}` is passed down) — one component, two mounting
points, one set of POMs, so the two cannot disagree with each other.

It used to disagree with §3.1. `GIRTH_SPLIT` here split a circumference
*change* between a front-view width and a profile depth — a waist gain read
70% into the belly, 30% into the hips — where `body-engine.ts` scaled the
front width by the circumference ratio directly. The engine's own comment
named it rather than hiding it, and this document was the second place
recording it. **Resolved on `web/body-production-october` (2026-10-07):**
`lib/body-girth.ts` is now the one girth model — an exact-perimeter ellipse
with a stated anatomical depth share per region — and the engine's width
drivers, the croquis's axis scales and both photo projections read it.
Three reference bodies remain by design (the engine's standard figure, the
croquis's man/woman/kid baselines) and are the same function evaluated at
different circumferences. `tests/body-girth.spec.ts` holds the model to its
impossibilities and the three paths to each other; see
`docs/body-production-2026-10-07.md` §2 for the reasoning and the numbers.

### 3.3 · The photograph — `body` mode

`lib/body-warp.ts` and `ActorBodySimulator.tsx` are the third implementation,
and the only one that touches a real photograph — confirmed by
`MeasurementSpecEditor.tsx:1989`, where the `bodySimulator` prop wraps
`<ActorBodySimulator>`. It never reshapes the stored image: `warpU` computes
where a pixel's horizontal position would land under a hypothetical
measurement, entirely at render time, and the untouched original is always
one click away. The model is a per-region vertical band (`y`, half-width)
with a raised-cosine falloff in normalised image coordinates — a much cruder
anatomical model than §3.1's skeleton graph, and deliberately so: this
surface's whole claim is "the same photograph, differently projected," and a
skeleton would assert geometry the photograph never gave it. The "before"
side of the comparison is a plain snapshot of measurements at capture time
(`reference`), owned by `MeasurementSpecEditor` rather than by
`ActorBodySimulator` itself — for a reason that is itself a scar, §6.

### 3.4 · Two refinement layers, both session-only on main

`lib/body-curves.ts` bends an outline edge's midpoint, as a fraction of the
span's own length — never a screen position, so a bigger body carries the
bend with it. `lib/body-custom-points.ts` hangs an arbitrary named point
("Pocket opening") off the skeleton by an *attachment* (which level, how far
down, how far across) rather than a bare `(x, y)`, so it follows a landmark
that moves. Both sit on top of §3.1's output and touch neither §3.2 nor §3.3.
Neither is a database row today — §7.

---

## 4 · What is deterministic, and what is not

**All of it is geometry and arithmetic. No part of this surface calls a
model.** Verified in this pass:

```
grep -rl "@costume/llm\|anthropic\|openai\|provider" apps/web/lib/body-*.ts \
  apps/web/components/{BodySimulationPanel,MeasurementSpecEditor,ActorReferenceWorkspace,\
  MeasurementCanvas,BodyPointCanvas,ActorBodySimulator}.tsx
```

returns nothing — no matches across all eleven `lib/body-*.ts` files or any
of the six components this surface is built from.

This is a load-bearing fact, not an absence to fill in later. Every number a
costume supervisor reads here — a width, a depth split, a front-projected
pixel offset — is CLAUDE.md's parser-is-the-product rule applied to bodies
instead of scripts: the geometry is checkable because it is arithmetic, the
same reason a scene count is checkable because it is a count. The only place
this product touches a model at all is upstream and outside this surface
entirely — `packages/llm`'s mood and costume-brief extraction — and nothing
in that pipeline writes a measurement, a landmark or a POM.

---

## 5 · What is built, and what refuses

**Built.** Everything in §2's eleven tables, read and written; the three
rendering paths in §3, all live; grading across a size range; per-garment and
per-piece ease overrides in four tiers (fitting override → piece → fit
profile → none); front and back views sharing one engine output, never a
second body (`lib/body-views.ts`, "Phase 8"); five body-type presets that
write ordinary measurements and draw no geometry of their own
(`lib/body-types.ts`).

**Refuses, on purpose — not a gap, a stated limit:**

- A typed measurement outside `[minCm, maxCm]` is refused, not clamped —
  "smaller/larger than any body this could describe — check the unit"
  (`body-measurements.ts`, `VALIDITY_NOTE`). A slider clamps because a slider
  has stops a hand can feel; a typed `920` where `92` was meant does not, and
  silently storing `200` would put a measurement on a fitting sheet nobody
  took.
- A region with several measurements filed under it (`Binding['state'] ===
  'several'`) is read-only: the drawing takes the mean, and there is no
  single row to write an edit back to. The surface sends the person to the
  table instead of guessing which row they meant.
- Height, upper bust and under bust are editable for the session and marked
  **not stored** rather than silently dropped (`state: 'unstored'`,
  `BINDING_NOTE`) — a schema limitation, reported as one, on main only.
- §2.1's four authoring tools all refuse to pretend they persisted.

---

## 6 · Tried and failed

Collected from the header comments of the files named at the top of this
document and from the e2e specs named for what they guard against. A comment
that says "used to" or "was tried and is wrong" is describing a shipped
defect, not a hypothetical one.

**A limb radius read from distance-to-axis made the wrist the widest part of
the arm.** The wrist is the *furthest* landmark from the centre line and the
*thinnest* place on the arm; reading thickness from distance-from-axis
conflated "how far out" with "how thick." Fixed by measuring limb radius off
the reference figure directly. *"Obvious on the first render and invisible in
every number the model published."* — `lib/body-deform.ts`, above
`LIMB_RADIUS`.

**Scaling the head with the torso made the head pay for a leg change.** A
taller person's head does not grow; the first version's proportional scaling
made it the part that absorbed a stature change. Fixed by carrying the head
rigidly on the neck. — `lib/body-engine.ts`, the vertical-axis comment.

**Legs and torso scaled against different standards moved the crown by
4×10⁻⁵ of the frame when a leg was traded for torso height.** Caught by a
test holding height fixed. Fixed with one centimetres-per-unit scale for the
whole stature rather than one per piece. — `lib/body-engine.ts`.

**A hip-region reach of 0.26 let a hip change bleed into the chest by six
thousandths of a percent.** Invisible, and still a body whose chest moved
when its hip did, which the requirement says it must not. Measured by
printing `reachOf` for the region rather than estimated; moved to 0.24, which
stops strictly between the under-bust and the bust. — `lib/body-deform.ts`,
above `REGION_REACH`.

**The leg chain ran from the hip landmark — the body's outer edge — rather
than the pelvis, and both legs splayed outward and crossed.** A body with its
knees on the wrong sides. Fixed by extending the leg straight up to hip
height at the thigh's own x. — `lib/body-deform.ts`, `bodyOutline`.

**A thigh band half-width of 0.074 sat inside the leg it was meant to move,**
leaving the leg sitting in the falloff rather than being moved by it. —
`lib/body-warp.ts`, above `DEFAULT_BANDS`.

**Limbs used to be drawn as cones — straight from joint to joint — which is
not how a limb is shaped.** Real limbs are widest at the *belly* between
joints and narrowest at the joint itself; a cone put the only direction
change at the seam. Fixed with five-point limb profiles per limb. —
`BodySimulationPanel.tsx`, "WHAT'S NEW THIS PASS."

**Two duplicate actor/photo surfaces were built — one inside
`BodySimulationPanel`, a second as `ActorReferenceWorkspace` — and the
more finished-looking one was the one that forgot everything on reload.**
`BodySimulationPanel` used to carry its own photo layer, Select/Measure
tools, upload button and point state, all duplicating the workspace, and
none of it survived a page reload. Consolidated: `ActorReferenceWorkspace`
now owns every actor interaction, `BodySimulationPanel` is the figure and
nothing else. — both files' headers.

**A point-move that failed to save was silently discarded, under a comment
claiming the failure "surfaced via the row's own save state" — when the move
never went through the save system at all.** No badge, no log; the row rolled
back to the server's value with nothing saying why. Fixed by giving the drag
its own `useAutosave` instance (`moveSave`, via `triggerNow`). —
`MeasurementSpecEditor.tsx:615`.

**A single shared save-status badge read "saved" while a different field's
save was still in flight,** once the form was split into nine separate
autosave instances. *"A status indicator that is wrong exactly when it
matters."* Fixed by reducing across every instance, worst status wins (error
> in progress > unsent). — `MeasurementSpecEditor.tsx:685`.

**Deriving which tab opens first from "does a reference photo exist" was
tried and is wrong.** It conflates "this is a body-drawing tool" with "this
is an actor-measuring tool" — opening straight onto the croquis when nothing
has been uploaded makes the screen look like a drawing tool, which is the
exact misconception the consolidation above removed. Fixed with an explicit
empty state that carries the upload control instead. — `ActorReferenceWorkspace.tsx:340`.

**A zoom transform applied to the whole stage — croquis and controls
together — clipped the Men/Women/Kids and size buttons out of reach at 150%
zoom:** visible, enabled, and unclickable, because the scrollable stage
covered them. *"Found by driving it, not by reading it."* Fixed by applying
the transform to the figure alone, via a CSS custom property, leaving the
controls where the hand is. — `ActorReferenceWorkspace.tsx:2183`.

**A photo-comparison "reference" snapshot lived in the component the tab
switch unmounted, so glancing away and back silently re-captured it from
whatever the sliders currently read.** "Reference 90cm" would start reading
100cm with no warning, every delta would collapse to zero, and Reset would
return to the edited body instead of the measured one. Fixed by lifting the
reference into the parent that outlives the tab switch. —
`ActorBodySimulator.tsx:119`, and the same lesson stated again independently
at `ActorReferenceWorkspace.tsx:370`.

**An uploaded photo is served from a link valid for sixty seconds; a surface
opened after that used to re-request it, get a 403, and show "could not be
displayed."** The fix re-fetches a fresh signed link rather than caching the
first one; the test waits out a real sixty seconds because the expiry is the
server's clock, not the browser's. — `apps/web/tests/photo-body-simulation.spec.ts:759`.

**The discarded drop — resolved on `web/body-production-october`
(2026-10-07).** `MeasurementCanvas.tsx`'s `endDrag` carried a permanent
diagnostic for an intermittent defect: a CI run showed a drag that visually
moved the figure and committed nothing. The mechanism was structural — the
gesture lived in React state on the view panel and ended in the panel's own
`onPointerUp`, so anything that re-created the panel between the press and
the release (a remount of the section, a hot reload) left the release looking
at a canvas whose state said no drag was in progress. Reproduced by driving
the surface: two discards, both with a rebuild landing mid-gesture, with the
warning's exact text. The gesture now belongs to the pointer (module-level
state, window listeners from pointerdown to release, the commit routed
through whichever panel instance is mounted at release); the `console.warn`
is gone because the line it guarded is gone.
`tests/measurement-drag-commits.spec.ts` asserts what became impossible — a
drag spanning a remount of the whole canvas, a press/move/release in one
task, a release over the other view, a release outside every canvas, a
cancelled pointer — each as the PATCH received and the row stored.

---

## 7 · In flight, not on main as of 2026-09-30

**Everything below exists only on `integration/teacher-demo`, 39 commits
ahead of `origin/main` (`git rev-list --count origin/main..origin/integration
/teacher-demo` → `39`, verified this pass). None of it is built. None of it
should be described as built until it merges.** It is included because it is
the direct, already-written answer to §2.1 — the same four authoring tools,
given somewhere to persist, by the same author reasoning as the tables in §2.

Five migrations, each read from `origin/integration/teacher-demo` in this
pass:

- **0065 — `specification_body_curves`.** One row per bent curve, key
  `curve_key` (a closed 8-value vocabulary matching `body-curves.ts`'s
  catalogue) unique per specification. `bend <> 0` is enforced, so a curve at
  rest has no row — matching §2.1's own "absence is the reset."
- **0066 — `specification_custom_points`.** One row per point, keyed by the
  browser-minted `point_key` (`custom-` + 32 hex) main already generates via
  `mintCustomPointId()` — the identity travels unchanged from session state
  into a database key, exactly the discipline CLAUDE.md's palette-editor
  lesson asks for. A three-way CHECK enumerates the attachment shapes
  (head / body / limb) so that exactly one set of columns is populated.
- **0067 — `specification_landmarks`.** One row per *moved* landmark, key
  `landmark_key` (the same 22-value closed union as `BodyPointId`). A
  landmark nobody touched still has no row — it resolves to
  `DEFAULT_POSITIONS`, unchanged from main's session-state behaviour.
- **0068 — widens `body_region`** on four existing tables
  (`pom_definitions`, `specification_poms`, `specification_ease_overrides`,
  `garment_identity_ease`) to add `height`, `upper-bust`, `under-bust`. This
  is what would move §3.1's three `unstored` measurements into `bound`. Purely
  additive — every value the old CHECKs admitted, the new ones still do.
- **0069 — `specification_references` and `specification_reference_marks`.**
  A reference photo (one row per technical view, a content-addressed storage
  key, never a URL) with its marks hanging off that row via a foreign key, so
  replacing the photo cascades away the old marks in the same statement —
  "there is no window in which last week's shoulders sit on this week's
  photograph."

The identity discipline is consistent across all five and with §2: every new
table keys on either a closed, code-matching vocabulary (`curve_key`,
`landmark_key`, `mark_key`) unique per specification, or a client-minted id
already used in session state (`point_key`) — never a row id from anything a
re-parse rebuilds, and never a position.

---

## 8 · What is asserted

- **A body measurement has exactly one stored home.** `bindMeasurements`
  binds to the specification's own `specification_poms`; nothing here keeps
  a second number that could disagree with the table.
- **A photograph is never reshaped.** `body-warp.ts` and `ActorBodySimulator`
  compute a projection at render time; the stored image is untouched and the
  original is always shown.
- **Every influence has an exact, provable zero past its stated reach.** Not
  "small" — `kernel(t) = 0` for `t >= 1`, so "the legs are unaffected by a
  chest change" is checkable as an equality.
- **A region with more than one measurement is read-only in the body
  editor.** The mean is shown; the edit happens in the table, on a named row.
- **Nothing on this surface calls a model.** §4, verified by grep in this
  pass, not by absence of a mention.
- **`measurement_specifications.sceneId` does not survive a re-parse of its
  script.** §2.2. Stated here because it contradicts the pattern every other
  identity on this surface follows, and a reader should not have to
  rediscover that.

## 9 · The Body view and the figure library (Update 5, Prompt 14)

Body-simulation work requested by techcodie (Update 5, Prompt 14).

### 9.1 · One model

`lib/body-figure.ts` is the figure: the croquis's baselines, cross-sections,
limb profiles and outline, moved out of `BodySimulationPanel.tsx` unchanged
(proved by a golden captured before the move, `tests/body-figure-golden.spec.ts`,
42 states). `drawBody({ numbers, build, view })` returns the figure's paths, one
region per drawn number with its source (`measured`, `build`, `follows-thigh`),
the callouts and the height rule. The croquis and the Body view both call it;
nothing else draws a person.

### 9.2 · Where it is drawn

- **A character's page**, Measurements & body: the form and the figure side by
  side; the figure follows the typing and says "Unsaved" until the save lands.
- **The roster** (`/measurements`, Characters tab): one mini figure per
  measured person; an unmeasured one is a dashed outline marked "Not measured".
- **The fitting workspace's empty Photo box**: the body these numbers describe,
  with the way to Fitting.
- **The fit card** (`/characters/[id]/fit-card`), the team's "Measurements sent"
  on a request and the workshop's desk: front, side and back from the same call.

### 9.3 · What it refuses

- **No guessed body (D48).** The stored build, else the recorded gender's, else
  nothing is drawn until somebody chooses one. A child's build is never inferred.
- **No unsourced stature.** Height is the figure's scale, a rule from crown to
  floor labelled with the height; back length is printed and never drawn.
- **No invented number.** An unmeasured drawn region says "Not measured — drawn
  from the build (38 cm)"; an unmeasured printed one says only "Not measured".
- **No malformed number drawn.** `drawBody` refuses a non-finite or negative
  value, and the view reports the refusal instead of drawing around it.

### 9.4 · Live Body writes nothing until it is told to

Its sliders and presets move a projection held by the editor; "Save these as the
measurements" is the one write, recorded as `value_source = 'projection'`, which
the printed sheet marks "From a projection, not measured". Every other write of a
measurement records its source too (`typed`, `sketch`, `preset`, `copied`), and a
tolerance records its reason (`house`, `block`, `fabric`, `fitting`, `typed`);
both print on every row, or say none was recorded (0131).

### 9.5 · The suite

`pnpm --filter @costume/web test:body` runs an explicit list in
`apps/web/package.json` — never a glob that could quietly match nothing — and
`tests/body-suite-list.spec.ts` fails if a listed file is missing or a
`tests/body-*.spec.ts` on disk is not listed. Take the e2e lock first, as for any
Playwright run.
