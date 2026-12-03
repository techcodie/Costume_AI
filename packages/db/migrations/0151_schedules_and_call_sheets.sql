-- 0151 — SCHEDULES AND CALL SHEETS (the teacher's My Space menu, 30 November
-- 2026: "Schedules · Fittings and shoots", "Call sheets · Daily sheets").
--
-- For Ritik's review: a packages/ change.
--
--   schedule_events          a production's calendar: a FITTING (one
--                            character, with the costumes being fitted), a
--                            SHOOT DAY (the scenes shot that day), or another
--                            meeting. Date, times, place, notes, status.
--   schedule_event_costumes  the costumes a fitting is for — each of the
--                            fitting's own character, enforced by key.
--   schedule_event_scenes    the scenes a shoot day shoots, BY DERIVED KEY.
--   call_sheets              one per shoot day: what the team adds to it (notes).
--                            Everything else on a call sheet — the scenes, the
--                            cast in them, each actor, each costume — is DERIVED
--                            when it is read, never typed twice.
--   call_sheet_calls         a character's own call time and note on a sheet.
--   call_sheet_sends         who a sheet was sent to and when — and who it was
--                            NOT sent to, and why (no actor, no email): a
--                            recipient that could not be reached is a row, not
--                            an absence (CLAUDE.md, "count it, show it").
--
-- A SCENE IS STORED AS ITS DERIVED KEY, never a scenes row id: scene rows are
-- deleted and re-inserted on every re-parse, `p:` / `m:` / `a:` survive it
-- (CLAUDE.md, "never store a reference to a row that can be regenerated"). The
-- label it was picked by is kept beside it, so a key a later draft no longer
-- has is still shown for what it was ("a scene no longer in the current
-- draft") rather than vanishing. Characters and costumes ARE identities here:
-- a re-parse upserts characters, and costumes are the team's own rows.
--
-- A row that belongs to an event belongs to THAT event's kind, production and
-- character, by composite foreign key: a scene cannot hang off a fitting, a
-- costume cannot be another character's, a sheet cannot be for a fitting. The
-- two UNIQUEs added to `characters` and `costumes` are over their primary key
-- plus one more column, so they are true of every existing row; they exist
-- only so those keys can be referenced.
--
-- Every CHECK decides NULL first, or reads only NOT NULL columns (pinned in
-- the constraint tests' LOAD_BEARING list).

ALTER TABLE "characters" ADD CONSTRAINT "characters_id_project_unique" UNIQUE ("id", "project_id");--> statement-breakpoint
ALTER TABLE "costumes" ADD CONSTRAINT "costumes_id_character_unique" UNIQUE ("id", "character_id");--> statement-breakpoint

CREATE TABLE "schedule_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	-- fitting | shoot | other
	"kind" text NOT NULL,
	-- Required for "other" (what the meeting is); optional otherwise.
	"title" text,
	"on_date" date NOT NULL,
	-- A shoot day's general call; a fitting's start. NULL: the time is not set yet.
	"starts_at" time,
	"ends_at" time,
	"place" text,
	-- A fitting's character; NULL for every other kind.
	"character_id" uuid,
	"notes" text,
	"status" text DEFAULT 'planned' NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "schedule_events_kind_valid" CHECK ("kind" IN ('fitting','shoot','other')),
	CONSTRAINT "schedule_events_status_valid" CHECK ("status" IN ('planned','done','cancelled')),
	-- A fitting is one character's; nothing else names one. IS NOT NULL is total.
	CONSTRAINT "schedule_events_fitting_names_character" CHECK (("kind" = 'fitting') = ("character_id" IS NOT NULL)),
	CONSTRAINT "schedule_events_title_usable" CHECK ("title" IS NULL OR (btrim("title") <> '' AND length("title") <= 120)),
	-- "Other" says what it is.
	CONSTRAINT "schedule_events_other_titled" CHECK ("kind" <> 'other' OR "title" IS NOT NULL),
	CONSTRAINT "schedule_events_place_usable" CHECK ("place" IS NULL OR (btrim("place") <> '' AND length("place") <= 200)),
	CONSTRAINT "schedule_events_notes_usable" CHECK ("notes" IS NULL OR (btrim("notes") <> '' AND length("notes") <= 2000)),
	-- An end needs a start, and comes after it.
	CONSTRAINT "schedule_events_times_ordered" CHECK ("ends_at" IS NULL OR ("starts_at" IS NOT NULL AND "ends_at" > "starts_at")),
	CONSTRAINT "schedule_events_date_sane" CHECK ("on_date" BETWEEN DATE '2000-01-01' AND DATE '2100-12-31'),
	-- Targets for the composite keys below.
	CONSTRAINT "schedule_events_id_kind_project_unique" UNIQUE ("id", "kind", "project_id"),
	CONSTRAINT "schedule_events_id_kind_character_unique" UNIQUE ("id", "kind", "character_id")
);--> statement-breakpoint
ALTER TABLE "schedule_events" ADD CONSTRAINT "schedule_events_org_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "schedule_events" ADD CONSTRAINT "schedule_events_project_id_fk" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE cascade;--> statement-breakpoint
-- A fitting's character is of the fitting's own production (MATCH SIMPLE: no character, nothing to check).
ALTER TABLE "schedule_events" ADD CONSTRAINT "schedule_events_character_fk" FOREIGN KEY ("character_id", "project_id") REFERENCES "characters"("id", "project_id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "schedule_events" ADD CONSTRAINT "schedule_events_created_by_fk" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE set null;--> statement-breakpoint
CREATE INDEX "schedule_events_project_date_idx" ON "schedule_events" ("org_id", "project_id", "on_date");--> statement-breakpoint
CREATE INDEX "schedule_events_character_idx" ON "schedule_events" ("character_id") WHERE "character_id" IS NOT NULL;--> statement-breakpoint
ALTER TABLE "schedule_events" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "schedule_events" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "schedule_events_org_isolation" ON "schedule_events" FOR ALL USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint
-- 0133: an archived production is read-only in every table that names one.
CREATE TRIGGER "schedule_events_archived_refuses" BEFORE INSERT OR UPDATE OR DELETE ON "schedule_events"
  FOR EACH ROW EXECUTE FUNCTION app.archived_production_refuses();--> statement-breakpoint

CREATE TABLE "schedule_event_costumes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"event_id" uuid NOT NULL,
	"event_kind" text DEFAULT 'fitting' NOT NULL,
	"character_id" uuid NOT NULL,
	"costume_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "schedule_event_costumes_on_a_fitting" CHECK ("event_kind" = 'fitting')
);--> statement-breakpoint
ALTER TABLE "schedule_event_costumes" ADD CONSTRAINT "schedule_event_costumes_org_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
-- The fitting it is on, that fitting's production, and that fitting's character.
ALTER TABLE "schedule_event_costumes" ADD CONSTRAINT "schedule_event_costumes_event_fk" FOREIGN KEY ("event_id", "event_kind", "project_id") REFERENCES "schedule_events"("id", "kind", "project_id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "schedule_event_costumes" ADD CONSTRAINT "schedule_event_costumes_character_fk" FOREIGN KEY ("event_id", "event_kind", "character_id") REFERENCES "schedule_events"("id", "kind", "character_id") ON DELETE cascade;--> statement-breakpoint
-- And a costume OF that character: a removed costume leaves the fitting, which is then true.
ALTER TABLE "schedule_event_costumes" ADD CONSTRAINT "schedule_event_costumes_costume_fk" FOREIGN KEY ("costume_id", "character_id") REFERENCES "costumes"("id", "character_id") ON DELETE cascade;--> statement-breakpoint
CREATE UNIQUE INDEX "schedule_event_costumes_once" ON "schedule_event_costumes" ("event_id", "costume_id");--> statement-breakpoint
ALTER TABLE "schedule_event_costumes" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "schedule_event_costumes" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "schedule_event_costumes_org_isolation" ON "schedule_event_costumes" FOR ALL USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint
CREATE TRIGGER "schedule_event_costumes_archived_refuses" BEFORE INSERT OR UPDATE OR DELETE ON "schedule_event_costumes"
  FOR EACH ROW EXECUTE FUNCTION app.archived_production_refuses();--> statement-breakpoint

CREATE TABLE "schedule_event_scenes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"event_id" uuid NOT NULL,
	"event_kind" text DEFAULT 'shoot' NOT NULL,
	-- DERIVED (p:/m:/a:), never a scenes row id.
	"scene_key" text NOT NULL,
	-- The scene as it read when it was picked: what is shown if a later draft no longer has the key.
	"scene_label" text NOT NULL,
	-- The day's shooting order, as the team set it.
	"sort" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "schedule_event_scenes_on_a_shoot_day" CHECK ("event_kind" = 'shoot'),
	CONSTRAINT "schedule_event_scenes_key_shape" CHECK ("scene_key" ~ '^(p:[0-9a-f]{32}|m:[0-9a-f]{16}|a:[0-9]+)$'),
	CONSTRAINT "schedule_event_scenes_label_usable" CHECK (btrim("scene_label") <> '' AND length("scene_label") <= 200),
	CONSTRAINT "schedule_event_scenes_sort_valid" CHECK ("sort" BETWEEN 0 AND 999)
);--> statement-breakpoint
ALTER TABLE "schedule_event_scenes" ADD CONSTRAINT "schedule_event_scenes_org_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "schedule_event_scenes" ADD CONSTRAINT "schedule_event_scenes_event_fk" FOREIGN KEY ("event_id", "event_kind", "project_id") REFERENCES "schedule_events"("id", "kind", "project_id") ON DELETE cascade;--> statement-breakpoint
CREATE UNIQUE INDEX "schedule_event_scenes_once" ON "schedule_event_scenes" ("event_id", "scene_key");--> statement-breakpoint
ALTER TABLE "schedule_event_scenes" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "schedule_event_scenes" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "schedule_event_scenes_org_isolation" ON "schedule_event_scenes" FOR ALL USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint
CREATE TRIGGER "schedule_event_scenes_archived_refuses" BEFORE INSERT OR UPDATE OR DELETE ON "schedule_event_scenes"
  FOR EACH ROW EXECUTE FUNCTION app.archived_production_refuses();--> statement-breakpoint

CREATE TABLE "call_sheets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"event_id" uuid NOT NULL,
	"event_kind" text DEFAULT 'shoot' NOT NULL,
	"notes" text,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "call_sheets_for_a_shoot_day" CHECK ("event_kind" = 'shoot'),
	CONSTRAINT "call_sheets_notes_usable" CHECK ("notes" IS NULL OR (btrim("notes") <> '' AND length("notes") <= 4000)),
	CONSTRAINT "call_sheets_id_project_unique" UNIQUE ("id", "project_id")
);--> statement-breakpoint
ALTER TABLE "call_sheets" ADD CONSTRAINT "call_sheets_org_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "call_sheets" ADD CONSTRAINT "call_sheets_event_fk" FOREIGN KEY ("event_id", "event_kind", "project_id") REFERENCES "schedule_events"("id", "kind", "project_id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "call_sheets" ADD CONSTRAINT "call_sheets_created_by_fk" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE set null;--> statement-breakpoint
-- One sheet per shoot day.
CREATE UNIQUE INDEX "call_sheets_one_per_day" ON "call_sheets" ("event_id");--> statement-breakpoint
ALTER TABLE "call_sheets" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "call_sheets" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "call_sheets_org_isolation" ON "call_sheets" FOR ALL USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint
CREATE TRIGGER "call_sheets_archived_refuses" BEFORE INSERT OR UPDATE OR DELETE ON "call_sheets"
  FOR EACH ROW EXECUTE FUNCTION app.archived_production_refuses();--> statement-breakpoint

