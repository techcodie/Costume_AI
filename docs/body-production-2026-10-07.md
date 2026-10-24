# Body simulation to production standard — 2026-10-07

Branch **`web/body-production-october`** off `integration/october` at `2905895`,
worktree `/Users/anshbaheti/costume-ai-body`. The brief named the branch
`web/body-production`; that name already exists, checked out dirty at
`/Users/anshbaheti/costume-ai-body-production` (techcodie, 2026-09-12, 221
commits behind `integration/october` and fully contained in it), and a branch
another worktree holds is not one to take over. Nothing here is pushed.

Node `v22.23.3` (`node -v`, pinned by absolute path — Homebrew's v25 otherwise
wins). Own stack `COMPOSE_PROJECT_NAME=body`: Postgres **5480**, Redis 6398,
MinIO 9050/9051, dev servers **3400/3401**, Playwright **3300/3301** — all
checked free with `lsof` before use; 3000/3001 and 3100/3101 belong to
`costume-ai-theme` and were left alone. **32 containers and 29 worktrees** were
up; the load average ran **10.6 → 35.0 → 8.4** across the evening, and that
number is beside every result it touched.

The question this document answers for every row: **could a tailor cut a
garment from what this produced, and is every number on it one we can
defend?**

---

## 0 · Driven, not read

Everything below was produced by working the surface against `pnpm dev
--demo` (38 demo tables seeded) with a Playwright driver — not a test, a
transcript generator — and reading the result off the page, the console, the
network and the database. Screenshots: **`/tmp/body-before/`** (43 PNGs,
`drive.log`, `console.log`, `results.json`); never committed.

### 0.1 · The harsh table

| feature | what it did | correct? | could a tailor cut from it? | what is missing |
|---|---|---|---|---|
| `/measurements` roster | `3 of 8 measured · 8 rows · 30 em-dash cells`. With the demo seed the sheet is no longer "0 of 55" — three characters carry a full set (ALEXEI 183/102, MARIA 168/88, DUBROV 176/110) | yes — a dash is a dash, never a zero | no, by design: it is a roster, not a sheet | nothing a roster owes |
| `/measurements/specs` | `2 cards · "2 specifications"` | yes | — | — |
| spec editor header | Name, category, character, scene (`INT. WAR ROOM - NIGHT`), location note, unit toggle, size chips `S, M (base), L, XL`, **FINALIZED** badge with "Reopen to edit" | yes | — | — |
| measurement table | 6 seeded POMs: bases `102/86/98/47/64/44`, grades `+4/+4/+4/+1.5/+1.5/+1` cm per size, **tolerance `1/1/1/1/1/1`**, 24 graded cells, ease column per garment with `*` override marker | arithmetic yes (`98/102/106/110` for chest at +4) | **not from the tolerance column** — ±1 cm on every row is the seed's one literal `1.00`; nothing on the sheet says whether a person chose it. A cutter working to ±1 cm on a sleeve length and ±1 cm on a chest girth is working to a number nobody sourced | tolerance provenance (Target 3) |
| fitting croquis (`Fitting` tab) | `6 of 11 regions measured · at size M (base) · ✧ shown at display limit, value unaffected`; callouts in mono; Men/Women/Kids; garment outline for the Service tunic; ease table with sources `Configured default / This costume only (otherwise 6cm) / From Service tunic` | yes — the ✧ says when the DRAWING is clamped and the number is not | the ease figures yes (a 100 chest + 6 = 106 is stated as a configured default, not a standard); the drawn width **no** — it disagrees with the other two renderings of the same body (Target 1, §2) | one girth model |
| sketch grid, place a POM | Measure tool, two clicks → `A–B · 160cm` at 1 square = 10 cm, row appears in the table as untagged/ungraded with tolerance `none` → prints as `—` | yes, the arithmetic is the grid's | no — an unnamed, unregioned point-to-point | naming is the person's |
| **drag a handle** | see §0.2 | — | — | Target 2 |
| middle handle semantics | a +40 px drag on the MIDPOINT of the 160 cm line committed `(17.3,22.4)–(22.5,22.4)` = **52 cm** — the handle sets the half-length to the cursor's distance from the centre, so grabbing the middle of a long line and nudging it collapses it | **wrong for a person**: the comment calls it "stretch from the middle", but a handle that forgets the original length destroys a measurement on the smallest motion | a cutter who nudged a 160 and got 52 would not notice in the table until too late | a midpoint handle that MOVES the line, or a stretch grip at the ends with the original length kept — §5 |
| `Body` tab · Place | 22 landmarks on the stand-in; drag left-shoulder `787,801 → 761,799`, hint `Storing the landmarks…` → after reload `762,…` and `6 landmarks stored with this specification` | yes, persisted (0067) | — | — |
| `Body` tab · Measure | inputs: `shoulder-width=47 bust=102 waist=86 arm=64 hip=98`; height, upper/under bust, thigh, leg length blank and marked **THIS SESSION ONLY** | honest | partly — the four session-only values vanish with the tab | a stored home for them (0068 widened `body_region`; the engine still says `region: null` for leg-length) |
| refuse `920` as a bust | while typing, `aria-invalid` and the refusal note render; **on blur both vanish and the field snaps back to `112`** with no trace that anything was refused | half — the refusal exists only while the field has focus | a typo that silently reverts is better than one that is stored, and worse than one that is explained | keep the refusal visible until the next edit — §5 |
| body-type presets | five presets, each `Apply → Confirm`; writes ordinary measurements (plus-size: `112/100/120/42/58`) | yes, and it says it writes | — | — |
| front / back views | back renders (`body-back` visible, 2 blades) | yes | — | — |
| curves | 17 handles; dragging `shoulder-slope` → `Storing the shaping…` (0065) | yes | — | — |
| custom points | seeded `Belt line · Centre · Circumference 88 cm · Torso, between waist and left hip`; adding one needs a click **on the body** — a click beside it is silently ignored (the form stays in "Click the body where … goes") | the placement rule is reasonable; the silence is not | — | say "that was not on the body" — §5 |
| reference (`Reference` tab) | upload (generated PNG), caption `Not the actor and not the body: a picture to read proportions from`, honesty note `Nothing on this page analyses the image`, girths `… are not read from a picture: a front image shows a width` | yes — the honesty text is exactly right | — | — |
| photo projection (`Live Body` tab) | upload, chest slider `112 → 110` → `deltas chest=−2cm`; the slider **writes through to the stored POM** (file header says so) — the printed sheet then reads chest 110 | as designed, but a "projection" slider that rewrites the actor's measurement is a decision a reader of the sheet cannot see | the sheet shows 110 which nobody measured | a visible "changed from the slider" mark, or a sandboxed slider — §5 question for techcodie |
| print sheet, full | header (house `Dev Atelier`, SAMPLE DATA note, kind `Size chart — generic sizes, not the measurements of ALEXEI.`), size chart with Grade/Tolerance/Notes, Body model table with provenance per row (`From "Chest" in the table above` / `Not measured` / `Not stored`), one block per garment with Body/Ease/Garment and `*`/`†` markers, fitting lines, Fitted by / Date, `password fields 0` | the fields are right; the provenance text is right | **the Tolerance column is the one figure a cutter works to and it carries no provenance** (Target 3) | tolerance source; the `—` POM row |
| print sheet, empty spec | `No measurements recorded.` | yes | n/a | — |
| print sheet, signed out | `Not signed in, so this measurement sheet is not printed …`, `password fields 0` | yes | — | — |
| `@media print` | renders (screenshot `39-print-full-media-print.png`), no sidebar | yes | — | — |
| `/characters/:id` form | 13 fields, `notes=Sample measurements — seeded demo data, not a real fitting.` | yes | — | — |
| deep links | unknown uuid → 200 with the spec list? (page renders the shell; the id is not found) · non-uuid → **404** | half — an unknown uuid should refuse as clearly as a non-uuid | — | §5 |
| 720 px viewport | `scrollWidth 720` — nothing scrolls sideways | yes | — | — |
| console | one `A tree hydrated but some attributes … didn't match` on the spec page in the first drive; **not reproduced** on three clean loads afterwards (`/tmp/body-hydration.mts`) — most likely the dev banner's "started 1m ago" relative time | observed once, unattributed | — | — |

