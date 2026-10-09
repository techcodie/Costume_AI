# CURRENT — CostumeAI

**Read this first.** This file and the latest dated checkpoint in this
directory are the persistent record of what is actually built, verified
against the real repository state rather than recalled from memory. If this
file and the code disagree, the code is right — update this file.

## Where things stand (as of 2026-10-09, Phase 7)

- **Worktree**: `/Users/anshbaheti/costume-ai-moodboards`
- **Branch**: `web/moodboards`
- **HEAD**: `3e6dc86cfd46721b7a184625f5070a49fb242326` — three commits
  after `194c9c8` (Phase 6's own backfill). See "Commit SHA (Phase 7)"
  in [2026-10-09.md](2026-10-09.md) for what each commit contains.
- **Latest checkpoint**: [2026-10-09.md](2026-10-09.md) — read its "Phase 7
  addendum" (the P1 backward-provenance link from Phase 6's own workflow
  audit, now implemented). Phase 3–6 precede it in the same file, same day.

Not pushed. Not merged to `main`. The DB/API portions are proposals per
CLAUDE.md (`packages/db` and `apps/api` are Ritik's call to merge).

## What is real right now, on this branch

Unchanged in shape from Phase 5/6 — see those phases' own sections for the
full customisation-engine feature list and the three correctness fixes.
Phase 7 adds ONE thing, reusing an identifier that already existed:

**A saved Merchandise design's print source now links back to where it
came from.** When the print is a generated Design Request concept, a
"View the Design Request this concept came from" link appears, pointing
at the already-built `/design-requests/[id]` page (no duplicated detail —
that page already shows the reference, annotations, requested changes and
concept history). When the print is a moodboard reference, a visible
caption now names the board and category it came from, with a link to
`/moodboards`. No schema change: `design_request_concepts.design_request_id`
already existed and was already being read one hop further out
(`GET /v1/design-requests/concepts/:id`); it was just being dropped
before it reached the component that needed it.

## Verified this session (commands run, output pasted in the checkpoint)

Phase 7 (this session) — see [2026-10-09.md](2026-10-09.md)'s Phase 7
addendum for full detail and exact pasted output:
- `packages/db` test: 433/433 passed (unchanged — no schema/migration
  changes this phase).
- `apps/api` test: 734/734 passed, full suite (up from 732).
- `apps/web` typecheck: clean (one self-caught JSX slip fixed before any
  test run). `next build`: clean.
- `apps/web` e2e, targeted (`merchandise`+`moodboards`+`no-model-claims`+
  `reachability`): 37/37 passed, zero regressions — two existing tests
  extended with new provenance-link assertions rather than duplicated.
- `apps/web` e2e, full suite: 621 passed, 1 failed (622 total, 36.1m).
  The one failure (`costume-layers.spec.ts:265`) is unrelated to this
  phase — pre-existing, last touched 2026-09-09, in the
  costume-spec-editor/body-simulation area this session doesn't own.
  Reported with evidence captured, not fixed. See the checkpoint's own
  "Unrelated failure flagged" section for detail.

Carried forward from Phase 6, unchanged this session: the
433/722→732/619→622 progression that phase produced, superseded by the
numbers above wherever both cover the same suite.

Nothing here is a projection — every number was produced by a command in
this session, or is explicitly marked as carried forward.

## Do not re-verify from scratch

A future session should re-run the relevant suite only if it has changed
code since the commit this file names — not to re-confirm what this file
already states with evidence.

## Known limitations (see the 2026-10-09 checkpoint's Phase 7 addendum for full detail)

Carried forward from Phase 6, unchanged, plus one new accepted limit:

- No per-request spend ceiling; no arbitrary-costume picker;
  `editGarmentImage` unconnected; sleeve as a GARMENT SHAPE stays
  UI-only; only one embroidery element per view; undo/redo not
  implemented; print stays a DOM overlay; keyboard-only dragging has no
  equivalent (inherited from Embroidery Studio); print-source validation
  stays org- not project-scoped (Phase 6's own P2, still open).
- **NEW this phase**: the moodboard-reference provenance caption links to
  the BOARD, not the specific image — Moodboards has no per-image URL to
  link to yet. Stated as a known, accepted limit, not a bug to chase.
- `apps/web/README.md` / `design/README.md` route tables still do not
  mention `/merchandise` or `/design-requests/[id]` — unchanged.

## Remaining workflow-audit gaps (Phase 6 Section 6, P2–P4 still open)

P1 (this phase) is done. Still open, in priority order:
- **P2**: print-source validation is org- not project-scoped — needs
  Ritik's sign-off, changes `apps/api` validation behaviour.
- **P3**: no project-wide index pages for Design Requests or saved
  Merchandise designs, despite the list APIs already existing.
- **P4**: `pack_size` means "N identical units", not "a themed bundle of
  N different designs" — a real new feature if genuinely needed, not an
  oversight; needs a product decision before any schema work.

## Next recommended task

See "Next recommended task" in [2026-10-09.md](2026-10-09.md)'s Phase 7
addendum — Ritik's review of the one-line `SELECT` addition in
`resolveConceptPrintSource`, then P2 (project-scoping), then P3 (the two
index pages).
