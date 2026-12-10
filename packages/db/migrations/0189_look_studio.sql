-- 0189 · sir's 10 December "Scene intelligence & Look studio": a scene's
-- characters, a prompt per look, the look the image service drew from it, the
-- look laid over the actor's photo (his "Look BOX"), and a folder of looks.
--
-- WHAT IS NEW HERE AND WHAT IS NOT. The scenes, their keys and their cast are
-- the breakdown's; the costume brief is the designer's costume (costumes) and
-- the scene's analysis; the picture is an `image_generations` receipt over an
-- `org_files` picture, the same one the Image workspace and the hairstyle
-- generator write, so a look counts against the same monthly allowance. Three
-- things had nowhere to live:
--
--   look_prompts      the words a look is drawn from, with the review → edit →
--                     lock his page walks through. A locked prompt is the
--                     Prompt library; there is no second table for it.
--   look_renders      one drawn look per locked prompt, with the exact words
--                     sent, and — once tried on — the actor photo it was laid
--                     over, kept by its storage key so a later photo does not
--                     rewrite an earlier try-on.
--   look_board_items  his mood-board folder of looks. Not `moodboard_images`:
--                     those are pictures a person chose, and 0073 refuses model
--                     output there by design. A folder item points at a look.
--
-- IDENTITY (CLAUDE.md). A prompt is keyed on the scene's derived key (p:/m:/a:,
-- the same CHECK as 0184) and the character's row, which survives a re-parse;
-- never on a scenes row. "Look 2" is `look_number`, given once when the prompt
-- is made and never renumbered, so the label a designer reads out always means
-- the same prompt.
--
--   look_prompts.edited        true once a person changed the built words
--   look_prompts.locked_at/by  both set when locked, both null in review
--   look_renders.source        image_service (with its generation) | sample_art
--                              (the demo's drawn sample, with none)
--   look_board_items.variant   look | box (the look, or the look tried on)
--
-- No column has a DEFAULT a write path relies on except the times and ids.
-- Every CHECK decides its NULL first.

CREATE TABLE "look_prompts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"scene_key" text NOT NULL,
	"character_id" uuid NOT NULL,
	-- The designer's costume the brief was read from, when there was one. Only a pointer: the words are kept whole in
	-- `body`, and `reference_label` keeps what the garment reference was called, so a deleted costume loses no prompt.
	"costume_id" uuid,
	"reference_label" text NOT NULL,
	"look_number" smallint NOT NULL,
	"body" text NOT NULL,
	"edited" boolean NOT NULL,
	"locked_at" timestamp with time zone,
	"locked_by" uuid,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "look_prompts_id_project_unique" UNIQUE ("id", "project_id"),
	CONSTRAINT "look_prompts_one_number" UNIQUE ("project_id", "scene_key", "character_id", "look_number"),
	CONSTRAINT "look_prompts_scene_key_shape" CHECK ("scene_key" IS NOT NULL AND "scene_key" ~ '^(p:[0-9a-f]{32}|m:[0-9a-f]{16}|a:[0-9]+)$'),
	CONSTRAINT "look_prompts_reference_usable" CHECK ("reference_label" IS NOT NULL AND btrim("reference_label") <> '' AND length("reference_label") <= 200),
	CONSTRAINT "look_prompts_number_range" CHECK ("look_number" IS NOT NULL AND "look_number" BETWEEN 1 AND 99),
	CONSTRAINT "look_prompts_body_usable" CHECK ("body" IS NOT NULL AND btrim("body") <> '' AND length("body") <= 4000),
	-- Locked means both who and when; review means neither. IS NULL is total, so neither arm can be UNKNOWN.
	CONSTRAINT "look_prompts_lock_whole" CHECK (("locked_at" IS NULL AND "locked_by" IS NULL) OR ("locked_at" IS NOT NULL AND "locked_by" IS NOT NULL))
);--> statement-breakpoint
ALTER TABLE "look_prompts" ADD CONSTRAINT "look_prompts_org_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "look_prompts" ADD CONSTRAINT "look_prompts_project_id_fk" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "look_prompts" ADD CONSTRAINT "look_prompts_character_fk" FOREIGN KEY ("character_id", "project_id") REFERENCES "characters"("id", "project_id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "look_prompts" ADD CONSTRAINT "look_prompts_costume_id_fk" FOREIGN KEY ("costume_id") REFERENCES "costumes"("id") ON DELETE set null;--> statement-breakpoint
ALTER TABLE "look_prompts" ADD CONSTRAINT "look_prompts_locked_by_fk" FOREIGN KEY ("locked_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
ALTER TABLE "look_prompts" ADD CONSTRAINT "look_prompts_created_by_fk" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
CREATE INDEX "look_prompts_org_project_idx" ON "look_prompts" ("org_id", "project_id");--> statement-breakpoint
ALTER TABLE "look_prompts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "look_prompts" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "look_prompts_org_isolation" ON "look_prompts" FOR ALL USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint
CREATE TRIGGER "look_prompts_archived_refuses" BEFORE INSERT OR UPDATE OR DELETE ON "look_prompts"
  FOR EACH ROW EXECUTE FUNCTION app.archived_production_refuses();--> statement-breakpoint

CREATE TABLE "look_renders" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"prompt_id" uuid NOT NULL,
	"file_id" uuid NOT NULL,
	"source" text NOT NULL,
	"generation_id" uuid,
	-- The words the image service was sent, as sent: a prompt is locked before it is drawn, and this keeps the pair.
	"prompt" text NOT NULL,
	"tryon_photo_key" text,
	"tried_on_at" timestamp with time zone,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "look_renders_id_project_unique" UNIQUE ("id", "project_id"),
	-- One drawn look per prompt: another look is another prompt, so "Look 2" never names two pictures.
	CONSTRAINT "look_renders_one_per_prompt" UNIQUE ("prompt_id"),
	-- `source` is NOT NULL and decided first, so each arm is TRUE or FALSE, never UNKNOWN.
	CONSTRAINT "look_renders_source_whole" CHECK (
		("source" IS NOT NULL AND "source" = 'image_service' AND "generation_id" IS NOT NULL)
		OR ("source" IS NOT NULL AND "source" = 'sample_art' AND "generation_id" IS NULL)),
	CONSTRAINT "look_renders_prompt_usable" CHECK ("prompt" IS NOT NULL AND btrim("prompt") <> '' AND length("prompt") <= 4000),
	-- Tried on means the photo's key and the time; not tried on means neither. The key is the shape storageKeyFor makes
	-- for a production's picture, so nothing else can be pointed at.
	CONSTRAINT "look_renders_tryon_whole" CHECK (("tryon_photo_key" IS NULL AND "tried_on_at" IS NULL)
		OR ("tryon_photo_key" IS NOT NULL AND "tried_on_at" IS NOT NULL
			AND "tryon_photo_key" ~ '^orgs/[0-9a-f-]{36}/projects/[0-9a-f-]{36}/[0-9a-f]{64}$'))
);--> statement-breakpoint
ALTER TABLE "look_renders" ADD CONSTRAINT "look_renders_org_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "look_renders" ADD CONSTRAINT "look_renders_project_id_fk" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "look_renders" ADD CONSTRAINT "look_renders_prompt_fk" FOREIGN KEY ("prompt_id", "project_id") REFERENCES "look_prompts"("id", "project_id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "look_renders" ADD CONSTRAINT "look_renders_file_id_fk" FOREIGN KEY ("file_id") REFERENCES "org_files"("id") ON DELETE restrict;--> statement-breakpoint
ALTER TABLE "look_renders" ADD CONSTRAINT "look_renders_generation_id_fk" FOREIGN KEY ("generation_id") REFERENCES "image_generations"("id") ON DELETE restrict;--> statement-breakpoint
ALTER TABLE "look_renders" ADD CONSTRAINT "look_renders_created_by_fk" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
CREATE INDEX "look_renders_org_project_idx" ON "look_renders" ("org_id", "project_id");--> statement-breakpoint
ALTER TABLE "look_renders" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "look_renders" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "look_renders_org_isolation" ON "look_renders" FOR ALL USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint
CREATE TRIGGER "look_renders_archived_refuses" BEFORE INSERT OR UPDATE OR DELETE ON "look_renders"
  FOR EACH ROW EXECUTE FUNCTION app.archived_production_refuses();--> statement-breakpoint

