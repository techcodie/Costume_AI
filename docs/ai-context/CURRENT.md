# CURRENT — CostumeAI

**Read this first.** This file and the latest dated checkpoint in this
directory are the persistent record of what is actually built, verified
against the real repository state rather than recalled from memory. If this
file and the code disagree, the code is right — update this file.

## Where things stand (as of 2026-10-09, Phase 6)

- **Worktree**: `/Users/anshbaheti/costume-ai-moodboards`
- **Branch**: `web/moodboards`
- **HEAD**: two commits on top of Phase 5's `e09977d`: `768096c` (api
  fixes), `4b57438` (web fixes). This checkpoint's own doc commit lands
  after this line was written — check `git log -1` for the exact current
  HEAD.
- **Latest checkpoint**: [2026-10-09.md](2026-10-09.md) — read its "Phase 6
  addendum" (a verification pass over Phase 5's customisation engine, plus
  a read-only collection/pack workflow audit — NOT a new feature phase).
  Phase 3/4/5 precede it in the same file, same day.

Not pushed. Not merged to `main`. The DB/API portions are proposals per
CLAUDE.md (`packages/db` and `apps/api` are Ritik's call to merge).

## What is real right now, on this branch

Unchanged in shape from Phase 5 — see that phase's own section below for
the full feature list (collections → products → a production-grade
customiser with independent front/back print+embroidery, persistence,
placement, edit/delete). Phase 6 is three REAL correctness fixes to that
same surface, found by actually re-reading the code against its own
claims rather than trusting the prior report:

1. **`PATCH /v1/merchandise/designs/:id` now has true partial-update
   semantics.** An earlier version claimed to follow
   `costumes.ts`'s own convention but did not — it silently reset every
   OMITTED field to a default (`garmentColorHex`) or wiped `config`
   (embroidery, print placement) to empty, rather than leaving it
   unchanged. Fixed to match `costumes.ts`'s REAL convention: absent
   means unchanged, present replaces.
2. **A bag's "no sleeve placement" rule is now enforced server-side**,
   not only hidden as a UI button. A direct API call could previously
   save a `'sleeve'` preset on a bag; now rejected with 400 on both
   `POST` and `PATCH`.
3. **A deleted moodboard-image print source is now reported honestly**
   (`printSourceOrphaned`/`backPrintSourceOrphaned`) — before, only a
   deleted GENERATED CONCEPT said so; a deleted moodboard reference read
   identically to "never had a print source".

Plus one web-only fix: **"Save as a new design" no longer shows "Saved"
before anything has actually been saved as new** — the dirty-state
baseline now resets the moment that action is taken.

## Verified this session (commands run, output pasted in the checkpoint)

Phase 6 (this session) — see [2026-10-09.md](2026-10-09.md)'s Phase 6
addendum for full detail and exact pasted output:
- `packages/db` test: 433/433 passed (unchanged — no schema/migration
  changes this phase).
- `apps/api` test: 732/732 passed, full suite (up from 722).
- `apps/web` typecheck: clean. `next build`: clean.
- `apps/web` e2e, `merchandise.spec.ts` alone: 15/15 passed (4 new tests;
  one needed a locator fix mid-session — caught by the test itself
  failing, not silently passing).
- `apps/web` e2e, targeted (`moodboards`+`no-model-claims`+
  `reachability`): 22/22 passed, zero regressions.
- `apps/web` e2e, full suite: see the checkpoint's own trailing line for
  the exact number — do not assume it without reading that line.

Carried forward from Phase 5, unchanged this session: the
425/700→722/614→619 progression that phase produced, superseded by the
numbers above wherever both cover the same suite.

Nothing here is a projection — every number was produced by a command in
this session, or is explicitly marked as carried forward.

## Do not re-verify from scratch

A future session should re-run the relevant suite only if it has changed
code since the commit this file names — not to re-confirm what this file
already states with evidence.

## Known limitations (see the 2026-10-09 checkpoint's Phase 6 addendum for full detail)

Carried forward from Phase 5, unchanged except where noted:

- No per-request spend ceiling on concept generation; no UI picker for an
  arbitrary costume target; `editGarmentImage` unconnected; sleeve as a
  GARMENT SHAPE stays UI-only; only one embroidery element per view;
  undo/redo not implemented; print stays a DOM overlay, not canvas-
  composited.
- **NEW this phase, documented not fixed**: keyboard-only dragging has no
  equivalent — presets/scale/rotation/remove ARE keyboard-reachable, but
  free repositioning is pointer-only. Inherited from Embroidery Studio's
  own shared `EmbroideryPlacementView`, not introduced this phase.
- **NEW this phase, documented not fixed**: print-source validation
  stays org-scoped, not project-scoped — a multi-production org could
  technically mix reference material across unrelated movies with no
  validation error. See the Section 6 workflow audit's own P2 item.
- `apps/web/README.md` / `design/README.md` route tables still do not
  mention `/merchandise` or `/design-requests/[id]` — unchanged, still a
  real gap.

## Collection/pack workflow audit (Phase 6, Section 6 — no feature built)

The full chain (moodboard reference → design request → concept →
merchandise design → product → collection → project) IS traceable
end-to-end via existing foreign keys, with no duplicate identity anywhere
in it — verified by re-reading every table in the path. Four real gaps
found, none of them missing LINKS in the data model itself:
1. No backward provenance surfaced from a saved design to the design
   request/reference that produced its concept (P1, additive only).
2. Print-source validation is org- not project-scoped (P2, needs Ritik).
3. No project-wide index pages for Design Requests or saved Merchandise
   designs, despite the list APIs already existing (P3).
4. `pack_size` means "N identical units", not "a themed bundle of N
   different designs" — the literal phrase "pack of multiple products"
   has no structural support today; a real NEW feature if genuinely
   needed, not an oversight (P4, needs a product decision first).

Full gap table and priority order in the checkpoint's own Section 6.

## Next recommended task

See "Next recommended task" in [2026-10-09.md](2026-10-09.md)'s Phase 6
addendum — Ritik's review of the three `merchandise.ts` fixes (the PATCH
one changes observable API behaviour), then the P1 provenance link, then
a human browser pass against the manual QA checklist for the items this
session's automated coverage only reached PARTIALLY (combined drag+
rotate, per-product-type sleeve placement, a genuine artwork-restoration
failure).
