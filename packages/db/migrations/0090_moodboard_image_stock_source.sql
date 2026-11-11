-- STOCK PHOTOS AS A SOURCE — a licensed alternative to Pinterest: a Pexels
-- photo added to a board, with its photographer credited. Optional feature
-- (build prompt 7). packages/db is Ritik's; proposed for his review.
--
-- `source_kind` gains 'stock' (the CHECK is replaced, not loosened: the closed
-- list is the same list plus one). `source_author_url` is new and nullable.
--
-- A stock row must say where it came from and who made it, because the Pexels
-- terms ask for a visible credit to the photographer and a link to Pexels:
-- `source_url` is the photo's own Pexels page, `source_author` the
-- photographer, `source_author_url` their Pexels profile. The CHECK tests each
-- `is not null` before its regex, so a missing value is refused, not admitted
-- as UNKNOWN. The Pexels licence allows modifying a photo, so no rights
-- confirmation is asked for a stock row (the pair stays NULL).

ALTER TABLE "moodboard_images" ADD COLUMN "source_author_url" text;--> statement-breakpoint

ALTER TABLE "moodboard_images" DROP CONSTRAINT "moodboard_images_source_kind_valid";--> statement-breakpoint
ALTER TABLE "moodboard_images" ADD CONSTRAINT "moodboard_images_source_kind_valid" CHECK (
  "source_kind" in ('upload', 'pinterest_link', 'stock')
);--> statement-breakpoint

ALTER TABLE "moodboard_images" ADD CONSTRAINT "moodboard_images_stock_credited" CHECK (
  "source_kind" <> 'stock' or (
    "source_url" is not null and "source_url" ~ '^https://www\.pexels\.com/photo/'
    and "source_author" is not null
    and "source_author_url" is not null and "source_author_url" ~ '^https://www\.pexels\.com/'
  )
);--> statement-breakpoint

ALTER TABLE "moodboard_images" ADD CONSTRAINT "moodboard_images_source_author_url_shape" CHECK (
  "source_author_url" is null or ("source_author_url" ~ '^https://' and length("source_author_url") <= 500)
);