### 0.2 · Target 2 — the reproduction attempt

Twenty minutes of deliberate dragging on the placed A–B measurement: four
middle-handle drags released inside the canvas, one released outside the SVG,
one released over the **side** canvas (split layout), one marker drag, one
no-step down/move/up, five synchronous `pointerdown/move/up` dispatched in one
task, on both views. Console watched for `endDrag reached`.

**What the console showed: `endDrag warnings: 2`**, both

```
[warning] [measurement-canvas] endDrag reached with nothing to commit — dragging=null, this canvas=front. The drop is being discarded.
```

and both immediately adjacent to `[Fast Refresh] rebuilding … done in 749ms`
— a Next dev HMR rebuild landing mid-gesture, which resets the canvas's React
state. That is one concrete way `dragging` becomes null between a pointerdown
and its pointerup: **the component holding the gesture was re-created while
the gesture was in flight**. Production has no Fast Refresh; it has every
other way a React subtree can remount.

**What the first drive also showed, and what it turned out to be.** Every
mouse drag reported `PATCH +0` and the stored coordinates never moved —
exactly the brief's symptom. An instrumented probe (`/tmp/body-drag-probe.mts`)
counting pointer events at the SVG and at the document found
`doc:pointerdown 1, doc:pointermove 8, doc:pointerup 1` and **nothing at the
SVG**: the driver had not scrolled the handle into the viewport, so the
pointer was below the window. **That was the driver's defect, not the
surface's.** With the handle in view: `svg:pointerdown:rect 1 … svg:pointerup:rect 1`,
`PATCH 200 {"startX":17.3,"startY":22.4,"endX":22.5,"endY":22.4}`, stored
`17.3–22.5`. The mouse path commits. Recorded because a reproduction that
proves the wrong thing is worse than none.

So after Phase 0 the discarded drop has one demonstrated mechanism (a remount
mid-gesture) and the structural fix is to make the gesture independent of the
component's lifetime — §3.

### 0.3 · `body-custom-points-ui.spec.ts:581`, from the captured trace

`/tmp/int2-red-2/…/trace.zip` opened and read, not re-run. Wall-clock anchor
`context-options.wallTime = 03:54:31.490Z`:

| when | what |
|---|---|
| +0.80 s | `mouseClick` placing the point |
| +0.83 s | `expect(custom-point-save).toContainText('Points stored', {timeout: 15000})` begins |
| **+85.3 s** | the same expect FAILS — `Received: "Points not yet stored."` — a 15-second expect that took 84 seconds to time out |
| 03:55:56.68 | the only `PUT …/custom-points/custom-1442b4…` is ISSUED, and is still pending (`status -1`) when the trace ends |

The hint read `dirty` the whole time because the 700 ms debounce never fired:
no timer fired for 84 seconds, and Playwright's own 15-second timeout did not
fire for 84 seconds either. Both the page and the test runner stalled — the
host at load 9–17 with 32 containers, not a defect in the save path (which is
`trigger → 700 ms → PUT → 'saving' → 'saved'` and nothing else). What the
spec can do about it: assert the structural fact (the PUT was sent and
answered) before asserting the words, so a stall reads as a stall — §3.

### 0.4 · What the driving changed in the demo org

Driving writes. The demo spec `Principal — service uniform` now holds: the
plus-size preset's measurements (`112/100/120/42/58` — the last preset
applied), chest `110` from the Live Body slider, a seventh POM `A–B` at
`(17.3,22.4)–(24.5,21.7)`, a replaced front reference, a bent shoulder curve,
a moved left shoulder, and its status flipped Finalized → Draft. **The demo
seed cannot put it back:** `pnpm dev --demo` on the already-seeded org fails
with

```
code: '23503'  detail: 'Key (reference_id)=(dec0de01-…0531) is not present in table "specification_references".'
  at scripts/seed-demo.mts:505
```

— the reference insert is `on conflict (specification_id, view) do nothing`,
so a replaced reference keeps its NEW id, and the marks are then inserted
against the seeded id. A seed that is not re-runnable after one upload is a
fixture defect (mine, from `dev/demo-seed`); fixed in §5, not here, because
Phase 0 changes no code.

### 0.5 · Baseline on `2905895`, every line from this run

| suite | runner line | duration · load |
|---|---|---|
| `pnpm typecheck --force` | `Tasks:    9 successful, 9 total` · `Cached:    0 cached, 9 total` | 45 s (log mtimes 20:38:22 → 20:39:07) |
| `pnpm build` | `Tasks:    5 successful, 5 total` · `Cached:    5 cached, 5 total` — cached by the earlier `pnpm build` this session that the worktree needed before `pnpm dev` could resolve `@costume/db/dist` | — |
| `@costume/screenplay-parser` | `Test Files  21 passed (21)` · `Tests  236 passed (236)` | 11 s |
| `@costume/llm` | `Test Files  8 passed (8)` · `Tests  216 passed (216)` | 3 s |
| `@costume/db` | `Test Files  8 passed (8)` · `Tests  537 passed (537)` | 11 s |
| `@costume/api` | `Test Files  56 passed (56)` · `Tests  887 passed (887)` | 111 s |
| `@costume/web` (3300/3301) | **`7 failed` · `861 passed (49.9m)`** | 20:41 → 21:31, load 12 → **35** → 16 |

The seven web reds, captured to `/tmp/body-red-0/` before anything was
re-run, and read:

| test | error text |
|---|---|
| `garment-fit.spec.ts:282` | `page.waitForURL: Test timeout of 90000ms exceeded.` |
| `garment-fit.spec.ts:329`, `:380` ×4 (chest, waist, hip, thigh) | `Error: write CONNECT_TIMEOUT localhost:5480` — the spec's own seed could not open a Postgres connection |
| `wardrobe-spend.spec.ts:315` | `scene-count never appeared, and the page was not merely slow.` |

