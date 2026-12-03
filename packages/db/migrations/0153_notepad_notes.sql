-- 0153 — THE TEACHER'S NOTEPAD (his 30 November top bar).
--
-- For Ritik's review: a packages/ change.
--
-- His Notepad button says "coming soon (to be defined)". What is kept here is
-- a person's own notes: a title or a body (or both), kept exactly as typed,
-- optionally filed under one of the studio's productions, pinned or not, and
-- private to their author unless the author shares it with the team.
--
-- Not the tailor desk's notes (tailor/notes, a workshop's own pad, read by
-- its own desk): a different owner and a different audience, so a different
-- table.
--
-- The author is the only one who may change or remove a note; who may READ it
-- (the author, or every member when it is shared) is applied by the API on
-- every read. RLS keeps it inside the organisation, as for every table.
--
-- A note filed under a production is read-only while that production is
-- archived (0133's trigger, which every table with a project_id carries).

CREATE TABLE "notepad_notes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"project_id" uuid,
	"title" text,
	"body" text DEFAULT '' NOT NULL,
	"pinned" boolean DEFAULT false NOT NULL,
	"shared" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "notepad_notes_title_usable" CHECK ("title" IS NULL OR (btrim("title") <> '' AND length("title") <= 200)),
	CONSTRAINT "notepad_notes_body_bounded" CHECK (length("body") <= 20000),
	-- A note says something: a title, or a body that is more than spaces.
	CONSTRAINT "notepad_notes_not_empty" CHECK ("title" IS NOT NULL OR btrim("body") <> '')
);--> statement-breakpoint
ALTER TABLE "notepad_notes" ADD CONSTRAINT "notepad_notes_org_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "notepad_notes" ADD CONSTRAINT "notepad_notes_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE cascade;--> statement-breakpoint
-- A production removed leaves its notes with their author, filed under nothing.
ALTER TABLE "notepad_notes" ADD CONSTRAINT "notepad_notes_project_id_fk" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE set null;--> statement-breakpoint
CREATE INDEX "notepad_notes_author_idx" ON "notepad_notes" ("org_id", "user_id", "updated_at" DESC);--> statement-breakpoint
CREATE INDEX "notepad_notes_shared_idx" ON "notepad_notes" ("org_id", "updated_at" DESC) WHERE "shared";--> statement-breakpoint
ALTER TABLE "notepad_notes" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "notepad_notes" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "notepad_notes_org_isolation" ON "notepad_notes" FOR ALL USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint
CREATE TRIGGER "notepad_notes_archived_refuses" BEFORE INSERT OR UPDATE OR DELETE ON "notepad_notes"
  FOR EACH ROW EXECUTE FUNCTION app.archived_production_refuses();
