-- WHY EACH DRAW WAS REFUSED, WRITTEN DOWN AT THE MOMENT IT WAS REFUSED.
--
-- ── WHAT WAS MISSING ──
--
-- `violations` holds the FIRST draw's violations, and only when zero draws
-- were accepted. Every one of the 91 current looks has at least one accepted
-- draw, so `violations` is `[]` on all 91 — while `refused_draws` sums to 47.
-- The system refused 47 answers it had paid for and recorded the count without
-- the cause.
--
-- The 47 were recovered by replaying `checkLook` over the stored `draw_items`,
-- which reconciled exactly: 47 replayed against 47 recorded, on all 91 rows,
-- 40 duplicates and 16 joined entries and not one `outfit_too_many_items`.
-- That worked, and it is not a substitute for recording the answer.
--
-- ── WHY REPLAY IS NOT ENOUGH, WHICH IS THE POINT OF THIS COLUMN ──
--
-- Replay can only re-derive what the retained inputs still support. `draws`
-- carry `items`; their `notes` are not stored per draw. `checkLook` runs the
-- currency guard over BOTH, so a `currency_leak` in a draw's notes was seen by
-- the validator, counted in `refused_draws`, and is invisible to any replay
-- that will ever be run. It cannot be recovered.
--
-- Recording at check time has no such gap. The violation is written by the
-- code that produced it, from the object it actually examined, so it covers
-- every field the validator looked at and stays correct when the validator
-- grows a rule that reads a field nobody kept.
--
-- ── HISTORICAL ROWS ARE NULL, NOT BACKFILLED ──
--
-- A replay backfill would fill this column with an items-only reconstruction
-- that is indistinguishable, afterwards, from a real recording. That is the
-- shape this repo keeps finding — a figure that looks complete and is scoped
-- to less than it appears. NULL means "not recorded", the 47 stay recoverable
-- from `draw_items` by anyone who wants them, and the reconstruction is not
-- promoted to evidence by being stored next to the real thing.

ALTER TABLE "costume_looks"
  ADD COLUMN "draw_violations" jsonb;--> statement-breakpoint

-- IT IS AN ARRAY, and the NULL is tolerated on the left explicitly.
--
-- `jsonb_typeof(NULL)` is NULL, and `NULL = 'array'` is UNKNOWN — which
-- SATISFIES a CHECK. Written the obvious way this constraint would exist, read
-- correctly, and reject nothing.
ALTER TABLE "costume_looks"
  ADD CONSTRAINT "costume_looks_draw_violations_is_array"
  CHECK ("draw_violations" IS NULL OR jsonb_typeof("draw_violations") = 'array');--> statement-breakpoint

-- ONE ENTRY PER DRAW. The array is positional against `draw_items`, so a
-- length that disagrees with `draws` means the two have come apart and entry
-- i no longer describes draw i.
--
-- This is the one place a positional index is the correct handle: the arrays
-- are written together, in one statement, from one loop. Anywhere the order
-- could be set by something else, it would be the wrong handle.
ALTER TABLE "costume_looks"
  ADD CONSTRAINT "costume_looks_draw_violations_one_per_draw"
  CHECK (
    "draw_violations" IS NULL
    OR jsonb_array_length("draw_violations") = "draws"
  );--> statement-breakpoint

COMMENT ON COLUMN "costume_looks"."draw_violations" IS
  'Why each draw was refused, one array entry per draw, positional against draw_items. Recorded at check time, so it covers fields — notes especially — that no replay of draw_items could recover. NULL on rows written before the column existed; those are not backfilled, because a replay reconstruction is items-only and would be indistinguishable from a real recording.';
