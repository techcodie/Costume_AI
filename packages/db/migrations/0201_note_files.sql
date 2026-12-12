-- 0201: a note keeps the files attached to it.
--
-- Sir's Notepad has "Attach a file" beside "Tag from studio"; the app's Notepad said "attaching a file is
-- not here yet: nothing would keep the file". A note now names files the studio uploaded (org_files, the
-- same uploads every other page uses: pictures, PDFs and Word documents), each once. Removing the note
-- removes the links, never the file; removing the file removes its link, since there is nothing left to open.

CREATE TABLE "notepad_note_files" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"note_id" uuid NOT NULL,
	"file_id" uuid NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
ALTER TABLE "notepad_note_files" ADD CONSTRAINT "notepad_note_files_org_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "notepad_note_files" ADD CONSTRAINT "notepad_note_files_note_id_fk" FOREIGN KEY ("note_id") REFERENCES "notepad_notes"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "notepad_note_files" ADD CONSTRAINT "notepad_note_files_file_id_fk" FOREIGN KEY ("file_id") REFERENCES "org_files"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "notepad_note_files" ADD CONSTRAINT "notepad_note_files_created_by_fk" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
CREATE UNIQUE INDEX "notepad_note_files_once" ON "notepad_note_files" ("note_id", "file_id");--> statement-breakpoint
CREATE INDEX "notepad_note_files_org_idx" ON "notepad_note_files" ("org_id");--> statement-breakpoint
ALTER TABLE "notepad_note_files" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "notepad_note_files" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "notepad_note_files_org_isolation" ON "notepad_note_files" FOR ALL USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());
