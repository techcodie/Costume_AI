-- HOW MANY GARMENTS THE PLATE WAS ASKED FOR, recorded with the image.
--
-- ── WHY IT IS STORED AND NOT DERIVED ──
--
-- A whole-costume image is only "whole" against a specific garment list. That
-- list lives in `costume_looks.items`, and a look can be re-extracted: the row
-- is replaced, `is_current` moves, and the same costume comes back with a
-- different set. Counting at READ time would then describe the image with a
-- number belonging to a costume it was never rendered from — and the screen
-- would say "12 garments" over a plate that contains eleven others.
--
-- The count is a property of the REQUEST, so it is written with the request,
-- from the same ordered list that built the prompt.
--
-- ── AND WHY IT IS NULL ON A GARMENT IMAGE ──
--
-- A garment image is of one item, and "1" would be a count of something nobody
-- asked for. NULL is the honest value and the CHECK makes it the only legal
-- one, in both directions — the same iff the scope column already carries for
-- `item`, for the same reason: a nullable column beside a scope column admits
-- an impossible row unless something forbids it.

ALTER TABLE "costume_images"
  ADD COLUMN "garment_count" integer;--> statement-breakpoint

-- IFF. A costume image has a count; a garment image does not.
--
-- Both sides are total: `scope` is NOT NULL, and `IS NOT NULL` never yields
-- UNKNOWN. A CHECK is satisfied by TRUE **and by UNKNOWN**, so an expression
-- that can go NULL is a constraint that quietly permits the row it was written
-- to reject.
ALTER TABLE "costume_images"
  ADD CONSTRAINT "costume_images_garment_count_matches_scope"
  CHECK (("scope" = 'costume') = ("garment_count" IS NOT NULL));--> statement-breakpoint

-- A plate of zero garments is not a costume. Written to tolerate the NULL
-- explicitly rather than relying on the constraint above to have excluded it:
-- two constraints that only work as a pair are two constraints one of which
-- can be dropped without anything failing.
ALTER TABLE "costume_images"
  ADD CONSTRAINT "costume_images_garment_count_positive"
  CHECK ("garment_count" IS NULL OR "garment_count" > 0);--> statement-breakpoint

COMMENT ON COLUMN "costume_images"."garment_count" IS
  'How many garments this plate was asked to contain, recorded at generation from the list that built the prompt. NULL on a garment-scope image. Never recomputed: a re-extracted look would describe a different costume.';
