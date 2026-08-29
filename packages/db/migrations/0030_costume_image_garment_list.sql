-- THE LIST THE PLATE WAS ASKED FOR, stored beside the plate.
--
-- ── WHY A COUNT WAS NOT ENOUGH ──
--
-- 0029 stored `garment_count` so "whole" was checkable as a number. It is not
-- checkable as a number. A reader looking at a plate captioned "12 garments"
-- can count twelve shapes and learn nothing, because the question is not how
-- many things are in the frame — it is whether they are THESE things. One
-- scored plate listed eleven garments and rendered twelve, and the twelfth was
-- a second tailored jacket the list never mentioned. The count would have read
-- 11 against a frame holding 12; the count alone does not say WHICH.
--
-- So the list travels too, in the order that numbered it in the prompt.
--
-- ── WHY IT IS STORED AND NOT RECOMPUTED ──
--
-- Same reason as the count, and it is the whole reason both exist. The list
-- lives in `costume_looks.items`, and a look can be re-extracted: `is_current`
-- moves, the same costume comes back with a different set, and a list rebuilt
-- at read time would caption a plate with garments it was never asked for.
-- The list is a property of the REQUEST.
--
-- Recomputing the ORDER would fail the same way for a second reason. The
-- prompt numbers garments by layer, base outwards; layer is part of the
-- extraction, so a re-extraction can renumber a list whose membership did not
-- change at all. A caption that says "3. coat" beside a plate whose third
-- object is a shirt is worse than no caption.
--
-- ── THE COUNT IS NOW DERIVABLE, SO IT IS ASSERTED ──
--
-- `garment_count` and `jsonb_array_length(garments)` are one fact in two
-- columns, and two copies of one fact are two facts that eventually disagree.
-- The count is kept rather than dropped — it is read on its own by callers
-- that do not want the list, and dropping it would rewrite them for nothing —
-- but the equality is a CHECK, so a row where they differ cannot exist.

ALTER TABLE "costume_images"
  ADD COLUMN "garments" jsonb;--> statement-breakpoint

-- ── THE BACKFILL COMES OUT OF THE PROMPT, NOT OUT OF THE LOOK ──
--
-- Existing plates predate the column, and the obvious source for their list is
-- `costume_looks.items`. That source is wrong for exactly the reason this
-- column exists: the look may have been re-extracted since, and the backfill
-- would then write a list the plate was never asked for — inventing the
-- provenance the column was added to preserve, once, permanently, in a
-- migration nobody re-reads.
--
-- The prompt IS the record of the request. It was stored verbatim as sent, and
-- it contains the numbered list. Reading it back recovers what was asked for
-- rather than what would be asked for today.
--
-- SELF-CHECKING. `garment_count` was recorded at generation from the same
-- ordered list, so if this parse disagrees with it the length constraint below
-- refuses to be created and the migration fails loudly. A backfill that can
-- quietly produce the wrong answer is worse than no backfill; this one cannot
-- be believed without the count agreeing.
UPDATE "costume_images" SET "garments" = (
  SELECT jsonb_agg(m[1] ORDER BY ord)
  FROM regexp_matches("prompt", '^\d+\. (.+)$', 'gn') WITH ORDINALITY AS t(m, ord)
)
WHERE "scope" = 'costume' AND "garments" IS NULL;--> statement-breakpoint

-- IFF, exactly as `item` and `garment_count` already are. A costume image has
-- a list; a garment image does not, because a garment image is OF the one item
-- already in `item` and a one-element list there would be a second copy of it.
--
-- Both sides are total: `scope` is NOT NULL and `IS NOT NULL` never yields
-- UNKNOWN. A CHECK is satisfied by TRUE **and by UNKNOWN**, so an expression
-- that can go NULL is a constraint that quietly permits the row it was written
-- to reject.
ALTER TABLE "costume_images"
  ADD CONSTRAINT "costume_images_garments_matches_scope"
  CHECK (("scope" = 'costume') = ("garments" IS NOT NULL));--> statement-breakpoint

-- IT IS AN ARRAY. `jsonb_array_length` errors on a non-array rather than
-- returning NULL, and an erroring CHECK is a failed INSERT rather than a
-- silently permitted row — but relying on that means the next constraint's
-- behaviour is what enforces this one, so the type is stated on its own.
ALTER TABLE "costume_images"
  ADD CONSTRAINT "costume_images_garments_is_array"
  CHECK ("garments" IS NULL OR jsonb_typeof("garments") = 'array');--> statement-breakpoint

-- THE TWO COPIES AGREE, OR THE ROW DOES NOT EXIST.
--
-- ── WHY IT ONLY SPEAKS WHEN BOTH ARE PRESENT ──
--
-- Whether both are present is already settled, totally and in both directions,
-- by this constraint and 0029's: each ties its own column to `scope`, and
-- `scope` is NOT NULL. So a row with one and not the other is rejected twice
-- over, and this one has nothing to add about it.
--
-- Saying it a third time would not be belt and braces, it would be three
-- constraints competing to be the one Postgres names. Evaluation order across
-- CHECKs is unspecified, so a test asserting WHICH constraint refused a row
-- becomes a coin flip — and this repo has already spent two debugging sessions
-- on constraint tests tripping a neighbour instead of the one under test.
--
-- Each of the three is still load-bearing alone. Drop this one and a plate can
-- claim twelve garments over a list of eleven; drop either scope constraint
-- and the corresponding column goes missing on a costume plate entirely.
ALTER TABLE "costume_images"
  ADD CONSTRAINT "costume_images_garments_length_matches_count"
  CHECK (
    "garments" IS NULL OR "garment_count" IS NULL
    OR jsonb_array_length("garments") = "garment_count"
  );--> statement-breakpoint

COMMENT ON COLUMN "costume_images"."garments" IS
  'The garment names this plate was asked to contain, in the order that numbered them in the prompt (layer, base outwards). Recorded at generation. NULL on a garment-scope image. Never recomputed: a re-extracted look can change both membership and order.';