CREATE TABLE "call_sheet_calls" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"sheet_id" uuid NOT NULL,
	"character_id" uuid NOT NULL,
	-- This character's own call; NULL: the sheet's general call stands.
	"call_time" time,
	"notes" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	-- A row that says nothing is no row: clearing both removes it. IS NOT NULL is total.
	CONSTRAINT "call_sheet_calls_says_something" CHECK ("call_time" IS NOT NULL OR "notes" IS NOT NULL),
	CONSTRAINT "call_sheet_calls_notes_usable" CHECK ("notes" IS NULL OR (btrim("notes") <> '' AND length("notes") <= 500))
);--> statement-breakpoint
ALTER TABLE "call_sheet_calls" ADD CONSTRAINT "call_sheet_calls_org_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "call_sheet_calls" ADD CONSTRAINT "call_sheet_calls_sheet_fk" FOREIGN KEY ("sheet_id", "project_id") REFERENCES "call_sheets"("id", "project_id") ON DELETE cascade;--> statement-breakpoint
-- A character of the sheet's own production.
ALTER TABLE "call_sheet_calls" ADD CONSTRAINT "call_sheet_calls_character_fk" FOREIGN KEY ("character_id", "project_id") REFERENCES "characters"("id", "project_id") ON DELETE cascade;--> statement-breakpoint
CREATE UNIQUE INDEX "call_sheet_calls_once" ON "call_sheet_calls" ("sheet_id", "character_id");--> statement-breakpoint
ALTER TABLE "call_sheet_calls" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "call_sheet_calls" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "call_sheet_calls_org_isolation" ON "call_sheet_calls" FOR ALL USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint
CREATE TRIGGER "call_sheet_calls_archived_refuses" BEFORE INSERT OR UPDATE OR DELETE ON "call_sheet_calls"
  FOR EACH ROW EXECUTE FUNCTION app.archived_production_refuses();--> statement-breakpoint

