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
