-- A CONDITION STATE IS A DISTINCT PHYSICAL GARMENT, SO IT GETS ITS OWN IMAGE.
--
-- ── WHY A COLUMN HERE AND NOT A NEW SCOPE ──
--
-- A state image is a GARMENT image with a state attached. Same template, same
-- swatch decision, same ceilings. `scope` answers "what kind of thing is this a
-- picture of" — garment or whole costume — and a bloodied coat is still a
-- garment. Adding a third scope would fork every path that branches on it for
-- a distinction none of them care about.
--
-- ── NULL IS THE GARMENT ITSELF, NOT AN UNNAMED STATE ──
--
-- Every garment is implicitly in one state, which is not stored in
-- `garment_states` either — for the same reason there: storing `clean` would
-- make "nobody has touched this" indistinguishable from "somebody chose clean".
-- So NULL here is the default state, which is what every image predating this
-- column is, and no backfill is needed or wanted.
--
-- ── AND IT IS NOT UNIQUE ──
--
-- Deliberately no unique index on (costume, item, state). Regenerating is an
-- ordinary action and the history of what was asked for is the point — the
-- prompt is stored verbatim precisely so an image can be compared with the
-- request that produced it. The newest row wins on read; the older ones are the
-- record.

ALTER TABLE "costume_images"
  ADD COLUMN "state_name" text;--> statement-breakpoint

-- Read path: every image of one garment, newest first, including its states.
CREATE INDEX "costume_images_script_costume_item_idx"
  ON "costume_images" ("script_id", "costume_key", "item");--> statement-breakpoint

-- A STATE BELONGS TO A GARMENT, AND A NAME IS A NAME.
--
-- Two claims in one constraint, both about the same column:
--
--   * A costume-scope image names no item, so it cannot name one item's state.
--     A plate of eleven garments has no single state to be in.
--   * An empty string is not a state. It would read as "the default" while
--     being a different value from NULL, which is the distinction this column
--     exists to make.
--
-- Per CLAUDE.md the NULL case is decided FIRST by a total predicate. `NULL IS
-- NULL` is TRUE, so the permitted NULL is its own arm and never falls through
-- to a comparison that would go UNKNOWN — and UNKNOWN satisfies a CHECK, which
-- would admit exactly the costume-scope state row this refuses. `scope` is NOT
-- NULL with a default, so the second arm's first test is total too.
ALTER TABLE "costume_images"
  ADD CONSTRAINT "costume_images_state_belongs_to_a_garment"
  CHECK (
    "state_name" IS NULL
    OR ("scope" IS NOT NULL AND "scope" = 'garment' AND btrim("state_name") <> '')
  );--> statement-breakpoint

COMMENT ON COLUMN "costume_images"."state_name" IS
  'Which condition state this is a picture of, from garment_states. NULL is the garment in its default state — every image predating this column, and the one the costume rate already covers. Never a state nobody created: the row is checked to exist before anything is spent.';
