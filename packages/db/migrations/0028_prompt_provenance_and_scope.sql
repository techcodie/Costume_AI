-- PROMPT PROVENANCE AND IMAGE SCOPE. One migration, two columns, on purpose.
--
-- Both touch costume_images and the second one changes what a valid row looks
-- like. Splitting them leaves a window in which `item` is nullable and nothing
-- says when it may be null — a schema that permits an impossible row, shipped
-- deliberately, for however long the second migration takes to arrive. The
-- CHECK and the column it constrains land together or neither lands.
--
-- ── (a) PROVENANCE: generated | user_edited ──
--
-- The prompt column already holds the request verbatim, because an image
-- cannot decline to assert and the only checkable claim about what the
-- renderer chose is the text it was given. What it could not say is WHO wrote
-- that text. Once a prompt is editable those are different situations: a
-- generated prompt is derived from the costume record and can be re-derived; a
-- user-edited one is a person's instruction and the record no longer describes
-- it.
--
-- DEFAULT 'generated' so every existing row is correct without a backfill —
-- they were all built from the record, which is what 'generated' means.
--
-- ── (b) SCOPE: garment | costume ──
--
-- A garment-scope image is one garment. A costume-scope image is the whole
-- outfit arranged together. Nothing generates the second yet; the column is
-- here now because the CONSTRAINT is the part that is hard to add later, once
-- rows exist that violate it.
--
-- `item` becomes nullable, because a whole-costume image is not of an item.
-- That is exactly the shape that permits `scope='garment'` with `item` NULL —
-- a row no code would write and no code would know how to read — so the
-- equivalence is enforced rather than assumed.

ALTER TABLE "costume_images"
  ADD COLUMN "prompt_source" text NOT NULL DEFAULT 'generated';--> statement-breakpoint

ALTER TABLE "costume_images"
  ADD CONSTRAINT "costume_images_prompt_source_valid"
  CHECK ("prompt_source" IN ('generated', 'user_edited'));--> statement-breakpoint

ALTER TABLE "costume_images"
  ADD COLUMN "scope" text NOT NULL DEFAULT 'garment';--> statement-breakpoint

ALTER TABLE "costume_images"
  ADD CONSTRAINT "costume_images_scope_valid"
  CHECK ("scope" IN ('garment', 'costume'));--> statement-breakpoint

ALTER TABLE "costume_images" ALTER COLUMN "item" DROP NOT NULL;--> statement-breakpoint

-- The old constraint required a non-empty `item` unconditionally, which a
-- costume-scope row cannot satisfy. Replaced rather than dropped: the other
-- three keys are still required on every row.
ALTER TABLE "costume_images"
  DROP CONSTRAINT "costume_images_keys_present";--> statement-breakpoint

ALTER TABLE "costume_images"
  ADD CONSTRAINT "costume_images_keys_present"
  CHECK (length(btrim("costume_key")) > 0
         AND length(btrim("storage_key")) > 0
         AND length(btrim("prompt")) > 0);--> statement-breakpoint

-- IFF, not "if". Both impossible rows are rejected: a garment image with no
-- item, and a costume image that names one.
--
-- Written as an equality between two booleans, and both sides are total —
-- `scope` is NOT NULL and `IS NOT NULL` never yields UNKNOWN. That matters
-- here: a CHECK is satisfied by TRUE **and by UNKNOWN**, so a constraint whose
-- expression can go NULL is a constraint that quietly permits the row it was
-- written to reject.
ALTER TABLE "costume_images"
  ADD CONSTRAINT "costume_images_item_matches_scope"
  CHECK (("scope" = 'garment') = ("item" IS NOT NULL));--> statement-breakpoint

-- A LENGTH CAP ON THE PROMPT, because it is now free text going to a paid API.
--
-- 4000 characters. The generated text is 440 today and 1188 for the longer
-- candidate, so this is roughly three times the longest thing we produce —
-- enough room for a costume director to add real direction, and not enough to
-- paste a document.
--
-- It bounds the cost as well as the column. Input is billed at $5/1M tokens;
-- 4000 characters is about 1000 tokens, so the ceiling on what an edit can add
-- to a single request is about half a cent. That is a bound worth having on a
-- field a user controls, and it is far below any provider's prompt limit, so
-- the cap is ours and fails locally rather than as a 400 from the API.
ALTER TABLE "costume_images"
  ADD CONSTRAINT "costume_images_prompt_length"
  CHECK (length("prompt") <= 4000);--> statement-breakpoint

COMMENT ON COLUMN "costume_images"."prompt_source" IS
  'generated = built from the costume record and re-derivable. user_edited = a person wrote it, and the record no longer describes the image.';--> statement-breakpoint

COMMENT ON COLUMN "costume_images"."scope" IS
  'garment = one item, and item is non-null. costume = the whole outfit arranged together, and item is null. Enforced by costume_images_item_matches_scope.';
