-- THE CONSTRAINT ONE MIGRATION AGO WAS SATISFIED BY UNKNOWN.
--
-- ── THE HOLE ──
--
-- 0039 wrote:
--
--     CHECK (
--       (render_path = 'swatch' AND swatch_hex ~ '^#[0-9a-f]{6}$')
--       OR (render_path = 'word' AND swatch_hex IS NULL)
--       OR render_path IS NULL
--     )
--
-- For the row it most needed to refuse — `render_path = 'swatch'` with a NULL
-- `swatch_hex` — the arms evaluate:
--
--     first   TRUE AND (NULL ~ '...')  ->  TRUE AND UNKNOWN  ->  UNKNOWN
--     second  ('swatch' = 'word') AND ...  ->  FALSE
--     third   FALSE
--
-- and `UNKNOWN OR FALSE OR FALSE` is UNKNOWN. **A CHECK is satisfied by TRUE
-- AND BY UNKNOWN**, so the row goes in. The constraint written to guarantee a
-- swatch render can be reproduced admitted exactly the row that cannot be.
--
-- Not caught by review. Caught by `constraints.test.ts`, which refuses to let
-- a new CHECK exist until somebody has audited it for this — the guard doing
-- the job it was written for, on the same day it was written for.
--
-- ── THE FIX ──
--
-- `IS NOT NULL` FIRST, so the NULL case is decided by a total predicate before
-- the regex is reached. `FALSE AND UNKNOWN` is FALSE, not UNKNOWN, so the arm
-- goes FALSE and the whole disjunction goes FALSE, and the row is refused.
--
-- The disjuncts are also reordered to put the NULL case first, so the shape
-- reads as what it is: three exhaustive cases over `render_path`.

ALTER TABLE "costume_images"
  DROP CONSTRAINT "costume_images_swatch_hex_iff_swatch";--> statement-breakpoint

ALTER TABLE "costume_images"
  ADD CONSTRAINT "costume_images_swatch_hex_iff_swatch"
  CHECK (
    "render_path" IS NULL
    OR ("render_path" = 'word' AND "swatch_hex" IS NULL)
    OR (
      "render_path" = 'swatch'
      AND "swatch_hex" IS NOT NULL
      AND "swatch_hex" ~ '^#[0-9a-f]{6}$'
    )
  );
