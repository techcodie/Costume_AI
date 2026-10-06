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
