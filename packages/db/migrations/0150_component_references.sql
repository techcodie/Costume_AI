-- 0150 — THE TEACHER'S COMPONENTS ENCYCLOPEDIA ("CostumeAI Studio", 30 November
-- 2026): pictures of his types, and the saves people make of them.
--
-- For Ritik's review: a packages/ change.
--
-- His encyclopedia is ten subjects, each in categories, tabs and types — a
-- vocabulary, kept once in apps/api/src/component-taxonomy.ts. His file fills
-- it with sample tiles made up from the type names, under the note "The images
-- you upload will replace them". Nothing here stores a sample. What it stores:
--
--   component_pictures   a picture the studio uploaded for one of his types,
--                        with the uploader's own caption and tags. The bytes
--                        are where every other picture's are (storage, keyed
--                        by the sha256); this row says which type it shows.
--   component_saves      his "Save to board": who saved which picture (or a
--                        type that has no picture yet), what it is for — the
--                        production, a scene, a character, a star-cast billing,
--                        personal use, reference — the board it was pinned to,
--                        a note, and who may see the save.
--
-- A type is its whole path (subject, category, tab, type): his names repeat
-- across tabs ("T-Shirts" under Men's and under Women's).
--
-- A SCENE IS STORED AS ITS DERIVED KEY, never a scenes row id. Scene rows are
-- deleted and re-inserted on every re-parse (reparse.ts); `p:<fingerprint>`,
-- `m:<hash>` and `a:<seq>` survive it (CLAUDE.md, "never store a reference to a
-- row that can be regenerated"). The CHECK refuses anything else, in 0075's
-- exact vocabulary minus `u:`, which only a backfill writes.
--
-- Every CHECK decides NULL first, or reads only NOT NULL columns (pinned in
-- the constraint tests' LOAD_BEARING list).

CREATE TABLE "component_pictures" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"subject" text NOT NULL,
	"category" text NOT NULL,
	"tab" text NOT NULL,
	"type" text NOT NULL,
	"caption" text,
	"tags" text[] DEFAULT '{}'::text[] NOT NULL,
	"storage_key" text NOT NULL,
	"sha256" text NOT NULL,
	"media_type" text NOT NULL,
	"byte_size" integer NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "component_pictures_subject_valid" CHECK (
		"subject" IN ('garments','embroideries','prints','accessories','fabrics','footwear','jewellery','colours','trims','period')),
	CONSTRAINT "component_pictures_path_usable" CHECK (
		btrim("category") <> '' AND length("category") <= 80
		AND btrim("tab") <> '' AND length("tab") <= 80
		AND btrim("type") <> '' AND length("type") <= 80),
	CONSTRAINT "component_pictures_caption_usable" CHECK ("caption" IS NULL OR (btrim("caption") <> '' AND length("caption") <= 200)),
	-- array_to_string skips a NULL element, so a NULL is refused on its own arm.
	CONSTRAINT "component_pictures_tags_usable" CHECK (cardinality("tags") <= 12 AND array_position("tags", NULL) IS NULL
		AND array_position("tags", '') IS NULL AND length(array_to_string("tags", '')) <= 480),
	CONSTRAINT "component_pictures_image_whole" CHECK (
		"sha256" ~ '^[0-9a-f]{64}$' AND "byte_size" > 0 AND "byte_size" <= 26214400
		AND "media_type" IN ('image/png','image/jpeg','image/webp','image/gif')),
	-- The key is derived from the hash (storageKeyFor), never accepted from a caller.
	CONSTRAINT "component_pictures_key_ends_with_hash" CHECK (right("storage_key", 64) = "sha256"),
	-- A composite target for component_saves, so a save's type is its picture's type.
	CONSTRAINT "component_pictures_id_path_unique" UNIQUE ("id", "subject", "category", "tab", "type")
);--> statement-breakpoint
ALTER TABLE "component_pictures" ADD CONSTRAINT "component_pictures_org_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "component_pictures" ADD CONSTRAINT "component_pictures_created_by_fk" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
-- The same picture under the same type once; the same picture may show two types.
CREATE UNIQUE INDEX "component_pictures_one_per_type" ON "component_pictures" ("org_id", "subject", "category", "tab", "type", "sha256");--> statement-breakpoint
CREATE INDEX "component_pictures_subject_idx" ON "component_pictures" ("org_id", "subject");--> statement-breakpoint
ALTER TABLE "component_pictures" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "component_pictures" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "component_pictures_org_isolation" ON "component_pictures" FOR ALL USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint

CREATE TABLE "component_saves" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	-- NULL when a type is saved before anyone has uploaded a picture of it.
	"picture_id" uuid,
	"subject" text NOT NULL,
	"category" text NOT NULL,
	"tab" text NOT NULL,
	"type" text NOT NULL,
	-- His "Save for": project, scene, character, starcast, personal use, reference.
	"destinations" text[] NOT NULL,
	"project_id" uuid,
	"scene_key" text,
	-- The scene as it read when it was picked, for showing the save back.
	"scene_label" text,
	"character_id" uuid,
	"billing" text,
	"moodboard_id" uuid,
	"moodboard_image_id" uuid,
	"note" text,
	"visibility" text DEFAULT 'me' NOT NULL,
	"members" uuid[] DEFAULT '{}'::uuid[] NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "component_saves_subject_valid" CHECK (
		"subject" IN ('garments','embroideries','prints','accessories','fabrics','footwear','jewellery','colours','trims','period')),
	CONSTRAINT "component_saves_path_usable" CHECK (
		btrim("category") <> '' AND length("category") <= 80
		AND btrim("tab") <> '' AND length("tab") <= 80
		AND btrim("type") <> '' AND length("type") <= 80),
	-- At least one of his six, each one of his six, no NULL element (`<@` alone does not refuse one).
	CONSTRAINT "component_saves_destinations_valid" CHECK (
		cardinality("destinations") BETWEEN 1 AND 6 AND array_position("destinations", NULL) IS NULL
		AND "destinations" <@ ARRAY['project','scene','character','starcast','personal','reference']::text[]),
	-- "For the production" names one.
	CONSTRAINT "component_saves_project_named" CHECK (NOT ('project' = ANY ("destinations")) OR "project_id" IS NOT NULL),
	-- A scene is its key and its label together, exactly when "scene" is chosen, and is in a production.
	CONSTRAINT "component_saves_scene_iff" CHECK (
		('scene' = ANY ("destinations")) = ("scene_key" IS NOT NULL)
		AND ("scene_key" IS NULL) = ("scene_label" IS NULL)
		AND ("scene_key" IS NULL OR "project_id" IS NOT NULL)),
	CONSTRAINT "component_saves_scene_key_shape" CHECK ("scene_key" IS NULL OR "scene_key" ~ '^(p:[0-9a-f]{32}|m:[0-9a-f]{16}|a:[0-9]+)$'),
	CONSTRAINT "component_saves_scene_label_usable" CHECK ("scene_label" IS NULL OR (btrim("scene_label") <> '' AND length("scene_label") <= 200)),
	CONSTRAINT "component_saves_character_iff" CHECK (
		('character' = ANY ("destinations")) = ("character_id" IS NOT NULL)
		AND ("character_id" IS NULL OR "project_id" IS NOT NULL)),
	-- His star cast as the brief bills it (0148's project_star_cast_billing_valid).
	CONSTRAINT "component_saves_billing_iff" CHECK (
		('starcast' = ANY ("destinations")) = ("billing" IS NOT NULL)
		AND ("billing" IS NULL OR ("billing" IN ('Lead','Supporting','Cameo') AND "project_id" IS NOT NULL))),
	CONSTRAINT "component_saves_note_usable" CHECK ("note" IS NULL OR (btrim("note") <> '' AND length("note") <= 500)),
	CONSTRAINT "component_saves_visibility_valid" CHECK ("visibility" IN ('me','team','selected')),
	-- Selected members exactly when "Selected members" is chosen; no NULL member.
	CONSTRAINT "component_saves_members_match" CHECK (
		array_position("members", NULL) IS NULL AND cardinality("members") <= 50
		AND ("visibility" = 'selected') = (cardinality("members") > 0))
);--> statement-breakpoint
ALTER TABLE "component_saves" ADD CONSTRAINT "component_saves_org_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "component_saves" ADD CONSTRAINT "component_saves_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE cascade;--> statement-breakpoint
-- MATCH SIMPLE: a save of a type with no picture (picture_id NULL) is not checked; a save of a picture must carry the picture's own type.
ALTER TABLE "component_saves" ADD CONSTRAINT "component_saves_picture_fk" FOREIGN KEY ("picture_id", "subject", "category", "tab", "type")
	REFERENCES "component_pictures"("id", "subject", "category", "tab", "type") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "component_saves" ADD CONSTRAINT "component_saves_project_id_fk" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE cascade;--> statement-breakpoint
-- Characters survive a re-parse (persist.ts upserts them), so the row id is an identity here.
ALTER TABLE "component_saves" ADD CONSTRAINT "component_saves_character_id_fk" FOREIGN KEY ("character_id") REFERENCES "characters"("id") ON DELETE cascade;--> statement-breakpoint
-- The board and its pin can be removed on their own; the save then names no board, which is true.
ALTER TABLE "component_saves" ADD CONSTRAINT "component_saves_moodboard_id_fk" FOREIGN KEY ("moodboard_id") REFERENCES "moodboards"("id") ON DELETE set null;--> statement-breakpoint
ALTER TABLE "component_saves" ADD CONSTRAINT "component_saves_moodboard_image_id_fk" FOREIGN KEY ("moodboard_image_id") REFERENCES "moodboard_images"("id") ON DELETE set null;--> statement-breakpoint
-- One save per person per picture, and per type saved without a picture.
CREATE UNIQUE INDEX "component_saves_one_per_picture" ON "component_saves" ("user_id", "picture_id") WHERE "picture_id" IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "component_saves_one_per_type" ON "component_saves" ("user_id", "subject", "category", "tab", "type") WHERE "picture_id" IS NULL;--> statement-breakpoint
CREATE INDEX "component_saves_org_subject_idx" ON "component_saves" ("org_id", "subject");--> statement-breakpoint
ALTER TABLE "component_saves" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "component_saves" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "component_saves_org_isolation" ON "component_saves" FOR ALL USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint
-- 0133: an archived production is read-only in every table that names one. A
-- save for an archived production can be neither made nor removed; a personal
-- save names no production and is never touched by this.
CREATE TRIGGER "component_saves_archived_refuses" BEFORE INSERT OR UPDATE OR DELETE ON "component_saves"
  FOR EACH ROW EXECUTE FUNCTION app.archived_production_refuses();
