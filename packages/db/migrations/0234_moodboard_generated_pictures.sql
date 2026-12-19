-- 0234: Pictures generated from a mood board's notes (sir, on the call before 19 December 2026).
--
-- Sir: "mood boards are still on graphics, graphics won't work for a mood board. The remarks we write on mood boards
-- must become a proper prompt automatically, with a workflow behind it that gives images."
--
--   1. moodboard_generations — which board a generated picture was drawn for, in which framing, and from which of the
--      board's notes. The picture itself is an ordinary `image_generations` receipt over an `org_files` picture (0127),
--      the record every other generated picture keeps — model, size, the exact prompt, tokens and cost — so it counts
--      against the plan's monthly pictures like every other. `moodboard_images` stays human-only (0073): a generated
--      picture is never written there, so nothing that lists a board's uploads can mistake one for an upload.
--      APPEND-ONLY, as moodboard_image_edits is (0087): what was drawn from what is a record, never edited.
--   2. A generated picture is a mood board picture, so it is REFERENCE-ONLY (0227): a trigger marks its bytes when the
--      row is written, under a new origin, and the portal refuses it from then on.
--   3. A switch, `feature.aiBoardImages`, that starts OFF. It sits under `feature.aiImages`: either one off stops it.
--      Nothing has drawn a real picture through this yet (no key on the machine it was built on), so it is turned on
--      by a person, after the one-picture smoke test (scripts/image-smoke.mts) has run where the key is. See
--      docs/image-generation.md.

-- ── 1. THE RECORD ───────────────────────────────────────────────────────────
CREATE TABLE "moodboard_generations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"moodboard_id" uuid NOT NULL,
	"generation_id" uuid NOT NULL,
	-- Which way the picture is framed: the whole costume, a close view of its details, its cloths, or on a dress form.
	"framing" text NOT NULL,
	-- The notes the prompt was built from, by identity: [{"pictureId", "source": "note"|"change"|"pin", "sourceId"}].
	-- Their words are in the receipt's prompt, exactly as sent.
	"notes_used" jsonb NOT NULL,
	-- Notes that did not fit in the prompt, and notes left out as exact repeats: counted, never silently dropped.
	"notes_omitted" integer NOT NULL,
	"notes_repeated" integer NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	-- A receipt belongs to one board's picture.
	CONSTRAINT "moodboard_generations_one_board" UNIQUE ("generation_id"),
	-- Every column below is NOT NULL, so each CHECK is total.
	CONSTRAINT "moodboard_generations_framing_valid" CHECK ("framing" IN ('whole', 'detail', 'cloth', 'form')),
	-- A list with at least one note: a picture is never drawn from no words. CASE first, because
	-- jsonb_array_length raises on anything that is not an array.
	CONSTRAINT "moodboard_generations_notes_used_listed" CHECK (
		CASE WHEN jsonb_typeof("notes_used") = 'array' THEN jsonb_array_length("notes_used") > 0 ELSE false END),
	CONSTRAINT "moodboard_generations_counts_valid" CHECK ("notes_omitted" >= 0 AND "notes_repeated" >= 0)
);--> statement-breakpoint
ALTER TABLE "moodboard_generations" ADD CONSTRAINT "moodboard_generations_org_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "moodboard_generations" ADD CONSTRAINT "moodboard_generations_project_id_fk" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE cascade;--> statement-breakpoint
-- A board deleted takes this record with it; the receipt (and the plan's count) stays, as a brief's does.
ALTER TABLE "moodboard_generations" ADD CONSTRAINT "moodboard_generations_moodboard_id_fk" FOREIGN KEY ("moodboard_id") REFERENCES "moodboards"("id") ON DELETE cascade;--> statement-breakpoint
-- NO ACTION rather than RESTRICT: a receipt is never deleted while this points at it, but a studio's closure deletes
-- both in one cascading statement from `orgs`, and RESTRICT is checked mid-cascade, before this row's own cascade.
ALTER TABLE "moodboard_generations" ADD CONSTRAINT "moodboard_generations_generation_id_fk" FOREIGN KEY ("generation_id") REFERENCES "image_generations"("id") ON DELETE no action;--> statement-breakpoint
ALTER TABLE "moodboard_generations" ADD CONSTRAINT "moodboard_generations_created_by_fk" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
-- The board's pictures, newest first, by identity.
CREATE INDEX "moodboard_generations_board" ON "moodboard_generations" ("moodboard_id", "created_at", "id");--> statement-breakpoint
CREATE INDEX "moodboard_generations_org_idx" ON "moodboard_generations" ("org_id");--> statement-breakpoint
ALTER TABLE "moodboard_generations" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "moodboard_generations" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "moodboard_generations_org_isolation" ON "moodboard_generations" FOR ALL USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint
-- Append-only for the application, as 0087's edits are. Foreign-key cascades still run, as the table's owner.
REVOKE UPDATE, DELETE ON "moodboard_generations" FROM costume_app;--> statement-breakpoint
-- 0133: an archived production is read-only in every table that names one, this one included.
CREATE TRIGGER "moodboard_generations_archived_refuses" BEFORE INSERT OR UPDATE OR DELETE ON "moodboard_generations"
  FOR EACH ROW EXECUTE FUNCTION app.archived_production_refuses();--> statement-breakpoint

-- ── 2. REFERENCE-ONLY ───────────────────────────────────────────────────────
-- The same list as 0227's, and one more origin.
ALTER TABLE "reference_only_pictures" DROP CONSTRAINT "reference_only_pictures_origin_valid";--> statement-breakpoint
ALTER TABLE "reference_only_pictures" ADD CONSTRAINT "reference_only_pictures_origin_valid" CHECK ("origin" IN (
	'moodboard', 'moodboard_edited', 'moodboard_ai_edit', 'workspace_reference', 'workspace_ai',
	'reference_board', 'reference_board_ai', 'personal_board', 'design_concept', 'moodboard_generated'));--> statement-breakpoint

-- Its own trigger function, so 0227's shared app.reference_only_mark() is not redefined here. AFTER the row is
-- written, through the receipt to the stored file's sha256.
CREATE OR REPLACE FUNCTION app.moodboard_generation_reference_only() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  PERFORM app.mark_reference_only((SELECT f.sha256 FROM public.image_generations g JOIN public.org_files f ON f.id = g.file_id
    WHERE g.id = NEW.generation_id), 'moodboard_generated');
  RETURN NULL;
END;
$$;--> statement-breakpoint
CREATE TRIGGER "moodboard_generations_reference_only_mark" AFTER INSERT ON "moodboard_generations"
  FOR EACH ROW EXECUTE FUNCTION app.moodboard_generation_reference_only();--> statement-breakpoint
-- As 0227 does for its own functions: nobody calls this but the trigger.
REVOKE ALL ON FUNCTION app.moodboard_generation_reference_only() FROM PUBLIC;--> statement-breakpoint

-- ── 3. THE SWITCH, OFF ──────────────────────────────────────────────────────
-- 0133's shape: a boolean under `feature.`. ON CONFLICT DO NOTHING: a value somebody has already set is theirs.
INSERT INTO "platform_settings" ("key", "value") VALUES ('feature.aiBoardImages', 'false') ON CONFLICT ("key") DO NOTHING;
