# CURRENT — CostumeAI

**Read this first.** This file and the latest dated checkpoint in this
directory are the persistent record of what is actually built, verified
against the real repository state rather than recalled from memory. If this
file and the code disagree, the code is right — update this file.

## Where things stand (as of 2026-10-09, Phase 4)

- **Worktree**: `/Users/anshbaheti/costume-ai-moodboards`
- **Branch**: `web/moodboards`
- **HEAD**: see "Commit SHA" below (Phase 4 not yet committed as this line
  was written — check `git log -1` rather than trusting a stale SHA here if
  it looks unchanged)
- **Latest checkpoint**: [2026-10-09.md](2026-10-09.md) — read its "Phase 4
  addendum" section, not just the top (that's Phase 3; the addendum below
  it is the latest work, same file, same day)

Not pushed. Not merged to `main`. The DB/API portions are proposals per
CLAUDE.md (`packages/db` and `apps/api` are Ritik's call to merge).

## What is real right now, on this branch

- **`/moodboards`** — named boards of reference images, human-uploaded only.
  Categories, per-image notes, a detail panel, a link forward into Movie
  Merchandise, and annotation (mark a point, type/label/comment, edit/
  delete). Backed by migrations 0073 + 0079 + 0081.
- **`/merchandise`**, **`/merchandise/[collectionId]`**,
  **`/merchandise/[collectionId]/products/[productId]`** — collections →
  products → customiser (colour, front/back, print from a moodboard
  reference OR (new, Phase 4) a generated Design Request concept,
  embroidery) → saved designs. Backed by migrations 0080 + 0082.
- **`/design-requests/[id]`** — the structured, editable request a designer
  builds from a reference and its annotations: editable requested changes,
  an editable target (a Movie Merchandise product, or the costume a
  costume-subject board already names — now honestly reported as
  `orphaned` if that costume no longer resolves, Phase 4), "Generate
  Concept" wired to `generateGarmentImage`, the concept history, and (new,
  Phase 4) a "Use as merchandise print" link per available concept that
  lands on the real customiser with that concept pre-selected. Backed by
  migration 0081.
- Sidebar: Moodboards and Movie Merch both enabled. Design Requests has no
  sidebar entry — reached from a reference's own detail panel.

## Verified this session (commands run, output pasted in the checkpoint)

Phase 4 (this session) — see [2026-10-09.md](2026-10-09.md)'s addendum for
full detail and exact pasted output:
- `packages/db` test: 425/425 passed (up from 418).
- `apps/api` test: 700/700 passed, full suite (up from 689).
- `apps/web` typecheck: clean. `next build`: clean.
- `apps/web` e2e, targeted (`moodboards`+`merchandise`+`no-model-claims`+
  `reachability`): 28/28 passed, plus the new feature test: 1/1 passed.
- `apps/web` e2e, full suite: see the checkpoint's own trailing line for
  the exact number — do not assume it without reading that line, it may
  have still been running when this file was last edited.

Carried forward from Phase 3 (2026-10-09), unchanged this session: the
original 418/689/613 figures that phase produced, superseded by the
numbers above wherever both cover the same suite.

Nothing here is a projection — every number was produced by a command in
this session, or is explicitly marked as carried forward.

## Do not re-verify from scratch

A future session should re-run the relevant suite only if it has changed
code since the commit this file names — not to re-confirm what this file
already states with evidence.

## Known limitations (see the 2026-10-09 checkpoint's Phase 4 addendum for full detail)

- No per-request spend ceiling on concept generation (the org-wide
  `recordUsage` ledger is the only guard) — the existing `costume_images`
  ceiling has the identical concurrency gap, so a new one shaped the same
  way would be cosmetic; not implemented, documented in the gap table.
- No UI picker for an arbitrary costume target from a character-subject
  board — only "the costume this board already names." `GET /v1/scripts/
  :id/looks` is the real primitive a picker would use; not wired up.
- `editGarmentImage` (the reference-photo-aware generation path) is
  deliberately not used; generation is text-only. Its own doc comment
  calls it an unmeasured probe.
- Embroidery is not restored on reloading a saved Merchandise design (only
  the fact that one was applied) — pre-existing, unchanged.
- Sleeve customisation is UI-only — pre-existing, unchanged.
- A design's print source (moodboard image OR concept) is validated
  org-scoped only, not project-scoped — matches the pre-existing moodboard-
  image precedent exactly; not tightened or loosened this phase.
- `apps/web/README.md` / `design/README.md` route tables still do not
  mention `/merchandise` or `/design-requests/[id]` — a real gap, not done.

## What's new in Phase 4 (headline)

A generated Design Request concept is now a real, reusable Merchandise
print source — selectable from the request page, used in the real
customiser (no second renderer), provably unmutated by that use, and
confirmed to survive a page reload by a real end-to-end Playwright test.
Previously it was viewable only on its own request page. See the
checkpoint's Phase B section for the schema/API/UI changes.

## Next recommended task

See "Next recommended task" in [2026-10-09.md](2026-10-09.md)'s Phase 4
addendum — Ritik's review of migration 0082 and the two touched API route
files, then a human browser pass on the new "Use as merchandise print"
link.
