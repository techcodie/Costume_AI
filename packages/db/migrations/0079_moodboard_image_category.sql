-- MOODBOARD IMAGE CATEGORY AND NOTE — a reference is organised, not just
-- stored. 0073 shipped `moodboard_images` with no way to say what a reference
-- IS (a fabric swatch vs. a print idea vs. a silhouette) or why it was kept.
-- Both are additive, both are optional in intent, neither changes a row that
-- already exists in a way that could misrepresent it.
--
-- ── CATEGORY: NOT NULL WITH A DEFAULT, NEVER NULLABLE ──
--
-- A tri-state "unset vs. 'other' vs. a real value" was considered and refused:
-- a category chip that can also be blank is a fourth state nothing in this
-- migration needs, and every existing row would otherwise read as "unset"
-- forever, indistinguishable from a row nobody has looked at yet. 'other' is
-- the honest default: a category exists for every image from the moment this
-- lands, and it says "not yet categorised" rather than nothing at all.
--
-- Because the column is NOT NULL with a default, the CHECK below is a bare
-- `in (...)` and is total — no NULL hole to reason about, same shape
-- `moodboard_images_media_type_valid` already uses one table over.
--
-- The eight values are the same vocabulary the web app's reference grid groups
-- by: Costume, Fabric, Color, Print, Embroidery, Silhouette, Merchandise,
-- Other — chosen to match how a costume department already sorts a pinboard,
-- not invented for this migration. 'merchandise' exists so a reference pulled
-- in for Movie Merch work reads as that at a glance, same vocabulary on both
-- sides of the Moodboard <-> Merchandise link.
--
-- ── NOTE: NULLABLE ON PURPOSE, `IS NULL` FIRST ──
--
-- A note is optional — most references need none — so NULL here means
-- "nothing written", not "written and empty". The CHECK puts `is null` first
-- so it stays total: NULL is not the row this exists to refuse, an empty
-- string is (nobody meant to write nothing and have it render as a note), and
-- anything over 500 characters is a brief doing a caption's job.

ALTER TABLE "moodboard_images" ADD COLUMN "category" text NOT NULL DEFAULT 'other';--> statement-breakpoint
ALTER TABLE "moodboard_images" ADD COLUMN "note" text;--> statement-breakpoint

ALTER TABLE "moodboard_images" ADD CONSTRAINT "moodboard_images_category_valid" CHECK (
  "category" in ('costume', 'fabric', 'color', 'print', 'embroidery', 'silhouette', 'merchandise', 'other')
);--> statement-breakpoint

ALTER TABLE "moodboard_images" ADD CONSTRAINT "moodboard_images_note_shape" CHECK (
  "note" is null or (length(btrim("note")) > 0 and length("note") <= 500)
);--> statement-breakpoint

CREATE INDEX "moodboard_images_category_idx" ON "moodboard_images" USING btree ("moodboard_id", "category");
