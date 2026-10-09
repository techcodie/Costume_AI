# CURRENT — CostumeAI

**Read this first.** This file and the latest dated checkpoint in this
directory are the persistent record of what is actually built, verified
against the real repository state rather than recalled from memory. If this
file and the code disagree, the code is right — update this file.

## Where things stand (as of 2026-10-10, Phase 10)

- **Worktree**: `/Users/anshbaheti/costume-ai-moodboards`
- **Branch**: `web/moodboards`
- **HEAD**: `b4b51359737f4b369b3f648643b0faffdb40d64c` as of Phase 10 —
  two commits after `69ae361` (Phase 9's own backfill). Phase 11 (themed
  bundles) is in progress in the same session; check `git log -1` rather
  than trusting this once it lands.
- **Latest checkpoint**: [2026-10-10.md](2026-10-10.md) — read its
  "Phase 10" section: the `GET /v1/design-requests/concepts/:id`
  project-isolation fix (Phase 9's own flagged finding, now closed), plus
  three MORE instances of the same gap found and reported in neighbouring
  routes (not fixed — flagged for Ritik), plus a full themed-bundle
  product decision note (P4 — decision only, nothing built). Phase 8/9
  precede it in the same file, same day; Phases 3–7 are in
  [2026-10-09.md](2026-10-09.md), the day before.

Not pushed. Not merged to `main`.

## What is real right now, on this branch

Unchanged in shape from Phase 5 through 9 — see those phases' own
sections. Phase 10 is a security fix plus a decision document, no new
user-visible feature:

**`GET /v1/design-requests/concepts/:id` is now project-scoped, not only
org-scoped.** Before this phase, the route (used to resolve a
`?printConcept=` carried forward onto a Merchandise product page) only
checked RLS's org boundary — its own comment said so. A concept from a
DIFFERENT project in the SAME org could be read, including a presigned
URL to the actual generated image. Fixed with a required `projectId`
query parameter and a join-and-filter, the same shape Phase 8 already
used for the two WRITE paths in `merchandise.ts`. A mismatch reads
identically to "does not exist" — never a different status that would
confirm the id is real elsewhere.

**Three neighbouring routes in the same file share the identical gap —
confirmed, NOT fixed this phase, flagged for Ritik:** `GET
/v1/design-requests/:id` (a larger exposure — full detail, not only
preview), `PATCH /v1/design-requests/:id` (an unauthorised write), and
`POST /v1/design-requests/:id/generate` (the most severe — real spend
across a project boundary). Out of this phase's explicit mandate
("the concept preview endpoint" specifically) and `apps/api` is Ritik's
area, so these are reported with severity ranking rather than fixed
without being asked.

**Themed bundles (P4): decision only, nothing built.** Confirmed from
the actual code: `pack_size` (N identical units of one design) is
shipped and working; a themed bundle (several DIFFERENT designs grouped
and named as one package — the teacher's "T-shirt, bag, hoodie" example)
does not exist in any form, and `merchandise_collections`/
`merchandise_products` have no PATCH or DELETE at all today. Full
proposal in the checkpoint: a new `merchandise_bundles` +
`merchandise_bundle_items` pair, scoped to one collection, referencing
existing `merchandise_designs.id` rows (never duplicating identity), no
quantities/ordering/optional-items in v1 (out of the brief's own
"no inventory" scope), with real edit support (a deliberate departure
from the append-only convention collections/products use today, reasoned
explicitly rather than copied blindly). Biggest open question needing
the teacher's/product owner's answer before any schema work: can a
bundle span multiple collections, or is single-collection scope always
right?

## Verified this session (commands run, output pasted in the checkpoint)

Phase 10 (this session) — see [2026-10-10.md](2026-10-10.md)'s Phase 10
section for full detail and exact pasted output:
- `apps/api` design-requests test (targeted): 20/20 passed.
- `apps/api` test: 745/745 passed, full suite (up from 742).
- `packages/db` test: 433/433 passed (unchanged — no schema touched).
- `apps/web` typecheck: clean. `next build`: clean.
- `apps/web` e2e, targeted (`moodboards`+`merchandise`+
  `workflow-index-pages`): 39/39 passed — includes the real lifecycle
  test that exercises this exact route through the UI, confirming the
  now-required `projectId` round-trips correctly end to end.
- `apps/web` e2e, full suite: **631/631 passed (32.3m)**, zero failures,
  on a clean solo run. A concurrent first attempt (run alongside two
  `packages/db` test runs on the same container) produced 6 unrelated-
  looking failures; evidence captured, then disproven by the clean
  re-run — resource contention, not a regression.

Carried forward from Phase 9, unchanged this session: db 433/433, the
Phase 9 full-e2e result (631/631, after that phase's own tripwire fix).

Nothing here is a projection — every number was produced by a command in
this session, or is explicitly marked as carried forward.

## Do not re-verify from scratch

A future session should re-run the relevant suite only if it has changed
code since the commit this file names — not to re-confirm what this file
already states with evidence.

## Known limitations (see the 2026-10-10 checkpoint's Phase 10 section for full detail)

Carried forward from Phase 9, unchanged, minus the one this phase closes,
plus new findings:

- No per-request spend ceiling; no arbitrary-costume picker;
  `editGarmentImage` unconnected; sleeve as a GARMENT SHAPE stays
  UI-only; only one embroidery element per view; undo/redo not
  implemented; print stays a DOM overlay; keyboard-only dragging has no
  equivalent (inherited from Embroidery Studio).
- The moodboard-reference provenance caption (Phase 7) links to the
  BOARD, not the specific image — unchanged, accepted.
- `/merchandise/designs` is N+1 in request count — unchanged, documented
  tradeoff.
- **CLOSED this phase**: `GET /v1/design-requests/concepts/:id`'s
  project isolation (was flagged at the end of Phase 9).
- **NEW this phase, flagged for Ritik, not fixed**: `GET
  /v1/design-requests/:id`, `PATCH /v1/design-requests/:id`, and `POST
  /v1/design-requests/:id/generate` all share the identical org-only
  (not project-scoped) gap the concept route had — see the checkpoint's
  severity ranking. `POST .../generate` is the most urgent: it spends
  real provider cost across a project boundary.
- **NEW this phase**: `merchandise_collections`/`merchandise_products`
  have no PATCH or DELETE at all — confirmed while auditing pack/bundle
  behaviour, not a regression, a pre-existing append-only design that
  the themed-bundle proposal recommends NOT copying for the new bundle
  tables.

## Remaining workflow-audit gaps (Phase 6 Section 6)

P1 (Phase 7), P2 (Phase 8), P3 (Phase 9) are done. P4 now has a full
decision note (this phase) but is **not implemented** — needs the
teacher's/product owner's answer to the open questions in the checkpoint
before any migration is written.

## Next recommended task

See "Next recommended task" in [2026-10-10.md](2026-10-10.md)'s Phase 10
section:
1. Ritik's review of the concept-endpoint fix, and his prioritisation of
   the three neighbouring findings (`POST .../generate`'s cross-project
   spend first).
2. The teacher's/product owner's answer on bundle scope
   (single-collection vs. cross-collection) before any bundle migration.