CREATE TABLE "call_sheet_sends" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"sheet_id" uuid NOT NULL,
	-- One press of "Send to cast": every row of it shares this.
	"batch_id" uuid NOT NULL,
	"character_id" uuid,
	-- Who it was for, as named when it was sent (a later rename does not rewrite history).
	"character_name" text NOT NULL,
	"performer_id" uuid,
	-- NULL exactly when the character had no actor linked.
	"performer_name" text,
	"to_email" text,
	-- queued | no_actor | no_email. The mail's own progress is mail_outbox's (by mail_id).
	"outcome" text NOT NULL,
	"mail_id" uuid,
	"sent_by" uuid,
	"sent_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "call_sheet_sends_outcome_valid" CHECK ("outcome" IN ('queued','no_actor','no_email')),
	-- A queued send has an address and a mail; an unsent one has neither. IS NOT NULL is total.
	CONSTRAINT "call_sheet_sends_queued_has_mail" CHECK (("outcome" = 'queued') = ("to_email" IS NOT NULL AND "mail_id" IS NOT NULL)),
	-- "No actor" exactly when no actor is named.
	CONSTRAINT "call_sheet_sends_no_actor_iff" CHECK (("outcome" = 'no_actor') = ("performer_name" IS NULL)),
	CONSTRAINT "call_sheet_sends_names_usable" CHECK (btrim("character_name") <> '' AND length("character_name") <= 200
		AND ("performer_name" IS NULL OR (btrim("performer_name") <> '' AND length("performer_name") <= 200))),
	CONSTRAINT "call_sheet_sends_email_shape" CHECK ("to_email" IS NULL OR ("to_email" ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' AND length("to_email") <= 254))
);--> statement-breakpoint
ALTER TABLE "call_sheet_sends" ADD CONSTRAINT "call_sheet_sends_org_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "call_sheet_sends" ADD CONSTRAINT "call_sheet_sends_sheet_fk" FOREIGN KEY ("sheet_id", "project_id") REFERENCES "call_sheets"("id", "project_id") ON DELETE cascade;--> statement-breakpoint
-- History outlives a removed character or actor; the names above keep what it was.
ALTER TABLE "call_sheet_sends" ADD CONSTRAINT "call_sheet_sends_character_id_fk" FOREIGN KEY ("character_id") REFERENCES "characters"("id") ON DELETE set null;--> statement-breakpoint
ALTER TABLE "call_sheet_sends" ADD CONSTRAINT "call_sheet_sends_performer_id_fk" FOREIGN KEY ("performer_id") REFERENCES "performers"("id") ON DELETE set null;--> statement-breakpoint
ALTER TABLE "call_sheet_sends" ADD CONSTRAINT "call_sheet_sends_sent_by_fk" FOREIGN KEY ("sent_by") REFERENCES "users"("id") ON DELETE set null;--> statement-breakpoint
CREATE INDEX "call_sheet_sends_sheet_idx" ON "call_sheet_sends" ("sheet_id", "sent_at");--> statement-breakpoint
ALTER TABLE "call_sheet_sends" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "call_sheet_sends" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "call_sheet_sends_org_isolation" ON "call_sheet_sends" FOR ALL USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint
CREATE TRIGGER "call_sheet_sends_archived_refuses" BEFORE INSERT OR UPDATE OR DELETE ON "call_sheet_sends"
  FOR EACH ROW EXECUTE FUNCTION app.archived_production_refuses();
