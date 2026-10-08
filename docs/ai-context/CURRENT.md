# CURRENT — CostumeAI

**Read this first.** This file and the latest dated checkpoint in this
directory are the persistent record of what is actually built, verified
against the real repository state rather than recalled from memory. If this
file and the code disagree, the code is right — update this file.

## Where things stand (as of 2026-10-09)

- **Worktree**: `/Users/anshbaheti/costume-ai-moodboards`
- **Branch**: `web/moodboards`
- **HEAD**: `a8a0a5a3d3e16afd821317dbc261b65be0a3c3ff`
- **Latest checkpoint**: [2026-10-09.md](2026-10-09.md) (previous:
  [2026-10-08.md](2026-10-08.md))

Not pushed. Not merged to `main`. The DB/API portions are proposals per
CLAUDE.md (`packages/db` and `apps/api` are Ritik's call to merge).

## What is real right now, on this branch

- **`/moodboards`** — named boards of reference images, human-uploaded only.
  Categories, per-image notes, a detail panel, a link forward into Movie
  Merchandise, AND (new this phase) **annotation**: mark a point on a
  reference with a type/label/comment, edit/delete it, see it as a numbered
  marker over the image and in a list below it. Backed by migrations 0073 +
  0079 + 0081.
- **`/merchandise`**, **`/merchandise/[collectionId]`**,
  **`/merchandise/[collectionId]/products/[productId]`** — collections →
  products → customiser (colour, front/back, print from a moodboard
  reference, embroidery) → saved designs. Backed by migration 0080.
  Unchanged this phase; re-verified, not rebuilt.
- **`/design-requests/[id]`** (new this phase) — the structured, editable
  request a designer builds from a reference and its annotations: editable
  requested changes, an editable target (a Movie Merchandise product, or the
  costume a costume-subject board already names), a real "Generate Concept"
  action wired to the existing image-generation subsystem
  (`generateGarmentImage`, the same text-to-image path Scene Studio's own
  garment images use), and the concept history. Backed by migration 0081.
- Sidebar: Moodboards and Movie Merch both enabled. Design Requests has no
  sidebar entry — reached from a reference's own detail panel, same as a
  costume detail page is reached from its list.

## Verified this session (commands run, output pasted in the checkpoint)

- `packages/db` test: 418/418 passed, fresh Postgres, migrate() run twice
  (69 applied, then 0).
- `apps/api` test: 689/689 passed (full suite).
- `apps/web` typecheck: clean. `next build`: clean.
- `apps/web` e2e, **full suite**: 613/613 passed (21.7 minutes) — up from
  608 on 2026-10-08; the five new tests cover annotation creation/edit/
  delete, design-request creation and navigation, and a real (fake-provider)
  generation round trip with regeneration.

Nothing here is a projection — every number was produced by a command in
this session.

## Do not re-verify from scratch

The above is a real, current, green result as of commit `a8a0a5a`. A future
session should re-run the relevant suite only if it has changed code since
that commit — not to re-confirm what this file already states with evidence.

## Known limitations (see the 2026-10-09 checkpoint for full detail)

- No per-request spend ceiling on concept generation (the org-wide
  `recordUsage` ledger is the only guard).
- No UI to target an arbitrary costume from a character-subject board —
  only "the costume this board already names," when the board is a
  costume-subject board.
- A generated concept is not (yet) selectable as a Merchandise design's
  print source — viewable/downloadable from its own request page only.
- `editGarmentImage` (the reference-photo-aware generation path) is
  deliberately not used; generation is text-only for now.
- Embroidery is not restored on reloading a saved Merchandise design (only
  the fact that one was applied) — carried over from 2026-10-08, unchanged.
- Sleeve customisation is UI-only — carried over from 2026-10-08, unchanged.
- `apps/web/README.md` / `design/README.md` route tables still do not
  mention `/merchandise` or `/design-requests/[id]` — a real gap, not done.

## Next recommended task

See the "Next phase" section of [2026-10-09.md](2026-10-09.md) — a human
browser pass first, then deciding whether a generated concept should become
a Merchandise print-source option.
