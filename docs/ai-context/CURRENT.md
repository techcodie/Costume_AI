# CURRENT — CostumeAI

**Read this first.** This file and the latest dated checkpoint in this
directory are the persistent record of what is actually built, verified
against the real repository state rather than recalled from memory. If this
file and the code disagree, the code is right — update this file.

## Where things stand (as of 2026-10-10, Phase 8)

- **Worktree**: `/Users/anshbaheti/costume-ai-moodboards`
- **Branch**: `web/moodboards`
- **HEAD**: `17b92dc1a6e65aea2c1aad4a97a2c1c6de6a538a` — two commits after
  `eff15e2` (Phase 7's own backfill). See "Commit SHA (Phase 8)" in
  [2026-10-10.md](2026-10-10.md) for what each commit contains.
- **Latest checkpoint**: [2026-10-10.md](2026-10-10.md) — Phase 8, the P2
  project-scoped print-source validation gap from Phase 6's own workflow
  audit, now closed. Phases 3–7 are in [2026-10-09.md](2026-10-09.md),
  same branch, the day before.

Not pushed. Not merged to `main`. The DB/API portions are proposals per
CLAUDE.md (`packages/db` and `apps/api` are Ritik's call to merge).

## What is real right now, on this branch

Unchanged in shape from Phase 5/6/7 — see those phases' own sections for
the full customisation-engine feature list, the correctness fixes, and
the backward-provenance link. Phase 8 is a pure validation tightening,
no new behaviour a user would see:

**A merchandise design's print source — either kind, either view — must
now belong to the same project as the design itself.** Before this phase,
`resolvePrintSourceInput` (in `apps/api/src/routes/merchandise.ts`)
checked only that a moodboard image or generated concept existed
somewhere in the caller's organisation (RLS's own boundary); a member
could point a design in one project at a reference image or concept that
actually lived in a different project in the same org. The fix extends
the SAME resolver — no second validation path — with the identical
join-and-filter pattern `apps/api/src/routes/design-requests.ts` already
uses for this exact shape. No schema change, no migration.

## Verified this session (commands run, output pasted in the checkpoint)

Phase 8 (this session) — see [2026-10-10.md](2026-10-10.md) for full
detail and exact pasted output:
- `apps/api` merchandise test (targeted): 62/62 passed (up from 54 — 8
  new tests: same-project regression guard, cross-project-same-org
  rejected for both source kinds and both views, cross-project rejected
  via PATCH, a rejected PATCH changing nothing at all, and a cross-org
  concept test the suite didn't have before this phase).
- `apps/api` test: 742/742 passed, full suite (up from 734).
- `packages/db` test: 433/433 passed (unchanged — no schema/migration
  changes this phase).
- `apps/web` typecheck: clean. `next build`: clean (this phase touches no
  web file; confirmed anyway).
- `apps/web` e2e, targeted (`merchandise`+`moodboards`+`no-model-claims`+
  `reachability`): 37/37 passed, zero regressions — proves the existing
  real concept/moodboard print-source workflows (same project, as every
  e2e fixture naturally is) still work under the narrower validation.
- `apps/web` e2e, full suite: see the checkpoint's own "Full e2e (Phase
  8)" section for the exact number once the background run finishes.

Carried forward from Phase 7, unchanged this session: db 433/433, the
Phase 7 full-e2e result (621/622, one pre-existing unrelated failure in
`costume-layers.spec.ts`).

Nothing here is a projection — every number was produced by a command in
this session, or is explicitly marked as carried forward.

## Do not re-verify from scratch

A future session should re-run the relevant suite only if it has changed
code since the commit this file names — not to re-confirm what this file
already states with evidence.

## Known limitations (see the 2026-10-10 checkpoint for full detail)

Carried forward from Phase 7, unchanged, minus the one this phase closes:

- No per-request spend ceiling; no arbitrary-costume picker;
  `editGarmentImage` unconnected; sleeve as a GARMENT SHAPE stays
  UI-only; only one embroidery element per view; undo/redo not
  implemented; print stays a DOM overlay; keyboard-only dragging has no
  equivalent (inherited from Embroidery Studio).
- The moodboard-reference provenance caption (Phase 7) links to the
  BOARD, not the specific image — Moodboards has no per-image URL to
  link to yet. Stated as a known, accepted limit, not a bug to chase.
- `apps/web/README.md` / `design/README.md` route tables still do not
  mention `/merchandise` or `/design-requests/[id]` — unchanged.
- **CLOSED this phase**: print-source validation is now project-scoped,
  not only org-scoped (was Phase 6's own P2).

## Remaining workflow-audit gaps (Phase 6 Section 6)

P1 (Phase 7) and P2 (this phase) are done. Still open:
- **P3**: no project-wide index pages for Design Requests or saved
  Merchandise designs, despite the list APIs already existing.
- **P4**: `pack_size` means "N identical units", not "a themed bundle of
  N different designs" — a real new feature if genuinely needed, not an
  oversight; needs a product decision before any schema work.

## Next recommended task

See "Next recommended task" in [2026-10-10.md](2026-10-10.md) — Ritik's
review of the `resolvePrintSourceInput` change (a narrow, additive
tightening with a direct precedent in his own `design-requests.ts`), then
P3 (the two project-wide index pages).
