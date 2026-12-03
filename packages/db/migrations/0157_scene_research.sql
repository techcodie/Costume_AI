-- 0157 — SCENE RESEARCH (the teacher's "Scene Research · Content Studio",
-- 3 December 2026: "the brain of Content Studio" — script scenes × story
-- frameworks × psychology → garment decisions).
--
-- For Ritik's review: a packages/ change.
--
-- What a DESIGNER says about a production's scenes, costumes and characters,
-- for the tool to reason with. Nothing here is the script's or a model's:
-- scenes, their cast and their dialogue are the parser's and are read live;
-- which costume a character wears where is the app's own derivation. Every
-- column is NULL until someone sets it, and NULL means NOT SET — the engine
-- never reads a missing tension as 0 or a missing colour as grey.
--
--   scene_research_scenes      a scene's tension, action, light, set colour,
--                              emotion, intent, focal character, beat and
--                              costume statement — BY DERIVED SCENE KEY.
--   scene_research_story       the production's hinge, ending and what-if
--                              ending, story shape, act and journey boundaries,
--                              and the cultural colour layer.
--   scene_research_system      his Story Building System: seven answers, a note each.
--   scene_research_looks       a costume's colour, accent, silhouette, texture,
--                              planted detail and fabric — BY ITS CHANGE KEY.
--   scene_research_characters  a character's skin tone on his six-tone scale.
--
-- A SCENE IS ITS DERIVED KEY (p:/m:/a:), never a scenes row id: rows are
-- rebuilt on every re-parse; keys survive it (CLAUDE.md, "never store a
-- reference to a row that can be regenerated"). The same scene in the next
-- draft keeps what was said about it.
--
-- A COSTUME IS ITS CHANGE KEY, `c:<CHARACTER>:<the key of the scene it starts
-- at>` (apps/api/src/budget/costumes.ts `changeKey`) — the anchor moodboards
-- and design requests already store. Not the span's extent hash: a colour
-- chosen for a costume must survive the span growing by a scene.
--
-- Every CHECK decides NULL first, or reads only NOT NULL columns (pinned in
-- the constraint tests' LOAD_BEARING list).

CREATE TABLE "scene_research_scenes" (
	"org_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"scene_key" text NOT NULL,
	"light" text,
	"set_colour" text,
	"tension" smallint,
	"action" smallint,
	-- Overrides the level the script's own dialogue count gives; NULL = the script's.
	"dialogue" text,
	"emotion" text,
	"intent" text,
	"focal_character_id" uuid,
	"drama" text,
	"takeaway" text,
	"pixar_stage" smallint,
	"statement_who" text,
	"statement_what" text,
	"statement_why" text,
	"updated_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "scene_research_scenes_pkey" PRIMARY KEY ("project_id", "scene_key"),
	CONSTRAINT "scene_research_scenes_key_shape" CHECK ("scene_key" ~ '^(p:[0-9a-f]{32}|m:[0-9a-f]{16}|a:[0-9]+)$'),
	CONSTRAINT "scene_research_scenes_light_usable" CHECK ("light" IS NULL OR (btrim("light") <> '' AND length("light") <= 120)),
	CONSTRAINT "scene_research_scenes_set_colour_hex" CHECK ("set_colour" IS NULL OR "set_colour" ~ '^#[0-9a-f]{6}$'),
	CONSTRAINT "scene_research_scenes_tension_range" CHECK ("tension" IS NULL OR "tension" BETWEEN 0 AND 10),
	CONSTRAINT "scene_research_scenes_action_range" CHECK ("action" IS NULL OR "action" BETWEEN 0 AND 10),
	CONSTRAINT "scene_research_scenes_dialogue_valid" CHECK ("dialogue" IS NULL OR "dialogue" IN ('silent','light','medium','heavy')),
	CONSTRAINT "scene_research_scenes_emotion_valid" CHECK ("emotion" IS NULL OR "emotion" IN
		('suspicion','focus','curiosity','unease','dread','urgency','grief','betrayal','fear','resolve','warmth')),
	CONSTRAINT "scene_research_scenes_intent_valid" CHECK ("intent" IS NULL OR "intent" IN
		('establish','threat','intimacy','confrontation','loss','reveal','action','resolution')),
	CONSTRAINT "scene_research_scenes_pixar_stage_range" CHECK ("pixar_stage" IS NULL OR "pixar_stage" BETWEEN 1 AND 6),
	CONSTRAINT "scene_research_scenes_drama_usable" CHECK ("drama" IS NULL OR (btrim("drama") <> '' AND length("drama") <= 1000)),
	CONSTRAINT "scene_research_scenes_takeaway_usable" CHECK ("takeaway" IS NULL OR (btrim("takeaway") <> '' AND length("takeaway") <= 1000)),
	CONSTRAINT "scene_research_scenes_statement_usable" CHECK (
		("statement_who" IS NULL OR (btrim("statement_who") <> '' AND length("statement_who") <= 300))
		AND ("statement_what" IS NULL OR (btrim("statement_what") <> '' AND length("statement_what") <= 300))
		AND ("statement_why" IS NULL OR (btrim("statement_why") <> '' AND length("statement_why") <= 300)))
);--> statement-breakpoint
ALTER TABLE "scene_research_scenes" ADD CONSTRAINT "scene_research_scenes_org_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "scene_research_scenes" ADD CONSTRAINT "scene_research_scenes_project_id_fk" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE cascade;--> statement-breakpoint
-- The focal character is one of the scene's own production (0151's characters (id, project_id)). Removing the
-- character clears only this column (Postgres 15+ column list), never the production.
ALTER TABLE "scene_research_scenes" ADD CONSTRAINT "scene_research_scenes_focal_fk" FOREIGN KEY ("focal_character_id", "project_id")
	REFERENCES "characters"("id", "project_id") ON DELETE SET NULL ("focal_character_id");--> statement-breakpoint
ALTER TABLE "scene_research_scenes" ADD CONSTRAINT "scene_research_scenes_updated_by_fk" FOREIGN KEY ("updated_by") REFERENCES "users"("id") ON DELETE set null;--> statement-breakpoint
CREATE INDEX "scene_research_scenes_org_project_idx" ON "scene_research_scenes" ("org_id", "project_id");--> statement-breakpoint
ALTER TABLE "scene_research_scenes" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "scene_research_scenes" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "scene_research_scenes_org_isolation" ON "scene_research_scenes" FOR ALL USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint
-- 0133: an archived production is read-only in every table that names one.
CREATE TRIGGER "scene_research_scenes_archived_refuses" BEFORE INSERT OR UPDATE OR DELETE ON "scene_research_scenes"
  FOR EACH ROW EXECUTE FUNCTION app.archived_production_refuses();--> statement-breakpoint

CREATE TABLE "scene_research_story" (
	"project_id" uuid PRIMARY KEY NOT NULL,
	"org_id" uuid NOT NULL,
	"hinge_key" text,
	"ending_key" text,
	-- His "Move the ending to": the what-if ending the clues are compared under.
	"alt_ending_key" text,
	"shape" text,
	"act2_key" text,
	"act3_key" text,
	"crisis_key" text,
	"quest_key" text,
	"conquest_key" text,
	-- His Global / India colour layer: a reading preference, not a fact about the film.
	"culture" text DEFAULT 'global' NOT NULL,
	"updated_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "scene_research_story_keys_shape" CHECK (
		("hinge_key" IS NULL OR "hinge_key" ~ '^(p:[0-9a-f]{32}|m:[0-9a-f]{16}|a:[0-9]+)$')
		AND ("ending_key" IS NULL OR "ending_key" ~ '^(p:[0-9a-f]{32}|m:[0-9a-f]{16}|a:[0-9]+)$')
		AND ("alt_ending_key" IS NULL OR "alt_ending_key" ~ '^(p:[0-9a-f]{32}|m:[0-9a-f]{16}|a:[0-9]+)$')
		AND ("act2_key" IS NULL OR "act2_key" ~ '^(p:[0-9a-f]{32}|m:[0-9a-f]{16}|a:[0-9]+)$')
		AND ("act3_key" IS NULL OR "act3_key" ~ '^(p:[0-9a-f]{32}|m:[0-9a-f]{16}|a:[0-9]+)$')
		AND ("crisis_key" IS NULL OR "crisis_key" ~ '^(p:[0-9a-f]{32}|m:[0-9a-f]{16}|a:[0-9]+)$')
		AND ("quest_key" IS NULL OR "quest_key" ~ '^(p:[0-9a-f]{32}|m:[0-9a-f]{16}|a:[0-9]+)$')
		AND ("conquest_key" IS NULL OR "conquest_key" ~ '^(p:[0-9a-f]{32}|m:[0-9a-f]{16}|a:[0-9]+)$')),
	CONSTRAINT "scene_research_story_shape_valid" CHECK ("shape" IS NULL OR "shape" IN
		('transformation','descent','mystery','journey','conflict','timeshape','cause','legacy')),
	CONSTRAINT "scene_research_story_culture_valid" CHECK ("culture" IN ('global','india'))
);--> statement-breakpoint
ALTER TABLE "scene_research_story" ADD CONSTRAINT "scene_research_story_org_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "scene_research_story" ADD CONSTRAINT "scene_research_story_project_id_fk" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "scene_research_story" ADD CONSTRAINT "scene_research_story_updated_by_fk" FOREIGN KEY ("updated_by") REFERENCES "users"("id") ON DELETE set null;--> statement-breakpoint
CREATE INDEX "scene_research_story_org_idx" ON "scene_research_story" ("org_id");--> statement-breakpoint
ALTER TABLE "scene_research_story" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "scene_research_story" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "scene_research_story_org_isolation" ON "scene_research_story" FOR ALL USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint
CREATE TRIGGER "scene_research_story_archived_refuses" BEFORE INSERT OR UPDATE OR DELETE ON "scene_research_story"
  FOR EACH ROW EXECUTE FUNCTION app.archived_production_refuses();--> statement-breakpoint