Five of seven are the test runner failing to reach **the body stack's own
Postgres** while the host sat at load 35 (this driver, this dev stack, and
two other sessions' suites all running); the other two are 90-second
timeouts in the same window. None is this surface's code, and none is a
code failure at all on the evidence; they are rerun under the Phase 7 gate,
where the first action after any red is to copy, not to re-run.

**`body-custom-points-ui.spec.ts:581` passed in this baseline** (it is in the
861), consistent with §0.3's reading that the earlier red was a stall.

---

## 1 · The physical model, written down (Phase 1 — no code changed)

Method: `docs/parser-design.md` §9 — for every constant that carries physical
meaning, compute the quantity it implies in centimetres and check a real body
or garment has it. The reference figure is **168 cm** tall (`standardCm` for
`height`); `cmPerUnit` = 168 / (floorY − crownY) with crownY = neck − 0.11667
and floorY = ankle + 0.04667 (`body-engine.ts`), so **1 vertical frame unit = 187.0 cm** (`crownY 0.0483, floorY 0.9467`,
measured by `/tmp/body-vertical-numbers.mts` this session), i.e. the figure
stands 0.898 of its frame. Width constants are fractions of the frame WIDTH,
and the frame is 40in × 78in by default (`DEFAULT_FRAME`, `body-grid.ts`), so
1 width unit = 101.6 cm on the default grid — note the grid's own vertical
scale (198.1 cm per unit) differs from the engine's 187.0: the grid is a
photograph's frame, the engine's is the stand-in's, and the Body tab says so
(`"this reference is proportioned differently from a frame 102cm across and
198cm tall"`).

### 1.1 · The standard body (`body-measurements.ts`)

| id | standard | min–max refused outside | plausible? |
|---|---|---|---|
| height | 168 cm | 60–230 | adult median between the sexes; 60 admits an infant, 230 the tallest living people |
| shoulder-width | 39.5 cm | 20–70 | ordinary adult biacromial-ish breadth; 70 admits no human (biacromial max ≈ 50) — refused nothing it should, admits what it need not |
| upper-bust | 86 cm | 50–180 | ✓ |
| bust | 91.5 cm (36in) | 50–200 | ✓ — the 36in the whole product reasons in |
| under-bust | 76 cm | 45–180 | ✓ (a 36in/76 pairing is a C-cup band gap of 15.5 cm) |
| waist | 74 cm | 45–200 | ✓ |
| hip | 97 cm | 50–200 | ✓ |
| arm (shoulder→wrist) | 58 cm | 25–100 | ✓ |
| thigh | 56 cm | 25–110 | ✓ |
| leg-length (hip→floor) | 84.5 cm | 40–130 | derived from the figure: 0.452/0.898 × 168 = 84.47 ✓ |

### 1.2 · Girth sections (`SECTION_DEPTH` engine · `SECTION_ASPECT` croquis — same numbers where both have one)

k = half-depth / half-width. Perimeter factor F(k) is Ramanujan II on the unit ellipse, between 4 (ribbon) and 2π (circle): measured `F(1e-6)=3.9984`, `F(1)=6.2832`.

| region | k | F(k) | front width at standard C | implied depth | real body? |
|---|---|---|---|---|---|
| upper-bust | 0.78 | 5.580 | 30.6 cm | 23.9 cm | ✓ ribcage |
| bust | 0.78 | 5.580 | 32.6 cm | 25.4 cm | ✓ (chest depth of an adult 22–27 cm) |
| under-bust | 0.75 | 5.515 | 27.5 cm | 20.6 cm | ✓ |
| waist | 0.72 | 5.439 | 27.2 cm | 19.6 cm | ✓ (waist breadth/depth of a 74 cm waist ≈ 27/20) |
| hip | 0.78 | 5.580 | 34.6 cm | 27.0 cm | ✓ |
| thigh | 0.90 | 5.979 | 18.7 cm | 16.9 cm | ✓ near-round |
| neck (croquis only) | 0.86 | — | — | — | ✓ |
| shoulder (croquis only) | 0.46 | — | — | — | a shoulder is not a girth; used only to draw profile depth |
| knee / ankle (croquis only) | 1.0 / 1.05 | — | — | — | ✓ |

### 1.3 · The croquis's girth split φ (`GIRTH_SPLIT`) against the engine's implicit split

The engine holds k fixed, which is a split of φ = k/(1+k): bust 0.438, waist
**0.419**, hip 0.438, thigh 0.474. The croquis says waist **0.70**, chest 0.55,
hip 0.42, thigh 0.50, neck 0.50. At +2in on the standard body (`/tmp/body-girth-numbers.mts`, run this session):

| region | engine front width | croquis front width | difference |
|---|---|---|---|
| bust 91.5→96.6 | 34.41 cm | 34.05 cm | 0.36 cm |
| under-bust 76→81.1 | 29.35 | 28.95 | 0.39 |
| **waist 74→79.1** | **29.08** | **28.17** | **0.90 cm** |
| hip 97→102.1 | 36.37 | 36.43 | −0.06 |
| thigh 56→61.1 | 20.45 | 20.37 | 0.09 |

For waist 74→88 the engine widens the waist landmark by ×1.1892 (= C ratio), the croquis by ×1.0976. Two bodies.

The croquis's own perimeter approximation (perimeter ∝ a+b) is off by −0.26% at the waist and −0.07% at the bust against Ramanujan — small, but it is a second spelling of the perimeter the engine computes exactly.

### 1.4 · Vertical and landmark constants

| constant | value | implies | possible? |
|---|---|---|---|
| CROWN_ABOVE_NECK | 0.11667 | 21.8 cm neck-to-crown | ✓ (head height 22–24 cm) |
| FLOOR_BELOW_ANKLE | 0.04667 | 8.7 cm ankle-to-floor | ✓ |
| KNEE_Y / ANKLE_Y | 0.725 / 0.900 | knee 41.5 cm above floor, ankle 8.7 | knee height of a 168 cm adult ≈ 45–48 cm — **low by ~4 cm**; drawing-grade, and nothing a garment is cut from |
| HIP_Y 0.495, WAIST_Y 0.395, BUST_Y 0.285, SHOULDER_Y 0.205 | — | hip→floor **84.5 cm** (= the leg-length standard, by construction: `legCm 84.4675`), shoulder→hip 54.2 cm (`torsoCm 54.23`) | torso of a 168 cm adult ≈ 52–58 ✓ |
| NAPE_RISE | 0.2 × 0.11667 = 0.0233 | 4.4 cm | ✓ "about 5 cm" as the comment says |
| HEAD_ASPECT | 0.8 | head 0.8 as wide as high | ✓ |
| NECK_HALF_WIDTH | 0.042 | 4.3 cm half-width on the 101.6 cm frame | the ellipse the engine uses elsewhere gives a 39 cm neck a **6.7 cm** half-width (k 0.86) — the drawn neck is 36% narrower than its own section model says; drawing-grade, and the neck drives no garment figure |
| DEFAULT_BANDS halfWidth: shoulder .120, chest .108, waist .090, hip .110, thigh .105 | fraction of image width | `referenceHalfWidths` on the 101.6 cm frame: shoulder 12.2, bust 11.0, waist 9.1, hip 11.2, thigh 5.3 cm | the ellipse gives the standard girths half-widths of bust **16.3**, waist **13.6**, hip **17.3**, thigh 9.4 cm — the stand-in is drawn at **~0.67×** the width its own section model implies for its own standard girths. Not a defect in anything cut from (the bands only size the warp zone; RATIOS do the moving) but it is a third spelling of the body's width, after the engine's ellipse and the croquis's art constants |
| LIMB_RADIUS wrist .024 / elbow .030 / upper-arm .038 / thigh .052 / knee .040 / ankle .030 | fraction of frame width | `limbRadius` → Ø wrist 4.9 cm, elbow 6.1, upper arm 7.7, thigh 10.6, knee 8.1, ankle 6.1 (girth if round: 15.3 / 19.2 / 24.3 / **33.2** / 25.5 / 19.2) | wrist 15 cm girth ✓; **thigh 33 cm against a standard thigh girth of 56 cm**, knee 25.5 against the croquis's 36–38 — the stand-in's limbs are drawn at ~60% of their measured girth, the same 0.67× the torso bands show. Consistent with itself, and consistently not a body a tape would read |
| ARM_CLEARANCE | .014/.026/.036 | hand hangs 3.7 cm clear of the hip line | ✓ |
| REGION_REACH | shoulder .34, chest .18, waist .20, hip .24, thigh .20 (along the skeleton) | 66 / 35 / 39 / 47 / 39 cm of influence along the body | ✓ each ends where the comment's ladder says |
| MIN_TORSO_SCALE | 0.4 | torso may not be asked to be < 40% of 56.8 = 22.7 cm | ✓ a typo guard |
| MIN_SCALE / MAX_SCALE (croquis) | 0.65 / 1.6 | a drawn girth between 65% and 160% of baseline — a man's chest 65–160 cm | ✓ drawing limit, number never clamped |
| MIN/MAX_DEPTH_SCALE | 0.55 / 1.85 | — | ✓ |
| LEG_FALLOFF | knee .55, ankle .15 of the thigh's deviation | a thigh +20% → knee +11%, ankle +3% | ✓ |
| WARP CORE / OUTER | 1.35 / 1.15 half-widths | measured from demo photographs per the comment | ✓ measured, not estimated |
| MATCH_TOLERANCE_CM | 0.05 | half a millimetre | ✓ one decimal of a cm |
| CUSTOM_MEASUREMENT_BOUNDS | 0.5–300 cm | — | ✓ |
| FRAME_MIN/MAX_CM | 20–400 | — | ✓ |
| ASPECT_TOLERANCE | 0.05 | cells visibly not square above 5% | ✓ |
| BASELINES (croquis) man chest/waist/hip 100/86/100, woman 90/72/98, kid 64/58/66 | cm | ✓ ordinary sizing-chart figures; **the croquis's "regular" is not the engine's standard body (91.5/74/97)** — a third body |
| NATURAL_BEND | ±0.04–0.05 of a span | 4–5% bow on each outline edge | ✓ figure-drawing shape |
| SHOULDER_ROUND | 0.55 of arm thickness | — | ✓ |
| BODY_TYPES presets | slim 84/64/89 … plus 112/100/120 | all inside the refusal bounds; waist < hip on every preset; bust > under-bust on every preset | ✓ (asserted in Phase 2's impossibility test) |


### 1.5 · What the walk found, in one paragraph

The engine's girth model is sound and exact (Ramanujan II checked to 1e-6
against the elliptic integral in `body-engine.spec.ts`; every k between 0.72
and 0.9, every F(k) between 4 and 2π). The constants that are physically
loose are all DRAWING constants — the stand-in's torso and limb widths at
~0.67× of what its own ellipse says, a knee 4 cm low, a neck 36% narrow — and
none of them reaches a number a garment is cut from: every centimetre on the
sheet comes from `pomBodyCm`, `fitForPom` and `FIT_EASE_CM`, not from the
figure. **There are three reference bodies** (the engine's 168/91.5/74/97, the
croquis's three `BASELINES`, the photo's `DEFAULT_BANDS`) and **two girth
rules** (fixed-k scaling; a φ-split with a linearised perimeter). The second
is Target 1; the first is a transform that has to be named rather than
removed, because a man's, a woman's and a child's croquis are three different
drawings on purpose.

---

## 2 · Target 1 — one girth model (Phase 2)

### 2.1 · The question, and the answer

When a waist goes from 36in to 38in, where does the extra 5.08 cm of loop go?
A tape reads a perimeter; a front view shows a width; a profile shows a
depth; the change has to be divided. The engine divided it one way (the
section keeps its shape — a 5.56% loop is a 5.56% width), the croquis another
(70% of the change into depth — a 3.5% width), and `body-engine.ts` said so
in its own header. Two renderings of one body, **0.90 cm apart** at the front
of that waist, **9 percentage points apart** at 74 → 88 cm.

**The physical answer is the croquis's, made exact.** Across adult
anthropometry the abdomen gains girth predominantly front-to-back: the
breadth/depth ratio of the waist falls as the girth rises, which is why a
fitting needs the side view at all. The ribcage changes in both axes with a
little more in depth; the pelvis is skeletal and gluteal fat sits laterally,
so hips broaden more than they deepen; thighs, necks, knees and ankles are
near-round and divide evenly. The engine's fixed-shape rule was a split
nobody had chosen — φ = k/(1+k), 0.419 at the waist — and the croquis's
"perimeter ∝ a + b" shortcut was 0.26% off at the waist against Ramanujan.

### 2.2 · What both surfaces now do — `apps/web/lib/body-girth.ts`

One function. The section at a level is an ellipse (half-width a, half-depth
b) with Ramanujan II for its perimeter; the reference section is the standard
body's (a₀ = C₀/F(k), b₀ = k·a₀); a change moves (a, b) along a straight
line from (a₀, b₀) with Δb/(Δa+Δb) = φ, and the point on that line is the one
whose perimeter is EXACTLY the measured circumference (bisection, 1e-6 cm).
`girthSection(region, cm)` is the model; `girthFactors(region, from, to)`
is what every surface scales by:

| region | k | φ | φ the engine implied |
|---|---|---|---|
| chest, upper bust | 0.78 | 0.55 | 0.438 |
| under bust | 0.75 | 0.55 | 0.429 |
| **waist** | 0.72 | **0.70** | 0.419 |
| hip | 0.78 | 0.42 | 0.438 |
| thigh | 0.90 | 0.50 | 0.474 |
| neck · knee · ankle | 0.86 · 1.0 · 1.05 | 0.50 | — |

- **engine** (`body-engine.ts`): a circumference's width driver is
  `girthFactors(key, standard, value).width`; `projectedFrontWidthCm` is 2a.
- **croquis** (`BodySimulationPanel.tsx`): `axisScales(region, baselineCm,
  valueCm)` reads the same function; its own `SECTION_ASPECT` keeps only the
  non-girth drawing depths (shoulder 0.46) and its `GIRTH_SPLIT` is gone.
- **photo projection**, both paths: the Body tab's `photoWarp` inherits the
  engine's landmark widths; the Live Body tab's `buildWarp` (`body-warp.ts`)
  — a fourth path found by the run, still scaling bands by `current /
  reference` — now reads `girthFactors(...).width`.

**The transform between the surfaces, named.** Three reference bodies remain
on purpose — the engine's 168/91.5/74/97 standard figure, the croquis's
man/woman/kid `BASELINES` — and a man's, a woman's and a child's croquis are
three drawings by design. They are the SAME function evaluated at different
circumferences: the croquis's width at a man's 100 cm chest raised to 120 is
a(120)/a(100); the engine's at 91.5 → 120 is a(120)/a(91.5); and because
factors compose exactly (`girthFactors(x,y)·girthFactors(y,z) ===
girthFactors(x,z)`, asserted to 1e-12), the two differ only by the baseline
they are measured from, never by the model.

### 2.3 · The impossibilities, asserted before any table — `tests/body-girth.spec.ts`

| the rule cannot emit | asserted as |
|---|---|
| a section whose perimeter is not the circumference asked for | `|P(a,b) − C| < 1e-6 cm` at min, standard, mid, max, 36in and 38in of every engine girth, and at 0.6×/1×/1.6× of neck, knee, ankle — 45 sections, count asserted |
| a change whose depth share is not φ | `Δb/(Δa+Δb) = φ` to 1e-9 for all nine regions |
| a girth that widens while it shallows | both axes shrink for −2in, both grow for +2in |
| a perimeter factor outside a ribbon's and a circle's | `4·max(1,k) < F(k) ≤ 2π·max(1,k)` |
| a waist that quietly went back to shape-preserving | `φ_waist − k/(1+k) > 0.2` |
| a two-step change that differs from the one-step | composition to 1e-12 |
| a front wider than half the loop, or narrower than a circle's diameter | `C/π < 2a < C/2` |
| a preset whose waist is wider than its hip, round or across | every `BODY_TYPES` entry, in cm and in front width, inside every `[minCm, maxCm]` |

### 2.4 · The agreement, measured through the paths

- Model level: engine landmark ratio at the waist, 74 → 88, `= girthFactors('waist',74,88).width` to 1e-9, and `photoWarp`'s waist band carries the same number — while `88/74` is more than 0.05 away.
- In the browser (`body-girth.spec.ts`, last test): a man's croquis with one waist girth set to its 86 cm baseline, raised to 100; `data-metrics.waistW` ratio `= girthFactors('waist',86,100).width` to 3 places and `waistD` the depth factor; chest and hip untouched to 5 places.
- Every pre-existing spec that pinned "width ratio = circumference ratio" now pins the model's factor instead and names it: `body-engine`, `body-types`, `body-views`, `body-measurement-deformation`, `body-photo-follows-measurements`, `photo-body-simulation`, `body-custom-points-ui`, `body-simulation` (whose hand-copied `girthAxes` is deleted), `garment-fit` (the drawn gap for a fixed ease is now within 1% across bodies rather than equal to four places — a section's front does not widen perfectly linearly in its loop; the centimetres are exact and asserted on the row).

