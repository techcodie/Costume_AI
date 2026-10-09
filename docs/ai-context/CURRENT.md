# CURRENT — CostumeAI

**Read this first.** This file and the latest dated checkpoint in this
directory are the persistent record of what is actually built, verified
against the real repository state rather than recalled from memory. If this
file and the code disagree, the code is right — update this file.

## Where things stand (as of 2026-10-10, Phase 9)

- **Worktree**: `/Users/anshbaheti/costume-ai-moodboards`
- **Branch**: `web/moodboards`
- **HEAD**: `f9e061b96e50bef20ea4c4bbe5b8a4f3f4586ebb` — three commits
  after `17b92dc` (Phase 8's own backfill). See "Commit SHA (Phase 9)"
  in [2026-10-10.md](2026-10-10.md) for what each commit contains.
- **Latest checkpoint**: [2026-10-10.md](2026-10-10.md) — read its
  "Phase 9" section (P3 from Phase 6's own workflow audit: project-wide
  index pages for Design Requests and saved Merchandise Designs, now
  built). Phase 8 precedes it in the same file, same day; Phases 3–7 are
  in [2026-10-09.md](2026-10-09.md), the day before.

Not pushed. Not merged to `main`. This phase touches **only
`apps/web/**`** — no `packages/db` or `apps/api` change, so nothing here
needs Ritik's review.

## What is real right now, on this branch

Unchanged in shape from Phase 5/6/7/8 — see those phases' own sections
for the customisation engine, the correctness fixes, the backward-
provenance link, and the project-scoped print-source validation. Phase 9
adds two new pages and one new deep-link mechanism, all built from
endpoints that already existed:

**`/design-requests`** — a project-wide index of every Design Request,
reusing `GET /v1/projects/:id/design-requests` (fully typed, already
returning full detail, never before called by any page). Shows each
request's reference, resolved target (with honest orphan handling), and
whether a concept has been generated, with a target-kind filter and a
"has a generated concept" toggle. Added as a real Sidebar nav item
(INSPIRATION group, after Moodboards).

**`/merchandise/designs`** — a project-wide index of every saved
Merchandise design, composed server-side from three existing endpoints
(collections → products → designs, no new API). Shows each design's
garment colour, its collection/product, and front/back print/embroidery
status, with a text search. Reached via a link from `/merchandise` (no
new Sidebar item — Movie Merch stays one entry).

**A saved design now has a real, reloadable deep link** —
`/merchandise/[collectionId]/products/[productId]?design=[id]` — read by
the product page and auto-loaded by `MerchandiseCustomizer` on mount via
the SAME `loadDesign` its own manual list already calls. Proven to
survive an actual cold `page.reload()`, not only client navigation.

## Verified this session (commands run, output pasted in the checkpoint)

Phase 9 (this session) — see [2026-10-10.md](2026-10-10.md)'s Phase 9
section for full detail and exact pasted output:
- `packages/db` test: 433/433 passed (unchanged — no schema touched).
- `apps/api` test: 742/742 passed (unchanged — no API touched).
- `apps/web` typecheck: clean. `next build`: clean — both new routes
  present in the route table, confirming the static `designs` segment
  resolves ahead of the dynamic `[collectionId]` one rather than
  colliding with it.
- `apps/web` e2e, targeted (`workflow-index-pages`+`moodboards`+
  `merchandise`+`no-model-claims`+`reachability`): 46/46 passed — all 9
  new tests passed first run; the extended lifecycle test and both
  edited existing tests passed unchanged.
- `apps/web` e2e, full suite: **631/631 passed (27.0m)**, zero failures,
  after one real fix: `scene-studio.spec.ts`'s own nav-count tripwire
  (hardcoded at 19) fired exactly as designed when Design Requests became
  nav item twenty — updated to 20 with a dated comment, same convention
  every prior nav addition there already followed. A second failure on
  the first run (`fit-model.spec.ts:586`) was unrelated (same commit,
  `81b8beb`, as Phase 7's `costume-layers.spec.ts` finding) and did not
  reproduce on the clean re-run. See the checkpoint's own "Full e2e
  (Phase 9)" section for both runs' full detail.

Carried forward from Phase 8, unchanged this session: the Phase 7
full-e2e result (621/622, one pre-existing unrelated failure in
`costume-layers.spec.ts`, confirmed by Phase 8's own full run as
622/622 — that failure does not reproduce reliably and is unrelated to
this branch's own work either way).

Nothing here is a projection — every number was produced by a command in
this session, or is explicitly marked as carried forward.

## Do not re-verify from scratch

A future session should re-run the relevant suite only if it has changed
code since the commit this file names — not to re-confirm what this file
already states with evidence.

## Known limitations (see the 2026-10-10 checkpoint's Phase 9 section for full detail)

Carried forward from Phase 8, unchanged, plus two new ones from this
phase:

- No per-request spend ceiling; no arbitrary-costume picker;
  `editGarmentImage` unconnected; sleeve as a GARMENT SHAPE stays
  UI-only; only one embroidery element per view; undo/redo not
  implemented; print stays a DOM overlay; keyboard-only dragging has no
  equivalent (inherited from Embroidery Studio).
- The moodboard-reference provenance caption (Phase 7) links to the
  BOARD, not the specific image — unchanged, accepted.
- `apps/web/README.md` / `design/README.md` do not carry a literal route
  table to append to (checked this phase) — the earlier phrasing of this
  limitation was imprecise; there is nothing simple to fix here, so this
  line is now corrected rather than carried forward unchanged.
- **NEW this phase**: `/merchandise/designs` is N+1 in request count
  (collections × products) — documented plainly in the page's own
  header, acceptable at this product's real scale, first thing to
  revisit (a dedicated API) if that stops being true.
- **NEW this phase**: `GET /v1/design-requests/concepts/:id` is org-
  scoped only, not project-scoped — the same shape Phase 8 closed for
  the two write paths, found here on a read-only preview path while
  auditing this phase's own data flow. Lower severity (cannot attach a
  cross-project concept; Phase 8's fix already blocks that), not fixed
  this phase (out of scope, `apps/api` is Ritik's area), flagged for his
  judgement.

## Remaining workflow-audit gaps (Phase 6 Section 6)

P1 (Phase 7), P2 (Phase 8), P3 (this phase) are done. Still open:
- **P4**: `pack_size` means "N identical units", not "a themed bundle of
  N different designs" — a real new feature if genuinely needed, not an
  oversight; needs a product decision before any schema work.

## Next recommended task

See "Next recommended task" in [2026-10-10.md](2026-10-10.md)'s Phase 9
section — Ritik's judgement on the `design-requests/concepts/:id`
org-only-scoping finding, then P4 (a product decision, not code).
