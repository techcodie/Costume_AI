-- 0139 · An assignment's working draft, its scenes, and the costume plan
-- (the students section as preview36 draws it, 23–24 November 2026).
--
-- preview36's assignment is a split screen: the student's DRAFT on the left,
-- typed as screenplay lines; "Parse the scenes" on the right splits it into
-- scenes and their speaking characters; a scene opens to plan, by hand, each
-- character's costume — how many changes, the key garments, the idea — and the
-- scene's overall plan. One draft per student per assignment, saved for the
-- class like everything else.
--
-- ── assignment_drafts ──
--
-- `lines` is the draft as typed: an ordered array of {type, text}, the type
-- one of the six screenplay line styles. `scenes` is the LAST PARSE of those
-- lines by the deterministic screenplay parser (packages/screenplay-parser),
-- never a model, stamped with the parser version that made it: NULL until the
-- student parses, and the three parse columns are whole or absent together.
--
-- ── assignment_scene_plans, assignment_character_plans ──
--
-- Keyed by the scene's SLUG IDENTITY, `s:<slugFingerprint>:<slugOccurrence>`
-- (the parser's Scene): which heading, and which time that heading occurs. A
-- re-parse after the student rewrites a scene's action or dialogue keeps the
-- key, so the plan stays with its scene. A plan is never keyed by position or
-- by a regenerated row (CLAUDE.md: "never store a reference to a row that can
-- be regenerated"); a renamed heading is a new scene, and the old plan is kept,
-- unshown, rather than moved onto a stranger.
--
-- A character row is a speaking cue the parser found, or one the student added
-- ("+ Add a character"): `added` says which, because the parser decides who
-- speaks and nothing here may pass the student's addition off as the parse's.
CREATE TABLE "assignment_drafts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"assignment_id" uuid NOT NULL,
	"student_id" uuid NOT NULL,
	"lines" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"scenes" jsonb,
	"parsed_at" timestamp with time zone,
	"parser_version" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "assignment_drafts_lines_array" CHECK ("lines" IS NOT NULL AND jsonb_typeof("lines") = 'array'),
	CONSTRAINT "assignment_drafts_lines_bounded" CHECK ("lines" IS NOT NULL AND octet_length("lines"::text) <= 400000),
	CONSTRAINT "assignment_drafts_parse_is_whole" CHECK (
	  ("scenes" IS NULL AND "parsed_at" IS NULL AND "parser_version" IS NULL)
	  OR ("scenes" IS NOT NULL AND "parsed_at" IS NOT NULL AND "parser_version" IS NOT NULL
	      AND jsonb_typeof("scenes") = 'array' AND btrim("parser_version") <> '')
	)
);--> statement-breakpoint
ALTER TABLE "assignment_drafts" ADD CONSTRAINT "assignment_drafts_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "assignment_drafts" ADD CONSTRAINT "assignment_drafts_assignment_fk" FOREIGN KEY ("assignment_id") REFERENCES "assignments"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "assignment_drafts" ADD CONSTRAINT "assignment_drafts_student_fk" FOREIGN KEY ("student_id") REFERENCES "users"("id") ON DELETE cascade;--> statement-breakpoint
CREATE UNIQUE INDEX "assignment_drafts_one_each" ON "assignment_drafts" ("assignment_id", "student_id");--> statement-breakpoint
ALTER TABLE "assignment_drafts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "assignment_drafts" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "assignment_drafts_org_isolation" ON "assignment_drafts" FOR ALL USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint
CREATE TABLE "assignment_scene_plans" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"assignment_id" uuid NOT NULL,
	"student_id" uuid NOT NULL,
	"scene_key" text NOT NULL,
	"plan" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "assignment_scene_plans_key_is_slug_identity" CHECK ("scene_key" IS NOT NULL AND "scene_key" ~ '^s:[0-9a-f]{32}:[0-9]{1,4}$'),
	CONSTRAINT "assignment_scene_plans_plan_usable" CHECK ("plan" IS NULL OR (btrim("plan") <> '' AND length("plan") <= 4000))
);--> statement-breakpoint
ALTER TABLE "assignment_scene_plans" ADD CONSTRAINT "assignment_scene_plans_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "assignment_scene_plans" ADD CONSTRAINT "assignment_scene_plans_assignment_fk" FOREIGN KEY ("assignment_id") REFERENCES "assignments"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "assignment_scene_plans" ADD CONSTRAINT "assignment_scene_plans_student_fk" FOREIGN KEY ("student_id") REFERENCES "users"("id") ON DELETE cascade;--> statement-breakpoint
CREATE UNIQUE INDEX "assignment_scene_plans_one_each" ON "assignment_scene_plans" ("assignment_id", "student_id", "scene_key");--> statement-breakpoint
ALTER TABLE "assignment_scene_plans" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "assignment_scene_plans" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "assignment_scene_plans_org_isolation" ON "assignment_scene_plans" FOR ALL USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint
CREATE TABLE "assignment_character_plans" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"assignment_id" uuid NOT NULL,
	"student_id" uuid NOT NULL,
	"scene_key" text NOT NULL,
	"character" text NOT NULL,
	"added" boolean DEFAULT false NOT NULL,
	"changes" integer DEFAULT 1 NOT NULL,
	"garments" text,
	"idea" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "assignment_character_plans_key_is_slug_identity" CHECK ("scene_key" IS NOT NULL AND "scene_key" ~ '^s:[0-9a-f]{32}:[0-9]{1,4}$'),
	CONSTRAINT "assignment_character_plans_character_usable" CHECK ("character" IS NOT NULL AND btrim("character") <> '' AND length("character") <= 80),
	CONSTRAINT "assignment_character_plans_changes_range" CHECK ("changes" IS NOT NULL AND "changes" BETWEEN 0 AND 99),
	CONSTRAINT "assignment_character_plans_garments_usable" CHECK ("garments" IS NULL OR (btrim("garments") <> '' AND length("garments") <= 500)),
	CONSTRAINT "assignment_character_plans_idea_usable" CHECK ("idea" IS NULL OR (btrim("idea") <> '' AND length("idea") <= 2000))
);--> statement-breakpoint
ALTER TABLE "assignment_character_plans" ADD CONSTRAINT "assignment_character_plans_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "assignment_character_plans" ADD CONSTRAINT "assignment_character_plans_assignment_fk" FOREIGN KEY ("assignment_id") REFERENCES "assignments"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "assignment_character_plans" ADD CONSTRAINT "assignment_character_plans_student_fk" FOREIGN KEY ("student_id") REFERENCES "users"("id") ON DELETE cascade;--> statement-breakpoint
CREATE UNIQUE INDEX "assignment_character_plans_one_each" ON "assignment_character_plans" ("assignment_id", "student_id", "scene_key", "character");--> statement-breakpoint
ALTER TABLE "assignment_character_plans" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "assignment_character_plans" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "assignment_character_plans_org_isolation" ON "assignment_character_plans" FOR ALL USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());
