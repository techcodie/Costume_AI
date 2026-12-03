-- 0148 — A PRODUCTION'S BRIEF, AS THE TEACHER'S NEW-PROJECT WIZARD ASKS IT
-- ("CostumeAI · Projects, Characters & Scene Studio", 2 December 2026).
--
-- For Ritik's review: a packages/ change.
--
-- His seven steps ask, beyond what 0120's `project_details` already keeps
-- (language, setting, logline, shoot dates, movie budget): the genre, the kind
-- of event or wedding part, the production's own email, phone and WhatsApp,
-- the lead costume designer, how big the team and the star cast are, the
-- number of scripts, the estimated scenes, shoot days and locations, the
-- first fitting, how the wardrobe will be sourced (rent, buy, made to
-- measure, stitched in-house, upcycled — five weights), the wardrobe budget
-- as a share of the movie budget, and the remarks that print on the brief.
--
-- ── ESTIMATES ARE NOT COUNTS ──
--
-- "Estimated scenes" is what somebody typed before a script existed. It is
-- `planned_scenes`, never a scene count: the parser's scenes are the only
-- count, and a screen shows this one labelled as the estimate it is.
--
-- ── THE SOURCING MIX IS FIVE WEIGHTS OR NONE ──
--
-- His sliders are weights, shown as shares of their sum. A mix with some
-- weights missing has no meaning (what share is "unset"?), so the five are
-- all set or all NULL — decided NULL-first, so a NULL cannot slip through as
-- UNKNOWN.
--
-- ── THE STAR CAST, AS PLANNED ──
--
-- His step four adds "Rohan Mehta plays ALEXEI · Lead" before any script is
-- in. A character, here, is what the parser reads off the script; nothing
-- typed becomes one. So the planned cast is its own list — the actor, the
-- character's name as the team writes it, and the billing — shown beside the
-- parsed roster and never merged into it.
ALTER TABLE "project_details"
	ADD COLUMN "genre" text,
	ADD COLUMN "category" text,
	ADD COLUMN "contact_email" text,
	ADD COLUMN "contact_phone" text,
	ADD COLUMN "contact_whatsapp" text,
	ADD COLUMN "costume_lead" text,
	ADD COLUMN "team_size" integer,
	ADD COLUMN "cast_size" integer,
	ADD COLUMN "script_count" integer,
	ADD COLUMN "planned_scenes" integer,
	ADD COLUMN "shoot_days" integer,
	ADD COLUMN "location_count" integer,
	ADD COLUMN "first_fitting_on" date,
	ADD COLUMN "remarks" text,
	ADD COLUMN "wardrobe_percent" numeric(5,2),
	ADD COLUMN "mix_rent" integer,
	ADD COLUMN "mix_buy" integer,
	ADD COLUMN "mix_mtm" integer,
	ADD COLUMN "mix_inhouse" integer,
	ADD COLUMN "mix_upcycle" integer;--> statement-breakpoint
