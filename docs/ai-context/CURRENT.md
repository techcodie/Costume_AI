# CURRENT — CostumeAI

**Read this first.** This file and the latest dated checkpoint in this
directory are the persistent record of what is actually built, verified
against the real repository state rather than recalled from memory. If this
file and the code disagree, the code is right — update this file.

## Where things stand (as of 2026-10-09, Phase 5)

- **Worktree**: `/Users/anshbaheti/costume-ai-moodboards`
- **Branch**: `web/moodboards`
- **HEAD**: two commits on top of Phase 4's `28f46c3`: `270173d` (db/api),
  `e21ce5a` (web). This checkpoint's own doc commit lands after this line
  was written — check `git log -1` for the exact current HEAD.
- **Latest checkpoint**: [2026-10-09.md](2026-10-09.md) — read its "Phase 5
  addendum" section (a production-grade Movie Merchandise customisation
  engine), not just the top (Phase 3/4 precede it in the same file, same
  day).

Not pushed. Not merged to `main`. The DB/API portions are proposals per
CLAUDE.md (`packages/db` and `apps/api` are Ritik's call to merge).

## What is real right now, on this branch

- **`/moodboards`** — named boards of reference images, human-uploaded only.
  Categories, per-image notes, a detail panel, a link forward into Movie
  Merchandise, and annotation (mark a point, type/label/comment, edit/
  delete). Backed by migrations 0073 + 0079 + 0081.
- **`/merchandise`**, **`/merchandise/[collectionId]`**,
  **`/merchandise/[collectionId]/products/[productId]`** — collections →
  products → a production-grade customiser:
  - garment colour, independent front/back view;
  - print — a moodboard reference OR a generated Design Request concept,
    INDEPENDENTLY per view, with placement presets (including a real
    sleeve position, excluded for a bag), drag-to-position, and rotation;
  - embroidery — upload real artwork, INDEPENDENTLY per view, with the
    SAME placement controls, and the artwork now actually PERSISTS and
    RESTORES after a reload (not just a flag that one was applied);
  - sleeve LENGTH stays an honest recorded note (no second garment
    silhouette exists per length to render);
  - save a NEW design or edit an EXISTING one in place (`PATCH`), delete
    with an explicit confirm step, and a dirty-state indicator that never
    claims "saved" before the server confirms it.
  Backed by migrations 0080 + 0082 + 0083.
- **`/design-requests/[id]`** — the structured, editable request a designer
  builds from a reference and its annotations: editable requested changes,
  an editable target (a Movie Merchandise product, or the costume a
  costume-subject board already names — honestly reported as `orphaned`
  if that costume no longer resolves), "Generate Concept" wired to
  `generateGarmentImage`, the concept history, and a "Use as merchandise
  print" link per available concept that lands on the real customiser with
  that concept pre-selected. Backed by migration 0081.
- Sidebar: Moodboards and Movie Merch both enabled. Design Requests has no
  sidebar entry — reached from a reference's own detail panel.

## Verified this session (commands run, output pasted in the checkpoint)

Phase 5 (this session) — see [2026-10-09.md](2026-10-09.md)'s Phase 5
addendum for full detail and exact pasted output:
- `packages/db` test: 433/433 passed (up from 425).
- `apps/api` test: 722/722 passed, full suite (up from 700).
- `apps/web` typecheck: clean (also fixed a pre-existing, previously
  unchecked type error from Phase 4 in `moodboards.spec.ts`). `next build`:
  clean.
- `apps/web` e2e, targeted (`moodboards`+`merchandise`+`no-model-claims`+
  `reachability`, before this phase's new tests): 29/29 passed.
- `apps/web` e2e, `merchandise.spec.ts` alone, with every new test this
  phase added: 12/12 passed.
- `apps/web` e2e, full suite: see the checkpoint's own trailing line for
  the exact number — do not assume it without reading that line, it may
  have still been running when this file was last edited.

Carried forward from Phase 4 (2026-10-09), unchanged this session: the
418→425/689→700/613→614 progression that phase produced, superseded by
the numbers above wherever both cover the same suite.

Nothing here is a projection — every number was produced by a command in
this session, or is explicitly marked as carried forward.

## Do not re-verify from scratch

A future session should re-run the relevant suite only if it has changed
code since the commit this file names — not to re-confirm what this file
already states with evidence.

## Known limitations (see the 2026-10-09 checkpoint's Phase 5 addendum for full detail)

- No per-request spend ceiling on concept generation — unchanged from
  Phase 4; the existing `costume_images` ceiling has the identical
  concurrency gap, so a new one shaped the same way would be cosmetic.
- No UI picker for an arbitrary costume target from a character-subject
  board — unchanged from Phase 4.
- `editGarmentImage` (the reference-photo-aware generation path) is
  deliberately not used; generation is text-only — unchanged from Phase 4.
- Sleeve customisation as a GARMENT SHAPE remains UI-only — no template
  draws a second silhouette per sleeve length. PLACEMENT at the sleeve is
  now real (Phase 5), a different thing that shares the word.
- Only ONE embroidery element per view (not several stacked ones) —
  `composeOnGarment` takes exactly one plan/placement and is shared with
  Embroidery Studio; extending it is a shared-surface change out of this
  phase's scope.
- Undo/redo not implemented — a real history-stack design, not a quick
  addition to this component's current flat state shape.
- The print `<img>` overlay is still a DOM layer, not composited into the
  canvas raster the way embroidery is (pre-existing, unchanged rendering
  architecture; now independently positioned per view).
- A design's print source (either view, either kind) is validated
  org-scoped only, not project-scoped — matches the pre-existing
  precedent exactly; not tightened or loosened this phase.
- `apps/web/README.md` / `design/README.md` route tables still do not
  mention `/merchandise` or `/design-requests/[id]` — a real gap, not done.

## What's new in Phase 5 (headline)

Embroidery artwork now actually survives a reload — the real stitch plan
is restored by re-fetching the saved artwork and re-running the SAME
sampling/palette/region/stitch pipeline a fresh upload uses, not merely a
boolean flag saying one was once applied. Print and embroidery are now
independent per garment side (front/back), each with real drag/rotation/
preset placement including a geometrically real sleeve position (excluded
for a bag, which has none). A saved design can be opened and edited in
place (`PATCH`, same row) or deleted with an explicit confirmation, with a
dirty-state indicator that never claims "saved" before the server
confirms it. Two real bugs were found and fixed by this phase's own tests
before shipping: a config re-normalisation step that silently nulled out
every saved artwork reference on read, and a drag handler that defaulted
to moving an invisible print placement when only embroidery existed.

## Next recommended task

See "Next recommended task" in [2026-10-09.md](2026-10-09.md)'s Phase 5
addendum — Ritik's review of migration 0083 and the `costumes.ts`-
importing changes in `merchandise.ts`, then a human browser pass on
drag-to-position, rotation, and the sleeve-placement note for a bag.