## 3 · Target 2 — the discarded drop (Phase 3)

### 3.1 · What it was

`MeasurementCanvas` held the drag in React state on the panel and ended it in
the panel's own `onPointerUp`. Anything that re-created the panel between
the press and the release — the section collapsing, a hot reload, any remount
— left the release looking at a canvas whose state said no drag was in
progress: `dragging=null`, the warning's exact text. The figure had moved
(the body simulation reads the live value through the parent, which was not
remounted) and nothing committed. Phase 0 reproduced it twice, both times
with a Fast Refresh rebuild landing mid-gesture.

### 3.2 · What is now impossible

The gesture belongs to the pointer, not the panel: it lives at module level
(`gesture`), its move/up/cancel handlers are WINDOW listeners registered at
pointerdown and removed at release, and the commit goes through
`panelHandles` — the handles of whichever instance of the panel is mounted at
the moment of release. React state is written only so the preview renders;
nothing reads it to decide whether a drag exists. One pointer at a time by
construction; a second press is ignored. `pointercancel` and window `blur`
end the gesture without a commit. The `console.warn` is gone because the
line it guarded is gone.

`tests/measurement-drag-commits.spec.ts` asserts the impossibilities, each as
the PATCH the server received with its coordinates and then the stored row:
a gesture spanning a remount of the whole canvas (the section collapsed and
re-expanded with the button still down — toggled by `dispatchEvent('click')`
so no synthetic release sneaks in); press/move/release dispatched in ONE
task with no render between; a release over the SIDE canvas committing to
the front measurement in front coordinates (clamped to x = 40, and the side
canvas still has no line); a release far outside every canvas; a cancelled
pointer committing nothing with the label back at 100cm.

