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
fixed the SAME class of defect in Embroidery Studio proper**, and
**Phase 16 found and fixed a real print-compositing defect**: an
oversized or edge-placed print painted past the garment's own
silhouette into transparent background in the exported PNG, now
clipped to the garment's own shape. Placeit.net-level PHOTOREALISTIC
print/embroidery placement and activating real AI editing still do
not exist; the blocker on answering THAT with evidence (not
architecture guesses) is still that no
`IMAGE_API_KEY`/`OPENAI_API_KEY` is configured anywhere in this
worktree, so the two validation spikes that already exist
(`scripts/swatch-probe.mts`, `scripts/print-placement-probe.mts`) have
never been run.

## Where things stand (as of 2026-10-10, Phase 16)

- **Worktree**: `/Users/anshbaheti/costume-ai-moodboards`
- **Branch**: `web/moodboards`
- **HEAD**: `d87ff94` — see "Commit SHA (Phase 16)" in
  [2026-10-10.md](2026-10-10.md) for the full list; check `git log -1`
  rather than trusting a stale SHA here.
- **Latest checkpoint**: [2026-10-10.md](2026-10-10.md) — read its
  "Phase 16" section: a print scaled/placed so its own box extends past
  the garment's actual (non-rectangular) outline used to paint there
  anyway, into the transparent background behind the garment —
  reproduced with a real export (a strip scan found the print's own
  colour starting at the canvas's left EDGE, 120 pixels before the
  garment's own silhouette began) and fixed by clipping the print's
  composed layer to the garment image's own alpha channel
  (`destination-in`), the same masking technique already proven for
  embroidery's own artwork shape. Export-only; the live preview and the
  shared embroidery compositor are both untouched. Phase 15 (the same
  empty-plan fix, in Embroidery Studio) precedes it in the same file,
  same day; Phase 14 (the evaluation suite, the Merchandise-side
  empty-plan fix) before that; Phase 13 (real per-region recolouring)
  before that; Phase 12 (teacher feedback, capability audit, PNG
  export) before that; Phase 11 (themed bundles) before that; Phases
  8–10 before that; Phases 3–7 are in [2026-10-09.md](2026-10-09.md),
  the day before.

Not pushed. Not merged to `main`.

## What is real right now, on this branch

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

Phase 16 (this session) — see [2026-10-10.md](2026-10-10.md)'s Phase 16
section for full detail:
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

## Known limitations (see the 2026-10-10 checkpoint's Phase 16 section for full detail)

Carried forward from Phase 10/11/12/13/14/15, unchanged except where
noted, plus new findings:

- **CLOSED this phase**: a print scaled/placed so its own box extended
  past the garment's actual (non-rectangular) silhouette painted there
  anyway, onto the transparent background behind the garment — visible
  as a print floating off the edge in the exported PNG. Now clipped to
  the garment's own alpha channel (`destination-in`), the same
  technique embroidery's own artwork-shape clipping already used.
  Export-only. **STILL OPEN**: the LIVE preview's print overlay (a flat
  CSS `<img>`) has no equivalent clip — see Next recommended task.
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
- The three Phase-10-flagged `design-requests.ts` findings (`GET`/
  `PATCH /v1/design-requests/:id`, `POST .../generate`) — unchanged,
  still flagged for Ritik, not touched.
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

## Remaining workflow-audit gaps (Phase 6 Section 6)

**All four (P1–P4) are now addressed** — P1 (Phase 7), P2 (Phase 8), P3
(Phase 9), P4 (Phase 10 decision + Phase 11 build). Smaller gaps found
along the way are listed under "Known limitations" above, not under
this heading, since they were never part of the original Section 6
list.

## Next recommended task

See "Next recommended task" in [2026-10-10.md](2026-10-10.md)'s Phase 16
section. In priority order:
1. **Awaiting the detailed implementation scope and acceptance
   criteria** for activating `editGarmentImage` (real AI editing) in
   the product — regional recolouring (Phase 13), the capability audit
   (Phase 12), a real evaluation suite (Phase 14), and now three
   confirmed-and-fixed output-quality defects (two embroidery
   honesty gaps, Phase 14/15; one print-clipping defect, Phase 16) are
   all in place as foundations for it.
2. A real `IMAGE_API_KEY`/`OPENAI_API_KEY`, set as an env var (never
   pasted into chat) — the actual blocker on running the two existing
   validation spikes and getting real evidence instead of architecture
   reasoning.
3. The LIVE print preview (a flat CSS `<img>`, unlike the export as of
   this phase) still has no silhouette clip — a smaller, lower-risk
   follow-up now that the clipping technique is proven in the export
   path; worth reconsidering once there is time to verify it does not
   disturb the already-tested drag behaviour.
4. A real SLEEVE region would need new template geometry (splitting
   the fused torso+sleeve path in `lib/merch-garments.ts`), not only
   plumbing.
5. Ritik's review of: `config.regionColors` (Phase 13); migration
   `0084` and the seven bundle routes (Phase 11); the three
   Phase-10-flagged `design-requests.ts` findings — `POST
   .../generate`'s cross-project spend first.
6. The host machine's `com.apple.Virtualization.VirtualMachine`
   process caused a real Docker daemon failure in Phase 14 (not merely
   slowness) — the human in that session restarted Docker directly;
   the root cause is still unexamined and worth a look independent of
   this branch.
