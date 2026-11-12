-- A BACK VIEW: one reference image can be the back of another on the same
-- board, so the Customize studio can show front and back side by side and the
-- designer can pin changes on both. packages/db is Ritik's; proposed for his
-- review, like 0073/0081/0085.
--
-- ── THE COLUMN LIVES ON THE BACK ──
--
-- `back_of_image_id` on the BACK image names its FRONT. A front therefore
-- carries nothing new, and every existing row is unchanged: NULL means "this
-- image is not anybody's back", which is every image until someone links one.
--
-- ── SAME BOARD, BY THE DATABASE, NOT BY CARE ──
--
-- A composite foreign key `(back_of_image_id, moodboard_id)` -> `(id,
-- moodboard_id)` makes a back on a different board impossible to write, not
-- merely unwritten by today's API. It needs `UNIQUE (id, moodboard_id)` to
-- point at; `id` is already unique, so that index adds no rule of its own.
-- With MATCH SIMPLE (the default) a NULL `back_of_image_id` is not checked,
-- which is exactly "not a back".
--
-- ON DELETE CASCADE: deleting a front deletes its back view too. The delete
-- dialog says so before it happens.
--
-- ── ONE BACK PER FRONT, AND NOT ITS OWN BACK ──
--
-- `UNIQUE (back_of_image_id)` — NULLs are distinct in a unique index, so any
-- number of images can be "not a back" while a front has at most one. The
-- CHECK refuses an image naming itself; the `IS NULL` arm comes first so the
-- NULL case is decided explicitly rather than by UNKNOWN.
--
-- A back view cannot have its own back view. That rule needs to read another
-- row, which a CHECK cannot do, so the API enforces it and a test proves it.
--
-- No change to annotations: a pin belongs to the image it was placed on, so
-- pins on the back belong to the back image.

ALTER TABLE "moodboard_images" ADD COLUMN "back_of_image_id" uuid;--> statement-breakpoint

ALTER TABLE "moodboard_images" ADD CONSTRAINT "moodboard_images_id_board_unique"
  UNIQUE ("id", "moodboard_id");--> statement-breakpoint

ALTER TABLE "moodboard_images" ADD CONSTRAINT "moodboard_images_back_of_same_board_fk"
  FOREIGN KEY ("back_of_image_id", "moodboard_id")
  REFERENCES "public"."moodboard_images"("id", "moodboard_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint

ALTER TABLE "moodboard_images" ADD CONSTRAINT "moodboard_images_back_of_unique"
  UNIQUE ("back_of_image_id");--> statement-breakpoint

ALTER TABLE "moodboard_images" ADD CONSTRAINT "moodboard_images_back_not_self" CHECK (
  "back_of_image_id" is null or "back_of_image_id" <> "id"
);