### 3.3 · `body-custom-points-ui.spec.ts:581`

From the trace (§0.3) this was a host stall, not the save path. The spec now
waits for the write's own round trip — `addPoint` and the last edit of the
failing test await the `PUT …/custom-points/…` response (any status: the
test that provokes a refusal reads the status itself) — and then asserts the
words with the default timeout. A stall now fails as "no response in 30 s",
which is what it is.

---

## 4 · Target 3 — the sheet a tailor cuts from (Phase 4)

### 4.1 · Every figure, its source, and whether it is defensible

| figure | where it comes from | default? | the sheet says so? (before → after) |
|---|---|---|---|
| body value (size chart cell) | `specification_pom_values`, calculated as base + steps × grade or hand-set per cell; the base is typed by a person | no default — a POM is created with the value the two clicks measured | before: implied by the table note. **After:** provenance list, first entry |
| body value (character sheet) | the one stored value per POM | none | same |
| grade | `grade_increment_cm`, typed per measurement (placeholder "ungraded") | **none** — null prints `—` and every size reads the base | before: "—" with no meaning stated. **After:** "A dash is ungraded … No default is applied." |
| **tolerance** | `tolerance_cm`, typed per measurement (placeholder "none"); the API accepts 0–50 cm | **none** — null prints `—`, never ±0 | before: a bare `±1cm`, column header "Tolerance". **After:** header "Tolerance (±, as set)", each cell carries `data-source=person\|unset`, and the list says "this product has no default tolerance to apply" |
| ease | `FIT_EASE_CM[fit][region] × easeScale` — a configured table whose own header says "ALL OF IT IS A CONFIGURABLE DEFAULT. None of it is claimed to be a standard" — or an override on the garment (†) or on this costume (*) | a documented product default, labelled as one | before: `*`/`†` markers and "allowances are configured defaults for this garment and fit" in each garment block. **After:** the same, plus the provenance entry "stated as a default, not as a standard" |
| garment | `fitForPom`: body + ease, exact, rounded only at the `<td>` | derived | before: implied. **After:** "Derived: body + ease, exact … Never typed." |
| date in the header | `new Date()` at render | — | before: labelled **Date**, which reads as the fitting date. **After:** labelled **Printed**; the fitting date is the pencil line |
| Fitted by / Date | blank lines for a pencil | — | unchanged, by design |

The demo seed's uniform `1.00` tolerance on six rows remains what it is —
sample data, on a sheet that says SAMPLE DATA at the top — but it now prints
under a header that says "as set" and a list that says no default exists,
so a reader cannot take it for the product's number.

**What was NOT done, said plainly.** A tolerance a tailor works to has a
source beyond "a person typed it" — a house standard, a pattern block, a
fabric — and the schema has no column for that (`specification_poms` has
`tolerance_cm` and `notes`). Adding `tolerance_source` is a `packages/db`
migration (0080) and Ritik's call; the Notes column is where a person can
write it today, and the sheet prints Notes.

### 4.2 · Every figure in mono

`.print-sheet__value`, `.print-sheet__garment` and the new
`.print-sheet__figure` (grade, tolerance, body-model values, the fit tables,
the printed date) are set in `var(--font-mono)` — appended at the end of
`globals.css`, every token grepped in `:root` first (`--font-mono`,
`--ink-body`, `--ink-tertiary`, `--size-meta`, `--space-xs/md/lg`: one
definition each), prefix `print` already registered, built after the change.
`production-sheet.spec.ts` reads the COMPUTED font of every figure cell
(`toHaveCSS('font-family', /JetBrains Mono/)`), counts the provenance list's
five entries before reading its text, and pins the unset tolerance's dash and
`data-source=unset`. Two header expectations in `measurement-specs.spec.ts`
follow the renamed column.

`@media print`: controls hidden, rows unbroken, header row repeated, no
sidebar (the sheet route mounts no `PageShell`), `NoSessionPrint` with
`password fields 0` when signed out — all already asserted and re-run green.

## 5 · The surface (Phase 5)

Worked from §0.1's harsh list. One commit per piece.

| piece | commit | what changed | test |
|---|---|---|---|
| the demo seed is re-runnable | `b77d9c7` | marks look the reference up by (spec, view) | `pnpm seed:demo --no-analyse` on the driven database: exit 0, six marks on the replaced reference's id |
| keyboard-operable sketch handles | `871115a` | A/B markers and the middle handle take focus (`tabIndex`, `role=button`), move on the arrow keys by a tenth of a square (Shift: a square) and COMMIT each press through the same `onMovePoints` a drag's release uses; the middle handle translates both points; a focused handle draws the accent stroke (`:focus-visible` only, appended CSS) | `body-surface-polish.spec.ts`: each press asserted as the PATCH and the stored row; a non-arrow and an arrow at the grid's edge write nothing (count asserted); the accessible name follows the stored position |
| accessible names that make the visible claim | `871115a` | each panel is `role=group` named "`<view>` view: technical sketch grid, 1 square = `<scale>`" (+ "drawn over the uploaded reference photo" when one is) — the pill and the caption, spoken; each marker names its measurement, its letter and its grid position; the middle handle says what dragging and the keys each do | same spec |
| a refusal that stays | `edef897` | a refused measurement (920 as a bust) keeps its text and its reason after blur until the next edit; nothing is stored (`data-body` still carries the old value) | `body-surface-polish.spec.ts` and the rewritten end of `body-measurements.spec.ts:288` ("refused, not clamped" used to assert the revert) |
| custom-point placement "silently ignored" (§0.1) | — | **withdrawn**: `addCustomPoint` constrains any click onto the body and `toFrameSpace` only refuses when the frame is unmounted; the Phase 0 driver clicked before the placing state existed. Re-driven in §6 with the wait in place | — |