CREATE TABLE "look_board_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"render_id" uuid NOT NULL,
	"variant" text NOT NULL,
	"added_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	-- Pushing the same look twice adds it once.
	CONSTRAINT "look_board_items_one_each" UNIQUE ("render_id", "variant"),
	CONSTRAINT "look_board_items_variant_valid" CHECK ("variant" IS NOT NULL AND "variant" IN ('look', 'box'))
);--> statement-breakpoint
ALTER TABLE "look_board_items" ADD CONSTRAINT "look_board_items_org_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "look_board_items" ADD CONSTRAINT "look_board_items_project_id_fk" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "look_board_items" ADD CONSTRAINT "look_board_items_render_fk" FOREIGN KEY ("render_id", "project_id") REFERENCES "look_renders"("id", "project_id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "look_board_items" ADD CONSTRAINT "look_board_items_added_by_fk" FOREIGN KEY ("added_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
CREATE INDEX "look_board_items_org_project_idx" ON "look_board_items" ("org_id", "project_id");--> statement-breakpoint
ALTER TABLE "look_board_items" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "look_board_items" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "look_board_items_org_isolation" ON "look_board_items" FOR ALL USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint
CREATE TRIGGER "look_board_items_archived_refuses" BEFORE INSERT OR UPDATE OR DELETE ON "look_board_items"
  FOR EACH ROW EXECUTE FUNCTION app.archived_production_refuses();
