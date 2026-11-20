-- 0121 · Update 5, Prompt 4 — knowledge, library and inspiration move to the server.
--
-- What Update 4 kept in each browser under `org:<id>:<collection>`
-- (`apps/web/lib/knowledge.ts`, `lib/research.ts`): the knowledge base's
-- folders and articles, the glossary's own terms and the notes and pictures on
-- any term, video folders and saved videos, reference pictures, the
-- inspiration board, and the research page's last folder. A designer's
-- knowledge is the organisation's, so every table is org-scoped; only
-- `user_preferences` is per person.
--
-- ── identity ──
--
-- As in 0120: every row the browser mints carries that id as `client_id`, NOT
-- NULL and UNIQUE per org, so a save upserts by identity and an import twice
-- changes nothing. A reference between rows is by row id (an article's
-- folder), translated to and from the client id at the route. `position` is
-- the order the team arranged, rewritten on each save; nothing addresses a row
-- by it.
--
-- ── a term's notes and pictures ──
--
-- Keyed by `term_key`: `s:<starter key>` for one of the 43 starter terms (kept
-- in code), `o:<uuid>` for one of the organisation's own terms (its client id,
-- which the browser mints with crypto.randomUUID). No foreign key to
-- glossary_terms — a starter term has no row — so the route deletes an own
-- term's notes and pictures, and their files, with it.
--
-- ── a video's link ──
--
-- The prompt drew `youtube_url (https)`. The screen keeps any web link the
-- person pastes (`asLink`: http or https, YouTube or not) and plays only
-- YouTube inline, so the column is `video_url` and admits http(s): calling it
-- youtube_url would make a claim about rows it does not hold.
--
-- ── an inspiration category ──
--
-- The prompt drew it as one of INSPIRATION_CATEGORIES. The board (from the
-- design) lets a person add a category of their own, and browsers already
-- hold items under such categories; a closed list would refuse them on
-- import. So it is usable text up to 60 characters; the seven are the
-- board's suggestions.
CREATE TABLE "kb_folders" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"client_id" text NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"name" text NOT NULL,
	"category" text,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "kb_folders_client_id_usable" CHECK (btrim("client_id") <> '' AND length("client_id") <= 200),
	CONSTRAINT "kb_folders_position_non_negative" CHECK ("position" >= 0),
	CONSTRAINT "kb_folders_name_usable" CHECK (btrim("name") <> '' AND length("name") <= 120),
	CONSTRAINT "kb_folders_category_usable" CHECK ("category" IS NULL OR (btrim("category") <> '' AND length("category") <= 80))
);--> statement-breakpoint
ALTER TABLE "kb_folders" ADD CONSTRAINT "kb_folders_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "kb_folders" ADD CONSTRAINT "kb_folders_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
CREATE UNIQUE INDEX "kb_folders_client_id_unique" ON "kb_folders" ("org_id","client_id");--> statement-breakpoint
ALTER TABLE "kb_folders" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "kb_folders" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "kb_folders_org_isolation" ON "kb_folders" FOR ALL USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint
CREATE TABLE "kb_articles" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"folder_id" uuid NOT NULL,
	"client_id" text NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"title" text NOT NULL,
	"body" text,
	"tags" text[] DEFAULT '{}'::text[] NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "kb_articles_client_id_usable" CHECK (btrim("client_id") <> '' AND length("client_id") <= 200),
	CONSTRAINT "kb_articles_position_non_negative" CHECK ("position" >= 0),
	CONSTRAINT "kb_articles_title_usable" CHECK (btrim("title") <> '' AND length("title") <= 200),
	CONSTRAINT "kb_articles_body_usable" CHECK ("body" IS NULL OR (btrim("body") <> '' AND length("body") <= 100000)),
	CONSTRAINT "kb_articles_tags_bounded" CHECK (cardinality("tags") <= 30)
);--> statement-breakpoint
ALTER TABLE "kb_articles" ADD CONSTRAINT "kb_articles_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "kb_articles" ADD CONSTRAINT "kb_articles_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
ALTER TABLE "kb_articles" ADD CONSTRAINT "kb_articles_folder_id_fk" FOREIGN KEY ("folder_id") REFERENCES "kb_folders"("id") ON DELETE cascade;--> statement-breakpoint
CREATE UNIQUE INDEX "kb_articles_client_id_unique" ON "kb_articles" ("org_id","client_id");--> statement-breakpoint
CREATE INDEX "kb_articles_search" ON "kb_articles" USING gin (to_tsvector('simple', "title" || ' ' || coalesce("body", '')));--> statement-breakpoint
ALTER TABLE "kb_articles" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "kb_articles" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "kb_articles_org_isolation" ON "kb_articles" FOR ALL USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint
CREATE TABLE "glossary_terms" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"client_id" text NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"term" text NOT NULL,
	"category" text,
	"definition" text,
	"on_set" text,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "glossary_terms_client_id_usable" CHECK (btrim("client_id") <> '' AND length("client_id") <= 200),
	CONSTRAINT "glossary_terms_position_non_negative" CHECK ("position" >= 0),
	CONSTRAINT "glossary_terms_term_usable" CHECK (btrim("term") <> '' AND length("term") <= 120),
	CONSTRAINT "glossary_terms_category_valid" CHECK ("category" IS NULL OR "category" IN ('Fabrics','Silhouettes','Embroidery','Techniques','Production','Period wear','Prints','Bridal','Couture','Essentials')),
	CONSTRAINT "glossary_terms_definition_usable" CHECK ("definition" IS NULL OR (btrim("definition") <> '' AND length("definition") <= 2000)),
	CONSTRAINT "glossary_terms_on_set_usable" CHECK ("on_set" IS NULL OR (btrim("on_set") <> '' AND length("on_set") <= 2000))
);--> statement-breakpoint
ALTER TABLE "glossary_terms" ADD CONSTRAINT "glossary_terms_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "glossary_terms" ADD CONSTRAINT "glossary_terms_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
CREATE UNIQUE INDEX "glossary_terms_client_id_unique" ON "glossary_terms" ("org_id","client_id");--> statement-breakpoint
ALTER TABLE "glossary_terms" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "glossary_terms" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "glossary_terms_org_isolation" ON "glossary_terms" FOR ALL USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint
CREATE TABLE "glossary_notes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"client_id" text NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"term_key" text NOT NULL,
	"note" text NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "glossary_notes_client_id_usable" CHECK (btrim("client_id") <> '' AND length("client_id") <= 200),
	CONSTRAINT "glossary_notes_position_non_negative" CHECK ("position" >= 0),
	CONSTRAINT "glossary_notes_term_key_shape" CHECK ("term_key" ~ '^(s:[a-z0-9-]{1,80}|o:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$'),
	CONSTRAINT "glossary_notes_note_usable" CHECK (btrim("note") <> '' AND length("note") <= 4000)
);--> statement-breakpoint
ALTER TABLE "glossary_notes" ADD CONSTRAINT "glossary_notes_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "glossary_notes" ADD CONSTRAINT "glossary_notes_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
CREATE UNIQUE INDEX "glossary_notes_client_id_unique" ON "glossary_notes" ("org_id","client_id");--> statement-breakpoint
CREATE UNIQUE INDEX "glossary_notes_term_once" ON "glossary_notes" ("org_id","term_key");--> statement-breakpoint
ALTER TABLE "glossary_notes" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "glossary_notes" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "glossary_notes_org_isolation" ON "glossary_notes" FOR ALL USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint
CREATE TABLE "glossary_pictures" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"client_id" text NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"term_key" text NOT NULL,
	"file_id" uuid NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "glossary_pictures_client_id_usable" CHECK (btrim("client_id") <> '' AND length("client_id") <= 200),
	CONSTRAINT "glossary_pictures_position_non_negative" CHECK ("position" >= 0),
	CONSTRAINT "glossary_pictures_term_key_shape" CHECK ("term_key" ~ '^(s:[a-z0-9-]{1,80}|o:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$')
);--> statement-breakpoint
ALTER TABLE "glossary_pictures" ADD CONSTRAINT "glossary_pictures_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "glossary_pictures" ADD CONSTRAINT "glossary_pictures_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
ALTER TABLE "glossary_pictures" ADD CONSTRAINT "glossary_pictures_file_id_fk" FOREIGN KEY ("file_id") REFERENCES "org_files"("id") ON DELETE restrict;--> statement-breakpoint
CREATE UNIQUE INDEX "glossary_pictures_client_id_unique" ON "glossary_pictures" ("org_id","client_id");--> statement-breakpoint
ALTER TABLE "glossary_pictures" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "glossary_pictures" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "glossary_pictures_org_isolation" ON "glossary_pictures" FOR ALL USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint
CREATE TABLE "video_folders" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"client_id" text NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"name" text NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "video_folders_client_id_usable" CHECK (btrim("client_id") <> '' AND length("client_id") <= 200),
	CONSTRAINT "video_folders_position_non_negative" CHECK ("position" >= 0),
	CONSTRAINT "video_folders_name_usable" CHECK (btrim("name") <> '' AND length("name") <= 120)
);--> statement-breakpoint
ALTER TABLE "video_folders" ADD CONSTRAINT "video_folders_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "video_folders" ADD CONSTRAINT "video_folders_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
CREATE UNIQUE INDEX "video_folders_client_id_unique" ON "video_folders" ("org_id","client_id");--> statement-breakpoint
ALTER TABLE "video_folders" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "video_folders" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "video_folders_org_isolation" ON "video_folders" FOR ALL USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint
CREATE TABLE "saved_videos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"folder_id" uuid NOT NULL,
	"client_id" text NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"title" text NOT NULL,
	"video_url" text,
	"file_id" uuid,
	"file_name" text,
	"note" text,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "saved_videos_client_id_usable" CHECK (btrim("client_id") <> '' AND length("client_id") <= 200),
	CONSTRAINT "saved_videos_position_non_negative" CHECK ("position" >= 0),
	CONSTRAINT "saved_videos_title_usable" CHECK (btrim("title") <> '' AND length("title") <= 200),
	CONSTRAINT "saved_videos_video_url_shape" CHECK ("video_url" IS NULL OR ("video_url" ~ '^https?://\S+$' AND length("video_url") <= 1000)),
	CONSTRAINT "saved_videos_file_name_usable" CHECK ("file_name" IS NULL OR (btrim("file_name") <> '' AND length("file_name") <= 255)),
	CONSTRAINT "saved_videos_note_usable" CHECK ("note" IS NULL OR (btrim("note") <> '' AND length("note") <= 2000)),
	CONSTRAINT "saved_videos_one_source" CHECK (("video_url" IS NULL) <> ("file_id" IS NULL))
);--> statement-breakpoint
ALTER TABLE "saved_videos" ADD CONSTRAINT "saved_videos_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "saved_videos" ADD CONSTRAINT "saved_videos_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
ALTER TABLE "saved_videos" ADD CONSTRAINT "saved_videos_folder_id_fk" FOREIGN KEY ("folder_id") REFERENCES "video_folders"("id") ON DELETE restrict;--> statement-breakpoint
ALTER TABLE "saved_videos" ADD CONSTRAINT "saved_videos_file_id_fk" FOREIGN KEY ("file_id") REFERENCES "org_files"("id") ON DELETE restrict;--> statement-breakpoint
CREATE UNIQUE INDEX "saved_videos_client_id_unique" ON "saved_videos" ("org_id","client_id");--> statement-breakpoint
ALTER TABLE "saved_videos" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "saved_videos" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "saved_videos_org_isolation" ON "saved_videos" FOR ALL USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint
CREATE TABLE "reference_pictures" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"client_id" text NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"title" text NOT NULL,
	"note" text,
	"file_id" uuid NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "reference_pictures_client_id_usable" CHECK (btrim("client_id") <> '' AND length("client_id") <= 200),
	CONSTRAINT "reference_pictures_position_non_negative" CHECK ("position" >= 0),
	CONSTRAINT "reference_pictures_title_usable" CHECK (btrim("title") <> '' AND length("title") <= 200),
	CONSTRAINT "reference_pictures_note_usable" CHECK ("note" IS NULL OR (btrim("note") <> '' AND length("note") <= 2000))
);--> statement-breakpoint
ALTER TABLE "reference_pictures" ADD CONSTRAINT "reference_pictures_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "reference_pictures" ADD CONSTRAINT "reference_pictures_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
ALTER TABLE "reference_pictures" ADD CONSTRAINT "reference_pictures_file_id_fk" FOREIGN KEY ("file_id") REFERENCES "org_files"("id") ON DELETE restrict;--> statement-breakpoint
CREATE UNIQUE INDEX "reference_pictures_client_id_unique" ON "reference_pictures" ("org_id","client_id");--> statement-breakpoint
ALTER TABLE "reference_pictures" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "reference_pictures" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "reference_pictures_org_isolation" ON "reference_pictures" FOR ALL USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint
CREATE TABLE "inspiration_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"client_id" text NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"url" text,
	"caption" text,
	"category" text NOT NULL,
	"platform" text NOT NULL,
	"file_id" uuid,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "inspiration_items_client_id_usable" CHECK (btrim("client_id") <> '' AND length("client_id") <= 200),
	CONSTRAINT "inspiration_items_position_non_negative" CHECK ("position" >= 0),
	CONSTRAINT "inspiration_items_url_shape" CHECK ("url" IS NULL OR ("url" ~ '^https?://\S+$' AND length("url") <= 1000)),
	CONSTRAINT "inspiration_items_caption_usable" CHECK ("caption" IS NULL OR (btrim("caption") <> '' AND length("caption") <= 1000)),
	CONSTRAINT "inspiration_items_category_usable" CHECK (btrim("category") <> '' AND length("category") <= 60),
	CONSTRAINT "inspiration_items_platform_valid" CHECK ("platform" IN ('YouTube','Instagram','LinkedIn','Facebook','Other','Upload')),
	CONSTRAINT "inspiration_items_has_source" CHECK ("url" IS NOT NULL OR "file_id" IS NOT NULL)
);--> statement-breakpoint
ALTER TABLE "inspiration_items" ADD CONSTRAINT "inspiration_items_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "inspiration_items" ADD CONSTRAINT "inspiration_items_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
ALTER TABLE "inspiration_items" ADD CONSTRAINT "inspiration_items_file_id_fk" FOREIGN KEY ("file_id") REFERENCES "org_files"("id") ON DELETE restrict;--> statement-breakpoint
CREATE UNIQUE INDEX "inspiration_items_client_id_unique" ON "inspiration_items" ("org_id","client_id");--> statement-breakpoint
ALTER TABLE "inspiration_items" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "inspiration_items" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "inspiration_items_org_isolation" ON "inspiration_items" FOR ALL USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint
CREATE TABLE "user_preferences" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"key" text NOT NULL,
	"value" jsonb NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_preferences_key_shape" CHECK ("key" ~ '^[a-z][a-z0-9_-]*(\.[a-z][a-z0-9_-]*)*$' AND length("key") <= 80),
	CONSTRAINT "user_preferences_value_bounded" CHECK (length("value"::text) <= 10000)
);--> statement-breakpoint
ALTER TABLE "user_preferences" ADD CONSTRAINT "user_preferences_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "user_preferences" ADD CONSTRAINT "user_preferences_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "user_preferences" ADD CONSTRAINT "user_preferences_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
CREATE UNIQUE INDEX "user_preferences_once" ON "user_preferences" ("org_id","user_id","key");--> statement-breakpoint
ALTER TABLE "user_preferences" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "user_preferences" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "user_preferences_org_isolation" ON "user_preferences" FOR ALL USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());