**Decided and not changed, with the reason.**

- *The middle handle collapses a long line on a small nudge.* It is the
  designed and tested "stretch from the fixed centre"
  (`measurement-specs.spec.ts:796`); from the keyboard it now TRANSLATES
  instead, which is the safe operation; the drag semantics are listed under
  "still not good enough" for techcodie to decide, not silently changed.
- *The Live Body slider writes the stored measurement.* The file header
  says so and the print sheet shows the result; a projection control that
  edits the actor is a product decision, listed in §8, not reversed here.
- *Canvases below a width.* The sketch row scrolls inside its own
  `overflow-x: auto` container (`.canvas-row`), so the page never scrolls
  sideways (`no-page-scrolls-sideways.spec` green at 720 px in §0); the body
  canvas is an SVG that scales with its frame. The zoom-clipping scar
  (§6 of the design doc) is already fixed by the figure-only transform.
  Nothing refuses below a width, and nothing needs to.
- *Three states.* The actor workspace has `actor-empty` / `actor-error`;
  Live Body has `body-sim-loading` / `body-sim-no-image`; the spec page has
  `ApiUnreachable` / `NoSession`, and the `failure-visibility` and
  `unreadable-is-not-empty` suites hold the roster and the list to it. The
  one bare string — `Could not load this specification.` on a non-404
  failure of the spec page — is listed in §8.

**And one defect the new model introduced and the run caught.** The first
`girthSection` threw for a circumference below the thinnest section the
split can reach; a side photograph calibrated in `actor-anchors.spec.ts:788`
produces a 20 cm chest, the photo workspace asks the engine for the body on
every render, the render threw and the workspace sat with its busy flag up —
green on the baseline, red twice in isolation on the new model. Fixed in
`305e5de`: below the floor the section scales down proportionally (positive,
exact perimeter, monotone), asserted on a sorted ladder from 1 cm to the
anchor for every region. Recorded because a model that is right about bodies
and wrong about a test's 20 cm chest would still have taken the surface down.

---

## 6 · Driven again (Phase 6)

Same driver, same demo organisation (as the Phase 0 drive left it), against
the branch at `b2aba2c` with the servers started by `pnpm dev` (the seed
having been re-run once through `b77d9c7`). Screenshots: **`/tmp/body-after/`**
(43 PNGs, `drive.log`, `console.log`, `results.json`). **`48 ok / 0 failed ·
endDrag warnings: 0 · PATCH /poms/: 47`** (Phase 0: 44 ok / 2 failed, 2
warnings, 29 PATCHes — the two failures were the driver's own `__name`
helper, since replaced by string-evaluated gestures).

### 6.1 · Before and after, same harsh standard