CREATE TABLE "scene_research_system" (
	"project_id" uuid NOT NULL,
	"org_id" uuid NOT NULL,
	-- His seven, in his order: Concept, Explore, Character, Function, Structure, Style, Organise.
	"step" smallint NOT NULL,
	"answer" text,
	"note" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "scene_research_system_pkey" PRIMARY KEY ("project_id", "step"),
	CONSTRAINT "scene_research_system_step_range" CHECK ("step" BETWEEN 1 AND 7),
	CONSTRAINT "scene_research_system_answer_valid" CHECK ("answer" IS NULL OR "answer" IN ('yes','no')),
	CONSTRAINT "scene_research_system_note_usable" CHECK ("note" IS NULL OR (btrim("note") <> '' AND length("note") <= 2000))
);--> statement-breakpoint
ALTER TABLE "scene_research_system" ADD CONSTRAINT "scene_research_system_org_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "scene_research_system" ADD CONSTRAINT "scene_research_system_project_id_fk" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE cascade;--> statement-breakpoint
CREATE INDEX "scene_research_system_org_idx" ON "scene_research_system" ("org_id");--> statement-breakpoint
ALTER TABLE "scene_research_system" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "scene_research_system" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "scene_research_system_org_isolation" ON "scene_research_system" FOR ALL USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint
CREATE TRIGGER "scene_research_system_archived_refuses" BEFORE INSERT OR UPDATE OR DELETE ON "scene_research_system"
  FOR EACH ROW EXECUTE FUNCTION app.archived_production_refuses();--> statement-breakpoint

