# CURRENT — CostumeAI

**Read this first.** This file and the latest dated checkpoint in this
directory are the persistent record of what is actually built, verified
against the real repository state rather than recalled from memory. If this
file and the code disagree, the code is right — update this file.

## Where things stand (as of 2026-10-08)

- **Worktree**: `/Users/anshbaheti/costume-ai-moodboards`
- **Branch**: `web/moodboards`
- **HEAD**: `ff38c2121bbc7ad25640c094e45d7bb366ac7217`
- **Latest checkpoint**: [2026-10-08.md](2026-10-08.md)

Not pushed. Not merged to `main`. The DB/API portions are proposals per
CLAUDE.md (`packages/db` and `apps/api` are Ritik's call to merge).

## What is real right now, on this branch

- **`/moodboards`** — named boards of reference images, human-uploaded only.
  Categories (8-value vocabulary), per-image notes, a detail panel, and a
  link forward into Movie Merchandise. Backed by migrations 0073 + 0079.
- **`/merchandise`**, **`/merchandise/[collectionId]`**,
  **`/merchandise/[collectionId]/products/[productId]`** — collections →
  products (tshirt/hoodie/sweatshirt/pyjama/bag, with pack sizes) →
  customiser (real colour, real front/back, real print from a moodboard
  reference, real embroidery via the existing stitch-plan pipeline) → saved
  designs. Backed by migration 0080.
- Sidebar: Moodboards and Movie Merch both enabled, pointing at real routes.

## Verified this session (commands run, output pasted in the checkpoint)

- `packages/db` test: 382/382 passed, fresh Postgres, migrate() run twice
  (68 applied, then 0).
- `apps/api` test: 668/668 passed.
- `apps/web` typecheck: clean. `next build`: clean.
- `apps/web` e2e, **full suite**: 608/608 passed (20.9 minutes).

Nothing here is a projection — every number was produced by a command in
this session.

## Do not re-verify from scratch

The above is a real, current, green result as of commit `ff38c21`. A future
session should re-run the relevant suite only if it has changed code since
that commit — not to re-confirm what this file already states with evidence.

## Known limitations (see the dated checkpoint for detail)

- Embroidery is not restored on reloading a saved Merchandise design (only
  the fact that one was applied).
- Sleeve customisation is UI-only, labelled as such.
- Print/embroidery placement is shared across front and back, not per-view.
- `apps/web/README.md` / `design/README.md` route tables were not updated to
  mention `/merchandise` — a real gap, not forgotten, just not done.

## Next recommended task

See the "Next recommended task" section of
[2026-10-08.md](2026-10-08.md) — a human browser pass first.
