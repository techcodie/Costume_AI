-- Sir's Write Your Own Scenes is a notebook: a sheet has a title, its text as typed, and its costume notes.
-- A scene written line by line (0154) keeps its elements until it is first saved as a sheet; body NULL says so.
ALTER TABLE "written_scenes" ADD COLUMN "title" text;--> statement-breakpoint
ALTER TABLE "written_scenes" ADD COLUMN "body" text;--> statement-breakpoint
ALTER TABLE "written_scenes" ADD COLUMN "notes" text;--> statement-breakpoint
ALTER TABLE "written_scenes" ADD CONSTRAINT "written_scenes_title_usable" CHECK ("title" IS NULL OR (btrim("title") <> '' AND length("title") <= 60 AND position(E'\n' in "title") = 0));--> statement-breakpoint
ALTER TABLE "written_scenes" ADD CONSTRAINT "written_scenes_body_bounded" CHECK ("body" IS NULL OR length("body") <= 40000);--> statement-breakpoint
ALTER TABLE "written_scenes" ADD CONSTRAINT "written_scenes_notes_bounded" CHECK ("notes" IS NULL OR length("notes") <= 8000);