CREATE TABLE "scene_research_looks" (
	"org_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"change_key" text NOT NULL,
	"colour" text,
	-- NULL: no accent (or none chosen yet); his accent is optional.
	"accent" text,
	"silhouette" text,
	"texture" smallint,
	-- His "planted detail": a recurring signature (a scarf, a button). NULL: none.
	"motif" text,
	"fabric" text,
	"updated_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "scene_research_looks_pkey" PRIMARY KEY ("project_id", "change_key"),
	CONSTRAINT "scene_research_looks_key_shape" CHECK ("change_key" ~ '^c:[^:]+:(p:[0-9a-f]{32}|m:[0-9a-f]{16}|a:[0-9]+)$'),
	CONSTRAINT "scene_research_looks_colours_hex" CHECK (
		("colour" IS NULL OR "colour" ~ '^#[0-9a-f]{6}$') AND ("accent" IS NULL OR "accent" ~ '^#[0-9a-f]{6}$')),
	CONSTRAINT "scene_research_looks_silhouette_valid" CHECK ("silhouette" IS NULL OR "silhouette" IN ('structured','fitted','flowing','oversized')),
	CONSTRAINT "scene_research_looks_texture_range" CHECK ("texture" IS NULL OR "texture" BETWEEN 0 AND 10),
	CONSTRAINT "scene_research_looks_words_usable" CHECK (
		("motif" IS NULL OR (btrim("motif") <> '' AND length("motif") <= 120))
		AND ("fabric" IS NULL OR (btrim("fabric") <> '' AND length("fabric") <= 120)))
);--> statement-breakpoint
ALTER TABLE "scene_research_looks" ADD CONSTRAINT "scene_research_looks_org_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "scene_research_looks" ADD CONSTRAINT "scene_research_looks_project_id_fk" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "scene_research_looks" ADD CONSTRAINT "scene_research_looks_updated_by_fk" FOREIGN KEY ("updated_by") REFERENCES "users"("id") ON DELETE set null;--> statement-breakpoint
CREATE INDEX "scene_research_looks_org_project_idx" ON "scene_research_looks" ("org_id", "project_id");--> statement-breakpoint
ALTER TABLE "scene_research_looks" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "scene_research_looks" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "scene_research_looks_org_isolation" ON "scene_research_looks" FOR ALL USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint
CREATE TRIGGER "scene_research_looks_archived_refuses" BEFORE INSERT OR UPDATE OR DELETE ON "scene_research_looks"
  FOR EACH ROW EXECUTE FUNCTION app.archived_production_refuses();--> statement-breakpoint

