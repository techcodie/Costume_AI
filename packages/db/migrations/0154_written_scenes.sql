-- 0154 · WRITE YOUR OWN SCENES (the teacher's Content Studio menu, 30 November
-- 2026: "Write Your Own Scenes · Draft scenes").
--
-- A production's own scenes, written in the app in screenplay form: a heading
-- (INT/EXT/INT-EXT, a location, a time of day) and its ordered elements —
-- action, a character cue, a parenthetical, dialogue, a transition.
--
-- THE PARSER IS THE PRODUCT. Nothing here is a breakdown: these rows are what a
-- person typed, the way a script file is what a person typed. "Send to Scene
-- Studio" compiles them into a Fountain file and adds it as a new script draft
-- through the same path an upload takes, so the deterministic parser counts the
-- scenes, the characters and the pages. A cue typed here never creates a
-- character; the parser does, when it reads the draft.
--
-- Every CHECK decides NULL first, or reads only NOT NULL columns (pinned in the
-- constraint tests' LOAD_BEARING list).

CREATE TABLE "written_scenes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	-- Order by this, never by position: a scene keeps its id when it moves.
	"order_key" integer NOT NULL,
	-- The heading, whole or absent. A scene being drafted may not have one yet;
	-- the send refuses a scene without one, since the parser starts a scene at a heading.
	"int_ext" text,
	"location" text,
	"time_of_day" text,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "written_scenes_order_key_non_negative" CHECK ("order_key" >= 0),
	CONSTRAINT "written_scenes_int_ext_valid" CHECK ("int_ext" IS NULL OR "int_ext" IN ('INT','EXT','INT/EXT')),
	-- INT/EXT and the location come together; a time of day only under a heading.
	CONSTRAINT "written_scenes_heading_whole" CHECK (
		("int_ext" IS NULL) = ("location" IS NULL)
		AND ("time_of_day" IS NULL OR "int_ext" IS NOT NULL)),
	-- One line each: a newline inside a heading would end it in the compiled file.
	CONSTRAINT "written_scenes_location_usable" CHECK ("location" IS NULL OR (
		btrim("location") <> '' AND length("location") <= 120 AND position(E'\n' in "location") = 0)),
	CONSTRAINT "written_scenes_time_usable" CHECK ("time_of_day" IS NULL OR (
		btrim("time_of_day") <> '' AND length("time_of_day") <= 40 AND position(E'\n' in "time_of_day") = 0))
);--> statement-breakpoint
ALTER TABLE "written_scenes" ADD CONSTRAINT "written_scenes_org_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "written_scenes" ADD CONSTRAINT "written_scenes_project_id_fk" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "written_scenes" ADD CONSTRAINT "written_scenes_created_by_fk" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE set null;--> statement-breakpoint
-- The target of the elements' composite key: an element is in its scene's production.
CREATE UNIQUE INDEX "written_scenes_id_project_unique" ON "written_scenes" ("id","project_id");--> statement-breakpoint
CREATE INDEX "written_scenes_project_order" ON "written_scenes" ("project_id","order_key");--> statement-breakpoint
ALTER TABLE "written_scenes" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "written_scenes" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "written_scenes_org_isolation" ON "written_scenes" FOR ALL USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint
-- 0133: an archived production is read-only in every table that names one.
CREATE TRIGGER "written_scenes_archived_refuses" BEFORE INSERT OR UPDATE OR DELETE ON "written_scenes"
  FOR EACH ROW EXECUTE FUNCTION app.archived_production_refuses();--> statement-breakpoint

