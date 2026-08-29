-- WHICH PATH DREW THIS IMAGE?
--
-- ── WHY THE RECORD HAS TO ANSWER IT ──
--
-- A garment image is now drawn one of two ways: with a flat colour swatch
-- posted to `/v1/images/edits`, or with the colour named in words through
-- `/v1/images/generations`. They differ in fidelity (mean dE 7.62 against
-- 41.76, measured over five colours) and in price (about double), and they
-- produce pictures that look equally finished.
--
-- So in six months, looking at an image nobody remembers generating, "was this
-- a swatch render or a word render" is a question that has to be answerable
-- from the row. Without it the answer is a date argument — "the swatch landed
-- around the 27th, so probably" — which is the reasoning this repo has already
-- had to unpick once over two orphaned images.
--
-- ── NULL IS A REAL ANSWER HERE ──
--
-- Existing rows predate the swatch path entirely. They are NOT backfilled to
-- 'word': that would assert something about how they were drawn that nobody
-- measured, and a confident wrong label is worse than an absent one. NULL
-- means "generated before this was recorded", which is true.
--
-- ── AND THE HEX, NOT JUST THE PATH ──
--
-- `swatch_hex` is the colour actually drawn, which is not always the palette's
-- stored value: where a palette row has no hex the server resolves the word
-- through the representative table. Storing the resolved value means the image
-- can be reproduced exactly, and means a later change to that table cannot
-- silently rewrite what an old image was made from.

ALTER TABLE "costume_images"
  ADD COLUMN "render_path" text,
  ADD COLUMN "swatch_hex" text;--> statement-breakpoint

-- A CLOSED VOCABULARY, so a future writer cannot invent a third value without
-- reading this. NULL stays legal for the rows that predate the column.
ALTER TABLE "costume_images"
  ADD CONSTRAINT "costume_images_render_path_known"
  CHECK ("render_path" IS NULL OR "render_path" IN ('swatch', 'word'));--> statement-breakpoint

-- A hex is meaningful only on the swatch path, and the swatch path always has
-- one. Anything else is a row that cannot be reproduced, so it is refused.
ALTER TABLE "costume_images"
  ADD CONSTRAINT "costume_images_swatch_hex_iff_swatch"
  CHECK (
    ("render_path" = 'swatch' AND "swatch_hex" ~ '^#[0-9a-f]{6}$')
    OR ("render_path" = 'word' AND "swatch_hex" IS NULL)
    OR "render_path" IS NULL
  );--> statement-breakpoint

COMMENT ON COLUMN "costume_images"."render_path" IS
  'How the colour reached the model: `swatch` = a flat PNG posted to /v1/images/edits, `word` = named in the prompt. NULL means the image predates the swatch path; it is deliberately not backfilled.';--> statement-breakpoint

COMMENT ON COLUMN "costume_images"."swatch_hex" IS
  'The colour actually drawn on the swatch, which may be the palette row''s stored hex or the representative resolved from the word. Stored so the image can be reproduced even if that table later changes.';
