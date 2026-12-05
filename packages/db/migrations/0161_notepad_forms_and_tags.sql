-- 0161 — THE NOTEPAD AS THE TEACHER DREW IT ON 4 DECEMBER 2026 (top bar ▸
-- Notepad: "Dictate or write, tag anything from your studio, and get bullets
-- or a document back").
--
-- Two additions to 0153's notes:
--
--   notepad_notes.format   the form the note is shown in: bullet points, a
--                          checklist or a document. Worked out from the words
--                          the person typed, by rules, on every read: never
--                          written by a model, so nothing about a note's
--                          words is stored twice. His file also offers a
--                          table and a summary; both need a model to write
--                          them, so neither is a choice here.
--   notepad_note_tags      what a note is tagged with from the studio: a
--                          production, a character or a mood board, each by
--                          its id (none of the three is rebuilt by a
--                          re-parse, so the ids keep). Exactly one target per
--                          row; the target removed takes the tag with it.
--                          A tag that names a production carries 0133's
--                          trigger like every table with a project_id: a note
--                          tagged with an archived production is read-only,
--                          as a note filed under one already is (0153).
--
-- Every CHECK decides a NULL first (docs: "A CHECK IS SATISFIED BY TRUE AND BY
-- UNKNOWN"); num_nonnulls() is never NULL.

ALTER TABLE "notepad_notes" ADD COLUMN "format" text DEFAULT 'bullets' NOT NULL;--> statement-breakpoint
ALTER TABLE "notepad_notes" ADD CONSTRAINT "notepad_notes_format_valid" CHECK ("format" IS NOT NULL AND "format" IN ('bullets', 'checklist', 'document'));--> statement-breakpoint

CREATE TABLE "notepad_note_tags" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"note_id" uuid NOT NULL,
	"project_id" uuid,
	"character_id" uuid,
	"moodboard_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "notepad_note_tags_one_target" CHECK (num_nonnulls("project_id", "character_id", "moodboard_id") = 1)
);--> statement-breakpoint
ALTER TABLE "notepad_note_tags" ADD CONSTRAINT "notepad_note_tags_org_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "notepad_note_tags" ADD CONSTRAINT "notepad_note_tags_note_id_fk" FOREIGN KEY ("note_id") REFERENCES "notepad_notes"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "notepad_note_tags" ADD CONSTRAINT "notepad_note_tags_project_id_fk" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "notepad_note_tags" ADD CONSTRAINT "notepad_note_tags_character_id_fk" FOREIGN KEY ("character_id") REFERENCES "characters"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "notepad_note_tags" ADD CONSTRAINT "notepad_note_tags_moodboard_id_fk" FOREIGN KEY ("moodboard_id") REFERENCES "moodboards"("id") ON DELETE cascade;--> statement-breakpoint
-- One tag per target per note.
CREATE UNIQUE INDEX "notepad_note_tags_project_once" ON "notepad_note_tags" ("note_id", "project_id") WHERE "project_id" IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "notepad_note_tags_character_once" ON "notepad_note_tags" ("note_id", "character_id") WHERE "character_id" IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "notepad_note_tags_moodboard_once" ON "notepad_note_tags" ("note_id", "moodboard_id") WHERE "moodboard_id" IS NOT NULL;--> statement-breakpoint
ALTER TABLE "notepad_note_tags" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "notepad_note_tags" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "notepad_note_tags_org_isolation" ON "notepad_note_tags" FOR ALL USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint
CREATE TRIGGER "notepad_note_tags_archived_refuses" BEFORE INSERT OR UPDATE OR DELETE ON "notepad_note_tags"
  FOR EACH ROW EXECUTE FUNCTION app.archived_production_refuses();
