-- 0163 — DESIGN MAPPING (the teacher's 4 December "Design Mapping": design
-- thinking, idea maps and psychology — a module of his Scene Research).
--
-- What a designer writes into his framework for a production. His framework's
-- own words (the five stages and their activities, the seven questions, the
-- genres and their segments, the psychology) are content in the app
-- (apps/web/lib/design-mapping-content.ts), never rows: these tables hold only
-- what a person typed or ticked.
--
--   design_answers   his seven questions before designing, answered per scene —
--                    BY DERIVED SCENE KEY (p:/m:/a:), never a scenes row id, so
--                    an answer survives a re-parse (CLAUDE.md).
--   design_process   which of his twenty design-thinking activities are done.
--                    A row is a tick; no row, no tick.
--   design_anatomy   a genre segment's name, costume note, share of the film and
--                    colour as this production has rewritten them. NULL keeps his.
--
-- Every CHECK reads NOT NULL columns, or decides NULL first (pinned in the
-- constraint tests' LOAD_BEARING list).

CREATE TABLE "design_answers" (
	"org_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"scene_key" text NOT NULL,
	"question" text NOT NULL,
	"answer" text NOT NULL,
	"updated_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "design_answers_pkey" PRIMARY KEY ("project_id", "scene_key", "question"),
	CONSTRAINT "design_answers_key_shape" CHECK ("scene_key" ~ '^(p:[0-9a-f]{32}|m:[0-9a-f]{16}|a:[0-9]+)$'),
	CONSTRAINT "design_answers_question_valid" CHECK ("question" IN ('purpose', 'audience', 'problem', 'message', 'context', 'constraints', 'success')),
	CONSTRAINT "design_answers_answer_usable" CHECK (length(btrim("answer")) BETWEEN 1 AND 2000)
);--> statement-breakpoint
ALTER TABLE "design_answers" ADD CONSTRAINT "design_answers_org_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "design_answers" ADD CONSTRAINT "design_answers_project_id_fk" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "design_answers" ADD CONSTRAINT "design_answers_updated_by_fk" FOREIGN KEY ("updated_by") REFERENCES "users"("id") ON DELETE set null;--> statement-breakpoint
CREATE INDEX "design_answers_org_project_idx" ON "design_answers" ("org_id", "project_id");--> statement-breakpoint
ALTER TABLE "design_answers" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "design_answers" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "design_answers_org_isolation" ON "design_answers" FOR ALL USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint
CREATE TRIGGER "design_answers_archived_refuses" BEFORE INSERT OR UPDATE OR DELETE ON "design_answers"
  FOR EACH ROW EXECUTE FUNCTION app.archived_production_refuses();--> statement-breakpoint

CREATE TABLE "design_process" (
	"org_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	-- His stage key and the activity's place in it: emp0…emp3, def0…, ide0…, pro0…, tes0…tes3.
	"activity" text NOT NULL,
	"done_by" uuid,
	"done_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "design_process_pkey" PRIMARY KEY ("project_id", "activity"),
	CONSTRAINT "design_process_activity_valid" CHECK ("activity" ~ '^(emp|def|ide|pro|tes)[0-3]$')
);--> statement-breakpoint
ALTER TABLE "design_process" ADD CONSTRAINT "design_process_org_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "design_process" ADD CONSTRAINT "design_process_project_id_fk" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "design_process" ADD CONSTRAINT "design_process_done_by_fk" FOREIGN KEY ("done_by") REFERENCES "users"("id") ON DELETE set null;--> statement-breakpoint
CREATE INDEX "design_process_org_project_idx" ON "design_process" ("org_id", "project_id");--> statement-breakpoint
ALTER TABLE "design_process" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "design_process" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "design_process_org_isolation" ON "design_process" FOR ALL USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint
CREATE TRIGGER "design_process_archived_refuses" BEFORE INSERT OR UPDATE OR DELETE ON "design_process"
  FOR EACH ROW EXECUTE FUNCTION app.archived_production_refuses();--> statement-breakpoint

CREATE TABLE "design_anatomy" (
	"org_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"genre" text NOT NULL,
	-- The segment's place in his genre, from 0.
	"segment" smallint NOT NULL,
	"name" text,
	"note" text,
	-- His "Share of film (relative)", 2 to 41, and the segment's colour.
	"weight" smallint,
	"colour" text,
	"updated_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "design_anatomy_pkey" PRIMARY KEY ("project_id", "genre", "segment"),
	CONSTRAINT "design_anatomy_genre_valid" CHECK ("genre" IN ('Action', 'Rom-com', 'Art house', 'Sci-fi', 'Horror', 'Period drama')),
	CONSTRAINT "design_anatomy_segment_range" CHECK ("segment" BETWEEN 0 AND 6),
	CONSTRAINT "design_anatomy_name_usable" CHECK ("name" IS NULL OR length(btrim("name")) BETWEEN 1 AND 80),
	CONSTRAINT "design_anatomy_note_usable" CHECK ("note" IS NULL OR length(btrim("note")) BETWEEN 1 AND 1000),
	CONSTRAINT "design_anatomy_weight_range" CHECK ("weight" IS NULL OR "weight" BETWEEN 2 AND 41),
	CONSTRAINT "design_anatomy_colour_hex" CHECK ("colour" IS NULL OR "colour" ~ '^#[0-9a-f]{6}$'),
	-- A row that keeps all of his says nothing: it is deleted, not stored.
	CONSTRAINT "design_anatomy_says_something" CHECK ("name" IS NOT NULL OR "note" IS NOT NULL OR "weight" IS NOT NULL OR "colour" IS NOT NULL)
);--> statement-breakpoint
ALTER TABLE "design_anatomy" ADD CONSTRAINT "design_anatomy_org_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "design_anatomy" ADD CONSTRAINT "design_anatomy_project_id_fk" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "design_anatomy" ADD CONSTRAINT "design_anatomy_updated_by_fk" FOREIGN KEY ("updated_by") REFERENCES "users"("id") ON DELETE set null;--> statement-breakpoint
CREATE INDEX "design_anatomy_org_project_idx" ON "design_anatomy" ("org_id", "project_id");--> statement-breakpoint
ALTER TABLE "design_anatomy" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "design_anatomy" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "design_anatomy_org_isolation" ON "design_anatomy" FOR ALL USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint
CREATE TRIGGER "design_anatomy_archived_refuses" BEFORE INSERT OR UPDATE OR DELETE ON "design_anatomy"
  FOR EACH ROW EXECUTE FUNCTION app.archived_production_refuses();
