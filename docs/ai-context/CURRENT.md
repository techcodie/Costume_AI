# CURRENT — CostumeAI

**Read this first.** This file and the latest dated checkpoint in this
directory are the persistent record of what is actually built, verified
against the real repository state rather than recalled from memory. If this
file and the code disagree, the code is right — update this file.

## ⚠ PRODUCT DIRECTION, as of Phase 12 (2026-10-10) — read before planning any new work

The teacher gave direct feedback that changes priority ordering for
everything after this point: **output quality and functional
correctness first; UI polish and feature expansion second.** Verbatim
feedback and the full audit are in [2026-10-10.md](2026-10-10.md)'s
"Phase 12" section. **Phase 13 built the first real piece of this** —
true per-region garment recolouring — **Phase 14 built a real way to
MEASURE output quality** and used it to find and fix one real defect
in Movie Merchandise's embroidery panel, **Phase 15 confirmed and
fixed the SAME class of defect in Embroidery Studio proper**, **Phase
16 fixed a real print-compositing defect in the EXPORT** (a print
painting past the garment's own silhouette), and **Phase 17 completed
that fix for the LIVE PREVIEW too** — the same silhouette clip, via a
CSS mask built from the same garment asset the canvas already draws,
so what a designer sees on screen and what downloads now agree at the
garment's own edge. **Phase 18 audited the real AI-generation workflow
end to end, confirmed it is already complete and tested, and closed a
real security gap on the endpoint that spends money generating an AI
image** — three `design-requests.ts` routes with no project filter,
only org-level RLS, flagged by an earlier audit and left unfixed until
now. **Phase 19 widened that audit across `apps/api`, confirmed the
identical gap on `GET`/`PATCH`/`DELETE /v1/merchandise/designs/:id` —
the single most severe instance found (`DELETE` was real, irreversible
data loss across a project boundary on a saved, AI-customised design)
— closed it, and recorded seven further confirmed-but-unfixed route
clusters in a prioritised release-gap register** rather than attempt
to close all of them in one phase. **Phase 20 closed all four P0
clusters the Phase 19 register had left open** — `costumes.ts` (Scene
Studio's own core resource, the highest blast radius in the register),
moodboard image/annotation routes, and merchandise products/
collections/bundles — each with the identical required-`projectId`
pattern, flagged for Ritik's review, regression-tested, with a full
e2e run confirming no regression (one unrelated failure in
techcodie's own active body-simulation territory, reported not fixed).
**Phase 21 closed the three remaining P1 findings** (board rename,
character read/write exposure — worse than described, a genuine
cross-project WRITE — and a from-scratch full audit of `scripts.ts`/
`measurement-specs.ts`), **found that audit's true scale is 49
confirmed defects, far beyond the register's estimate, and fixed only
the single most severe one**: `GET /v1/scripts/:id/analyse` bypassed
even ORG-level RLS entirely via a process-wide in-memory job map — a
cross-**organisation** leak, categorically worse than any prior
finding. The other 48 are escalated to a new P0 handoff for a
dedicated future phase rather than mechanically rewritten in one
sitting. **A real regression was caught by the full e2e suite before
anything was committed**: two server components calling the backend
directly, bypassing the Next.js proxy this session otherwise relies
on — found, fixed, and the affected specs re-run clean. The
previously-unrelated e2e failure in techcodie's territory also passed
cleanly this phase, confirming it was transient. Placeit.net-level
PHOTOREALISTIC
print/embroidery placement and activating real AI editing against a
photographic reference still do not exist; the blocker on answering
THAT with evidence (not architecture guesses) is still that no
`IMAGE_API_KEY`/`OPENAI_API_KEY` is configured anywhere in this
worktree, so the two validation spikes that already exist
(`scripts/swatch-probe.mts`, `scripts/print-placement-probe.mts`) have
never been run. **Phase 22 closed all 49 confirmed project-scoping
defects Phase 21's audit found and escalated** — 32 in `scripts.ts`
(including `GET /v1/images/:id`) and 17 in `measurement-specs.ts` — the
single largest remaining P0 item in the register. Every route now
requires a `projectId` query parameter checked directly against the
resource's own project, the identical pattern Phases 10/18–21 already
established. Fifteen new `apps/api` regression tests across two new
"project isolation" describe blocks. The full e2e suite's first run
reported 4 failures; one was a real, expected test-literal update (a
source-text assertion needed updating to match the corrected URL this
phase's fix added); the other three were bare 90-second timeouts during
a run that took 1.4 hours against a 19.9-minute baseline while a second
Playwright batch ran concurrently on the machine — verified
environmental by re-running all three affected spec files in isolation
clean (101/101), then confirmed by a full clean re-run (649/649,
21.4m) matching Phase 21's baseline exactly. No confirmed critical
cross-project write or deletion vulnerability remains open. **Phase 23
was the first frontend-only phase since this direction note was
written** — a hands-on audit (real dev stack, driven in a browser, not
just read) of merchandise customisation, the AI-concept/design-request
path, and saved-design discovery found every control in that journey
already working correctly, with honest failure states throughout
(including the exact "no provider key configured" message for AI
generation this product direction section has flagged as blocked since
Phase 18). The one verified, scoped visual-quality gap — the garment
body was a flat gradient with no texture, next to print/embroidery
compositing that already had real shadow/light treatment — was closed
additively: a woven-cotton texture and a soft sheen, both clipped to
the garment's own silhouette, with zero changes to the shared
embroidery compositor. True Placeit-level photorealism is still open,
for the same reason it has been since Phase 13: it needs either live
AI image generation (same missing keys) or a materially larger
rendering pass than one additive phase should attempt. **Phase 24 is
the final integration and release-acceptance phase.** It closed the
two real infrastructure/layout gaps Phase 23 reported rather than
fixing: the local-dev MinIO blocker turned out to be upstream
-permanent (MinIO Inc. archived the open-source server entirely in
2025 — confirmed via `dl.min.io`'s own HTTP 410 message, and quay.io's
anonymous-pull token now carries zero actual grant, reproduced
directly against the registry API) and was resolved with a human
-approved, digest-pinned, independently-verified community mirror, the
same fix applied to CI; the sub-768px overflow traced to ONE universal
cause (the dev banner's un-wrapped flex row, identical on every page)
rather than many, fixed with one CSS property, with the remaining
smaller sub-640px issues correctly identified as the Sidebar's own
deliberate fixed width and deferred rather than chased into a broad
responsive redesign. Phase 23's rendering changes, the full merchandise
/AI-concept/saved-design journey, and the entire product were
re-verified clean: 651/651 full e2e, zero failures.

## Where things stand (as of 2026-10-20, Phase 57)

- **Worktree**: `/Users/anshbaheti/costume-ai-moodboards`
- **Branch**: `web/moodboards`
- **HEAD**: check `git log -1` rather than trusting any line here.
- **Latest checkpoint**: [2026-10-20.md](2026-10-20.md), "Phase 57"
  section — closed the one real gap a realism audit found: neither
  compositor had anything to clip a design to on a real photographed
  garment (no alpha channel on a JPEG), so a design dragged past the
  edge rendered on the photo's own background — a known v1 limitation
  since Phase 56, made an explicit requirement by the user this phase
  ("must not go out from the t-shirt"). Audited the stitch renderer
  first and found it already convincing (a true stitch-based preview,
  not a filter effect) — one apparent defect (a thin bar reading flat)
  was a self-caught false lead, disproven by re-rendering it alone at a
  larger size. Built real alpha silhouettes for both garment photos,
  two different techniques for two different failure modes measured
  directly: a four-direction local-reference scan for the white tee
  (overlapping shirt/background luminance defeats any global
  threshold), a two-condition colour-cast classifier for the grey tee
  (its brick background is near-perfectly neutral while the heathered
  shirt consistently reads greener and darker — a scan-based approach
  failed there instead, broken by the brick's own mortar-line texture).
  Added the matching `destination-in` silhouette clip to
  `composeOnGarment` (`EmbroideryPlacement.tsx`), mirroring the pattern
  `composePrintOnGarment` already had since Phase 16/17 but which never
  actually engaged against an opaque photo. Verified live, not just
  asserted: a design dragged well past the sleeve/hem on both photos,
  in both Embroidery Studio and Movie Merchandise, renders fully
  invisible rather than spilling onto the backdrop; a design straddling
  the grey tee's own hem line is cut precisely at the real edge, not a
  bounding box. `tsc` clean, `next build` clean (dev stack stopped
  first, restarted after, confirmed healthy on 3192/3193). 126 passed
  (4.4m), run once, zero failures. No `apps/api`/`packages/db`/
  protected file touched. Both garment photos re-licence-documented as
  PNGs with the background now a real edit (not merely a resize),
  explicitly permitted under both photos' own licence terms.
- **Previous checkpoint**: [2026-10-19.md](2026-10-19.md), "Phase 56"
  section — the first real photographed garment bases this product has
  ever shipped, in Embroidery Studio specifically. Directed by the user
  after a planning discussion that corrected a real misconception
  (Placeit.net uses its own photo library, not user uploads): static,
  bundled t-shirt photos (not a user-upload feature, which stays
  explicit future work), licensed for SHIPPING (Pexels License —
  commercial use, no attribution required, modification explicitly
  allowed — a stricter bar than Phase 53's CC BY-SA local-benchmark
  -only fixtures). Succeeds where Phases 32-36 stayed blocked by
  sidestepping their hard requirement entirely: that effort needed ONE
  photo with enough lighting range to survive being recoloured into
  every colour; sourcing a SEPARATE photo per colour removes the
  requirement outright. Sourced and visually vetted one by one (not
  trusted from text descriptions — a CGI-style full-print render and a
  V-neck tunic miscategorised as a t-shirt were both caught and
  rejected this way): two accepted, white and black, out of a requested
  5-6; grey/navy/red-maroon searches this phase found nothing clean and
  freely-licensed, reported honestly as incomplete rather than forced.
  `EmbroideryPlacement.tsx` gains an optional `garmentSrc` prop (default
  unchanged) — the existing `composeOnGarment` needed no change at all,
  since it already treats its `garment` parameter as "whatever image
  was loaded." `EmbroideryStudio.tsx` adds a three-way picker
  (illustration/white/black) with an honesty caption that differs by
  choice, confirmed correct by reading the save handler directly:
  `garmentChoice` is NOT part of the persisted `config.embroidery`
  payload, so the caption's "not yet saved" claim is true, not assumed.
  One new permanent test (picker switching, fabric-colour sampling
  calibrated against the real photos, honesty-caption text, embroidery
  surviving every switch) — writing it surfaced and fixed three of its
  own authoring bugs (a wrong canvas testid for the view, a wrong
  colour assumption about a sample point that was actually the badge's
  own gold centre, fixed by asserting colour spread rather than a
  specific hue). `tsc` clean, `next build` clean (dev stack stopped
  first, restarted after, confirmed healthy on 3192/3193). 126 passed
  (3.3m), run once, zero failures. No `apps/api`/`packages/db`/
  protected body-simulation file touched — both photos are static
  bundled assets, the identical pattern the pre-existing
  `garment-front.svg` already used, so zero backend change was needed
  to ship them. The two human-approval gates
  (`photographic-garment-asset-brief.md` §10 — named-person visual
  review, named-person licence verification) are explicitly NOT claimed
  satisfied by this phase alone; recorded as open in
  `docs/embroidery-garment-photo-licenses.md`. Background/silhouette
  removal (a design can still be dragged onto the photo's own
  background) and `garmentChoice` persistence (would need
  `packages/db`/`apps/api`, Ritik's approval) remain explicit, named
  follow-up work, not silently left unmentioned.
- **Previous checkpoint**: [2026-10-19.md](2026-10-19.md), "Phase 55"
  section — answered the open question Phase 54 left behind: does
  `composePrintOnGarment` share embroidery's whole-canvas wash defect?
  Confirmed FAST with a single synthetic test (a garment region far from
  the print measurably shifted colour, `rgb(217,79,79)` → `rgb(184,88,88)`,
  with the print nowhere near the sampled pixel) before spending time on
  real photos — same root cause Phase 54 found: the multiply pass
  produces a non-zero result even over blank canvas, and the EXISTING
  silhouette clip only discards pixels outside the garment's outline,
  not outside the print's own footprint. Re-confirmed on all five real
  Phase 53 benchmark photos (visually unaffected, both inside the print
  and in the surrounding fabric) and at a SECOND placement (not just the
  centred one Phase 53's benchmark always used). Fixed with the identical
  pattern Phase 54 proved: a footprint mask captured before the multiply
  pass, intersected with the pre-existing silhouette clip rather than
  replacing it. One new permanent test (mirrors the function, proves it
  can fail, then proves the fix restores the EXACT original colour, not
  merely an improved one). `tsc` clean, `next build` clean (dev stack
  stopped first, restarted after, confirmed healthy). 125 passed (3.5m),
  run once, zero failures — including the Phase 50 "print, embroidery and
  a region colour" test passing with BOTH Phase 54's and this phase's
  fixes in place together. Landed inside its own 2-3 hour estimate.
  Phase 54's own embroidery fix was not touched. No `apps/api`/
  `packages/db`/protected file touched; no real photo re-sourced; no
  bulky render output committed.
- **Previous checkpoint**: [2026-10-19.md](2026-10-19.md), "Phase 54"
  section — fixed the embroidery ghosting defect Phase 53 found and
  reverted. Reproduced it first with the REAL embroidery pipeline
  (`sampleArtwork`/`dominantColours`/`buildRegions`/`buildPlan`/
  `renderStitchedLayer`, esbuild-bundled from source, not a stand-in)
  against all five Phase 53 real-photo fixtures. **A first fix attempt
  shipped a real regression**, caught by the full suite exactly as the
  process is meant to work: restructuring `composeOnGarment` onto a
  separate layer was reasoned (in the code's own comment) to keep the
  multiply-shadow pass naturally scoped, on the assumption that `multiply`
  over a transparent destination produces nothing — directly measured and
  found FALSE (`rgba(126,126,126,77)`, not transparent), which is exactly
  why a hoodie's hood-colour override vanished from its own back export
  under this first attempt. Diagnosed via `git stash` bisection with
  repeated runs for a confident signal (3/3 clean unfixed, 3/3 failing
  with the first attempt). **Corrected with a real clip**: capture the
  design's own shape as a mask before the multiply pass, `destination-in`
  against it afterward to discard the faint whole-canvas wash the
  multiply pass actually produces — re-verified clean on all five real
  photos and 8/8 consecutive passes on the previously-failing assertion
  (after it failed 6/6 times pre-fix). The file's own comment was
  corrected in place, not silently rewritten, recording both the wrong
  first reasoning and the measured, correct mechanism. Two new permanent
  tests (front/back/hood/two placements/two thread colours/reload
  survival; a ghosting mirror matching Phase 53's print test's own
  discipline) — writing the first surfaced and fixed two of its OWN
  calibration bugs (a too-strict threshold miscalibrated against a real
  sampled pixel range, and a flat-out wrong property name silently
  accepted by an object literal). Explicitly exceeded its own 2-3 hour
  time estimate, reported honestly, because the first fix attempt looked
  complete and still needed a second pass once the real regression
  surfaced. `tsc` clean, `next build` clean (dev stack stopped first,
  restarted after, confirmed healthy). 124 passed (3.0m), run once after
  the fix was confirmed stable via targeted repeats, zero failures, zero
  flakes on that run. No `apps/api`/`packages/db`/protected file touched;
  `composePrintOnGarment` (Phase 53) untouched, though now a real,
  informed open question for a future phase (same compositing mechanism,
  not independently re-verified safe).
- **Previous checkpoint**: [2026-10-19.md](2026-10-19.md), "Phase 53"
  section — real-product quality sprint. Benchmarked the current renderer
  against five real, licensed garment photographs (sourced from Wikimedia
  Commons, documented with full licence/author/date in `apps/web/test
  -fixtures/garment-photos/LICENSES.md`, gitignored — never committed, same
  discipline every photographic-garment phase has followed since Phase 32)
  rather than re-attempting Phase 32-36's own twice-failed photographic
  -base search. Extended Phase 47's real-photo embroidery-benchmark
  technique to PRINT compositing — never benchmarked against a real photo
  before — and found a genuine defect on all five photos: `compose
  PrintOnGarment`'s fold-shadow pass has no smoothing, so on this
  product's own flat SVG garments it only ever carries soft gradients
  (never visibly wrong), but on a real photo it re-projects any sharp
  garment detail (a button, a seam, text or a logo already on the
  garment) through a new print as a legible ghosted double-exposure.
  Fixed with a canvas-width-scaled blur on the multiply-sampled copy,
  tuned empirically against the real photos (not guessed) and re
  -confirmed at both live-preview and full export resolution. **A real
  regression was found and corrected before shipping**: the identical fix
  applied to embroidery's paired `composeOnGarment` broke the full
  regression suite (a hoodie's hood-colour override vanished from its own
  back export) — diagnosed via `git stash` bisection to a genuine
  structural difference between the two functions (print's multiply pass
  is naturally scoped to its own clipped layer; embroidery's runs,
  unclipped, over the ENTIRE garment on every export), not the suite's own
  previously-documented flake, and resolved by reverting the embroidery
  change entirely with the full diagnosis recorded in its own comment —
  embroidery ghosting on a real photo remains open and explicitly flagged
  for a future phase, not silently shipped broken or silently dropped.
  One new permanent regression test (mirrors the real algorithm against a
  synthetic, realistically-proportioned sharp detail, since the live app's
  own flat SVG garment has nothing sharp for a real upload to ghost
  against). `tsc` clean, `next build` clean (dev stack stopped first,
  restarted after, confirmed healthy). 122 passed (3.3m), run once after
  the embroidery revert, zero failures, zero flakes. No `apps/api`/
  `packages/db`/protected file touched.
- **Previous checkpoint**: [2026-10-19.md](2026-10-19.md), "Phase 52"
  section — product-listing persistence. Checked first, per the brief's own
  explicit priority: no documented Ritik approval exists anywhere in
  `docs/ai-context/` for the `merchandise_listings` backend work this would
  need (the only "Ritik approval" mentions on record are for unrelated
  earlier work), and a mission prompt asking for this is explicitly not
  treated as approval on his behalf. **No `apps/api`/`packages/db` file was
  touched.** Instead wrote `docs/merchandise-listing-backend-handoff.md` —
  a complete, implementation-ready proposal grounded in the actual current
  schema/route code (not recalled from memory): a full migration SQL for a
  new `merchandise_listings` table matching this schema's own conventions
  exactly (NULL-first `CHECK` constraints, RLS, a unique index making "one
  listing per design" structural, an explicitly-flagged `ON DELETE CASCADE`
  departure from the neighbouring FK's `SET NULL`), the matching Drizzle
  schema addition, three routes reusing the existing
  `requireProjectId`/`resolveDesign` project-scoping pattern verbatim,
  validation matching the frontend's own price rules exactly, seven
  required test scenarios, and a line-by-line mapping from the existing
  `localStorage`-backed frontend code to what each piece would become once
  a real API exists. Since no approval exists, no frontend integration
  work was done either — correctly, per the brief's own instruction to keep
  local drafts working and document the integration point instead of
  building against nothing. **Closed a real gap in Phase 50's own defensive
  code that had never been tested**: `readListingDraft`'s `try/catch` +
  type guards against malformed `localStorage` content, verified with one
  new permanent test covering both invalid JSON and valid-but-wrong-shaped
  data, confirmed bidirectionally (stripped the guard, watched the
  component crash on mount; restored it, `git diff` showed zero residual
  change). Found and fixed a real test-authoring race on the way (the same
  `router.replace`-vs-`page.url()` timing gap Phase 51 already documented,
  fixed with the same `expect.poll` pattern) and investigated a false lead
  without silently working around it (a `/api/dev-login` 404 traced to
  `DevBanner`'s own per-mount probe being disabled-by-design in this e2e
  environment, unrelated to localStorage — the test now checks for actual
  uncaught exceptions, not incidental console noise). `tsc` clean, `next
  build` clean (dev stack stopped first, restarted after, confirmed
  healthy). Full regression run initially reported 81 passed/5 failed over
  2.1 hours — all five were pure timeout/launch errors with zero assertion
  failures, correlated with a measured system load average of 10-14 at the
  time; re-running the one affected spec file alone confirmed 9/9 passed in
  44.1s, attributing the failures to environmental contention, not a
  regression. No protected body-simulation file touched. No fabricated
  listing IDs, server saves, or account-level persistence claimed —
  `localStorage` remains the only real persistence this feature has.
- **Previous checkpoint**: [2026-10-17.md](2026-10-17.md), "Phase 51"
  section — closed the real gap Phase 50's own checkpoint flagged but
  left open: saving a design never pushed `?design=` into the URL, so
  a bare reload lost the whole loaded design. Fixed by extending the
  `?category=`-on-Moodboards precedent (Phase 45) to `?design=` on the
  customizer. Found and fixed TWO real races via live reproduction,
  both client-side React/Next timing issues, neither a remount: (1) a
  stale embroidery-fetch race in `buildPlanFor`, fixed with a
  generation-token guard; (2) the URL-vs-state sync itself raced twice
  over — first because comparing the asynchronous URL against
  synchronous React state read a save's own transitional state as "URL
  disagrees, revert" and wiped it, fixed with a `lastSyncedDesignIdRef`
  written at the moment of intent; then because including `designs` in
  the watching effect's dependency array let `saveDesign`'s own
  post-save re-fetch re-trigger the effect on a still-stale URL
  snapshot, fixed by narrowing the dependency array to `[urlDesignId]`
  alone (a justified, commented `exhaustive-deps` suppression). An
  invalid/deleted design id now produces a visible, recoverable error
  banner while preserving the bad URL rather than silently rewriting
  it. Draft persistence (Phase 50's per-device localStorage) was
  re-verified, not redesigned, against the new switching behaviour —
  no leak between designs, correct restore on switching back. Three
  new permanent tests (save→URL→reload, switch+leak+Back/Forward,
  draft-no-leak), all using the real save/gallery-navigation workflow.
  A real bug in the TEST code itself (not the product) was found and
  fixed across two of them: an immediate URL read raced the
  navigation, fixed with `expect.poll`. Documented (not implemented) a
  detailed `merchandise_listings` table + route contract for Ritik's
  review, extending Phase 50's own sketch with ownership/validation/
  test-scenario specifics; the local-draft workflow remains the only
  real persistence until that lands. `tsc` clean, `next build` clean
  (dev stack stopped first, restarted after, confirmed healthy on
  3192/3193). 85 passed (4.3m), zero failures, zero flakes on the one
  full run performed. No `apps/api`/`packages/db`/protected file
  touched. Known gap in this phase's own verification, stated
  honestly: the `buildPlanFor` staleness fix was reasoned through, not
  forced with an engineered concurrent-fetch reproduction.
- **Previous checkpoint**: [2026-10-17.md](2026-10-17.md), "Phase 50"
  section — a teacher-authored brief asking CostumeAI to move "from
  garment customization toward a sellable product" (listings, pricing,
  hashtags, collections/wishlist, store publishing, social sharing, AI
  post-finalization video/background/pose, admin/influencer/commission
  accounts). A thorough audit FIRST (confirmed by reading the actual
  schema and `normalizeMerchandiseConfig`, not inferred) found: no
  pricing/listing/wishlist/store concept exists anywhere; the one
  plausible extensibility point (`merchandise_designs.config`, a jsonb
  column) is server-side strictly whitelisted and silently drops
  unknown keys; no browser-callable text-generation endpoint exists
  for descriptions/hashtags; no video/background/pose AI capability
  exists; no admin/influencer/referral/coupon/commission scaffolding
  exists anywhere, not even a stub; and the garment component-colour
  cap the brief worried about (max ~6) is ALREADY satisfied (hoodie's
  5 is the current max), so that work was correctly skipped per the
  brief's own instruction not to rebuild what already works. Built a
  real "Prepare for sale" panel INSIDE `MerchandiseCustomizer.tsx`
  (not a new page — the single-design API route doesn't return
  `productType`, so extending the component that already has it
  avoided a second data-fetch and matched the brief's own "natural
  continuation, not a mock dashboard" instruction) — gated on a SAVED
  design, with a real garment preview (the export canvas logic
  extracted into a shared `buildExportCanvas`, reused by both the
  Export button and this new panel — one compositor, two consumers),
  editable name/description/MRP/selling-price (validated: positive,
  ≤999,999.99, two decimals, selling price ≤ MRP), locally-derived
  description/hashtag suggestions HONESTLY labelled "not AI-generated"
  / "not trend-aware" (no real provider or trend source is reachable),
  a "Save listing" writing to a per-device localStorage draft
  explicitly labelled as such (no backend table exists for real
  account-level persistence — documented precisely in the checkpoint
  for Ritik), and a real self-contained downloadable HTML product
  sheet embedding the actual exported image. A real race-condition bug
  was found and fixed during this phase's own verification (the
  preview effect could get permanently stuck on "could not render" if
  a design was opened via a real `?design=` link before the garment
  image finished loading) and a real pre-existing gap was found and
  reported, not fixed (saving a design never pushes `?design=` into
  the URL, so a bare reload loses the whole loaded design, not just
  this new panel). One new permanent test, bidirectionally verified
  (`git stash` reproduced the panel's total absence; restoring passed).
  `tsc` clean, `next build` clean. 81/82 passed on first run; the one
  failure is the SAME flake Phase 48's own checkpoint already recorded
  under load, confirmed by an isolated re-run (1 passed). No
  `apps/api`/`packages/db` file touched (read-only, for the audit).
  No AI video/background/pose, store publish, wishlist, or admin/
  influencer/commission features were built or faked — each has a
  concrete backend-handoff spec in the checkpoint instead.
- **Previous checkpoint**: [2026-10-16.md](2026-10-16.md), "Phase 49"
  section — a product-wide visual-quality mission (not confined to
  embroidery, since Phase 48 already found that area convincing).
  Found that the saved-designs gallery (`MerchandiseDesignsIndex.tsx`)
  and the product catalogue both used `GarmentThumbnail` — a flat SVG
  render of garment colour/shape only, deliberately never drawing a
  print (Phase 27's own documented trade-off). Reproduced with a real
  saved design: the gallery card's own status tag read "front:
  moodboard print" directly above a thumbnail showing a plain,
  printless shirt — a visible self-contradiction, confirmed by
  screenshotting the real product (live preview vs. gallery card vs.
  product card) before touching any code. Fixed with a new
  `MerchandiseDesignThumbnail.tsx`, used only by the designs gallery:
  falls back to the unchanged `GarmentThumbnail` for the common no
  -print case (zero added cost), and for a design with a real,
  resolvable print, composites it via the now-exported
  `composePrintOnGarment` (`MerchandiseCustomizer.tsx` — the SAME
  compositor the live preview/export already use, not a second
  rendering path), with the flat SVG as the first paint until the
  real print has actually loaded and composited. A moodboard-kind
  print source is resolved against the project's reference images,
  fetched once for the whole gallery page, not per card. Embroidery
  -only designs are a documented, deliberate remaining gap (the full
  stitch-generation pipeline is too expensive to run per card in a
  list). Two new permanent tests, bidirectionally verified (`git
  stash` on exactly the wiring file reproduced the defect — "must
  become a composited canvas" failed — the negative-control no-print
  test was unaffected). `tsc` clean, `next build` clean (dev stack
  stopped first, restarted after, confirmed healthy). 125 tests
  passed across merchandise-quality/merchandise/merchandise-bundles/
  workflow-index-pages/moodboards/embroidery-studio/students/
  students-library. `GarmentThumbnail.tsx` and `MerchandiseCatalogue.tsx`
  both left unchanged.
- **Previous checkpoint**: [2026-10-16.md](2026-10-16.md), "Phase 48"
  section — an audit-first embroidery-quality mission that found no
  real defect and made no rendering change. Re-created Phase 47's
  exact benchmark (same three licensed Wikimedia garment photos, same
  harness technique) and rendered 8 representative cases — straight
  AND curved-stroke lettering, a 3-colour logo, a curved fine-detail
  shape, white-on-dark, dark-on-white, saturated-on-saturated, across
  white/black/red garments — all at the REALISTIC `centre-chest`
  preset scale (0.34), never an inflated one. Before trusting any
  "normal size" render, read the REAL in-product canvas resolutions
  from source rather than assuming: live preview 768×912 (`MERCH_FRAME`
  × `dpr×0.6`, capped `dpr=2`), export 1600×1900, both via the
  identical `composeOnGarment` call (so preview/export agreement is
  structural, not a separate thing to verify). Inspected every case
  directly at both real resolutions plus a genuine close-up tier: clean
  diagonal stitch texture, convincing raised/beveled look, crisp edges
  with no halo at realistic scale, no fine-detail loss, Phase 47's
  hue-preservation fix holding on all three garment colours. One
  targeted extra case (lettering placed to straddle the black garment's
  visible fold) confirmed fold shading does carry through the thread,
  per the architecture. Concluded the renderer is already convincing
  for the tested cases — explicitly permitted by this mission's own
  brief rather than forcing a change. Full regression suite re-run:
  105/105 (two retries needed, both confirmed environmental, not code
  — a flaky reload test that passed clean in isolation, and the e2e
  stack's own MinIO container found OOM-killed three hours earlier,
  unrelated to this phase, restarted and reconfirmed). `tsc` clean,
  `next build` clean (dev stack stopped first, restarted after,
  confirmed healthy on 3192/3193). No production file changed. Mid
  -session the terminal was found pointed at an unrelated repository
  (`Costume_AI`/`web/body-front-back`); flagged before acting, resumed
  correctly in this worktree on explicit instruction.
- **Previous checkpoint**: [2026-10-16.md](2026-10-16.md), "Phase 47"
  section — embroidery rendering quality milestone, a substantial
  implementation session, not an audit. Built a real PNG garment
  benchmark first, as mandated: three real, licensed photographs from
  Wikimedia Commons (white — CC BY 2.0; black, with a visible fabric
  fold — CC BY-SA 3.0; saturated red — CC BY-SA 4.0), sources/licences
  verified programmatically via Commons' own API, not guessed, not
  committed to the repo. A standalone harness (esbuild-bundling the
  REAL `composeOnGarment`/`renderStitchedLayer`/`buildPlan` functions,
  driven headless via Playwright) rendered representative artwork onto
  each real photo for direct visual inspection before any code
  changed. **Found and fixed a real, measurable defect**: `compose
  OnGarment`'s own step 4 re-applies the garment image in `multiply`
  to carry fold/shadow lighting across the thread, but multiplying by
  a SATURATED garment's full colour also shifts the thread's own hue
  toward the garment's — measured on the real red photo, white thread
  read back as `rgb(211,156,156)` (a 55-point red-vs-green/blue gap),
  while the same measurement on the real black photo showed every
  channel moving together (no hue shift, only legitimate dimming) —
  exactly why this was never caught by eye on a dark garment. Fixed
  with one line (`ctx.filter = 'grayscale(1)'` on the re-applied
  garment copy, desaturating it before the multiply so shading still
  crosses the design without injecting the garment's hue) in both
  `EmbroideryPlacement.tsx`'s `composeOnGarment` AND the identically
  -patterned `composePrintOnGarment` in `MerchandiseCustomizer.tsx`
  (that function's own comment says it exists to give print "the SAME
  multiply-shadow treatment embroidery's own compositing already
  has" — fixing one without the other would have left that claim
  false). Verified the fix on the real red photo (now
  `rgb(170,168,162)`, near-neutral) and confirmed white and black
  garments are visually UNCHANGED by re-rendering and inspecting the
  full 9-image before/after benchmark set directly — no trade-off to
  document. **A close-up investigation at an unrealistic placement
  scale (0.85, above any real preset's 0.11-0.34 range) initially
  suggested a separate "muddy halo" defect; re-tested at the REALISTIC
  preset scale and found it was not a significant problem there —
  recorded as a genuine, self-caught false lead**, not carried forward
  as a finding. Added a permanent regression test exercising the real
  product (a real saturated garment colour, a real embroidery upload,
  a real export, a real pixel sample), confirmed failing against the
  unfixed code (`git stash`, spread 45) before confirming it passes
  against the fix. `tsc` clean, `next build` clean (dev stack stopped
  first, restarted after, confirmed healthy on the correct ports),
  `embroidery-studio.spec.ts` + `merchandise-bundles.spec.ts` +
  `merchandise-quality.spec.ts` (1 new test) + `merchandise.spec.ts` +
  `mockup-benchmark.spec.ts` + `photographic-garments.spec.ts`: 105
  passed. No `apps/api`/`packages/db`/protected file touched; no asset
  committed; no new dependency added (esbuild/Playwright already
  present in the pnpm store).
- **Previous checkpoint**: [2026-10-15.md](2026-10-15.md), "Phase 46"
  section — screen-reader accessibility and semantic QA. No real
  screen reader is available in this environment, stated explicitly;
  used Playwright's `ariaSnapshot()` (a real read of the browser's own
  computed accessibility tree) as the strongest deterministic
  alternative. **Found and fixed a severe, three-phases-undetected
  defect**: every Students Library category card's title rendered as
  EMPTY TEXT — not an accessibility-only bug, a real screenshot showed
  every sighted user was missing "Costume"/"Fabric"/etc. too, leaving
  all eight cards reading only "none yet". Root cause: `app/students/
  library/page.tsx` (a server component) imported `CATEGORY_LABEL`
  from `MoodboardsWorkspace.tsx` (a `'use client'` module) — a plain
  object crossing that boundary silently resolved to `undefined` at
  render time, no build error, no crash. Fixed by moving the label
  map to `lib/api.ts` as `MOODBOARD_IMAGE_CATEGORY_LABEL`, a plain
  module either side can import normally. The existing test's own
  `.toContainText('none yet')` assertion was exactly the kind of
  substring check that let this through — strengthened, plus a new
  test querying the actual computed ACCESSIBLE NAME via `getByRole`.
  Also fixed: both workspace sidebars nested an unlabeled `<nav>`
  landmark inside an already-labeled `<aside>` (confirmed in the real
  tree, fixed with `aria-label` on each); fifteen error/success
  messages across Moodboards and the merchandise customizer/bundle
  surfaces used this codebase's own `field__problem` convention
  WITHOUT the `role="alert"` (or `role="status"` for one success
  message) pairing nine OTHER components already establish — fixed
  exhaustively within the three in-scope files, with the same
  repo-wide pattern in out-of-scope files explicitly named, not
  silently fixed or silently ignored. Two findings investigated and
  correctly ruled non-issues: a mystery trailing `alert` role on every
  page is Next.js's own built-in route-change announcer
  (`__next-route-announcer__`), working as designed; the Moodboards
  image-remove control's custom `span role="button"` is a deliberate,
  already-correct workaround for the "no nested interactive elements"
  HTML constraint. `MeasurementSpecEditor.tsx`'s two real dialogs were
  identified and deliberately left untouched — protected surface,
  outside scope. `tsc` clean, `next build` clean (dev stack stopped
  first, restarted after, confirmed healthy on the correct ports),
  `students.spec.ts` + `students-library.spec.ts` + `moodboards.spec.ts`
  + `merchandise.spec.ts` + `merchandise-bundles.spec.ts` +
  `merchandise-quality.spec.ts` + `characters.spec.ts`: 103 passed. No
  `apps/api`/`packages/db`/protected file touched or tested. No real
  screen reader was exercised this phase — explicitly not claimed as a
  full audit or certification.
- **Previous checkpoint**: [2026-10-15.md](2026-10-15.md), "Phase 45"
  section — Students Library category deep-linking, closing the one
  gap Phase 43/44 both scoped out. `MoodboardsWorkspace.tsx` gains a
  `?category=` filter, `categoryFilter` DERIVED from the URL via
  `useSearchParams()` on every render (never a second `useState` that
  could disagree with it — satisfies the brief's own "no duplicate
  filter state" instruction by construction). A missing or invalid
  param falls back to the exact pre-existing unfiltered default; a
  valid one (re-verified fresh: all eight real
  `MOODBOARD_IMAGE_CATEGORIES` values) filters the grid, hides boards
  with zero matches, and recomputes each remaining board's own "N of M
  available" against the FILTERED set rather than leaving a stale
  unfiltered total next to a visibly filtered grid. Filter changes use
  `router.replace` (never `push`), so clicking through several
  categories collapses into one history entry rather than piling up
  Back-button stops — proven directly by a test that needs only ONE
  Back press to leave a real-navigation-plus-three-clicks sequence
  entirely. A new roving-focus filter row reuses Phase 44's own
  just-established accessible-tabs pattern. The Library's eight
  category cards now link to `/moodboards?category=<id>`, each value
  coming only from iterating the real category vocabulary; the other
  five cards (characters, measurements, costume looks, design
  requests, merchandise) are unchanged. **Two real bugs were found and
  fixed in this phase's own tests, not the product**: a `goBack()`
  assertion wrongly expected `replace` to behave like `push`
  (diagnosed from the captured failure, not a blind re-run), and a
  Library-deep-link test clicked from a zero-board org where the
  filter row correctly does not render yet (fixed by seeding a board
  first). `tsc` clean, `next build` clean (dev stack stopped first,
  restarted after, confirmed healthy on the correct ports),
  `moodboards.spec.ts` (8 new tests) + `students-library.spec.ts`
  (1 new test) + `students.spec.ts` + `characters.spec.ts`: 53 passed.
  No `apps/api`/`packages/db`/protected file touched; the full
  pre-existing `moodboards.spec.ts` suite (25 unrelated tests) re-ran
  clean alongside the new ones, confirming nothing already working was
  disturbed.
- **Previous checkpoint**: [2026-10-15.md](2026-10-15.md), "Phase 44"
  section — accessibility & interaction hardening, a real-keyboard
  audit across the Students workspace, shared Designer nav, and the
  merchandise customizer. Grepped the whole frontend for every real
  dialog/menu/popover/tab first, rather than assuming — found exactly
  four `role="tab"` widgets (workspace switcher, assignment filters,
  and the merchandise Front/Back toggle) and three Delete/Remove ↔
  Confirm/Cancel swaps (saved-design delete, bundle-member remove,
  bundle delete). **Two real, confirmed-by-real-keypress defects,
  both fixed**: (1) every `role="tab"` widget promised WAI-ARIA's own
  arrow-key navigation and none delivered it — `ArrowRight` did
  nothing — fixed with roving focus, manual activation for the
  switcher (arrow moves focus only, since each option is a full page
  navigation) and automatic activation for the two in-page filters
  (arrow moves and selects, matching a click); (2) all three
  confirm-delete swaps dropped keyboard focus to `document.body` the
  instant the active button was replaced by a different mounted
  element, both entering and leaving confirm mode — fixed with
  `autoFocus` on the freshly-mounted Confirm button and a one-render
  `autoFocus` on the reverted button gated by a small "just cancelled"
  flag so it never fires on the page's own first mount. A candidate
  third finding (native `<select>` keyboard operation) was
  investigated and correctly identified as a headless-Chromium/
  Playwright tooling limitation, not a product defect — no custom code
  intercepts these selects, and no test anywhere in the repo drives a
  select via raw keys for the same reason — reported honestly as
  unverifiable this way, not claimed passing or broken. A responsive
  pass at 1440/768/390/320px found zero new overflow and confirmed the
  collapsed icon-rail's 32×34px touch target is Phase 27's own
  established, uniform design (measured identical on a pre-existing
  Designer item, a pre-existing Students item, and the new Library
  item) — not a regression, correctly left alone. `MeasurementSpec
  Editor.tsx`'s two real dialogs were found during the inventory and
  deliberately NOT driven or tested — adjacent to the protected body
  -simulation surface and outside this phase's own priority list. One
  bug found and fixed in this phase's own test code (a redundant extra
  `ArrowRight` before an assertion), not the product — caught via the
  captured failure evidence, not a blind re-run. `tsc` clean, `next
  build` clean (dev stack stopped first, restarted after with the full
  correct env-var set, confirmed healthy on the correct ports),
  `students.spec.ts` + `students-library.spec.ts` + `merchandise.spec.ts`
  + `merchandise-bundles.spec.ts` + `merchandise-quality.spec.ts` +
  `moodboards.spec.ts` + `characters.spec.ts`: 92 passed. No
  `apps/api`/`packages/db`/protected file touched or tested.
- **Previous checkpoint**: [2026-10-15.md](2026-10-15.md), "Phase 43"
  section — Students Library & Study experience. A real Library entry
  point (`/students/library`) aggregating real counts from four
  existing reads (`/moodboards`, `/characters`, `/design-requests`,
  `/merchandise` — the same calls the Designer pages already make, no
  new API route) into student-friendly categories: reference images
  broken down by the real `MOODBOARD_IMAGE_CATEGORIES` vocabulary
  ("N of M available" per category, mirroring `MoodboardsWorkspace`'s
  own existing phrasing); cast & costumes (roster size, measured
  count, saved looks); design requests with at least one generated
  concept; merch collections and product counts. Every card links to
  the real tool that owns that resource. Plus a small Study-section
  Glossary (`/students/glossary`) reusing `CLAUDE.md`'s own domain
  -glossary terms verbatim — no invented tutorial, no quiz, no
  progress state, stated plainly on the page. Verified against REAL,
  non-empty data (not only the honest-empty path): seeded one
  character and uploaded one `fabric`-categorised reference image
  through the real browser UI, confirmed the Library page shows
  "1 of 1 available" under Fabric specifically and "none yet"
  everywhere else, proving the per-category tally keys on the real
  field rather than a global counter. One bug found and fixed in the
  test itself (not the product): a fresh org's characters endpoint
  genuinely returns an empty roster, so "0 characters" is the correct
  honest render, not "not available". `StudentNav.tsx` edited
  additively only (two new real items; nothing removed or
  restructured — the full Phase 41 `students.spec.ts` suite needed no
  changes). `MoodboardsWorkspace.tsx` (shared, Designer-rendered) had
  one line changed: `const` to `export const` on its existing
  `CATEGORY_LABEL` map, zero behavioural change. A real infrastructure
  incident mid-phase (a bare `pnpm dev` after the production build
  recreated this worktree's own Postgres/Redis/MinIO containers
  against the wrong default ports) was diagnosed (the named volume was
  confirmed untouched, no data at risk) and fully recovered with the
  correct env-var set. `tsc` clean, `next build` clean (dev stack
  stopped first, restarted after, then recovered from the port
  incident above), `students-library.spec.ts` (8 new tests) +
  `students.spec.ts` + `moodboards.spec.ts` + `characters.spec.ts`:
  43 passed. No `apps/api`/`packages/db`/protected file touched; no
  student role, course, assignment, or project-creation capability
  added.
- **Previous checkpoint**: [2026-10-15.md](2026-10-15.md), "Phase 42"
  section — Students workspace integration readiness, a documentation
  -only phase. Independent re-validation of Phase 41's own
  implementation (a fresh scratch Playwright probe, not a re-run of the
  existing suite) found **zero new defects** — overflow 0 at every
  viewport on both workspaces, zero console/page errors, every SOON
  label and the real Script→Scene-Studio flow all still correct. Per
  this phase's own explicit instruction not to manufacture a change
  where none is warranted, **no code change was made**. New:
  `docs/students-workspace-backend-handoff.md` — a seven-section
  backend-dependency proposal (existing reusable capabilities: RLS/
  `withOrgContext()`, the presigned-upload pattern already used five
  times, cursor pagination; missing capabilities: per-user identity,
  project creation, a student role, courses, assignments, submissions,
  feedback; a dependency-ordered build sequence; auth/org-isolation/
  session implications, including the finding that NO existing route
  branches server-side on `membership.role` today — only
  `projects.ts:370` returns it for display; proposed API shapes,
  explicitly marked as proposals; required tests and migration
  considerations; the explicit Ritik-approval list) plus an eighth
  section mapping the full professor→student→feedback workflow step by
  step against real support status — only the Script path is
  Supported, one step is Partially-supported (a real filter mechanism
  over honestly-empty data), every other step is Blocked with the
  specific missing table or route named. No role, table, endpoint, or
  migration was added — stated explicitly, twice, in the document
  itself. `tsc` clean, `next build` clean, `students.spec.ts` +
  `moodboards.spec.ts` + `characters.spec.ts`: 35 passed. No
  `apps/api`/`packages/db`/protected file touched (`org-context.ts`,
  `projects.ts`, `moodboards.ts` were read, not edited, to ground the
  handoff document in fact).
- **Previous checkpoint**: [2026-10-15.md](2026-10-15.md), "Phase 41"
  section — a real, distinct Students workspace. "Students" was one of
  six workspace tabs explicitly cut from the prototype as vapourware
  (`Sidebar.tsx`'s own header); this is the real version. Key findings
  from reading the repository before writing anything: NO `student`
  role exists (`memberships.role` CHECK constraint is `'owner' |
  'admin' | 'designer' | 'viewer'`, `packages/db`, Ritik's to change)
  — so Designer/Students is a navigation choice, not a permissions
  tier; NO per-user identity is reachable anywhere in this codebase
  (`Session` carries only `token`/`orgId`/`projectId`) — so the
  welcome header says "Welcome back" and never a fabricated name; NO
  project-creation capability exists for ANY of the brief's four
  requested types — `apps/api/src/routes/projects.ts`'s own header
  comment confirms "there is no create and no delete... a session
  model that does not exist yet" — so of Project/Scene/Script/Idea
  Pool, only Script has a real destination (Scene Studio's own
  existing upload), the other three are explicitly SOON; NO
  assignment/course/submission table exists — so Assignments is a
  real, working filter control over an honest empty state, never
  fabricated cards. New: `WorkspaceSwitcher.tsx`, `StudentNav.tsx`
  (Learn/Library/Study/Connect, genuinely different grouping from
  Designer's, same real routes reused), `StudentAssignments.tsx`,
  `app/students/page.tsx`. `Sidebar.tsx` edited additively only (3
  lines). Two real defects found and fixed at 320px (never tested
  below 390px by any prior phase for any page): the switcher's own
  text overflowed the 56px icon rail (fixed, and caught a real gap in
  the test's own first draft — scrollWidth doesn't grow when a
  fixed-width rail's children overflow past its edge, closed with a
  second, direct visibility test); the "start something new" grid's
  220px column minimum didn't fit in the 208px available (measured
  13px overflow, fixed with a single-column fallback below 420px,
  verified both directions). `tsc` clean, `next build` clean (dev
  stack stopped first, restarted after), `students.spec.ts` (9 tests)
  + the established merchandise-family regression set +
  `moodboards.spec.ts` + `characters.spec.ts` (the latter two run
  specifically because `Sidebar.tsx` is a shared surface): 135
  passed. No `apps/api`/`packages/db`/protected file touched; no
  student role, course table, or project-creation API added.
- **Previous checkpoint**: [2026-10-15.md](2026-10-15.md), "Phase 40"
  section — customizer edge-case hardening (narrow-viewport overlays
  + upload resilience). First confirmed there is no custom dialog
  /menu/popover component anywhere in this feature — the only
  "overlay" is an inline confirm/cancel row reused across the
  customizer and bundle pages, plus native select/colour/file inputs.
  **Found and fixed a real, reproduced defect**: at 320px (never
  tested as a permanent regression before — every prior phase's own
  390px+ check was a disposable scratch probe), opening the saved
  -design confirm-delete state overflowed the page by 43px, because
  `.merch-customizer__design-row` had no `flex-wrap`. Fixed with one
  `flex-wrap: wrap`, verified to fail without it and pass with it. The
  bundle detail page, which reuses the identical confirm-delete class,
  was checked too and is already clean. Keyboard focus visibility was
  investigated with real `Tab` key presses (not `.focus()`, which gave
  a misleading negative first) and confirmed genuinely working — a
  visible native outline ring, nothing suppressing it. For uploads:
  confirmed `sampleArtwork` already downsamples to a 512px working
  size before any pixel-level processing regardless of source size (an
  existing safeguard, verified not newly added); a cancelled file
  -picker selection (empty FileList) leaves existing artwork untouched,
  confirmed by test; a large (2400×2400px, ~90KB measured) upload
  completes in ~2.4s with zero console errors and a correct 1600px
  -wide export; extended Phase 38's own "replace" test (which
  explicitly skipped save/reload) with a save + reload tail, confirming
  the replaced artwork survives correctly. A rapid-fire overlapping
  -upload race was investigated with two different real timing
  strategies and deliberately large/noisy images — **not reproduced in
  either attempt**, reported honestly as a non-reproduction rather than
  fabricated into a fix or silently dropped. `tsc` clean, `next build`
  clean (dev stack stopped first, restarted after), combined
  merchandise-family + photographic-garments + embroidery-studio
  suite: 100 passed. No `apps/api`/protected-file/schema touched; no
  asset committed; one production file edited (`app/globals.css`, a
  single `flex-wrap` property).
- **Previous checkpoint**: [2026-10-15.md](2026-10-15.md), "Phase 39"
  section — garment catalogue visual integrity audit. Drove a real
  browser through every one of the five product types (tshirt,
  hoodie, sweatshirt, pyjama, bag) at catalogue-thumbnail and
  customizer-preview size, front and back, with the sweatshirt collar
  and bag handle checked first per Phase 38's own flagged priority.
  **Both confirmed correct with direct screenshot evidence** (every
  sweatshirt region distinctly coloured and clearly visible; the bag
  handle a bold, immediately recognizable loop) — no code change
  needed for either, reported honestly as a successful audit result
  rather than manufactured into a fix. The rest of the catalogue
  (t-shirt, hoodie re-confirmed, pyjama) was equally clean: **no new
  silhouette defect found anywhere.** The real finding this phase was
  in the EXISTING test suite: `merchandise-quality.spec.ts`'s own
  broadest region-coverage test ("every genuinely supported
  recolouring region... changes a bounded, non-empty part of the
  canvas") had been passing through the entire period the Phase 38
  hood defect existed, because its assertion was `fraction > 0` —
  satisfied by a single changed pixel. Measured the real numbers
  (not guessed): every CURRENT region's fraction ranges 0.473%-4.338%;
  reverting Phase 38's own fix and re-measuring found the OLD broken
  hood at 0.310% (a first hand-estimate of ~0.14% was simply wrong).
  Picked 0.4% as the new floor and verified it both directions —
  fails against the reverted/broken geometry, passes with the fix
  restored. Also checked responsive overflow fresh for all five
  product types (zero overflow at every viewport, including 390px in
  the customizer) and real keyboard-Tab focus visibility (confirmed
  working — a native, visible blue outline ring, verified via actual
  Tab-key presses after an initial `.focus()`-based check gave a
  false negative and was correctly not trusted). `tsc` clean, `next
  build` clean (dev stack stopped first, restarted after), combined
  merchandise-family + photographic-garments + embroidery-studio
  suite: 96 passed. No `apps/api`/protected-file/schema touched; no
  asset committed; no production rendering file edited this phase —
  the only code change is one strengthened test assertion.
- **Previous checkpoint**: [2026-10-15.md](2026-10-15.md), "Phase 38"
  section — end-to-end mockup experience completion. A real, hands-on
  15-step walkthrough (actual Playwright-driven browser, real
  screenshots actually viewed) found a high-impact visual defect: a
  HOODIE product's own catalogue thumbnail and live customizer preview
  both looked exactly like a plain t-shirt, with no visible hood.
  Traced to `HOODIE_HOOD_FRONT`/`_BACK` in `lib/merch-garments.ts` — a
  quadratic-bezier crescent whose real filled band, per Phase 36's own
  empirical pixel scan, was only ~7px tall out of a 760px frame
  (geometrically a thin trim ring, not a hood). Redrawn as a genuine
  arched band (~65-78px thick) using on-curve cubic-bezier apex points
  rather than fragile quadratic-control-point math, keeping the same
  body-connection anchors so it still joins the body silhouette
  seamlessly; verified via real before/after screenshots (customizer
  preview, catalogue thumbnail, a region-print clip test on the new
  larger hood) and a 5-viewport overflow sweep, all fresh this phase.
  Added two new regression tests: hood+cuffs independent colour AND
  print together (a combination, and a region, no existing test
  covered), and embroidery aspect-ratio preservation for a wide and a
  tall upload (also previously uncovered) — building the second test
  surfaced and fixed a real bug in the test's OWN first draft (a
  vacuous wait identical in shape to one already named in Phase 37's
  own work) and a genuine architectural finding (embroidery scale is
  deliberately relative to garment WIDTH, documented in
  `composeOnGarment`'s own comment, so an extreme tall/narrow upload
  legitimately renders far taller than a naive test window — not a
  bug). One visual false lead (an apparent "two active preset buttons"
  state) was investigated directly and correctly ruled out as a
  leftover focus ring, not a real bug. `tsc` clean, `next build` clean
  (dev stack stopped first, restarted after), combined merchandise
  -family + photographic-garments + embroidery-studio suite: 96
  passed. No `apps/api`/protected-file/schema touched; no asset
  committed; `PHOTOGRAPHIC_GARMENTS` reconfirmed still empty.
- **Previous checkpoint**: [2026-10-15.md](2026-10-15.md), "Phase 37"
  section — Merchandise Customizer frontend excellence, responsive QA
  and upload reliability. Found and fixed TWO real, reproduced defects
  in artwork upload, both confirmed by direct reproduction (not read
  from the code alone) and both verified to fail without their fix:
  (1) a corrupted or unreadable re-upload committed itself as the
  view's new source identity BEFORE confirming it decodes, so a failed
  re-upload over a previously saved, working artwork silently
  destroyed it on the next save — reproduced end to end (save good
  artwork → corrupt-upload over it → save again, no warning → reload →
  the good artwork gone); fixed by gating the commit on a confirmed
  decode. (2) uploading a DIFFERENT artwork over an existing one
  silently kept rendering the OLD artwork's THREAD COLOURS (not the
  old pixels — the new file genuinely decoded and stitched, just
  coloured wrong), because `settings.threadKeys` was carried over
  unreset between completely different uploads — `EmbroideryStudio.tsx`
  had already fixed this exact failure mode in its own `openFile`
  ("A NEW DESIGN IS A NEW SET OF COLOURS"), a fix never carried to
  `MerchandiseCustomizer.tsx`'s own separate upload path; closed
  identically. Also fixed, via real screenshots actually viewed at all
  five named viewports (1440/1280/1024/768/390, zero horizontal
  overflow confirmed at each): the per-region colour swatches were
  unstyled and nearly invisible against this garment's near-white
  default (the exact defect Phase 31 already fixed for the garment
  -level swatch, never carried to this second identical control); the
  garment preview routinely scrolled out of view below the taller
  six-card controls column, fixed with `position: sticky` (the same
  convention `.editor__preview` already uses). Two new regression
  tests, both verified via git-stash to fail without their fix. One
  isolated test flake was investigated (not dismissed): captured
  evidence, reproduced clean in isolation and on a second full run,
  attributed to transient machine load rather than this phase's
  changes. `tsc` clean, `next build` clean (dev stack stopped first,
  restarted after), combined merchandise-family + photographic
  -garments + embroidery-studio suite: 94 passed, run twice. No
  `apps/api`/protected-file/schema touched; no asset committed.
- **Previous checkpoint**: [2026-10-15.md](2026-10-15.md), "Phase 36"
  section — real-photo mockup rendering excellence. Re-confirmed
  `PHOTOGRAPHIC_GARMENTS` is still empty (unchanged since Phase 35) —
  the photographic-garment-base acquisition dependency is untouched
  this phase, per the mission's own instruction not to repeat Phases
  33-35's exhausted search. Strengthened all six existing
  `tests/mockup-benchmark.spec.ts` cases from "an export happened and
  is 1600px wide" into real colour/geometry assertions (body luminance
  at each test's own claimed band, height alongside width, a genuine
  small-vs-large print pixel-area comparison, region-isolation checks
  across four independent regions), and added a seventh test. While
  writing real assertions, found the live-preview/export print colour
  -VALUE discrepancy (~169 colour distance at one sample point) is a
  genuine but pre-existing, deliberate architectural characteristic —
  documented directly in `composePrintOnGarment`'s own comment — not a
  new defect; verified print REGION agreement (24/25 grid points) is
  the invariant that actually matters and made it a real, enforced
  assertion rather than attempting a large rendering-architecture
  change on one phase's own observation. Found and fixed a bug in its
  OWN test code: a hood sample point had reused a documented-as
  -approximate default-placement coordinate as a guaranteed-filled
  -pixel assumption — verified the correct coordinate (`fy=0.07`,
  not `0.065`) empirically via a disposable pixel scan before fixing.
  Visually inspected four representative colour-realism exports
  (light/dark/saturated/medium) against the existing, unmodified SVG
  renderer — gradient shading, fold lines, and tonally distinct
  trim/pocket/cuff shapes all present, no regression. `tsc` clean,
  `next build` clean (dev stack stopped first, restarted after),
  combined merchandise-family + photographic-garments regression
  suite: 71 passed. No `apps/api`/protected-file/schema touched; no
  asset committed.
- **Previous checkpoint**: [2026-10-15.md](2026-10-15.md), "Phase 35"
  section — photographic rendering readiness and asset decision. Found
  and closed a real gap in Phase 34's own `ApprovalChecklist`: nothing
  previously stopped `status: 'approved'` from being hand-set with an
  incomplete checklist — proven by literally constructing that object
  and confirming it type-checked with zero errors before this phase's
  fix. Added `buildPhotographicGarmentAsset`, the sole sanctioned
  constructor, which DERIVES `status` from the checklist/rejection
  reason rather than accepting it as independent input, closing the
  gap structurally rather than only detecting it after the fact. A new
  exhaustive test proves it: all 2⁶ = 64 checklist combinations
  checked, only the single fully-cleared one ever produces `'approved'`.
  Wrote `docs/photographic-garment-asset-brief.md` — a standalone,
  handoff-ready brief (exact garment, lighting with the numeric
  acceptance table, resolution, masks, licence, the full six-gate
  acceptance criteria) a photographer, stock purchaser, or
  image-generation operator can use with no other project context.
  Did not repeat the stock-photo search (none was warranted — no new
  evidence, per the mission's own instruction). Re-confirmed the
  untouched SVG renderer's full regression suite passes clean. Defined
  the exact Phase 36 integration gate against the mission's own
  7-point list: gates 1/2/4/5 (suitable asset, sufficient lighting,
  human visual approval, human licence verification) are blocked on
  one single external dependency — no suitable photograph exists yet;
  gate 6 (a working recolour/print-compositing prototype) was already
  satisfied by Phase 32; gate 7 (regression tests) currently passes
  and must be re-confirmed at integration time. `tsc` clean, `next
  build` clean, extended validation suite 28/28, combined with the
  full merchandise-family regression suite 64/64. No `apps/api`/
  protected-file/schema touched; no asset committed, purchased, or
  requested from any external party.
- **Previous checkpoint**: [2026-10-15.md](2026-10-15.md), "Phase 34"
  section — asset acquisition and rendering readiness. Investigated
  every acquisition route the mission named, in order: no existing
  project-owned garment photography anywhere in the repo (verified by
  a full filesystem search); no image-generation credential configured
  anywhere reachable in this worktree (checked by variable name only,
  consistent with every prior phase this session); commissioned
  photography and a specific paid-stock purchase both need
  authorisation this phase cannot grant on its own, though Adobe
  Stock's own category structure confirms genuine directionally-lit
  studio apparel photography is a real, purchasable category — unlike
  the CC0/CC-BY corpus, which across 5 candidates and 2 phases is
  consistently either flat-lit "mockup" stock or cluttered documentary
  photography. Two further free candidates examined this phase (CC0
  but multiple overlapping garments; Pexels but flat-lit by its own
  listing, rejected before download), both distinct from prior
  rejections. Wrote the full studio-photography brief the mission
  requested (camera angle, background, lighting intensity, minimum
  resolution, region-mask feasibility, licensing — the complete field
  list, not just the 5-point summary Phase 33 left). Found and fixed a
  real gap in Phase 33's own approval workflow: nothing previously
  stopped `status: 'approved'` being set by automated checks alone:
  added `ApprovalChecklist` (two of its six gates — human visual
  review, human licence verification — are typed so NO function in the
  codebase can satisfy them by computation) and
  `validateApprovalConsistency`. `PHOTOGRAPHIC_GARMENTS` stays empty —
  no asset integrated, which is correct: the only licence-clean,
  content-clean candidate is marginal on colour range (span 0.404
  against the 0.55 bar) and has no region masks. `tsc` clean, `next
  build` clean, 24/24 in the extended validation suite, 60/60 combined
  with the full merchandise-family regression suite confirming the
  renderer is unchanged. No `apps/api`/protected-file/schema touched;
  no asset committed; no purchase made; no external party contacted.
- **Previous checkpoint**: [2026-10-15.md](2026-10-15.md), "Phase 33"
  section — photographic garment asset contract and mask-validation
  pipeline. New
  `apps/web/lib/photographic-garments.ts`: a `PhotographicGarmentAsset`
  contract (reuses `GarmentRegionKey`/`MERCH_FRAME` rather than
  inventing a second vocabulary), six tested mask-validation functions
  built directly against Phase 32's own flood-fill failure (dimension
  match, empty/near-empty/excessive coverage, region containment,
  region-overlap), `measureColourRange` (the luminance-span
  measurement Phase 32's corrected finding implies), and
  `recolourPhotographicGarment` (Phase 32's proven technique, reused
  verbatim). Re-measured Phase 32's own CC BY 2.0 photo precisely:
  span 0.404 against a 0.55 approval bar — MARGINAL. Searched for a
  better-lit replacement (two further candidates, both inspected
  directly, both rejected — one CC0 but multiple overlapping
  garments, one explicitly flat-lit by its own listing); across five
  candidates spanning two phases, clean dramatically-lit single
  -garment photography is not well represented in freely-licensed
  stock. **No garment integrated into the editor** — the only
  licensed candidate is marginal on colour range, has no region
  masks, and is lower-resolution than the SVG renderer's own export;
  integrating it would be a net regression on every axis except
  "is a photograph," which the mission explicitly warned against
  forcing. `PHOTOGRAPHIC_GARMENTS` stays an empty, typed registry — a
  precise Phase 34 asset specification (lighting/content/resolution/
  region/licence requirements) is recorded in the checkpoint. A
  permanent regression test confirms this repo's own test Chromium's
  `'color'` blend mode still matches the W3C `SetLum` behaviour Phase
  32 found. `tsc` clean, `next build` clean, new suite 17/17, combined
  with the existing merchandise-family suite 53/53. No `apps/api`/
  protected-file/schema touched; no asset committed.
- **Previous checkpoint**: [2026-10-14.md](2026-10-14.md), "Phase 32"
  section — photorealistic garment rendering, a technical spike.
  Traced the real compositing pipeline first and found the key fact
  that made the spike worth running: `composeOnGarment` and
  `composePrintOnGarment` already take a generic `HTMLImageElement`
  and already do a "redraw the garment in `multiply` over the
  artwork" relight pass — a photographic base can flow through both
  completely unchanged. Sourced one properly-licensed photo (CC BY
  2.0, Wikimedia Commons, full provenance in the checkpoint; NOT
  committed) after two other candidates were downloaded and REJECTED
  on direct visual inspection despite being described favourably by
  an automated page-summary tool — a concrete instance of this
  project's own "don't trust a tool's description, look yourself"
  discipline. Prototyped background removal (flood-fill, fixed after
  an 18-tolerance first attempt ate 99.7% of the image), a native
  Canvas `'color'`-blend-mode recolour, and print compositing
  (literally the production algorithm, reimplemented verbatim in an
  isolated script). Found and correctly diagnosed a real technical
  limitation via an isolated minimal test proving the exact W3C
  `SetLum` behaviour: a flatly, evenly-lit source photo cannot
  produce dark or richly-saturated recolours, because the blend mode
  preserves the BACKDROP's own luminance exactly — not a flaw in the
  technique, a lighting requirement for the source photography,
  confirmed only after a first (wrong) fix attempt was tried and
  rejected on its own result. Decision: **continue a limited spike**
  (not adopt, not reject) — the technique is proven and fully
  architecture-compatible, but production needs properly-lit source
  photography and hand-authored per-region masks, neither of which
  exist yet. Performance measured in a real browser: recolour itself
  is 2.5ms (comfortably interactive); background removal is a
  one-time, cacheable 33ms at the test photo's resolution. No new
  dependency, no WebAssembly. `tsc` clean; merchandise-family +
  benchmark suite 36/36 (confirms the untouched production system is
  still healthy, not a test of the prototype itself). No `apps/api`/
  protected-file/schema touched.
- **Previous checkpoint**: [2026-10-14.md](2026-10-14.md), "Phase 31"
  section — Placeit-inspired mockup benchmark, scoped to the
  Merchandise Customizer only. Studied Placeit's own public category
  pages and first-party tutorial (no login, no scraping, no guessed
  template URLs beyond one that correctly 404'd); the deep live editor
  was unreachable and marked unverified rather than invented. Built a
  verified-vs-unverified gap matrix: CostumeAI already matches or
  exceeds Placeit's documented capability on front/back views,
  placement controls (drag plus sliders plus presets — Placeit's own
  tutorial describes only resize/position/crop), and — likely
  uniquely — independent per-region colour AND print on one garment,
  which Placeit's reachable material never describes. The one
  confirmed, fundamental gap: Placeit's garment base is a real
  photograph with a (third-party-reported, not first-party-confirmed)
  hue-preserving recolour technique; CostumeAI's is a deterministic
  flat SVG template. Documented as Phase 32's own technical spike
  rather than attempted here, per the mission's explicit caution
  against introducing a complex rendering pipeline without first
  scoping it. Implementation: fixed one real, screenshot-confirmed
  defect (the custom-colour `<input type="color">` had no styling of
  its own and read as a stray control next to the styled preset
  swatches — now sized, bordered and marked with a legible "+" on a
  fixed-contrast chip); investigated and explicitly REVERTED an
  attempted `auto-fit` fix on two merchandise grids after a screenshot
  showed it created worse dead space than it fixed for thumbnail
  -shaped card content (write-up kept in the CSS so the investigation
  isn't silently repeated); added `tests/mockup-benchmark.spec.ts`, a
  new deterministic fixture covering the mission's own seven named
  representative cases (light/dark garment × dark/light print, a
  medium garment, small/large print, a regional print, a multi-part
  garment), attaching each render to the Playwright HTML report for
  future-phase visual review. `tsc` clean, `next build` clean, new
  benchmark suite 6/6, merchandise-family + workflow-index 51/51 (one
  transient machine-load flake on first combined run, isolated re-run
  and full re-run both clean — evidence captured then discarded as
  non-regression). No `apps/api`/protected-file/schema change.
- **Previous checkpoint**: [2026-10-14.md](2026-10-14.md), "Phase 30"
  section — full product acceptance and release-readiness pass. Ran
  the complete e2e suite in full for the first time since Phase 26
  (650 passed, 4 failed, 24.1m) and `apps/api` (825/825). The only
  failures are in protected body-simulation territory (`actor
  -anchors.spec.ts:300`, `body-custom-points-ui.spec.ts:281`,
  `body-grid.spec.ts:113`, `body-points.spec.ts:273` — all a
  window-resize/canvas-coordinate theme, attributed to `techcodie` via
  `git log`, reported and explicitly not touched, per CLAUDE.md).
  Walked three real journeys hands-on with genuine evidence, not just
  green assertions: Moodboards → Design Request → Concept →
  Merchandise (the "use as print" link correctly carries the concept
  forward and pre-loads it); the full Merchandise Customizer cycle —
  garment colour, independent region colour, two different region
  prints, scale/rotation, save, reopen via the Saved Designs index
  (every value correctly restored), and a real 1600×1900px export
  read from the file's own PNG header; and Embroidery Studio's export
  (a real 1600×1600px file with genuine stitch texture and a clean
  clipped silhouette) plus its zero-stitch Export/Save safeguard,
  re-confirmed by reading the current source. 1024px (not previously
  checked) showed zero horizontal overflow across every major page. A
  real bug was found and fixed in this phase's OWN driving script
  before it could produce a false finding: setting a colour `<input>`
  via a raw `el.value` assignment does not register with React's
  controlled-input tracking and silently no-ops — switched to
  Playwright's `.fill()`, the same technique the existing spec already
  uses. No in-scope product defect was found, so no code was changed
  this phase — the checkpoint records the acceptance evidence instead,
  per the phase's own explicit allowance for that outcome.
- **Previous checkpoint**: [2026-10-14.md](2026-10-14.md), "Phase 29"
  section — Embroidery Studio and Costume/Scene Studio workspace
  polish, real-browser audit. Embroidery Studio's existing layout and
  controls were found already strong; the one real defect was a
  mobile ergonomics issue — the three-column layout collapses to one
  column in literal DOM order below 900px, so a user scrolled past
  four full settings panels before ever seeing their own artwork
  preview. Fixed with one `order: -1` on the preview column
  (presentational only, nothing above 900px changes). On Costume
  Workspace, a systematic bounding-box sweep at 390px found one real,
  narrow overflow: the shared `StageBar` component's "— suggested"
  badge had `white-space: nowrap`, making one stage item wider than
  the screen on its own — fixed with a `max-width: 480px` wrap rule,
  which (since `StageBar` is not a protected file and renders on both
  pages) also fixed the identical overflow on Scene Studio without
  touching any of Ritik's named Scene Studio files. The page's dense
  story-day/wardrobe content was reviewed and left untouched — each
  looks like deliberate, reasoned design (documented inline in the
  component/CSS) rather than a defect. Verified: `tsc` clean, `next
  build` clean, embroidery-studio.spec.ts 21/21, stages-are-state.spec.ts
  4/4, five Costume Workspace specs 44/44 — no regressions, no
  protected or owner-gated file touched.
- **Previous checkpoint**: [2026-10-14.md](2026-10-14.md), "Phase 28"
  section — connected creative workflow. The Design Requests index was
  pure text despite every request carrying real image content (a
  reference image and/or generated concept images, already rendered in
  full on the detail page). Each card now leads with its most recent
  generated concept (by `createdAt`, never array position) when one is
  actually in storage, falling back to the reference image, falling
  back to no image for a request with genuinely neither yet — never a
  decorative placeholder. A real bug was found and fixed in the
  audit's OWN sign-in script first: `DevBanner` and `DevSignIn` each
  run an independent async probe, so waiting on the banner is not
  proof the sign-in button has mounted too — the exact "a guard must
  test its own premise" class of bug this repo's CLAUDE.md names.
  Verified: `tsc` clean, moodboards.spec.ts + workflow-index-pages.spec.ts
  24/24.
- **Previous checkpoint**: [2026-10-14.md](2026-10-14.md), "Phase 27"
  section — premium frontend transformation. A hands-on, real-browser
  visual audit (9 named product areas, two viewports, 28 screenshots)
  ranked five findings by user impact and fixed all five, reusing the
  existing design-token system throughout rather than introducing a
  second one. (1) The product's own creative output had no visual
  presence anywhere in its own UI — Saved Designs and product cards
  showed a flat colour dot or a generic emoji, never the garment.
  Fixed with one new shared, server-renderable component,
  `GarmentThumbnail` (reuses the existing pure `merchGarmentSvg`
  template function the customiser's own canvas already draws from),
  used in both places rather than duplicated. (2) The Merchandise
  Customizer's preview — the flagship surface — read as roughly equal
  weight to its control column, and "Recolour a part"/"Independent
  part print" sat in two visually disconnected boxes despite answering
  the same question. Fixed with a wider preview/control grid ratio, a
  larger frame, and a new `.merch-customizer__part-cluster` wrapper
  that merges the two groups into one panel with an active-row
  highlight tying a selected part to its print control — all
  presentational; `regionPrintTarget`/`regionPrintEligible` and every
  other piece of the Phase 25/26 regional-print state and logic is
  untouched. (3) Light/white garment colours had poor contrast against
  the preview frame's near-white background — fixed with a CSS
  `drop-shadow` on the live-preview canvas only, confirmed not to
  touch export pixels. (4) The Moodboards board grid used `auto-fill`,
  which reserves empty grid tracks for however many minimum-width
  columns a row could hold — with few boards, real cards stayed pinned
  at minimum width beside a wide band of blank page. Fixed by changing
  to `auto-fit` (one word), which collapses the empty tracks so real
  cards take the available width; identical behaviour once enough
  boards exist to fill a row. (5) The Sidebar's fixed 272px width
  consumed roughly 40% of a 600px viewport — flagged and deferred every
  phase since Phase 23. Fixed with an additive, CSS-only icon-rail
  collapse below 640px (no TSX/props/behaviour change — the nav
  already renders each item's icon and label as separate sibling
  elements), confirmed the collapsed icons remain real, clickable nav
  links. All five verified in a real browser at both baseline
  viewports (1440px/600px). `apps/web` typecheck clean, `next build`
  clean, merchandise-family + embroidery e2e **57/57**, Moodboards e2e
  **15/15**. See the checkpoint for the complete finding list, what was
  explicitly scoped out, and full pasted command output.
- **Previous checkpoint**: [2026-10-11.md](2026-10-11.md), "Phase 26"
  section — precision print placement & AI concept-to-garment
  integration. Closed Phase 25's own two stated limitations. (1)
  Regional prints can now be DRAGGED directly in the preview,
  independent of each other and of the whole-garment print/embroidery
  — the existing `dragTarget`/`moveTo` mechanism generalised from a
  two-way choice to N targets, no new coordinate system (region
  placements were already normalised frame-relative fractions). (2) A
  region's print source can now be an existing GENERATED AI CONCEPT,
  not only a moodboard image — the same two-kind source shape and the
  same project-scoped validation the top-level print source already
  has, extended to the per-region map
  (`apps/api/src/routes/merchandise.ts`, Ritik's area, approved before
  editing). Verified end to end through the REAL workflow (a Design
  Request, the real `/generate` route under the e2e harness's own
  `IMAGE_PROVIDER=fake`, "Use as merchandise print") and confirmed
  visually in a real browser, not only via automated assertions.
  `apps/api` 825/825, merchandise-family e2e 57/57, full e2e
  **654/654**. Scoped out, stated plainly: a
  project-wide concept browser (a pre-existing gap in the
  whole-garment picker too, not new) and a per-region drag-clamp
  tighter than the existing whole-frame range.
- **Previous checkpoint**: [2026-10-11.md](2026-10-11.md), "Phase 25"
  section — independent garment-part design & colour customisation.
  The teacher's own question answered directly: "different parts can
  be rendered with different designs and colours?" Region COLOUR was
  already independent since Phase 13 (re-verified, not re-built);
  region ARTWORK/print independence did not exist and was the real
  gap, because a region's print source is a reference into
  `moodboard_images` and needed the SAME project-scoped server-side
  validation the existing whole-garment print source already has, or
  it would reopen the cross-project leak class Phase 22 closed. Added
  `config.regionPrint` (`apps/api/src/routes/merchandise.ts`, Ritik's
  area, edited with explicit approval and flagged in the commit) — no
  `packages/db` migration needed, `config` is already free-form
  `jsonb`. Frontend: a "Part" selector offering only regions the
  renderer can reliably clip for the current view, a moodboard-only
  print picker per part (no new upload path, no new AI workflow),
  size/rotation controls, live preview via a per-region CSS mask, and
  export via the SAME `composePrintOnGarment` compositor given an
  extra `Path2D` clip — one compositor, not a parallel one. Verified
  at the pixel level (two regions, two different reference images, at
  once, in both the live preview and a real exported PNG) and
  confirmed visually in a real browser against the manual dev stack,
  not only via automated assertions. New e2e test: 55/55 merchandise
  -family, 821/821 `apps/api`, full suite **652/652**. Scoped out,
  stated plainly: generated-concept sources for a region print, and
  draggable per-region position (scale/rotation only, for now) — both
  genuinely achievable follow-ons, not silently worked around.
- **Previous checkpoint**: [2026-10-11.md](2026-10-11.md), "Phase 24"
  section — final integration and release acceptance. The MinIO
  blocker Phase 23 worked around is now fixed for real: reproduced the
  quay.io failure directly against the registry API (an anonymous
  token with a zero-action grant, not a credentials problem), confirmed
  via `dl.min.io`'s own HTTP 410 message that MinIO Inc. archived the
  open-source server entirely in 2025 with no official distribution
  left at all, and — after putting the resulting trust decision to the
  human rather than choosing alone — pinned a specific, independently
  -verified GHCR mirror by digest in both `docker-compose.yml` and CI.
  Validated via the actual `pnpm dev` startup path, not a standalone
  pull: a real `READY` banner, a real dev-login, a real presigned-URL
  upload. One non-destructive `chown` fixed a root-vs-non-root
  ownership mismatch on the worktree's own persistent volume along the
  way. The sub-768px overflow Phase 23 reported turned out to have ONE
  universal cause on every page tested — the dev banner's own
  un-wrapped flex row — found by walking the live DOM at narrowing
  widths rather than assumed; fixed with one `flex-wrap` property,
  moving the clean boundary from 768px to 640px. The remaining smaller,
  scattered sub-640px issues trace to the Sidebar's own deliberate
  fixed width and were correctly deferred rather than chased into a
  broad responsive redesign. Phase 23's fabric-texture/sheen rendering
  change, the full merchandise/AI-concept/saved-design journey, and
  the entire product were re-verified: full e2e **651/651, zero
  failures**.
- **Previous checkpoint**: [2026-10-11.md](2026-10-11.md), "Phase 23"
  section — the first frontend-only phase: a hands-on audit (real dev
  stack, driven in a browser) of merchandise customisation, the
  Moodboards → Design Request → AI concept path, and saved-design
  discovery found every control in that journey already working
  correctly, with honest failure states throughout. The one scoped
  visual-quality fix made: `lib/merch-garments.ts`'s flat gradient
  body fill gained a woven-cotton texture and a soft sheen, additive,
  with the shared `composeOnGarment` embroidery compositor
  deliberately untouched. Full e2e: 650/650.
- **Earlier**: [2026-10-11.md](2026-10-11.md), "Phase 22"
  section — closed all 49 confirmed project-scoping defects the Phase
  21 audit found in `scripts.ts`/`measurement-specs.ts` and escalated
  to a P0 handoff rather than fixing in one sitting. All 32 `scripts.ts`
  routes (including `GET /v1/images/:id`) and all 17
  `measurement-specs.ts` routes now require a `projectId` query
  parameter checked directly against the resource's own project — the
  identical pattern Phases 10/18–21 established. Full e2e, after
  confirming three apparent failures were machine-load noise: 649/649,
  21.4m. No confirmed critical cross-project write or deletion
  vulnerability remains open. Phase 21 (below) predates it, same file.
- **Earlier**: [2026-10-11.md](2026-10-11.md), "Phase 21"
  section — closed the three remaining P1 findings from the Phase 20
  register: board rename (`PATCH /v1/moodboards/:id`), character
  read/write exposure (`GET /v1/characters/:id`, `GET`/`PUT
  .../measurements` — the register called this read-only; auditing
  each route individually found `PUT .../measurements` is a genuine
  cross-project WRITE too), and a from-scratch full audit of
  `scripts.ts`/`measurement-specs.ts` (requested by this phase's own
  mission). That audit found 49 confirmed project-scoping defects —
  far beyond the register's "~35 more routes" estimate, including
  several that permanently corrupt another project's data or spend
  real money against it. One was fixed, selected for being
  categorically different from every other finding this session:
  `GET /v1/scripts/:id/analyse` bypassed even ORG-level RLS entirely
  (a process-wide in-memory job map with no org binding at all) — a
  cross-**organisation** leak, worse than any cross-project gap found
  in Phases 18–20. The other 48 are escalated to a new P0 handoff,
  explicitly NOT mechanically fixed given the risk of a blanket
  rewrite across Scene Studio's core file and the protected
  `specification_*` measurement tables. **A real regression was
  caught by the full e2e suite, not by review**: fixing the three
  character routes broke the character detail page and the
  measurements table for every character, because two server
  components call the backend directly rather than through the
  Next.js proxy this session otherwise relies on — found (9 e2e
  failures), fixed, and the affected specs re-run clean (30/30)
  before committing. The one e2e failure Phase 20 reported in
  techcodie's own territory passed cleanly this phase, confirming it
  was transient. Full e2e this phase: 649/649, clean.
  Phase 20 (the three P0 clusters this phase's P1 work follows) is in
  the same file, same day, directly above; Phase 18 (the
  design-requests.ts fix Phase 19/20/21's audits build on)
  is in [2026-10-10.md](2026-10-10.md), same session, the day before;
  Phase 17 (live print-clip) before that, same file; Phase 16 (the
  same fix, export-only) before that; Phase 15 (the same empty-plan
  fix, in Embroidery Studio) before that; Phase 14 (the evaluation
  suite, the Merchandise-side empty-plan fix) before that; Phase 13
  (real per-region recolouring) before that; Phase 12 (teacher
  feedback, capability audit, PNG export) before that; Phase 11
  (themed bundles) before that; Phases 8–10 before that; Phases 3–7 are
  in [2026-10-09.md](2026-10-09.md), two days before.

Not pushed. Not merged to `main`.

## What is real right now, on this branch

**Phase 24 is the final integration and release-acceptance phase**,
and it closed the two real gaps Phase 23 reported rather than fixed.

**The local-dev MinIO blocker was upstream-permanent, not transient,
and is now fixed.** Reproduced the exact quay.io failure against the
registry API directly: the anonymous token endpoint returns a 200 and
a well-formed JWT for `repository:minio/minio:pull`, but the token's
own `access` grant is `"actions":[]` — empty — so every pull 401s
regardless of tag. Checked further per the mission's instruction to
consult official sources: `dl.min.io`'s binary release endpoints, for
every platform, now return HTTP 410 with MinIO Inc.'s own words — "The
open-source MinIO Server, MinIO Client (mc) and MinIO KES projects are
archived and no longer maintained." There is no official distribution
left anywhere. Put the resulting trust decision to the human rather
than picking an image unilaterally, since it bears on supply-chain
trust for object storage, not a pure engineering call. Approved: pin a
specific, independently-verified community GHCR mirror, dev-only.
Tested two candidates before pinning either — one claims a public,
transparent re-host but actually requires GHCR authentication even for
an anonymous pull, reproduced directly; the other (`intikhab49/
minio-from-source`) genuinely works: a real pull succeeds, `--version`
prints a real commit-id and MinIO's own AGPLv3 license text, and the
pinned digest was confirmed to be a genuine multi-arch (amd64 + arm64)
manifest-list INDEX, not an architecture-specific child, so it
resolves correctly on both GitHub Actions' amd64 runners and this
arm64 dev machine. One non-destructive defect found and fixed along
the way: the worktree's own persistent volume was initialised by the
old (root-running) image, and the new image runs as non-root — a
`chown` on the volume's existing files (nothing deleted, verified
present before and after) resolved it, following the fix MinIO's own
error message named. Validated via the ACTUAL startup path: a cold
`pnpm dev` through to the real `READY` banner, then a real dev-login
and a real presigned-URL upload, both 200 — not just a standalone
image pull. The identical fix applied to CI's MinIO step, simulated
locally with the exact command CI runs (clean, healthy), but not yet
confirmed against real GitHub Actions since nothing here is pushed.

**The sub-768px overflow had ONE universal cause, not many — found by
walking the live DOM at narrowing widths on five unrelated pages
rather than guessing.** Every page's overflow at 640px traced to the
exact same component: `DevBanner`'s `.dev-banner`, a `flex` row with
no `flex-wrap`, rendered globally whenever the dev-login shim is live.
All five pages showed the identical 726px `scrollWidth` — the banner's
own row was the floor every page's width could not go below. Fixed
with one property. Re-diagnosed after: the clean boundary moves from
768px to 640px on four of five pages tested; the remaining smaller,
scattered sub-640px issues (a collection card's fixed min-width, a
moodboard image-remove button, a form input) are genuinely separate
root causes in separate components, and trace at the floor to the
Sidebar's own fixed, deliberate, cross-every-page width — no
collapsible nav exists anywhere in this product. Correctly deferred
rather than chased into the broad responsive redesign the mission
cautioned against. New regression test verified the honest way:
`git stash` on the CSS alone, watched it fail (86px overflow at
640px), restored, watched it pass.

**Everything from Phase 23 was re-verified, not merely assumed
intact.** The full "garment output quality lab" (every silhouette
-clipping, recolouring, and the fabric-texture regression test): 31/31.
The complete Moodboards → Design Request → generate-concept →
use-as-merchandise-print-source → save → reload journey, run
deterministically against the fake provider (no live AI call needed
or made): verified via `moodboards.spec.ts`'s own dedicated test for
exactly this. `apps/api` full suite unchanged at 818/818 (no API code
touched this phase). `next build` and typecheck clean. **Full e2e:
651 passed (651), zero failures** — including techcodie's own body
-simulation territory, untouched this phase and green.

See [2026-10-11.md](2026-10-11.md)'s "Phase 24" section for the
complete investigation, both fixes, and the updated register.

**Phase 23 is the first frontend-only phase this session, and it is
mostly a confirmation rather than a fix.** The mission asked for a
hands-on audit of merchandise customisation, the AI-concept/design
-request path, and saved-design discovery/navigation — not a read of
the code, an actual browser driven through the real dev stack (a real
Fastify API, a real Next server, a real Postgres/MinIO, the real dev
-login shim). Every control exercised worked correctly:

- collection → product → customise (garment colour, per-region
  recolour, a print pulled from a real uploaded Moodboard reference,
  embroidery from a real uploaded artwork) → save → the saved-designs
  index → reopen with state restored exactly, including the
  edit-vs-duplicate save semantics (`Save changes` / `Save as a new
  design` / `Discard and start fresh`);
- print and embroidery both genuinely clip to the garment's own
  silhouette (confirmed via the export, not just the live canvas);
  embroidery produces real stitch-texture rendering once given artwork
  with actual contrast, and a flat single-colour upload correctly
  refuses with a specific, honest cause rather than silently producing
  nothing;
- Moodboards → annotate → Design Request → `Generate Concept` with no
  `OPENAI_API_KEY`/`IMAGE_API_KEY` configured anywhere in this
  worktree returns a 503 and the page shows "Image generation is not
  available in this environment — no provider key is configured" —
  exactly the honest message the product direction note above has
  been waiting on evidence for since Phase 18.

One layout gap was found and reported, not fixed: below ~768px
viewport width the page overflows horizontally (390px needs 726px);
every realistic desktop/laptop width (768/1024/1280px) is already
clean, and a dedicated overflow test already exists and already passes
at those widths — a low-priority edge case for a desk-bound production
tool, not the phase's priority.

**The one scoped visual-quality fix**, chosen by the human after the
audit's two real candidates (this layout gap, or richer rendering)
were put to them directly, because the mission's own Section D was cut
off mid-list in the prompt as received: `lib/merch-garments.ts`'s
garment body went from a flat 5-stop linear gradient to that same
gradient plus a woven-cotton texture (`feTurbulence`, reduced to a
faint black alpha) and a soft upper-chest sheen (a radial white
gradient blended `screen`) — both clipped to the BODY path's own
silhouette via a `<clipPath>` built from the identical `d` string the
garment's alpha channel already is, so there is no new geometry for a
print or embroidery's own clipping mask to disagree with. The shared
`composeOnGarment` compositor (`EmbroideryPlacement.tsx`, which
Embroidery Studio also depends on) was deliberately NOT touched — the
richer garment image flows through its existing multiply-light pass
unchanged, so embroidery reads more textured too with zero edits to,
or risk for, Embroidery Studio's own test suite.

Verified as a real change, not an assumed one: sampled a 40px interior
strip of the exported garment and counted distinct pixel values (2
before, consistent with a smooth gradient; 17+ after), then wrote a
permanent regression test on that measurement and checked it the
honest way — reverted the fix with `git stash`, watched the new test
fail (`distinctCount: 2` against a threshold of 8), restored the fix,
watched it pass — before keeping it. `merchandise.spec.ts` +
`merchandise-quality.spec.ts` (the full pixel-level "garment output
quality lab", every silhouette-clipping and recolouring assertion) +
`merchandise-bundles.spec.ts` + `embroidery-studio.spec.ts`: 54 passed
(54). `apps/web` typecheck and `next build`: clean. Full e2e suite:
**650 passed (650), zero failures** — including techcodie's own
body-simulation territory, untouched this phase and green.

Also found, and worked around without editing any tracked file: this
worktree's own `pnpm dev` cannot start, because
`quay.io/minio/minio:RELEASE.2024-10-13T13-34-11Z` is no longer
pullable (401 Unauthorized on the manifest HEAD) and is no longer in
the local Docker image cache either, despite other worktrees' running
containers still using it. Not a repository defect — `docker-
compose.yml` is unedited — and worth a real fix in a future phase
(see "Next recommended task" in the Phase 23 checkpoint). This
session's own manual exploration used the worktree's already-healthy
e2e Postgres/MinIO (5495/9070) under a separate database and bucket,
never touching the e2e suite's own data.

See [2026-10-11.md](2026-10-11.md)'s "Phase 23" section for the
complete audit, the fix, and the updated register.

**Phase 22 closes all 49 confirmed project-scoping defects Phase 21's
audit found and escalated** — the P0 handoff this register has carried
since Phase 21. All 32 `scripts.ts` routes (including `GET
/v1/images/:id`) and all 17 `measurement-specs.ts` routes now require a
`projectId` query parameter, checked directly against the resource's
own project in SQL via new, file-private helper pairs
(`resolveScriptInProject`/`resolveImageInProject`;
`resolveSpecificationInProject`/`resolveGarmentIdentityInProject`) — the
identical pattern Phases 10/18–21 established, never reused across
files by this session's own convention. Fifteen new `apps/api`
regression tests across two new "project isolation" describe blocks,
each built against a second project minted inside an existing org
(not a second org — the gap this phase closes is specifically
cross-PROJECT within one org, distinct from the cross-ORG RLS tests
these files already had). Every Next.js proxy route under
`apps/web/app/api/scripts/`, `.../images/`, `.../measurement-specs/`
and `.../garment-identities/` updated to forward `session.projectId`.
A repo-wide grep for direct-caller bypasses — the exact blind spot
Phase 21's own regression came from — found eight more call sites this
phase: six plain pages (`cast`, `history`, both breakdown-print pages,
`scene` [the bare script fetch and the scenes fetch], `summary`) and
two measurement-spec pages (the editor and its print view). Scene
Studio's own `apps/web/app/scene/page.tsx` is Ritik's named territory
and was fixed in its own flagged commit — a query-string addition
only, no change to rendering, state, or save/reload behaviour.

The full e2e suite's first run reported 4 failures. One was real and
expected: `production-sheet.spec.ts` asserts the print page's exact
literal `apiFetch` URL by reading its source text, and this phase's fix
correctly changed that literal — the test's expected string needed
updating to match, fixed in its own commit. The other three
(`garment-identity.spec.ts`, two `measurement-specs.spec.ts` body-
simulation tests) were bare 90-second timeouts with no assertion
failure, during a run that took 1.4 hours against a 19.9-minute
baseline with an identical test count — while a second Playwright/
Chromium batch from an earlier targeted run was still active on the
machine. Per CLAUDE.md's "capture before you re-run," `test-results/`
was copied before any further action; all three affected spec files
were then re-run in isolation, clean (101/101, 6.1m, no code change),
and the full suite re-run clean afterward (649/649, 21.4m) — identical
to Phase 21's own clean baseline, confirming the three timeouts were
machine load, not a regression. `apps/api` full suite: 818/818 (was
803 at the start of this phase). No confirmed critical cross-project
write or deletion vulnerability remains open anywhere in either file.
See [2026-10-11.md](2026-10-11.md)'s "Phase 22" section for the
complete reconciliation, fix, and updated register.

**Phase 21 closes the three remaining P1 findings from the Phase 20
register and discovers the true scale of the `scripts.ts`/
`measurement-specs.ts` gap is far larger than that register
estimated.** Three small `apps/api` fixes, each flagged for Ritik's
review and approved explicitly before editing:
- **`PATCH /v1/moodboards/:id`** (board rename) — the one route on
  this file Phase 20 left open. Reuses Phase 20's own
  `resolveBoardInProject` helper.
- **`characters.ts`** (`GET /v1/characters/:id`, `GET`/`PUT
  /v1/characters/:id/measurements`) — the register called this
  read-only exposure; checking each route individually (per this
  phase's own mission instruction, rather than assuming siblings share
  one defect) found `PUT .../measurements` is a genuine cross-project
  WRITE, able to overwrite another project's character's measurement
  profile outright.
- **`GET /v1/scripts/:id/analyse`** — selected from a from-scratch,
  line-by-line audit of `scripts.ts` (3972 lines, 39 routes) and
  `measurement-specs.ts` (2435 lines, 26 routes) that found **49
  confirmed project-scoping defects**, not the register's estimated
  "~35 more routes." This ONE route is categorically worse than
  everything else found: it never touched the database transaction at
  all, answering from a process-wide in-memory job map keyed only on
  script id — bypassing even ORG-level RLS, so any organization on the
  server could poll another's running analysis job. Fixed with the
  identical existence check its sibling `POST .../analyse` already
  uses. **The other 48 confirmed defects (31 in `scripts.ts`, 17 in
  `measurement-specs.ts`) were deliberately NOT fixed** — escalated to
  a new P0 handoff for a dedicated future phase, since scripts.ts is
  Scene Studio's own core, most heavily tested file and
  measurement-specs.ts touches the protected `specification_*` tables
  this phase's own brief named explicitly — mechanically rewriting 49
  routes in one sitting was rejected as the opposite of "smallest safe
  correction."

**A real regression was caught by the full e2e suite, not by code
review.** Fixing the three character routes broke
`apps/web/app/characters/[id]/page.tsx` and
`apps/web/app/measurements/page.tsx` for EVERY character, not only a
cross-project one — both call the backend directly rather than through
the Next.js proxy routes this session otherwise relies on to inject
`session.projectId`, a blind spot the grep sweep used in Phases 18–20
never hit (every caller there happened to go through a proxy). Found
as 9 failures in `characters.spec.ts`, evidence captured before
anything else (`cp -R test-results ...`, per CLAUDE.md's "capture
before you re-run"), fixed, and the exact three affected specs
re-run clean (30/30) before anything was committed. A repo-wide
re-sweep for the same blind spot on every Phase 18–20 fix found
nothing else. Full e2e this phase: 649/649, zero failures — including
`garment-identity.spec.ts:305`, the one failure Phase 20 reported in
techcodie's own territory, now passing cleanly with no change to that
file, confirming it was transient. See
[2026-10-11.md](2026-10-11.md)'s "Phase 21" section for the complete
audit, fix, and updated register.

**Phase 20 closes all four P0 security clusters the Phase 19
release-gap register identified, none of them touched before this
phase.** Three `apps/api` files, flagged for Ritik's review and
approved explicitly before each edit, same discipline as every prior
`apps/api` change this session:
- **`costumes.ts`** (highest blast radius in the register — Scene
  Studio's own core, shipped resource): `GET /v1/characters/:id/costumes`,
  `POST /v1/characters/:id/costumes`, `GET`/`PATCH`/`DELETE
  /v1/costumes/:id` all resolved by id alone. `DELETE` was real,
  irreversible data loss on a costume's full working config (colours,
  fabric, embroidery placement) across a project boundary. Two new
  helpers (`resolveCharacterInProject`, `resolveCostumeInProject`)
  filter the caller's `projectId` directly into each row's own join.
- **`moodboards.ts`**'s image and annotation routes (six of them —
  create/edit/delete for both images and annotations): all resolved
  their parent board by id alone. `DELETE` on an image cascades its
  own annotations (real data loss); `POST` let a caller inject a
  reference image or annotation onto ANOTHER project's board. One
  shared `resolveBoardInProject` helper closes all six.
- **`merchandise.ts`**'s products/collections/bundles surface (13
  routes behind three shared helpers — `resolveCollection`,
  `resolveProduct`, `resolveBundle`): `DELETE` on a bundle is real data
  loss; every other route let a caller read or write another
  project's catalogue. Fixed at the HELPER level, so TypeScript's own
  signature change forced every call site (including two routes not
  individually named in the Phase 19 register's summary) to be updated
  consistently, rather than leaving siblings on the old, unscoped
  helpers as a new inconsistency.

Fourteen new API tests across the three clusters, following the
identical pattern Phase 10/18/19 already established (400 when
`projectId` is missing, a real resource in a SECOND project in the
SAME org refused identically to a nonexistent one, the resource left
untouched by a refused write, correct resolution against its own
project preserved). A real bug was caught IN one of these new tests
before it shipped, not in the fix: presigning a replacement upload
against the wrong project produced an honest `409`, not the `201` the
test's first draft wrongly expected — because a storage key is derived
from the board's REAL project, never the caller's claim. One hundred
fifty-plus existing call sites across four test files and twelve web
proxy/page files updated to pass the now-required parameter. Full
`apps/api`: 794/794 (was 780 at the start of this phase). Full e2e:
648 passed, 1 failed — the one failure is in `garment-identity.spec.ts`,
entirely outside this phase's changed files, in techcodie's own active
body-simulation territory (confirmed by `git log`), and reported
rather than fixed or re-run, per CLAUDE.md's standing boundary around
that surface. See [2026-10-11.md](2026-10-11.md)'s "Phase 20" section
for the full audit, fix, and updated register.

**Phase 19 audits the product end to end against real code and real
tests, confirms the Phase 13–18 record mostly holds, and closes the
single most severe gap the audit found: cross-project data loss on a
saved Movie Merchandise design.** `GET`/`PATCH`/`DELETE
/v1/merchandise/designs/:id` resolved a design by id alone, trusting
RLS's ORG boundary only — a saved design embeds its print source,
embroidery config and garment colour (the terminal, persisted artifact
of the whole AI-customisation journey), so `DELETE` was real,
irreversible data loss across a project boundary and `PATCH` a silent
cross-project overwrite. Closed with the identical required-
`projectId` shape Phase 10/18 already proved, via a shared
`requireProjectId()` helper and a `resolveDesign()` that now filters
the project directly into its own join. Five new API tests; the one
Next.js proxy route (`designs/[id]/route.ts`) that already holds
`session.projectId` now forwards it on all three methods. The
cross-product journey itself (Moodboard → annotation → Design Request
→ concept → merchandise → saved design → reopen → export) and Phases
13–17's rendering/embroidery/clipping guarantees were all **re-verified,
not reopened** — the real regression suites that already prove each
stage were re-run clean this phase rather than re-derived from the
source a second time. A broader audit found the identical
org-only-RLS pattern on SEVEN further route clusters (`merchandise.ts`'s
products/bundles routes, `moodboards.ts`'s board-rename/image/
annotation routes, `costumes.ts`'s and `characters.ts`'s own `:id`
routes) — confirmed by reading the actual handlers, not inferred —
and NOT fixed this phase; each is recorded, ranked by severity, in
the checkpoint's own release-gap register. See [2026-10-11.md](2026-10-11.md)'s
"Phase 19" section for the full audit, the fix, and the register.

**Phase 18 closes the Phase-10-flagged project-scoping gap on the real
AI-generation endpoint, after confirming the workflow it protects is
already complete.** `GET /v1/design-requests/:id`, `PATCH
/v1/design-requests/:id`, and `POST /v1/design-requests/:id/generate`
fetched or mutated a row by id with ORG-LEVEL RLS ONLY — any member of
the org could read, edit, or trigger PAID AI-image generation against
a design request belonging to a different project in the same org.
Closed with the required-`projectId`-query-parameter shape already
proven on the sibling `GET /v1/design-requests/concepts/:id` route: a
400 if missing, filtered directly into the row fetch, a project
mismatch reading IDENTICALLY to "does not exist." Six new API tests;
the three Next.js proxy routes that already hold `session.projectId`
now forward it, so no client component needed a new value threaded
through it. Before selecting this fix, this phase re-audited the real
AI image pipeline from scratch (not from memory) and found a
real, tested, end-to-end AI-customization workflow already live —
Moodboard reference → annotation → Design Request → generated concept
→ "Use as merchandise print" → saved/reopened/exported — which is why
this phase did not build a new generation path, and why activating
`editGarmentImage` against a real photographic reference (still
correctly unvalidated, still blocked on a missing credential) was
identified but deliberately not opened. See the checkpoint's own
"Phase 18" section for the full audit, the exact severity ranking
inherited from Phase 10, and why the write-side target validation
inside the PATCH/generate handlers was already correct before this
phase touched anything.

**Phase 17 completes Phase 16's fix for the LIVE preview.** The print
overlay is a flat CSS `<img>` (`merch-customizer__print-overlay`), and
it had no silhouette clip at all — Phase 16 deliberately left it
untouched, scoping that fix to the export only. Reproduced with a REAL
SCREENSHOT of the live frame (`frame.screenshot()`, decoded and
strip-scanned, not a CSS read) at the identical Sleeve-preset/scale-0.5
placement Phase 16 used: the print's own magenta appeared from pixel
`x=1` of the screenshot, continuously, well before the tee's own
silhouette began. **Fixed** by wrapping the print `<img>` in a new
`merchandise-print-mask` `<div>` that is NEVER rotated or translated
(unlike the print image inside it), carrying a CSS `mask-image` built
from the exact same garment data URL the canvas itself loads for the
same product/colour/view/region — set via a new piece of state,
`printMaskUrl`, inside the same effect that already sets
`garmentImage`, so the two can never independently disagree.
Masking the print `<img>` directly was considered and rejected on
paper first: its own `rotate()` transform would have rotated the mask
along with it, which is wrong for a mask representing the garment's
FIXED silhouette — the correct shape is a stationary wrapper around a
freely-transformed child. **A real SSR hydration bug was found and
fixed before it shipped**: the first draft computed the mask URL with
a plain `useMemo` during render, and `merchGarmentDataUrl` returns
`''` under SSR (its own existing guard) — moved into `useState`, set
only from the client-only effect, mirroring how `garmentImage` itself
already avoids the identical trap. **Proven the diagnostic itself is
meaningful**, not merely passing: the fix was temporarily disabled
(twice — an invalid mask URL first, which Chromium treats as "fully
masked" rather than "unmasked" and was correctly recognised as not a
useful control; then no mask properties at all) and the exact same
screenshot-and-scan re-run, reproducing the leak (`x=1` onward,
magenta) before the real fix was restored. Drag was re-verified
working after the fix (real `page.mouse` events, confirmed the clipped
print's visible position changes); front/back independence, save/
reload and embroidery visibility rely on `merchandise.spec.ts`'s own
pre-existing tests, re-run clean rather than duplicated.

**Phase 16 fixes a real print-compositing defect**: the print
placement sliders (and especially the "Sleeve" preset, the one way to
move a print off-centre without a numeric x/y input) allow a
scale/position whose box extends past the garment's actual
(non-rectangular) silhouette, and `composePrintOnGarment` painted
there anyway — onto the transparent background behind the garment,
which reads as the print floating off the edge rather than sitting on
the shirt. Reproduced with a real export BEFORE any fix: a full-width
strip scan at the print's own vertical centre found the print's own
colour starting at the canvas's left EDGE (x=0 of a 1600px-wide
export), while the tee's own silhouette does not begin until roughly
x=120 of that same export — 120 pixels of print floating in empty
space. **Fixed** by composing the print on a separate offscreen layer
first, then clipping that whole layer to the garment image's own alpha
channel via `destination-in` — the identical masking technique
`renderStitchedLayer` (`EmbroideryCanvas.tsx`) already uses to clip
embroidery's own stitched layer to its artwork's shape, reused rather
than invented fresh. The garment SVG is already transparent outside
its own outline, so the mask is exact. Export-only — the live
CSS-overlay preview (Phase 12's own established scope boundary) and
the shared `composeOnGarment` embroidery depends on are both
untouched. Proven with the same real-export strip-scan technique,
post-fix, plus a second check confirming the clip does not eat a print
that genuinely sits inside the garment.

**Phase 15 confirms and fixes the same empty-plan honesty gap in
Embroidery Studio proper**, the surface Phase 14 flagged but left
unchecked. Reproduced by reading the code and then writing a failing
test first: `ready = image !== null && plan !== null` was the only
gate on Export and Save in `EmbroideryStudio.tsx`, and a plan can be
non-null with zero stitches (the same `removeBorderRegion` background-
removal flood-fill, for the same reason — a perfectly uniform-colour
upload IS its own border colour, edge to edge). The plan's own
`unworked` counter — documented as a guaranteed invariant, "must be
zero" — does not catch this either: an entirely-removed region has
zero PIECES, so `unworked` reads `0 of 0`, satisfied by having nothing
to check. **Fixed UI-only**: a `hasStitches` check gates both Export
and Save (in their button state AND their own callback guards), and an
honest message names the cause and the one real, always-reachable
remedy (the "Flat background: Keep" control, never gated on `ready`).
`lib/embroidery.ts` and `composeOnGarment` are untouched — confirmed
already correct for this case (the garment-view compositor already
early-returns on zero stitches). Proven by a regression test that does
not stop at re-enabled buttons: it actually exports a real file and
saves a real design that reads back from the API after recovery.

**Phase 14 adds a real garment-output evaluation suite and fixes one
defect it found.** `apps/web/tests/merchandise-quality.spec.ts` (7
tests) covers every supported product type, light/dark colour,
front/back, print aspect ratio at two scales, real alpha transparency
(embroidery AND print), every genuinely supported recolouring region
on every product (not only the hoodie Phase 13 itself tested), and
print+embroidery+region-colour together across independent views with
a save/reload round trip — each test attaching its own preview/export
images and configuration to Playwright's own HTML report, which IS
this phase's visual-comparison workflow (checked first whether one
already existed; it did, so nothing new was built). The suite's own
FIRST draft crashed 3 of 6 tests outright (`JavaScript heap out of
memory`) by returning full pixel buffers from `page.evaluate` — fixed
by moving every comparison inside the browser, a real defect in the
evaluation tooling itself, found and fixed before being relied on.

**The real product defect it found**: uploading a fully-opaque,
perfectly uniform-colour image as embroidery artwork produces a `plan`
that is non-null (so Merchandise's embroidery settings panel appears
in full, as though embroidery had been applied) but has ZERO stitches
— `removeBorderRegion`'s background-removal flood-fill correctly (if
silently) treats a single-colour image as entirely "background", since
nothing in it differs from its own border. The garment showed nothing
at all, with no error, and neither existing embroidery test (in
`merchandise.spec.ts` or `embroidery-studio.spec.ts`) caught it — both
only ever checked that the settings panel appears, never that anything
is actually visible on the garment. **Fixed with the smallest
appropriate addition**: `MerchandiseCustomizer.tsx` now shows an
honest message for exactly this case; the shared embroidery pipeline
(`lib/embroidery.ts`, `composeOnGarment`) is untouched. A regression
test proves the fix. `EmbroideryCanvas.tsx`/`EmbroideryStudio.tsx` was
NOT audited for the same gap this phase — flagged as a follow-up, not
checked.

**Phase 13 adds real per-region garment recolouring to Movie
Merchandise** — a "Recolour a part" control next to the main garment-
colour swatch, offering only regions a product's SVG template
genuinely draws as a separate shape (`GARMENT_REGIONS` in
`lib/merch-garments.ts` is the single source of this list): collar
(tee/sweatshirt/pyjama), hood/pocket/cuffs/hem (hoodie), cuffs/hem
(sweatshirt), handle (bag). **Sleeve is never offered, on any
product** — every template fuses the torso and both sleeves into one
continuous body path, so there is nothing to isolate without redrawing
the asset. Deterministic, not AI, not a raster mask: each region was
already its own SVG element before this phase (just all deriving their
fill from the same single hex); the change is which hex a given
element's existing shading math runs on, not a new rendering technique.
Proven at the pixel level — a new e2e test reads the canvas's actual
`getImageData` to show one region changes while every other sampled
region stays byte-identical, a reset returns to the exact original
bytes, repeated re-application does not drift, and the override
survives a real save/reload. Needed one additive, backward-compatible
field (`config.regionColors`) on the existing `merchandise_designs`
route — flagged for Ritik, no `packages/db` migration (the column is
already `jsonb`). See the checkpoint's own "Phase 13" section for the
full capability map, the validated spike re-check (still blocked on a
key), and why print/embroidery realism and AI-editing activation are
still not started.

**Phase 25 adds the other half: independent PRINT per region, not
only colour.** Same `GARMENT_REGIONS` capability map, but now a region
can also carry its own moodboard-sourced print, independent of the
whole-garment print and of every other region, correctly clipped
(`Path2D`, both live preview and export), correctly view-scoped
(unlike `regionColors`), and saved via a new `config.regionPrint`
field on the same route. See the checkpoint's own "Phase 25" section
for the full detail, including what was deliberately scoped out
(generated-concept region sources; draggable region-print position).

**Phase 26 closes both of those** — a region's print can now be
dragged directly in the preview (the existing frame-relative
normalised placement model, no new coordinate system), and can source
from an existing generated AI CONCEPT as well as a moodboard image
(the same two-kind source shape and project-scoped validation the
top-level print already has). See the checkpoint's own "Phase 26"
section for the full detail, including what remains deliberately
scoped out (a project-wide concept browser; a tighter per-region drag
clamp).

**Phase 12 adds a real PNG export to Movie Merchandise** — an "Export
{view} Preview PNG" button that renders the current view at 1600px
wide through the SAME `composeOnGarment` the live preview already uses
for embroidery, reusing `EmbroideryStudio.tsx`'s own export pattern
exactly (offscreen canvas, `canvas.toBlob`, a real downloaded file).
Print — which the live preview renders as a flat CSS-blended `<img>`,
never canvas pixels — gets a NEW export-only function
(`composePrintOnGarment`) giving it the same shadow+multiply treatment
embroidery's own compositing already has; the live on-screen rendering
is completely untouched, so this is additive with zero risk to the
already-tested drag/placement behaviour. Driven by direct teacher
feedback prioritising OUTPUT QUALITY over UI/feature breadth — see the
checkpoint's own "Phase 12" section for the full audit this came from
(what print/embroidery/recolouring/AI-generation capabilities actually
exist today, verified from the code, not assumed) and what is
deliberately NOT started yet (pending a promised follow-up prompt with
detailed scope).

Unchanged in shape from Phase 5 through 10 — see those phases' own
sections. Phase 11 adds one real feature, built on an explicit decision
note rather than guessed:

**Themed Merchandise Bundles.** A named grouping of several DIFFERENT
products (a tee, a hoodie, a tote) within one collection — distinct from
`pack_size` (N identical units of ONE product), which is untouched.
Two new tables (`merchandise_bundles`, `merchandise_bundle_items` —
migration `0084`), seven new API routes
(`registerMerchandiseBundles` in `merchandise.ts`), and a full UI:
a "Themed Bundles" section on the collection catalogue page, and a
bundle detail page supporting create/rename/describe, add/remove
members (products, not designs — this phase's own brief resolved the
one question Phase 10's note left open), reorder (persisted), and
delete-without-touching-members. Every member link reuses the Phase 9
`?design=` deep link to reach "its real product and its saved
customisation" — no second navigation mechanism.

**Membership is a product, not a design** — the read side resolves
"where available" to the product's most recently updated saved design,
honestly reporting `null` when none exists. No quantity (consistent
with this subsystem's repeated "no inventory" boundary). `position` is
display order only. Scoped to exactly one collection (the single
biggest assumption Phase 10's note flagged, kept conservative rather
than guessed open). Real edit support — a deliberate, reasoned
departure from collections/products' own append-only convention.

## Verified this session (commands run, output pasted in the checkpoint)

Phase 17 (this session) — see [2026-10-10.md](2026-10-10.md)'s Phase 17
section for full detail:
- `merchandise-quality.spec.ts` (targeted, the new regression test):
  1/1 passed.
- Broader batch (`merchandise-quality`+`merchandise`+
  `merchandise-bundles`+`embroidery-studio`): 53/53 passed (1.9m).
- `apps/api` full suite: 770/770 passed (unchanged count — no
  apps/api change this phase).
- `apps/web` typecheck: clean. `next build`: clean.
- `apps/web` e2e, full suite: see "Full e2e (Phase 17)" in the
  checkpoint for the number — run in the background this session;
  check there before citing a count.
- No `packages/db` change this phase, so that suite was not re-run —
  Phase 12's 446/446 still holds.
- Two disposable diagnostic scripts used this phase (a live-frame
  screenshot scan, and a deliberate "break the fix, confirm the test
  would have caught it" control) were both deleted after their
  evidence was recorded in the checkpoint — nothing speculative
  committed.

Phase 16 (carried forward, unchanged this session) — see
[2026-10-10.md](2026-10-10.md)'s Phase 16 section for full detail:
- `merchandise-quality.spec.ts` (targeted, the new regression test):
  1/1 passed.
- Broader batch (`merchandise-quality`+`merchandise`+
  `merchandise-bundles`+`embroidery-studio`): 52/52 passed (1.9m).
- `apps/api` full suite: 770/770 passed (unchanged count — no
  apps/api change this phase).
- `apps/web` typecheck: clean. `next build`: clean.
- `apps/web` e2e, full suite: see "Full e2e (Phase 16)" in the
  checkpoint for the number — run in the background this session;
  check there before citing a count.
- No `packages/db` change this phase, so that suite was not re-run —
  Phase 12's 446/446 still holds.

Phase 15 (carried forward, unchanged this session) — see
[2026-10-10.md](2026-10-10.md)'s Phase 15 section for full detail:
- `embroidery-studio.spec.ts` (targeted, the new regression test): 1/1
  passed.
- `embroidery-studio.spec.ts` (full file): 21/21 passed (35.6s).
- Broader batch (`embroidery-studio`+`merchandise`+
  `merchandise-bundles`+`merchandise-quality`): 51/51 passed (1.7m).
- `apps/api` full suite: 770/770 passed (unchanged count — no
  apps/api change this phase).
- `apps/web` typecheck: clean. `next build`: clean.
- `apps/web` e2e, full suite: see "Full e2e (Phase 15)" in the
  checkpoint for the number — run in the background this session;
  check there before citing a count.
- No `packages/db` change this phase, so that suite was not re-run —
  Phase 12's 446/446 still holds.

Phase 14 (carried forward, unchanged this session) — see
[2026-10-10.md](2026-10-10.md)'s Phase 14 section for full detail:
- `merchandise-quality.spec.ts` (new, targeted): 7/7 passed (1.1m),
  after fixing the evaluation tooling's own OOM-crash bug (see above)
  and two bugs in the test's own placement-geometry assumptions.
- Broader batch (`merchandise`+`merchandise-bundles`+
  `merchandise-quality`+`embroidery-studio`): 50/50 passed (1.8m).
- `apps/api/test/merchandise.test.ts` (targeted): 87/87 passed
  (unchanged count — no apps/api change this phase).
- `apps/api` test: 770/770 passed, full suite (unchanged count).
- `apps/web` typecheck: clean. `next build`: clean.
- `apps/web` e2e, full suite: see "Full e2e (Phase 14)" in the
  checkpoint for the number — run in the background this session;
  check there before citing a count.
- No `packages/db` change this phase, so that suite was not re-run —
  Phase 12's 446/446 still holds.
- Mid-session: the host's Docker daemon itself failed (not merely
  slow) under the same pre-existing high-load condition documented
  since Phase 11; the human in this session quit and restarted Docker
  Desktop directly and explicitly authorized restarting this
  worktree's own two containers, which was done (scoped, same
  precedent as Phase 11's MinIO restart). Every run after that was
  clean and fast, corroborating that Phase 13's 4 "failures" were
  genuinely load-related, not logic.

Phase 13 (carried forward, unchanged this session) — see
[2026-10-10.md](2026-10-10.md)'s Phase 13 section for full detail:
- `apps/api/test/merchandise.test.ts` (targeted): 87/87 passed (up from
  81 — +6 new `regionColors` tests, round-trip/preserve/malformed-
  input/bounded-count/non-object coverage).
- `apps/api` test: 770/770 passed, full suite (up from 764).
- `apps/web` typecheck: clean. `next build`: clean.
- `apps/web` targeted e2e (`merchandise`+`merchandise-bundles`):
  23/23 passed (2.6m), including the new pixel-level region-isolation
  test.
- `apps/web` e2e, full suite: see "Full e2e (Phase 13)" in the
  checkpoint for the number — run in the background this session;
  check there before citing a count.
- No `packages/db` change this phase, so that suite was not re-run —
  Phase 12's 446/446 still holds.
- Both validation spikes re-checked for credential availability
  (still none) and re-read for what they actually measure — neither
  script modified; see Part 2 of the Phase 13 checkpoint section.

Phase 12 (carried forward, unchanged this session) — see
[2026-10-10.md](2026-10-10.md)'s Phase 12 section for full detail:
- `apps/web` targeted e2e (`merchandise`+`merchandise-bundles`+
  `moodboards`+`embroidery-studio`): 57/57 passed (16+6+15+20, exact
  file test-count match), after fixing one real regression the export
  addition exposed in an EXISTING drag test (a cached bounding box
  invalidated by an auto-scroll the new, taller layout now triggers —
  not a flake, confirmed 3/3 failing before the fix, 5/5 clean after).
- `apps/web` typecheck: clean. `next build`: clean.
- `apps/web` e2e, full suite: **638/638 passed (24.4m)**, zero
  failures — the 637 Phase 11 already proved clean plus the 1 new
  export test.
- No `apps/api`/`packages/db` change this phase, so those suites were
  not re-run — Phase 11's own numbers below still hold.

Phase 11 (carried forward, unchanged this session) — see
[2026-10-10.md](2026-10-10.md)'s Phase 11 section for full detail and
exact pasted output:
- `packages/db` test: 446/446 passed (up from 433 — +11 new bundle-table
  tests, +2 `LOAD_BEARING` entries). Also fixed, pre-existing: 37
  instances of a `?? null` omission bug in `constraints.test.ts` that
  was blocking `tsconfig.test.json`'s own typecheck — confirmed to be
  this session's own earlier work, not a different contributor's, so
  fixed directly.
- `apps/api/test/merchandise.test.ts` (targeted): 81/81 passed (up from
  62 — +19, all passed first run).
- `apps/api` test: 764/764 passed, full suite (up from 745).
- `apps/web` typecheck: clean. `next build`: clean — new route
  `/merchandise/[collectionId]/bundles/[bundleId]` present.
- `apps/web` e2e: `merchandise-bundles.spec.ts` 6/6 after one test-
  timing fix; a broader 7-file batch then surfaced a SECOND, real
  component bug (an optimistic reorder that never reverted or reported
  a failed save) — fixed in the component itself, not only the test;
  re-verified `--repeat-each=3` (18/18) then the same broader batch
  clean (89/89).
- `apps/web` e2e, full suite: **637/637 passed (24.7m)**. A
  Docker/virtualization host issue (pre-existing, pinned at 177% CPU
  since 2026-09-30, unrelated to this session) OOM-killed this
  worktree's MinIO container mid-session; recovered by restarting that
  ONE container once the host itself settled (load average back to
  single digits) — a scoped action on this worktree's own test
  infrastructure, not the host-level fix correctly avoided while the
  condition was active. See the checkpoint's own "Full e2e (Phase 11)"
  section for the full timeline.

Carried forward from Phase 10, unchanged this session: the Phase 10
full-e2e result (631/631, clean solo run).

Nothing here is a projection — every number was produced by a command in
this session, or is explicitly marked as carried forward or
honestly-missing.

## Do not re-verify from scratch

A future session should re-run the relevant suite only if it has changed
code since the commit this file names — not to re-confirm what this file
already states with evidence.

## Known limitations (see the 2026-10-11 checkpoint's Phase 21 section, and its release-gap register, for full detail)

Carried forward from Phase 10/11/12/13/14/15/16/17/18/19/20, unchanged
except where noted, plus new findings:

- **CLOSED Phase 21**: the three P1 findings Phase 20 left open —
  `PATCH /v1/moodboards/:id` (board rename); `GET /v1/characters/:id`,
  `GET`/`PUT /v1/characters/:id/measurements` (worse than described —
  `PUT` is a confirmed cross-project WRITE, not only a read). A real
  regression this phase's own fix caused (two server components
  bypassing the Next.js proxy, breaking the character page and
  measurements table for everyone) was caught by the full e2e suite
  and fixed before committing — see the Phase 21 checkpoint's Part 3.
- **NEW, P0 — found but NOT fixed this phase**: a from-scratch audit
  of `scripts.ts`/`measurement-specs.ts` (requested by Phase 21's own
  mission) found **49 confirmed project-scoping defects** — far
  beyond the ~35 the Phase 20 register estimated. One was fixed —
  `GET /v1/scripts/:id/analyse`, which bypassed even ORG-level RLS
  entirely via a process-wide in-memory job map, a cross-
  **organisation** leak categorically worse than any cross-project gap
  found in Phases 18–20. The other 48 (31 in `scripts.ts`, including
  writes that permanently corrupt another project's breakdown log or
  spend money against it; 17 in `measurement-specs.ts`, including an
  unconditional `DELETE` of another project's entire measurement
  spec) are escalated to a precise, severity-ranked handoff for a
  dedicated future phase — deliberately not mechanically fixed given
  the risk of rewriting Scene Studio's core file and touching
  protected `specification_*` tables in one sitting.
- **CLOSED Phase 20**: all four P0 clusters the Phase 19 register
  left open. `GET`/`PATCH`/`DELETE /v1/costumes/:id` and
  `GET`/`POST /v1/characters/:id/costumes` (Scene Studio's own core
  resource — the highest blast radius in the register); six
  moodboard image/annotation routes (`DELETE` cascaded real data
  loss); thirteen merchandise products/collections/bundles routes
  (via their three shared resolve-helpers). Every one now requires a
  `projectId` query parameter, filtered directly into the resource's
  own lookup, mismatch reading identically to "does not exist."
  **CLOSED by re-verification this phase**: the one e2e failure Phase
  20 reported (`garment-identity.spec.ts`, techcodie's own territory)
  passed cleanly in Phase 21's full e2e run with no change to the
  file — confirmed transient, not a regression.
  The denormalised-`project_id` question on `moodboard_images`/
  `design_request_concepts` remains open, unchanged.
- **CLOSED Phase 19**: `GET`/`PATCH`/`DELETE /v1/merchandise/designs/:id`
  had no project filter, only org-level RLS — any org member could
  read, silently overwrite, or permanently DELETE another project's
  saved merchandise design. Now requires a `projectId` query
  parameter on all three, filtered into `resolveDesign`'s own join,
  mismatch reads identically to "does not exist."
- **CLOSED Phase 18**: the three Phase-10-flagged `design-requests.ts`
  routes (`GET`/`PATCH /:id`, `POST .../generate`) had no project
  filter, only org-level RLS — any org member could read, edit, or
  trigger paid AI generation against another project's design
  request. Now requires a `projectId` query parameter on all three,
  filtered into the row fetch, mismatch reads identically to "does not
  exist." **STILL OPEN, correctly**: `editGarmentImage` against a real
  photographic reference remains unvalidated and unopened — blocked on
  a missing `IMAGE_API_KEY`/`OPENAI_API_KEY`, and on the codebase's own
  stated caution about this exact path (quoted in the Phase 18
  checkpoint).
- **CLOSED Phase 17**: the LIVE preview's print overlay had the exact
  same silhouette-clipping gap Phase 16 fixed in the export — a flat
  CSS `<img>` with no clip at all. Now wrapped in a `mask-image`'d
  `<div>` built from the same garment asset the canvas loads, never
  itself rotated/transformed (only the print `<img>` inside it is), so
  the mask cannot rotate away from the garment's fixed silhouette when
  a user spins the print. Preview and export now agree at the
  garment's own edge.
- **CLOSED Phase 16**: a print scaled/placed so its own box extended
  past the garment's actual (non-rectangular) silhouette painted there
  anyway, onto the transparent background behind the garment — visible
  as a print floating off the edge in the exported PNG. Clipped to the
  garment's own alpha channel (`destination-in`), the same technique
  embroidery's own artwork-shape clipping already used.
- **CLOSED Phase 15**: Embroidery Studio proper
  (`EmbroideryStudio.tsx`) had the exact same empty-plan honesty gap
  Phase 14 found in Movie Merchandise — `ready` (not stitch count) was
  the only gate on Export and Save, and the plan's own `unworked`
  invariant does not catch an entirely-removed (zero-piece) region
  either. Now: Export/Save gated on `hasStitches`, an honest message
  names the cause and the real remedy, proven by a regression test
  that recovers an actually-blocked Export and Save.
- **CLOSED Phase 14**: the same gap in Movie Merchandise's own
  embroidery panel.
- **CLOSED Phase 13**: "no localised garment recolouring" — real,
  deterministic, pixel-proven per-region recolouring now exists for
  collar/hood/pocket/cuffs/hem/handle, whichever a product genuinely
  draws as a separate shape. **STILL OPEN**: no photorealistic
  print/embroidery placement, and no SLEEVE-level recolouring (needs
  new template geometry, not only plumbing).
  `editGarmentImage` is still a real, unvalidated primitive — not
  activated yet.
- No per-request spend ceiling; no arbitrary-costume picker; sleeve as
  a GARMENT SHAPE stays UI-only; only one embroidery element per view;
  undo/redo not implemented; keyboard-only dragging has no equivalent
  (inherited from Embroidery Studio).
- **CLOSED Phase 12**: "print stays a DOM overlay, with no light
  treatment at all" — the live preview is still a DOM overlay
  (deliberately; Phase 16 did not change this either), but it already
  carries CSS `mix-blend-mode`/shadow (Phase 12), and the EXPORT path
  composites it into canvas pixels with the same light treatment
  embroidery already has (Phase 12) and now also clips it to the
  garment's own silhouette (Phase 16).
- `/merchandise/designs` is N+1 in request count — unchanged, documented
  tradeoff. Bundle routes introduce no NEW N+1 (checked specifically).
- No reverse link from a product to the bundles containing it
  (navigation runs collection→bundle→product only). Low risk, worth a
  small follow-up.
- `POST .../bundles/:id/items`'s position assignment is not serialized
  against a true concurrent add to the same bundle — cosmetic tie only
  (no uniqueness constraint on `position`), never a data-integrity
  failure.
- **CLOSED Phase 10/11**: P4 (themed bundles) — decided in Phase 10,
  built in Phase 11. The original Phase 6 Section 6 list (P1–P4) is now
  fully addressed.
- `config.regionColors` (Phase 13) remains flagged for Ritik's review
  (additive, backward-compatible, no migration).
- **`design-requests.ts`'s project-scoping fix** (Phase 18),
  **`merchandise.ts`'s designs-fix** (Phase 19), **Phase 20's three
  fixes** (`costumes.ts`, `moodboards.ts`'s image/annotation routes,
  `merchandise.ts`'s products/collections/bundles), and **Phase 21's
  three fixes** (`moodboards.ts`'s board rename, `characters.ts`,
  `scripts.ts`'s analyse-polling route) are all flagged for Ritik's
  review, same discipline throughout — not "not touched" any more,
  but none of the nine has evidence of actual review or merge yet
  (checked via `git log --author=SE7EN2028` before writing this).

## Remaining workflow-audit gaps (Phase 6 Section 6)

**All four (P1–P4) are now addressed** — P1 (Phase 7), P2 (Phase 8), P3
(Phase 9), P4 (Phase 10 decision + Phase 11 build). Smaller gaps found
along the way are listed under "Known limitations" above, not under
this heading, since they were never part of the original Section 6
list.

## Next recommended task

See the full prioritised release-gap register in
[2026-10-11.md](2026-10-11.md)'s Phase 21 section (P0/P1/P2/Deferred,
with evidence, affected workflow, owner, and verification method per
item). **All P1 findings from the Phase 20 register are now closed;
two NEW P0 items were added this phase**, reflecting the true scale a
full audit found. In priority order:
1. **A dedicated, explicitly-scoped phase for `scripts.ts`'s 31
   remaining confirmed defects** — the single largest, most severe
   item in the register now. Batch by the natural clusters (reads,
   then writes, then the standalone `GET /v1/images/:id`), with full
   `scene-studio.spec.ts`/`workspaces.spec.ts` regression between
   batches, not one sweep.
2. **A dedicated, explicitly-approved phase for
   `measurement-specs.ts`'s 17 remaining confirmed defects** — needs
   sign-off before any line changes, given the protected
   `specification_*` tables.
3. **Ritik's review** of all nine project-scoping fixes now flagged
   across four sessions' worth of `apps/api` work (Phase 18/19/20/21)
   — no evidence of review yet, checked fresh this phase.
4. **Awaiting the detailed implementation scope and acceptance
   criteria** for activating `editGarmentImage` against a real
   photographic reference — regional recolouring (Phase 13), the
   capability audit (Phase 12), a real evaluation suite (Phase 14),
   FOUR confirmed-and-fixed output-quality defects (two embroidery
   honesty gaps, Phase 14/15; print-clipping in both the export AND the
   live preview, Phase 16/17), AND a now project-scoped, confirmed-complete
   generation-and-concept workflow (Phase 18/19) are all in place as
   foundations for it.
5. A real `IMAGE_API_KEY`/`OPENAI_API_KEY`, set as an env var (never
   pasted into chat) — the actual blocker on running the two existing
   validation spikes and getting real evidence instead of architecture
   reasoning.
6. A real SLEEVE region would need new template geometry (splitting
   the fused torso+sleeve path in `lib/merch-garments.ts`), not only
   plumbing.
7. `config.regionColors` (Phase 13) and migration `0084`/the seven
   bundle routes (Phase 11) remain part of the same Ritik review
   bundle as item 3.
8. The host machine's `com.apple.Virtualization.VirtualMachine`
   process caused a real Docker daemon failure in Phase 14 (not merely
   slowness) — the human in that session restarted Docker directly;
   the root cause is still unexamined and worth a look independent of
   this branch.
