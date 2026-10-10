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
"Phase 12" section. **Phase 13 has now built the first real piece of
this** — true per-region garment recolouring (see below) — but
Placeit.net-level PHOTOREALISTIC print/embroidery placement and
activating real AI editing still do not exist; the blocker on
answering THAT with evidence (not architecture guesses) is still that
no `IMAGE_API_KEY`/`OPENAI_API_KEY` is configured anywhere in this
worktree, so the two validation spikes that already exist
(`scripts/swatch-probe.mts`, `scripts/print-placement-probe.mts`) have
never been run.

## Where things stand (as of 2026-10-10, Phase 13)

- **Worktree**: `/Users/anshbaheti/costume-ai-moodboards`
- **Branch**: `web/moodboards`
- **HEAD**: see "Commit SHA (Phase 13)" in [2026-10-10.md](2026-10-10.md)
  once committed — check `git log -1` rather than trusting a stale SHA
  here.
- **Latest checkpoint**: [2026-10-10.md](2026-10-10.md) — read its
  "Phase 13" section: real per-region garment recolouring (collar,
  hood, cuffs, hem band, pocket, handle — whichever a product type
  genuinely draws as a separate shape), pixel-level e2e proof, and a
  fresh re-check of the two AI validation spikes (still blocked on a
  key). Phase 12 (teacher feedback, capability audit, PNG export)
  precedes it in the same file, same day; Phase 11 (themed bundles)
  before that; Phases 8–10 before that; Phases 3–7 are in
  [2026-10-09.md](2026-10-09.md), the day before.

Not pushed. Not merged to `main`.

## What is real right now, on this branch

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

Phase 13 (this session) — see [2026-10-10.md](2026-10-10.md)'s Phase 13
section for full detail:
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

## Known limitations (see the 2026-10-10 checkpoint's Phase 13 section for full detail)

Carried forward from Phase 10/11/12, unchanged except where noted, plus
new findings:

- **CLOSED this phase**: "no localised garment recolouring" — real,
  deterministic, pixel-proven per-region recolouring now exists for
  collar/hood/pocket/cuffs/hem/handle, whichever a product genuinely
  draws as a separate shape. **STILL OPEN**: no photorealistic
  print/embroidery placement, and no SLEEVE-level recolouring (needs
  new template geometry, not only plumbing — see Part 4.1/Next task).
  `editGarmentImage` is still a real, unvalidated primitive — not
  activated this phase either.
- No per-request spend ceiling; no arbitrary-costume picker; sleeve as
  a GARMENT SHAPE stays UI-only; only one embroidery element per view;
  undo/redo not implemented; keyboard-only dragging has no equivalent
  (inherited from Embroidery Studio).
- **CLOSED this phase**: "print stays a DOM overlay" — still true for
  the LIVE preview (deliberately, zero risk to the tested drag
  behaviour), but the EXPORT path now composites it into canvas pixels
  with the same light treatment embroidery already has.
- `/merchandise/designs` is N+1 in request count — unchanged, documented
  tradeoff. Bundle routes introduce no NEW N+1 (checked specifically).
- The three Phase-10-flagged `design-requests.ts` findings (`GET`/
  `PATCH /v1/design-requests/:id`, `POST .../generate`) — unchanged,
  still flagged for Ritik, not touched this phase either.
- **NEW this phase**: no reverse link from a product to the bundles
  containing it (navigation runs collection→bundle→product only). Low
  risk, worth a small follow-up.
- **NEW this phase**: `POST .../bundles/:id/items`'s position
  assignment is not serialized against a true concurrent add to the
  same bundle — cosmetic tie only (no uniqueness constraint on
  `position`), never a data-integrity failure.
- **CLOSED this phase**: P4 (themed bundles) — decided in Phase 10,
  built in Phase 11. The original Phase 6 Section 6 list (P1–P4) is now
  fully addressed.
- **NEW this phase**: `config.regionColors` is flagged for Ritik's
  review (additive, backward-compatible, no migration — see the
  checkpoint's own Part 11).

## Remaining workflow-audit gaps (Phase 6 Section 6)

**All four (P1–P4) are now addressed** — P1 (Phase 7), P2 (Phase 8), P3
(Phase 9), P4 (Phase 10 decision + Phase 11 build). Smaller gaps found
along the way are listed under "Known limitations" above, not under
this heading, since they were never part of the original Section 6
list.

## Next recommended task

See "Next recommended task" in [2026-10-10.md](2026-10-10.md)'s Phase 13
section. In priority order:
1. **Awaiting the detailed implementation scope and acceptance
   criteria** for activating `editGarmentImage` (real AI editing) in
   the product — regional recolouring (this phase) and the capability
   audit (Phase 12) are now both in place as foundations for it.
2. A real `IMAGE_API_KEY`/`OPENAI_API_KEY`, set as an env var (never
   pasted into chat) — the actual blocker on running the two existing
   validation spikes and getting real evidence instead of architecture
   reasoning.
3. A real SLEEVE region would need new template geometry (splitting
   the fused torso+sleeve path in `lib/merch-garments.ts`), not only
   plumbing — larger and separate from this phase's scope.
4. Ritik's review of: this phase's `config.regionColors` addition to
   `merchandise.ts`; migration `0084` and the seven bundle routes
   (Phase 11); the three Phase-10-flagged `design-requests.ts` findings
   — `POST .../generate`'s cross-project spend first.
5. The host machine's own `com.apple.Virtualization.VirtualMachine`
   process (177% CPU since 2026-09-30, OOM-killed a container once
   already this session) is still worth a look independent of this
   branch.