CREATE TABLE "scene_research_characters" (
	"character_id" uuid PRIMARY KEY NOT NULL,
	"org_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	-- His six tones, lightest first. NULL: not set.
	"skin_tone" smallint,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "scene_research_characters_skin_tone_range" CHECK ("skin_tone" IS NULL OR "skin_tone" BETWEEN 1 AND 6)
);--> statement-breakpoint
ALTER TABLE "scene_research_characters" ADD CONSTRAINT "scene_research_characters_org_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
-- The character, of this row's own production; it goes with the character.
ALTER TABLE "scene_research_characters" ADD CONSTRAINT "scene_research_characters_character_fk" FOREIGN KEY ("character_id", "project_id")
	REFERENCES "characters"("id", "project_id") ON DELETE cascade;--> statement-breakpoint
CREATE INDEX "scene_research_characters_org_project_idx" ON "scene_research_characters" ("org_id", "project_id");--> statement-breakpoint
ALTER TABLE "scene_research_characters" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "scene_research_characters" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "scene_research_characters_org_isolation" ON "scene_research_characters" FOR ALL USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint
CREATE TRIGGER "scene_research_characters_archived_refuses" BEFORE INSERT OR UPDATE OR DELETE ON "scene_research_characters"
  FOR EACH ROW EXECUTE FUNCTION app.archived_production_refuses();