| feature | before (§0.1) | after | could a tailor cut from it now? |
|---|---|---|---|
| drag a handle — 8 mouse variants (middle ×4, outside the SVG, over the SIDE canvas, marker, no-step) | not measurable by the first driver; the probe showed every variant commits when the pointer is on the handle | **`PATCH +1` on every one of the eight**, `warn +0` throughout | the move a person makes is the move that is stored — yes |
| press/move/release in ONE task | not run (driver error) | `dispatched; warn +0, PATCH +1`, then `×5 → PATCH +5` | — |
| keyboard | no keyboard path at all | `focused=true · name "A-B, point B at 21.3, 20.8. Arrow keys move it a tenth of a square; Shift, a whole square." · PATCH +4` for ArrowRight ×3 + Shift+ArrowDown | a point can be set to the tenth of a square without a mouse — yes |
| stored coordinates after the drags | `(11.9,22.4)–(27.9,22.4)`, never moved (the driver's fault) | `A: (17.5,21.2)–(21.6,21.8)` — every drag and key press landed; the new `C–D` placed this run at `(11.9,22.4)–(27.9,22.4)` is untouched | yes |
| refuse 920 as a bust | refusal visible while typing, **gone on blur**, field snapped back to 112 | while typing `"Larger than any body this could describe — check the unit."` · after blur the **same text**, `aria-invalid=true`, field still `"920"`; stored bust unchanged | a typo is seen, not stored — yes |
| fitting croquis | `6 of 11 regions measured`, callouts; width by the croquis's own split | same screen; the drawn widths now come from `body-girth.ts` (chest 110 ✧ / waist 100 ✧ / hip 120 ✧ clamped on this plus-size body, numbers unaffected) | the drawing agrees with the engine and the photograph — the number was always the table's |
| custom point add + reload | not placed (driver clicked before the placing state existed) | `hint after click "Points not yet stored." · 2.5 s later "Points stored with this specification." · after reload: Belt line, Pocket opening` | — |
| landmark drag + reload | persisted | `762,801 → 736,799 · after reload 737,…` persisted | — |
| curves | `Storing the shaping…` | `Shaping stored with this specification.` | — |
| print sheet, full | tolerance `±1cm` with no source; header "Date" | `8 POM rows` (the two sketch measurements added by driving print as `—`/`—` grade and tolerance), header `Tolerance (±, as set)`, provenance list, figures in mono, `Printed`; `password fields 0` | the tolerance column says what it is — **yes, as far as the schema allows** (§4.1) |
| print sheet, empty | `No measurements recorded.` | same, header now `Tolerance (±, as set)` | n/a |
| deep link, unknown uuid | `200` with the page shell — read as "the shell, id not found" | **the shell rendered "API UNREACHABLE · Cannot reach the breakdown service · Start the API, then reload"** for a specification that does not exist: `notFound()` throws, and the page called it inside the `try` whose `catch` exists for a dead API. Fixed in the Phase 6 commit; the API had answered and the page said it had not | — |
| deep link, non-uuid | 404 | 404 | — |
| 720 px | no sideways scroll | `scrollWidth 720` | — |
| console | one hydration mismatch, not reproduced on clean loads | the same message once more on the spec page (full args captured this time; the diff is in object arguments the console does not stringify) — **still unattributed**; see §8 | — |

### 6.2 · The reproduction attempt, repeated

Twenty-one gestures across both canvases, four release targets, one
synchronous storm, one keyboard pass: **zero** `[measurement-canvas]`
lines in the console (the line no longer exists), 47 PATCHes, and the stored
row moved every time it was meant to. Phase 0's two discards were Fast
Refresh rebuilds mid-gesture; this drive ran under the same dev server with
the same rebuilds and lost nothing.

---

## 7 · The gate (Phase 7)

On `7badaf1`, own stack and ports, every line from this run
(`/tmp/body-g-*.log`; durations from the logs' own timestamps, the suite's
`Duration` line where it prints one). 35 containers up; load **10.8 at start,
25.8 at the worst of the web suite, 12.3 at the end**.

| step | runner line | duration · load |
|---|---|---|
| `pnpm typecheck --force` | `Tasks:    9 successful, 9 total` · `Cached:    0 cached, 9 total` | 65 s |
| `pnpm build --force` | `Tasks:    5 successful, 5 total` · `Cached:    0 cached, 5 total` | 43 s |
| `@costume/screenplay-parser` | `Test Files  21 passed (21)` · `Tests  236 passed (236)` — **unchanged** from the baseline | 7 s (`Duration  11.66s` in-suite) |
| `@costume/llm` | `Test Files  8 passed (8)` · `Tests  216 passed (216)` — **unchanged** | 2 s |
| `@costume/db` | `Test Files  8 passed (8)` · `Tests  537 passed (537)` | 13 s |
| `@costume/api` | `Test Files  56 passed (56)` · `Tests  887 passed (887)` | 92 s |
| `@costume/web` (3300/3301) | **`3 failed` · `887 passed (43.8m)`** — 890 tests on the branch (868 on the baseline: +22 across `body-girth`, `measurement-drag-commits`, `body-surface-polish`, `production-sheet`) | 23:06 → 23:50, load 10 → 25 |
| `pnpm test:no-skips` | parser `21 files, 236 tests, 0 skipped (6s)` · llm `8 files, 216 tests, 0 skipped (1s)` · db `8 files, 537 tests, 0 skipped (8s)` · api `56 files, 887 tests, 0 skipped (77s)` · web `89 spec files, 890 tests collected, 0 skipped` · `every test file produced a result, and nothing skipped` | 94 s |
| `pnpm test:no-empty-tasks` | `every one of 5 turbo tasks has an implementer` | 1 s |
| `pnpm corpus` | `CORPUS GREEN — boundaries, characters, hard assertions and per-scene fields` | 2 s |
| `pnpm corpus:lint` | `CORPUS LINT CLEAN` | 0 s |
| `pnpm corpus:mutate` | `GUARDED: 19 of 23, 4 allowlisted gap(s), 0 unexpected` | 5 s |
| slim worktree (`--no-optional`, detached at `7badaf1`, removed after) | `install exit=0 in 22s` · `canvas dirs in .pnpm: 0` · `ls: node_modules/canvas: No such file or directory` · `corpus exit=0 in 2s` · `CORPUS GREEN` | 27 s |

**The three web reds, captured before anything was re-run
(`/tmp/body-red-gate/`, 11 entries) and read:** all three are
`costume-layers.spec.ts` (`:521`, `:643`, `:834`), all three
`page.waitForResponse: Test timeout of 90000ms exceeded.` on a PATCH the
page had issued — the server not answering inside 90 s during the
23:20–23:25 window when the load average read **25.8**. No assertion about
geometry fired; the layer tests that did reach their assertions passed.
Re-run alone at load 9.2, straight after: **`16 passed (2.6m)`**
(`/tmp/body-g-rerun-layers.log`). Both results are reported; the first is
the host, and this document has said so about every red it hit.

**Parser and llm did not move**: 236 and 216, the same lines as §0.5.

---

## 8 · Handover — judgeable in five minutes

### 8.1 · The three targets

| target | what it was | what it is now | the test that holds it |
|---|---|---|---|
| **1 · two surfaces, one body** | the engine held a girth section's shape fixed (a +5.6% loop = +5.6% width), the photo projection inherited that, and the croquis sent 70% of a waist change into depth with a linearised perimeter — 0.90 cm apart at the front of a 36 → 38in waist, 9 points apart at 74 → 88 cm | one model, `lib/body-girth.ts`: an exact-perimeter ellipse with a stated anatomical depth share per region (waist 0.70, chest 0.55, hip 0.42, round sections 0.50); the engine's drivers and projection, the croquis's axis scales and BOTH photo projections read `girthFactors()`; three reference bodies remain and are the same function at different circumferences — the transform, named (§2) | `body-girth.spec.ts`: the model's impossibilities (exact perimeter at every bound, depth share = φ, composition exact, every preset a body, the floor) and the agreement — engine landmark, `photoWarp` band and the croquis's `data-metrics` for one waist change all equal `girthFactors().width`; twelve other specs re-pinned to the model by name |
| **2 · the discarded drop** | a drag's state lived on the view panel and ended in the panel's own `onPointerUp`; any remount between press and release discarded the drop (`dragging=null`), and a permanent `console.warn` watched for it | the gesture belongs to the pointer: module-level state, window listeners from pointerdown to release, the commit routed through whichever panel instance is mounted at release; `pointercancel`/blur end it without a commit; the warn is gone (§3) | `measurement-drag-commits.spec.ts`: a drag spanning a remount of the whole canvas, press/move/release in one task, a release over the other view, a release outside every canvas, a cancelled pointer — each as the PATCH received and the row stored |
| **3 · can a tailor cut from the sheet** | the fields were right; tolerance and grade printed with no provenance, "Date" read as the fitting date, figures in the body face | per-column provenance on the paper (entered / configured default stated as a default / derived; what a dash means), `Tolerance (±, as set)` with `data-source=person\|unset`, `Printed`, every figure in mono (§4) | `production-sheet.spec.ts`: the five-entry list counted before read, the unset tolerance's dash and source, the computed font of every figure, the label |

### 8.2 · The physical model

§1 in full. The headline: the engine's girth arithmetic is exact
(Ramanujan II to 1e-6 against the elliptic integral, every k in 0.72–0.9, F(k)
in (4, 2π)); every physically loose constant is a DRAWING constant (the
stand-in's torso bands and limb radii at ~0.67× of its own ellipse, a knee 4 cm
low, a neck 36% narrow) and none reaches a figure a garment is cut from.

### 8.3 · Where the screenshots are

`/tmp/body-before/` (Phase 0, 43 PNGs + logs) and `/tmp/body-after/`
(Phase 6, 43 PNGs + logs); captured test evidence in `/tmp/body-red-0` …
`/tmp/body-red-8` and `/tmp/body-red-gate`. Nothing under `/tmp` is in the
repository, by rule.

### 8.4 · For Ritik — nothing of his was touched

No file under `packages/**` or `apps/api/**` changed on this branch (verify:
`git diff --stat 2905895..HEAD -- packages apps/api` is empty). Two things
are his call, raised rather than built:

1. **`tolerance_source`** (and a grade source) on `specification_poms` —
   migration 0080 — so a tolerance can say *house standard / block / fabric /
   fitting* rather than only "a person typed it". The sheet prints Notes
   today, which is where that goes until a column exists.
2. **Height, leg length, upper and under bust** are session-only on the
   Measure panel because the engine still records `region: null` for leg
   length and the two bust bands bind only through 0068's widened
   vocabulary; whether leg length gets a stored home is a schema decision.

### 8.5 · What is still not good enough

*(As handed over. §9 takes the list item by item afterwards.)*

- **The middle handle collapses a long line on a small nudge** (§0.1, §5):
  grabbing the midpoint of a 160 cm measurement and moving 40 px commits
  52 cm, because the handle sets the half-length to the cursor's distance
  from the centre. It is designed, documented and tested behaviour
  (`measurement-specs.spec.ts:796`), the keyboard path now translates
  instead, and the drag semantics are left for techcodie to decide — but a
  cutter who did this would not see it until the table. A stretch grip that
  keeps the original length and grows by the DELTA from the grab point is
  the obvious alternative; it changes a tested contract.
- **The Live Body slider writes the actor's stored measurement** (§0.1).
  By design, and the sheet then prints a chest nobody measured with no mark
  saying it came from a slider. A `source` on the measurement would fix it;
  that is the same 0080 conversation.
- **The croquis's three reference bodies are still three bodies**: a man's
  100/86/100 "regular" is not the engine's 91.5/74/97 standard. One function
  now, but a reader of the two screens still sees two baselines, and nothing
  on the croquis says which body its "Default" rows are.
- **The hydration mismatch on the spec page** is observed (twice, once per
  drive) and unattributed: the console's object arguments do not stringify
  through the driver. It is most likely the dev banner's relative "started
  Nm ago"; it needs a reproduction with the React dev overlay open.
- **The spec page's non-404 failure** renders a bare
  `Could not load this specification.` string — the one state on the surface
  that is not a panel.
- **`actor-anchors.spec.ts:788` depends on a 20 cm chest** produced by a
  side photo calibrated at 60 cm over 0.6 of the image. The model now floors
  rather than throws, which is correct for the surface; the fixture is still
  asking for a chest no body has, and the spec does not say so.
- **The drawn width is the model's and the figure is schematic.** Nothing on
  the croquis or the photo projection is a pattern piece. The number a tailor
  cuts from is `body + ease` from the table, and the sheet now says so; the
  picture is a check on the number, not the number.
- **Tolerances in the demo seed are a uniform ±1 cm** on six rows — sample
  data under a SAMPLE DATA header, but a reader of the demo will still see
  six identical tolerances that no fitting produced.
- **Host load.** Every suite in this document ran beside two other sessions'
  suites and 32–35 containers at load 8–35. The counts are real; the
  durations are this machine's on this evening, not the suite's.

---

## 9 · Follow-up, 2026-10-24 — the §8.5 list, item by item

### 9.1 · Fixed

| §8.5 item | what it is now | the test that holds it |
|---|---|---|
| **the middle handle collapses a long line on a small nudge** | the middle grip keeps the line's length and changes it by the drag's travel ALONG the line from where it was grabbed — toward the end point lengthens, toward the start shortens. The half-length is floored at one step and capped where either end would leave the grid, so a line can no longer collapse, flip end for end, or leave the sketch. Its accessible name says which way lengthens | `measurement-specs.spec.ts`: "a small nudge on the middle handle of a long line changes it by the nudge, not to it" and "pushing the middle handle far past A shortens to one step, never collapsing or flipping the line"; `body-surface-polish.spec.ts` reads the name |
| **nothing on the croquis says which body its "Default" rows are** | every unmeasured row prints the figure the drawing uses (`Default · 86cm`), and one line beneath names the build — an average adult man's, adult woman's or child's build from ordinary sizing charts, nobody's measurements, and not the measurement table's standard body. A knee or ankle drawn following a measured thigh (`LEG_FALLOFF`) says `Follows thigh · <figure>` instead, because its figure is not the build's. The two baselines still differ; what changed is that the croquis now says so. The longer values made the two-column legend break most rows at 390 px, so it drops to one column when a row would not fit: measured with a throwaway script, one column at 390 and 480 px and two from 768 px, in cm and inches, with no row wrapping and no sideways scroll | `body-simulation.spec.ts`: "a default row shows its own figure, and the panel names the build it comes from" and "a knee or ankle drawn from a measured thigh says so, with the figure it is drawn at" — the second against the row's own `data-drawn-cm`, not the falloff shares |
| **the bare `Could not load this specification.`** | that sentence was on the print sheet. A server that is down now gets the workspace's unreachable panel; any other refusal gets a panel saying what the server answered, with the way back to the specifications | `production-sheet.spec.ts`: "a sheet the server refuses is a panel that says so, never a bare sentence"; `unreadable-is-not-empty.spec.ts` now takes the database down under the sheet too |
| **(found while closing the row above) the spec page called a 5xx a 404** | a 5xx fell through to `notFound()`, so a specification that exists read as one that does not — the inverse of the Phase 6 defect, and as false. It now gets the unreachable panel through `lib/proxy`'s `unreadable()`, like every other page | `unreadable-is-not-empty.spec.ts`: the spec page and its sheet, with a specification seeded before the outage so "missing" cannot pass for "failed" |
| **`actor-anchors.spec.ts` asks for a 20 cm chest** | the side-photo chest is marked from 0.1 to 0.9 of the image, about 80 cm at the same calibration, and the test says why | "front and side keep their own marks" |
| **(found while verifying) two autosave tests slept, then reloaded** | "a discrete control survives a text edit typed straight after it" went red with the name lost. Its trace: the fixed `waitForTimeout(2_000)` took about 29 s of wall time on a stalled host, the 700 ms debounce fired just as late, and the reload began 51 ms after the name's PATCH left — the server was read before the save landed. Both tests now wait for the header's own badge to read Saved, which it does only when no header field is unsent or in flight; the badge gained `data-testid="spec-header-save"` for it. A save the code never sends still fails them, however long they wait | the two tests themselves, in `measurement-specs.spec.ts` |

### 9.2 · The hydration mismatch — not reproduced, and the suspect cleared

- **The dev banner cannot cause it.** `DevBanner` renders nothing on the
  server and nothing on the first client render; it waits for its own
  `/api/dev-login` probe. §8.5's "most likely" is withdrawn.
- **The reproduction it asked for was run**, against `next dev` with React's
  development build, printing every console error and warning with its
  arguments and source location: three loads of a new specification, then
  eight across both demo specifications (`pnpm seed:demo`, the organisation
  the drives used) at device scale 1 and 2. **No hydration message on any of
  them.** The only console error was the dev-login probe's 404 from a server
  without the shim, which is that route's documented answer.
- **The render path holds nothing that differs between server and browser:**
  no browser storage, no `window` or `document` read during render, no
  server-only environment variable read in a client component, no
  runtime-default locale formatting, no randomness and no clock read in
  render. The canvas colour and pixel-ratio reads are inside effects and
  drawing callbacks, which run after hydration.
- **What is left is the drive itself.** §6.2 records Fast Refresh rebuilds
  during the drive, and a rebuild that lands between the HTML and the client
  chunk produces exactly a one-off mismatch that a clean load cannot repeat.
  That is a reading, not a proof: reopen this with a reproduction rather than
  a suspect.

### 9.3 · Still open, and why

- **The Live Body slider writes a measurement with no source**, and the
  **tolerance has no `tolerance_source`**: both are migration 0080 (§8.4),
  which is Ritik's to decide. Nothing here changed.
- **The figure is schematic.** That is a statement of what the picture is,
  and the sheet already says it; it is not a defect to close.
- **The demo seed's uniform ±1 cm tolerances** stay. They are sample data
  under a SAMPLE DATA header, and varying them would only invent a different
  set of tolerances nobody measured.
- **Host load** is unchanged; durations below are this machine's, under it.

### 9.4 · The runs

The runner's own lines. `tsc --noEmit` on `apps/web` exits 0 with no output.

| run | on | the runner said |
|---|---|---|
| every affected file, final | `f3fd518` | `226 passed (6.3m)` |
| `unreadable-is-not-empty.spec.ts`, alone (it takes the database down) | `f3fd518` | `2 passed (36.3s)` |
| the same, with the spec-page fix reverted | `f3fd518` minus that one file | `1 failed` — on `/measurements/specs/<id> must say the read failed`, which is the point |

**And the reds on the way, every one read before it was re-run.** The same
226 tests ran on `f3fd518` an hour earlier as `39 failed · 20 did not run ·
167 passed (48.2m)`: thirty-one test timeouts, two `write CONNECT_TIMEOUT
localhost:5497` from Postgres itself, a teardown timeout, and waits that ran
out on a save, an image, a mode switch and a parse that never answered. An
earlier pass gave `12 failed · 181 passed (1.1h)` in the same shape, and just
after it the Docker VM was at 255% CPU with about 60 MB of memory free. Twice
the web server's build did not finish inside its 180 s limit. Captured each
time before the re-run; the
traces that were read (the autosave red in §9.1, a photo upload whose image
GET never answered after a 22.9 s specification create) show a stalled host,
not a defect. A suite on this machine at that load is a measurement of the
load.
