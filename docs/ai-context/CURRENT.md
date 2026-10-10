# CURRENT — CostumeAI

**Read this first.** This file and the latest dated checkpoint in this
directory are the persistent record of what is actually built, verified
against the real repository state rather than recalled from memory. If this
file and the code disagree, the code is right — update this file.

## Where things stand (as of 2026-10-10, Phase 11)

- **Worktree**: `/Users/anshbaheti/costume-ai-moodboards`
- **Branch**: `web/moodboards`
- **HEAD**: `e3e1efb0e9bde61677590f06db0671cf6def8f76` — four commits
  after `b4b5135` (Phase 10's own backfill). See "Commit SHA (Phase 11)"
  in [2026-10-10.md](2026-10-10.md) for what each commit contains.
- **Latest checkpoint**: [2026-10-10.md](2026-10-10.md) — read its
  "Phase 11" section: themed merchandise bundles, built end to end
  (migration, API, UI, tests) on top of Phase 10's own decision note.
  Phase 8/9/10 precede it in the same file, same day; Phases 3–7 are in
  [2026-10-09.md](2026-10-09.md), the day before.

Not pushed. Not merged to `main`.

## What is real right now, on this branch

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

Phase 11 (this session) — see [2026-10-10.md](2026-10-10.md)'s Phase 11
section for full detail and exact pasted output:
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
already states with evidence. The one exception right now: the full
`apps/web` e2e suite genuinely was not completed this phase (see above)
and is worth actually running once the host's Docker issue clears.

## Known limitations (see the 2026-10-10 checkpoint's Phase 11 section for full detail)

Carried forward from Phase 10, unchanged, plus new findings:

- No per-request spend ceiling; no arbitrary-costume picker;
  `editGarmentImage` unconnected; sleeve as a GARMENT SHAPE stays
  UI-only; only one embroidery element per view; undo/redo not
  implemented; print stays a DOM overlay; keyboard-only dragging has no
  equivalent (inherited from Embroidery Studio).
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

## Remaining workflow-audit gaps (Phase 6 Section 6)

**All four (P1–P4) are now addressed** — P1 (Phase 7), P2 (Phase 8), P3
(Phase 9), P4 (Phase 10 decision + Phase 11 build). Smaller gaps found
along the way are listed under "Known limitations" above, not under
this heading, since they were never part of the original Section 6
list.

## Next recommended task

See "Next recommended task" in [2026-10-10.md](2026-10-10.md)'s Phase 11
section:
1. Ritik's review of migration `0084` and the seven new bundle routes.
2. **Closed**: the full e2e run — 637/637, clean.
3. The host machine's own `com.apple.Virtualization.VirtualMachine`
   process (177% CPU since 2026-09-30, and it OOM-killed a container
   this session) is still worth a look independent of
   this branch.
4. The three Phase-10-flagged `design-requests.ts` findings, prioritised
   by Ritik — `POST .../generate`'s cross-project spend first.
