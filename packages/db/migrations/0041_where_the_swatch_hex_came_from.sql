-- WAS THIS COLOUR PICKED BY A PERSON, OR DERIVED BY US?
--
-- ── WHY IT IS NOT ENOUGH TO STORE THE HEX ──
--
-- `swatch_hex` already says WHICH colour an image was rendered from. It does
-- not say where that colour came from, and the two sources mean different
-- things to somebody reading a picture back:
--
--   `palette`         a designer chose this exact colour. It is a decision.
--   `representative`  the writer (or a designer) named a WORD, and this is our
--                     standing interpretation of that word. Consistent, and
--                     still ours — `navy` -> #000080 is a defensible reading,
--                     not somebody's pick.
--
-- Measured before this migration: 67 of 68 swatch-path garments resolved
-- through the representative table rather than a stored hex. So the common
-- case is the one that needs saying out loud, not the rare one.
--
-- ── AND THE CHECK PUTS `IS NOT NULL` FIRST ──
--
-- Per CLAUDE.md, third sighting: a CHECK is satisfied by TRUE *and by
-- UNKNOWN*, so a comparison touching a nullable column admits the row it was
-- written to refuse. The NULL case is therefore decided first, by a total
-- predicate, and the legitimately-permitted NULL is its own arm rather than
-- something that falls through.

ALTER TABLE "costume_images"
  ADD COLUMN "swatch_source" text;--> statement-breakpoint

-- Three exhaustive arms over `render_path`, NULL decided first in each.
ALTER TABLE "costume_images"
  ADD CONSTRAINT "costume_images_swatch_source_iff_swatch"
  CHECK (
    "render_path" IS NULL
    OR ("render_path" = 'word' AND "swatch_source" IS NULL)
    OR (
      "render_path" = 'swatch'
      AND "swatch_source" IS NOT NULL
      AND "swatch_source" IN ('palette', 'representative')
    )
  );--> statement-breakpoint

COMMENT ON COLUMN "costume_images"."swatch_source" IS
  '`palette` = a colour a person picked; `representative` = our standing interpretation of a colour word, consistently applied and still ours. NULL on the word path, and on rows predating the swatch path.';