CREATE TABLE "written_scene_elements" (
	-- Minted by the editor, so a row keeps its identity while it is typed into
	-- and moved (a React key built from the text would lose focus on every keystroke).
	"id" uuid PRIMARY KEY NOT NULL,
	"org_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"scene_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"kind" text NOT NULL,
	"text" text NOT NULL,
	-- V.O. / O.S. / O.C. / CONT'D, on a character cue only.
	"extension" text,
	CONSTRAINT "written_scene_elements_position_non_negative" CHECK ("position" >= 0),
	CONSTRAINT "written_scene_elements_kind_valid" CHECK ("kind" IN ('action','character','parenthetical','dialogue','transition')),
	CONSTRAINT "written_scene_elements_text_usable" CHECK (btrim("text") <> '' AND length("text") <= 4000),
	-- A cue and a transition are one line; a newline would split them in the compiled file.
	CONSTRAINT "written_scene_elements_one_line" CHECK ("kind" NOT IN ('character','transition') OR (position(E'\n' in "text") = 0 AND length("text") <= 80)),
	CONSTRAINT "written_scene_elements_extension_valid" CHECK ("extension" IS NULL OR ("kind" = 'character' AND "extension" IN ('V.O.','O.S.','O.C.','CONT''D')))
);--> statement-breakpoint
ALTER TABLE "written_scene_elements" ADD CONSTRAINT "written_scene_elements_org_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "written_scene_elements" ADD CONSTRAINT "written_scene_elements_scene_fk" FOREIGN KEY ("scene_id","project_id") REFERENCES "written_scenes"("id","project_id") ON DELETE cascade;--> statement-breakpoint
CREATE UNIQUE INDEX "written_scene_elements_position_once" ON "written_scene_elements" ("scene_id","position");--> statement-breakpoint
ALTER TABLE "written_scene_elements" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "written_scene_elements" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "written_scene_elements_org_isolation" ON "written_scene_elements" FOR ALL USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint
CREATE TRIGGER "written_scene_elements_archived_refuses" BEFORE INSERT OR UPDATE OR DELETE ON "written_scene_elements"
  FOR EACH ROW EXECUTE FUNCTION app.archived_production_refuses();--> statement-breakpoint

-- A send: which written scenes went to Scene Studio as which draft, and when.
CREATE TABLE "written_scene_sends" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	-- The draft the parser made of it. SET NULL when that draft is deleted: the
	-- send is still a fact, and the page says the draft is gone rather than
	-- pretending the send never happened.
	"script_id" uuid,
	"filename" text NOT NULL,
	"sha256" text NOT NULL,
	-- The written scenes sent, in the order they were compiled. Written scenes
	-- are never regenerated (a re-parse does not touch them), so their ids are
	-- identities here; one deleted since is simply no longer found.
	"scene_ids" uuid[] NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "written_scene_sends_filename_usable" CHECK (btrim("filename") <> '' AND length("filename") <= 255),
	CONSTRAINT "written_scene_sends_sha_shape" CHECK ("sha256" ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "written_scene_sends_scenes_named" CHECK (cardinality("scene_ids") BETWEEN 1 AND 2000 AND array_position("scene_ids", NULL) IS NULL)
);--> statement-breakpoint
ALTER TABLE "written_scene_sends" ADD CONSTRAINT "written_scene_sends_org_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "written_scene_sends" ADD CONSTRAINT "written_scene_sends_project_id_fk" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "written_scene_sends" ADD CONSTRAINT "written_scene_sends_script_id_fk" FOREIGN KEY ("script_id") REFERENCES "scripts"("id") ON DELETE set null;--> statement-breakpoint
ALTER TABLE "written_scene_sends" ADD CONSTRAINT "written_scene_sends_created_by_fk" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE set null;--> statement-breakpoint
CREATE INDEX "written_scene_sends_project" ON "written_scene_sends" ("project_id","created_at");--> statement-breakpoint
ALTER TABLE "written_scene_sends" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "written_scene_sends" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "written_scene_sends_org_isolation" ON "written_scene_sends" FOR ALL USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint
CREATE TRIGGER "written_scene_sends_archived_refuses" BEFORE INSERT OR UPDATE OR DELETE ON "written_scene_sends"
  FOR EACH ROW EXECUTE FUNCTION app.archived_production_refuses();