ALTER TABLE "project_details"
	ADD CONSTRAINT "project_details_genre_usable" CHECK ("genre" IS NULL OR (btrim("genre") <> '' AND length("genre") <= 80)),
	ADD CONSTRAINT "project_details_category_usable" CHECK ("category" IS NULL OR (btrim("category") <> '' AND length("category") <= 80)),
	ADD CONSTRAINT "project_details_contact_email_shape" CHECK ("contact_email" IS NULL OR ("contact_email" ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' AND length("contact_email") <= 200)),
	ADD CONSTRAINT "project_details_contact_phone_usable" CHECK ("contact_phone" IS NULL OR (btrim("contact_phone") <> '' AND length("contact_phone") <= 40)),
	ADD CONSTRAINT "project_details_contact_whatsapp_usable" CHECK ("contact_whatsapp" IS NULL OR (btrim("contact_whatsapp") <> '' AND length("contact_whatsapp") <= 40)),
	ADD CONSTRAINT "project_details_costume_lead_usable" CHECK ("costume_lead" IS NULL OR (btrim("costume_lead") <> '' AND length("costume_lead") <= 120)),
	ADD CONSTRAINT "project_details_team_size_range" CHECK ("team_size" IS NULL OR ("team_size" >= 0 AND "team_size" <= 10000)),
	ADD CONSTRAINT "project_details_cast_size_range" CHECK ("cast_size" IS NULL OR ("cast_size" >= 0 AND "cast_size" <= 10000)),
	ADD CONSTRAINT "project_details_script_count_range" CHECK ("script_count" IS NULL OR ("script_count" >= 0 AND "script_count" <= 1000)),
	ADD CONSTRAINT "project_details_planned_scenes_range" CHECK ("planned_scenes" IS NULL OR ("planned_scenes" >= 0 AND "planned_scenes" <= 100000)),
	ADD CONSTRAINT "project_details_shoot_days_range" CHECK ("shoot_days" IS NULL OR ("shoot_days" >= 0 AND "shoot_days" <= 10000)),
	ADD CONSTRAINT "project_details_location_count_range" CHECK ("location_count" IS NULL OR ("location_count" >= 0 AND "location_count" <= 10000)),
	ADD CONSTRAINT "project_details_remarks_usable" CHECK ("remarks" IS NULL OR (btrim("remarks") <> '' AND length("remarks") <= 4000)),
	ADD CONSTRAINT "project_details_wardrobe_percent_range" CHECK ("wardrobe_percent" IS NULL OR ("wardrobe_percent" >= 0 AND "wardrobe_percent" <= 100)),
	ADD CONSTRAINT "project_details_mix_all_or_none" CHECK (
		("mix_rent" IS NULL AND "mix_buy" IS NULL AND "mix_mtm" IS NULL AND "mix_inhouse" IS NULL AND "mix_upcycle" IS NULL)
		OR ("mix_rent" IS NOT NULL AND "mix_buy" IS NOT NULL AND "mix_mtm" IS NOT NULL AND "mix_inhouse" IS NOT NULL AND "mix_upcycle" IS NOT NULL
			AND "mix_rent" BETWEEN 0 AND 100 AND "mix_buy" BETWEEN 0 AND 100 AND "mix_mtm" BETWEEN 0 AND 100
			AND "mix_inhouse" BETWEEN 0 AND 100 AND "mix_upcycle" BETWEEN 0 AND 100));--> statement-breakpoint
CREATE TABLE "project_star_cast" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"client_id" text NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"actor" text NOT NULL,
	"character_name" text NOT NULL,
	"billing" text,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "project_star_cast_client_id_usable" CHECK (btrim("client_id") <> '' AND length("client_id") <= 200),
	CONSTRAINT "project_star_cast_position_non_negative" CHECK ("position" >= 0),
	CONSTRAINT "project_star_cast_actor_usable" CHECK (btrim("actor") <> '' AND length("actor") <= 120),
	CONSTRAINT "project_star_cast_character_name_usable" CHECK (btrim("character_name") <> '' AND length("character_name") <= 120),
	CONSTRAINT "project_star_cast_billing_valid" CHECK ("billing" IS NULL OR "billing" IN ('Lead','Supporting','Cameo'))
);--> statement-breakpoint
ALTER TABLE "project_star_cast" ADD CONSTRAINT "project_star_cast_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "project_star_cast" ADD CONSTRAINT "project_star_cast_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
ALTER TABLE "project_star_cast" ADD CONSTRAINT "project_star_cast_project_id_fk" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE cascade;--> statement-breakpoint
CREATE UNIQUE INDEX "project_star_cast_client_id_unique" ON "project_star_cast" ("org_id","client_id");--> statement-breakpoint
CREATE INDEX "project_star_cast_project_idx" ON "project_star_cast" ("project_id");--> statement-breakpoint
ALTER TABLE "project_star_cast" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "project_star_cast" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "project_star_cast_org_isolation" ON "project_star_cast" FOR ALL USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint
-- 0133: an archived production is read-only in every table that names one.
CREATE TRIGGER "project_star_cast_archived_refuses" BEFORE INSERT OR UPDATE OR DELETE ON "project_star_cast"
  FOR EACH ROW EXECUTE FUNCTION app.archived_production_refuses();
--> statement-breakpoint
-- ── HIS SIXTEEN KINDS OF WORK ──
--
-- "What are you working on today?" offers sixteen tiles. Nine are already the
-- vocabulary (0074, 0136: his TV series is `series`, his Ad / brand film is
-- `ad_film`). The seven below are new, in his words and his order, sorted
-- after the nine so nothing already drawn moves.
INSERT INTO "content_types" ("key", "label", "description", "sort", "enabled") VALUES
  ('web_series',    'Web series',               'Episodes made for the web, usually shorter and on tighter turnarounds.', 60, true),
  ('tv_commercial', 'TV commercial',            'A broadcast spot: one or two days, every look approved by the brand.', 62, true),
  ('fashion_shoot', 'Fashion / product shoot',  'Stills or film for a collection or a product; the clothes are the subject.', 64, true),
  ('social_film',   'YouTube / Instagram film', 'Short films and reels for social channels, often in one location.', 66, true),
  ('live_concert',  'Live concert',             'A stage show: outfit changes timed to the set list, built to move.', 68, true),
  ('events',        'Events & exhibitions',     'Networking evenings, fashion shows, galas and launches with a dress code.', 70, true),
  ('wedding',       'Wedding',                  'A wedding and its functions: family looks across several days.', 72, true)
ON CONFLICT ("key") DO NOTHING;
