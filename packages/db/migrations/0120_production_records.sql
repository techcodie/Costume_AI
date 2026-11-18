-- 0120 · Update 5, Prompt 3 — a production's records move to the server.
--
-- Everything a production's setup and profile kept in each browser in Update 4
-- (`lib/project-preview.ts`): details, team (with KYC documents), locations,
-- songs, the merchandise plan, brand deals, the production glossary, the
-- proposal, and planned scenes (D10). Each kept field maps to a column of the
-- same meaning.
--
-- ── identity ──
--
-- Every list row carries `client_id`: the id the browser minted when the row
-- was made (the kept item's own id). It is NOT NULL and UNIQUE per org, because
-- every row these screens write is minted in the browser first — so a save is
-- an upsert by identity, an import is idempotent, and two people editing the
-- same list each touch only the rows they changed. (A.7 drew it nullable for
-- tables that also receive server-made rows; none of these do.) `position` is
-- the display order the team arranged, rewritten on each save; nothing
-- addresses a row by it. A manager is `reports_to`, another member's row id;
-- a cycle is refused by a trigger, walked up to 200 steps.
--
-- ── KYC (D12) ──
--
-- A team member's documents are org_files of kind `kyc` (only owners and
-- admins may open one, and every opening is audited — 0118). Uploading needs
-- the person's consent, stored as `consent_at`. The ID number itself is never
-- typed or stored. One document per kind per member. Removing a member
-- cascades to the document rows; the route deletes their files in the same
-- transaction.
--
-- ── planned scenes (D10) ──
--
-- Kept apart from the parser's `scenes` and never given a breakdown key. The
-- route refuses new ones once the production has a parsed script.
--
-- ── the proposal ──
--
-- One per production. `proposals_sent_iff` ties `sent_at` to every status but
-- draft; `proposals_decided_whole` ties a decision to its author and to
-- accepted/declined. Each send writes a `proposal_versions` row, which a
-- trigger keeps unedited.
--
-- `proposal_refs.moodboard_image_id` deliberately has NO foreign key. A picked
-- reference whose picture later leaves its board must stay, so the proposal
-- can say "1 picked reference is no longer on its board" — a cascade would
-- drop it silently, and SET NULL would leave a reference to nothing in
-- particular. The route checks a NEW reference is on this production's boards.
CREATE TABLE "project_details" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"season" text,
	"episodes" integer,
	"runtime_minutes" integer,
	"language" text,
	"setting" text,
	"release_on" date,
	"shoot_start" date,
	"shoot_end" date,
	"logline" text,
	"producer" text,
	"banner_file_id" uuid,
	"currency" text DEFAULT 'INR' NOT NULL,
	"movie_budget_minor" bigint,
	"designer_fee_minor" bigint,
	"designer_fee_excl_gst" boolean DEFAULT false NOT NULL,
	"team_fee_minor" bigint,
	"team_fee_excl_gst" boolean DEFAULT false NOT NULL,
	"gst_percent" numeric(5,2),
	"draft" text,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "project_details_season_usable" CHECK ("season" IS NULL OR (btrim("season") <> '' AND length("season") <= 40)),
	CONSTRAINT "project_details_episodes_range" CHECK ("episodes" IS NULL OR ("episodes" >= 1 AND "episodes" <= 10000)),
	CONSTRAINT "project_details_runtime_range" CHECK ("runtime_minutes" IS NULL OR ("runtime_minutes" >= 1 AND "runtime_minutes" <= 1440)),
	CONSTRAINT "project_details_language_usable" CHECK ("language" IS NULL OR (btrim("language") <> '' AND length("language") <= 80)),
	CONSTRAINT "project_details_setting_usable" CHECK ("setting" IS NULL OR (btrim("setting") <> '' AND length("setting") <= 200)),
	CONSTRAINT "project_details_shoot_ordered" CHECK ("shoot_end" IS NULL OR "shoot_start" IS NULL OR "shoot_end" >= "shoot_start"),
	CONSTRAINT "project_details_logline_usable" CHECK ("logline" IS NULL OR (btrim("logline") <> '' AND length("logline") <= 1000)),
	CONSTRAINT "project_details_producer_usable" CHECK ("producer" IS NULL OR (btrim("producer") <> '' AND length("producer") <= 120)),
	CONSTRAINT "project_details_currency_shape" CHECK ("currency" ~ '^[A-Z]{3}$'),
	CONSTRAINT "project_details_movie_budget_minor_non_negative" CHECK ("movie_budget_minor" IS NULL OR "movie_budget_minor" >= 0),
	CONSTRAINT "project_details_designer_fee_minor_non_negative" CHECK ("designer_fee_minor" IS NULL OR "designer_fee_minor" >= 0),
	CONSTRAINT "project_details_team_fee_minor_non_negative" CHECK ("team_fee_minor" IS NULL OR "team_fee_minor" >= 0),
	CONSTRAINT "project_details_gst_range" CHECK ("gst_percent" IS NULL OR ("gst_percent" >= 0 AND "gst_percent" <= 28)),
	CONSTRAINT "project_details_draft_usable" CHECK ("draft" IS NULL OR (btrim("draft") <> '' AND length("draft") <= 4000))
);--> statement-breakpoint
ALTER TABLE "project_details" ADD CONSTRAINT "project_details_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "project_details" ADD CONSTRAINT "project_details_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
ALTER TABLE "project_details" ADD CONSTRAINT "project_details_project_id_fk" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "project_details" ADD CONSTRAINT "project_details_banner_file_id_fk" FOREIGN KEY ("banner_file_id") REFERENCES "org_files"("id") ON DELETE restrict;--> statement-breakpoint
CREATE UNIQUE INDEX "project_details_one_per_project" ON "project_details" ("project_id");--> statement-breakpoint
ALTER TABLE "project_details" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "project_details" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "project_details_org_isolation" ON "project_details" FOR ALL USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint
CREATE TABLE "project_team_members" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"client_id" text NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"name" text NOT NULL,
	"role" text,
	"department" text,
	"mobile" text,
	"email" text,
	"city" text,
	"from_on" date,
	"to_on" date,
	"reports_to" uuid,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "project_team_members_client_id_usable" CHECK (btrim("client_id") <> '' AND length("client_id") <= 200),
	CONSTRAINT "project_team_members_position_non_negative" CHECK ("position" >= 0),
	CONSTRAINT "project_team_members_name_usable" CHECK (btrim("name") <> '' AND length("name") <= 120),
	CONSTRAINT "project_team_members_role_usable" CHECK ("role" IS NULL OR (btrim("role") <> '' AND length("role") <= 120)),
	CONSTRAINT "project_team_members_department_valid" CHECK ("department" IS NULL OR "department" IN ('Costume','Direction','Production','Hair & Makeup','Art','Camera','Other')),
	CONSTRAINT "project_team_members_mobile_usable" CHECK ("mobile" IS NULL OR (btrim("mobile") <> '' AND length("mobile") <= 40)),
	CONSTRAINT "project_team_members_email_shape" CHECK ("email" IS NULL OR ("email" ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' AND length("email") <= 200)),
	CONSTRAINT "project_team_members_city_usable" CHECK ("city" IS NULL OR (btrim("city") <> '' AND length("city") <= 120)),
	CONSTRAINT "project_team_members_dates_ordered" CHECK ("to_on" IS NULL OR "from_on" IS NULL OR "to_on" >= "from_on"),
	CONSTRAINT "project_team_members_not_own_manager" CHECK ("reports_to" IS NULL OR "reports_to" <> "id")
);--> statement-breakpoint
ALTER TABLE "project_team_members" ADD CONSTRAINT "project_team_members_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "project_team_members" ADD CONSTRAINT "project_team_members_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
ALTER TABLE "project_team_members" ADD CONSTRAINT "project_team_members_project_id_fk" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "project_team_members" ADD CONSTRAINT "project_team_members_reports_to_fk" FOREIGN KEY ("reports_to") REFERENCES "project_team_members"("id") ON DELETE set null;--> statement-breakpoint
CREATE UNIQUE INDEX "project_team_members_client_id_unique" ON "project_team_members" ("org_id","client_id");--> statement-breakpoint
ALTER TABLE "project_team_members" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "project_team_members" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "project_team_members_org_isolation" ON "project_team_members" FOR ALL USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint
CREATE TABLE "team_member_documents" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"member_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"file_id" uuid NOT NULL,
	"consent_at" timestamp with time zone NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "team_member_documents_kind_valid" CHECK ("kind" IN ('aadhaar','gst','other'))
);--> statement-breakpoint
ALTER TABLE "team_member_documents" ADD CONSTRAINT "team_member_documents_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "team_member_documents" ADD CONSTRAINT "team_member_documents_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
ALTER TABLE "team_member_documents" ADD CONSTRAINT "team_member_documents_member_id_fk" FOREIGN KEY ("member_id") REFERENCES "project_team_members"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "team_member_documents" ADD CONSTRAINT "team_member_documents_file_id_fk" FOREIGN KEY ("file_id") REFERENCES "org_files"("id") ON DELETE restrict;--> statement-breakpoint
CREATE UNIQUE INDEX "team_member_documents_one_per_kind" ON "team_member_documents" ("member_id","kind");--> statement-breakpoint
ALTER TABLE "team_member_documents" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "team_member_documents" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "team_member_documents_org_isolation" ON "team_member_documents" FOR ALL USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint
CREATE TABLE "project_locations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"client_id" text NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"name" text NOT NULL,
	"address" text,
	"int_ext" text,
	"scenes_note" text,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "project_locations_client_id_usable" CHECK (btrim("client_id") <> '' AND length("client_id") <= 200),
	CONSTRAINT "project_locations_position_non_negative" CHECK ("position" >= 0),
	CONSTRAINT "project_locations_name_usable" CHECK (btrim("name") <> '' AND length("name") <= 200),
	CONSTRAINT "project_locations_address_usable" CHECK ("address" IS NULL OR (btrim("address") <> '' AND length("address") <= 500)),
	CONSTRAINT "project_locations_int_ext_valid" CHECK ("int_ext" IS NULL OR "int_ext" IN ('INT','EXT','INT/EXT')),
	CONSTRAINT "project_locations_scenes_note_usable" CHECK ("scenes_note" IS NULL OR (btrim("scenes_note") <> '' AND length("scenes_note") <= 500))
);--> statement-breakpoint
ALTER TABLE "project_locations" ADD CONSTRAINT "project_locations_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "project_locations" ADD CONSTRAINT "project_locations_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
ALTER TABLE "project_locations" ADD CONSTRAINT "project_locations_project_id_fk" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE cascade;--> statement-breakpoint
CREATE UNIQUE INDEX "project_locations_client_id_unique" ON "project_locations" ("org_id","client_id");--> statement-breakpoint
ALTER TABLE "project_locations" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "project_locations" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "project_locations_org_isolation" ON "project_locations" FOR ALL USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint
CREATE TABLE "project_songs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"client_id" text NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"title" text NOT NULL,
	"scene_key" text,
	"singer" text,
	"choreographer" text,
	"looks_note" text,
	"youtube_url" text,
	"audio_file_id" uuid,
	"audio_name" text,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "project_songs_client_id_usable" CHECK (btrim("client_id") <> '' AND length("client_id") <= 200),
	CONSTRAINT "project_songs_position_non_negative" CHECK ("position" >= 0),
	CONSTRAINT "project_songs_title_usable" CHECK (btrim("title") <> '' AND length("title") <= 200),
	CONSTRAINT "project_songs_scene_key_is_derived" CHECK ("scene_key" IS NULL OR "scene_key" ~ '^(p|m|a):[0-9a-z]+$'),
	CONSTRAINT "project_songs_singer_usable" CHECK ("singer" IS NULL OR (btrim("singer") <> '' AND length("singer") <= 120)),
	CONSTRAINT "project_songs_choreographer_usable" CHECK ("choreographer" IS NULL OR (btrim("choreographer") <> '' AND length("choreographer") <= 120)),
	CONSTRAINT "project_songs_looks_note_usable" CHECK ("looks_note" IS NULL OR (btrim("looks_note") <> '' AND length("looks_note") <= 1000)),
	CONSTRAINT "project_songs_youtube_https" CHECK ("youtube_url" IS NULL OR ("youtube_url" ~ '^https://\S+$' AND length("youtube_url") <= 500)),
	CONSTRAINT "project_songs_audio_name_usable" CHECK ("audio_name" IS NULL OR (btrim("audio_name") <> '' AND length("audio_name") <= 255))
);--> statement-breakpoint
ALTER TABLE "project_songs" ADD CONSTRAINT "project_songs_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "project_songs" ADD CONSTRAINT "project_songs_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
ALTER TABLE "project_songs" ADD CONSTRAINT "project_songs_project_id_fk" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "project_songs" ADD CONSTRAINT "project_songs_audio_file_id_fk" FOREIGN KEY ("audio_file_id") REFERENCES "org_files"("id") ON DELETE restrict;--> statement-breakpoint
CREATE UNIQUE INDEX "project_songs_client_id_unique" ON "project_songs" ("org_id","client_id");--> statement-breakpoint
ALTER TABLE "project_songs" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "project_songs" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "project_songs_org_isolation" ON "project_songs" FOR ALL USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint
CREATE TABLE "merch_plan_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"client_id" text NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"image_file_id" uuid,
	"category" text,
	"for_whom" text,
	"name" text,
	"colour" text,
	"graphics" text,
	"embroidery" text,
	"sizes" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"unit_budget_minor" bigint,
	"currency" text DEFAULT 'INR' NOT NULL,
	"review" text DEFAULT 'Pending' NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "merch_plan_items_client_id_usable" CHECK (btrim("client_id") <> '' AND length("client_id") <= 200),
	CONSTRAINT "merch_plan_items_position_non_negative" CHECK ("position" >= 0),
	CONSTRAINT "merch_plan_items_category_valid" CHECK ("category" IS NULL OR "category" IN ('T-shirt','Hoodie','Jacket','Cap','Poster','Mug','Tote bag','Keychain','Other')),
	CONSTRAINT "merch_plan_items_for_whom_usable" CHECK ("for_whom" IS NULL OR (btrim("for_whom") <> '' AND length("for_whom") <= 120)),
	CONSTRAINT "merch_plan_items_name_usable" CHECK ("name" IS NULL OR (btrim("name") <> '' AND length("name") <= 200)),
	CONSTRAINT "merch_plan_items_colour_usable" CHECK ("colour" IS NULL OR (btrim("colour") <> '' AND length("colour") <= 80)),
	CONSTRAINT "merch_plan_items_graphics_usable" CHECK ("graphics" IS NULL OR (btrim("graphics") <> '' AND length("graphics") <= 500)),
	CONSTRAINT "merch_plan_items_embroidery_usable" CHECK ("embroidery" IS NULL OR (btrim("embroidery") <> '' AND length("embroidery") <= 500)),
	CONSTRAINT "merch_plan_items_sizes_object" CHECK (jsonb_typeof("sizes") = 'object'),
	CONSTRAINT "merch_plan_items_unit_budget_minor_non_negative" CHECK ("unit_budget_minor" IS NULL OR "unit_budget_minor" >= 0),
	CONSTRAINT "merch_plan_items_currency_shape" CHECK ("currency" ~ '^[A-Z]{3}$'),
	CONSTRAINT "merch_plan_items_review_valid" CHECK ("review" IN ('Pending','Finalized','Approved','Rejected'))
);--> statement-breakpoint
ALTER TABLE "merch_plan_items" ADD CONSTRAINT "merch_plan_items_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "merch_plan_items" ADD CONSTRAINT "merch_plan_items_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
ALTER TABLE "merch_plan_items" ADD CONSTRAINT "merch_plan_items_project_id_fk" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "merch_plan_items" ADD CONSTRAINT "merch_plan_items_image_file_id_fk" FOREIGN KEY ("image_file_id") REFERENCES "org_files"("id") ON DELETE restrict;--> statement-breakpoint
CREATE UNIQUE INDEX "merch_plan_items_client_id_unique" ON "merch_plan_items" ("org_id","client_id");--> statement-breakpoint
ALTER TABLE "merch_plan_items" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "merch_plan_items" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "merch_plan_items_org_isolation" ON "merch_plan_items" FOR ALL USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint
CREATE TABLE "brand_deals" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"client_id" text NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"brand" text NOT NULL,
	"product" text,
	"character_id" uuid,
	"scene_key" text,
	"dialogue" text,
	"deal_type" text,
	"value_minor" bigint,
	"currency" text DEFAULT 'INR' NOT NULL,
	"contact_name" text,
	"phone" text,
	"email" text,
	"status" text DEFAULT 'In talks' NOT NULL,
	"image_file_id" uuid,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "brand_deals_client_id_usable" CHECK (btrim("client_id") <> '' AND length("client_id") <= 200),
	CONSTRAINT "brand_deals_position_non_negative" CHECK ("position" >= 0),
	CONSTRAINT "brand_deals_brand_usable" CHECK (btrim("brand") <> '' AND length("brand") <= 120),
	CONSTRAINT "brand_deals_product_usable" CHECK ("product" IS NULL OR (btrim("product") <> '' AND length("product") <= 200)),
	CONSTRAINT "brand_deals_scene_key_is_derived" CHECK ("scene_key" IS NULL OR "scene_key" ~ '^(p|m|a):[0-9a-z]+$'),
	CONSTRAINT "brand_deals_dialogue_usable" CHECK ("dialogue" IS NULL OR (btrim("dialogue") <> '' AND length("dialogue") <= 1000)),
	CONSTRAINT "brand_deals_deal_type_usable" CHECK ("deal_type" IS NULL OR (btrim("deal_type") <> '' AND length("deal_type") <= 80)),
	CONSTRAINT "brand_deals_value_minor_non_negative" CHECK ("value_minor" IS NULL OR "value_minor" >= 0),
	CONSTRAINT "brand_deals_currency_shape" CHECK ("currency" ~ '^[A-Z]{3}$'),
	CONSTRAINT "brand_deals_contact_name_usable" CHECK ("contact_name" IS NULL OR (btrim("contact_name") <> '' AND length("contact_name") <= 120)),
	CONSTRAINT "brand_deals_phone_usable" CHECK ("phone" IS NULL OR (btrim("phone") <> '' AND length("phone") <= 40)),
	CONSTRAINT "brand_deals_email_shape" CHECK ("email" IS NULL OR ("email" ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' AND length("email") <= 200)),
	CONSTRAINT "brand_deals_status_valid" CHECK ("status" IN ('In talks','Signed','Delivered'))
);--> statement-breakpoint
ALTER TABLE "brand_deals" ADD CONSTRAINT "brand_deals_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "brand_deals" ADD CONSTRAINT "brand_deals_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
ALTER TABLE "brand_deals" ADD CONSTRAINT "brand_deals_project_id_fk" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "brand_deals" ADD CONSTRAINT "brand_deals_character_id_fk" FOREIGN KEY ("character_id") REFERENCES "characters"("id") ON DELETE set null;--> statement-breakpoint
ALTER TABLE "brand_deals" ADD CONSTRAINT "brand_deals_image_file_id_fk" FOREIGN KEY ("image_file_id") REFERENCES "org_files"("id") ON DELETE restrict;--> statement-breakpoint
CREATE UNIQUE INDEX "brand_deals_client_id_unique" ON "brand_deals" ("org_id","client_id");--> statement-breakpoint
ALTER TABLE "brand_deals" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "brand_deals" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "brand_deals_org_isolation" ON "brand_deals" FOR ALL USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint
CREATE TABLE "project_terms" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"client_id" text NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"word" text NOT NULL,
	"meaning" text,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "project_terms_client_id_usable" CHECK (btrim("client_id") <> '' AND length("client_id") <= 200),
	CONSTRAINT "project_terms_position_non_negative" CHECK ("position" >= 0),
	CONSTRAINT "project_terms_word_usable" CHECK (btrim("word") <> '' AND length("word") <= 120),
	CONSTRAINT "project_terms_meaning_usable" CHECK ("meaning" IS NULL OR (btrim("meaning") <> '' AND length("meaning") <= 2000))
);--> statement-breakpoint
ALTER TABLE "project_terms" ADD CONSTRAINT "project_terms_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "project_terms" ADD CONSTRAINT "project_terms_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
ALTER TABLE "project_terms" ADD CONSTRAINT "project_terms_project_id_fk" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE cascade;--> statement-breakpoint
CREATE UNIQUE INDEX "project_terms_client_id_unique" ON "project_terms" ("org_id","client_id");--> statement-breakpoint
CREATE UNIQUE INDEX "project_terms_word_once" ON "project_terms" ("project_id", lower("word"));--> statement-breakpoint
ALTER TABLE "project_terms" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "project_terms" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "project_terms_org_isolation" ON "project_terms" FOR ALL USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint
CREATE TABLE "proposals" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"intro" text,
	"sections_off" text[] DEFAULT '{}'::text[] NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"sent_at" timestamp with time zone,
	"sent_to_house_id" uuid,
	"decided_at" timestamp with time zone,
	"decided_by" uuid,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "proposals_intro_usable" CHECK ("intro" IS NULL OR (btrim("intro") <> '' AND length("intro") <= 8000)),
	CONSTRAINT "proposals_sections_known" CHECK ("sections_off" <@ ARRAY['cover','house','characters','team','refs','tailors','scenes','budget','timeline']::text[]),
	CONSTRAINT "proposals_status_valid" CHECK ("status" IN ('draft','sent','accepted','declined')),
	CONSTRAINT "proposals_sent_iff" CHECK (("status" = 'draft') = ("sent_at" IS NULL)),
	CONSTRAINT "proposals_decided_whole" CHECK (("decided_at" IS NULL) = ("decided_by" IS NULL) AND (("decided_at" IS NOT NULL) = ("status" IN ('accepted','declined'))))
);--> statement-breakpoint
ALTER TABLE "proposals" ADD CONSTRAINT "proposals_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "proposals" ADD CONSTRAINT "proposals_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
ALTER TABLE "proposals" ADD CONSTRAINT "proposals_project_id_fk" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "proposals" ADD CONSTRAINT "proposals_sent_to_house_id_fk" FOREIGN KEY ("sent_to_house_id") REFERENCES "production_houses"("id") ON DELETE set null;--> statement-breakpoint
ALTER TABLE "proposals" ADD CONSTRAINT "proposals_decided_by_fk" FOREIGN KEY ("decided_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
CREATE UNIQUE INDEX "proposals_one_per_project" ON "proposals" ("project_id");--> statement-breakpoint
ALTER TABLE "proposals" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "proposals" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "proposals_org_isolation" ON "proposals" FOR ALL USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint
CREATE TABLE "proposal_timeline_steps" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"proposal_id" uuid NOT NULL,
	"client_id" text NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"when_text" text,
	"what" text,
	"detail" text,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "proposal_timeline_steps_client_id_usable" CHECK (btrim("client_id") <> '' AND length("client_id") <= 200),
	CONSTRAINT "proposal_timeline_steps_position_non_negative" CHECK ("position" >= 0),
	CONSTRAINT "proposal_timeline_steps_when_text_usable" CHECK ("when_text" IS NULL OR (btrim("when_text") <> '' AND length("when_text") <= 120)),
	CONSTRAINT "proposal_timeline_steps_what_usable" CHECK ("what" IS NULL OR (btrim("what") <> '' AND length("what") <= 200)),
	CONSTRAINT "proposal_timeline_steps_detail_usable" CHECK ("detail" IS NULL OR (btrim("detail") <> '' AND length("detail") <= 1000))
);--> statement-breakpoint
ALTER TABLE "proposal_timeline_steps" ADD CONSTRAINT "proposal_timeline_steps_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "proposal_timeline_steps" ADD CONSTRAINT "proposal_timeline_steps_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
ALTER TABLE "proposal_timeline_steps" ADD CONSTRAINT "proposal_timeline_steps_proposal_id_fk" FOREIGN KEY ("proposal_id") REFERENCES "proposals"("id") ON DELETE cascade;--> statement-breakpoint
CREATE UNIQUE INDEX "proposal_timeline_steps_client_id_unique" ON "proposal_timeline_steps" ("org_id","client_id");--> statement-breakpoint
ALTER TABLE "proposal_timeline_steps" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "proposal_timeline_steps" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "proposal_timeline_steps_org_isolation" ON "proposal_timeline_steps" FOR ALL USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint
CREATE TABLE "proposal_refs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"proposal_id" uuid NOT NULL,
	"moodboard_image_id" uuid NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "proposal_refs_position_non_negative" CHECK ("position" >= 0)
);--> statement-breakpoint
ALTER TABLE "proposal_refs" ADD CONSTRAINT "proposal_refs_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "proposal_refs" ADD CONSTRAINT "proposal_refs_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
ALTER TABLE "proposal_refs" ADD CONSTRAINT "proposal_refs_proposal_id_fk" FOREIGN KEY ("proposal_id") REFERENCES "proposals"("id") ON DELETE cascade;--> statement-breakpoint
CREATE UNIQUE INDEX "proposal_refs_once" ON "proposal_refs" ("proposal_id","moodboard_image_id");--> statement-breakpoint
ALTER TABLE "proposal_refs" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "proposal_refs" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "proposal_refs_org_isolation" ON "proposal_refs" FOR ALL USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint
CREATE TABLE "proposal_versions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"proposal_id" uuid NOT NULL,
	"snapshot" jsonb NOT NULL,
	"sent_at" timestamp with time zone NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "proposal_versions_snapshot_object" CHECK (jsonb_typeof("snapshot") = 'object')
);--> statement-breakpoint
ALTER TABLE "proposal_versions" ADD CONSTRAINT "proposal_versions_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "proposal_versions" ADD CONSTRAINT "proposal_versions_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
ALTER TABLE "proposal_versions" ADD CONSTRAINT "proposal_versions_proposal_id_fk" FOREIGN KEY ("proposal_id") REFERENCES "proposals"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "proposal_versions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "proposal_versions" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "proposal_versions_org_isolation" ON "proposal_versions" FOR ALL USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint
CREATE TABLE "planned_scenes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"client_id" text NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"number_label" text,
	"title" text NOT NULL,
	"characters" text[] DEFAULT '{}'::text[] NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "planned_scenes_client_id_usable" CHECK (btrim("client_id") <> '' AND length("client_id") <= 200),
	CONSTRAINT "planned_scenes_position_non_negative" CHECK ("position" >= 0),
	CONSTRAINT "planned_scenes_number_label_usable" CHECK ("number_label" IS NULL OR (btrim("number_label") <> '' AND length("number_label") <= 20)),
	CONSTRAINT "planned_scenes_title_usable" CHECK (btrim("title") <> '' AND length("title") <= 200),
	CONSTRAINT "planned_scenes_characters_bounded" CHECK (cardinality("characters") <= 50)
);--> statement-breakpoint
ALTER TABLE "planned_scenes" ADD CONSTRAINT "planned_scenes_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "planned_scenes" ADD CONSTRAINT "planned_scenes_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
ALTER TABLE "planned_scenes" ADD CONSTRAINT "planned_scenes_project_id_fk" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE cascade;--> statement-breakpoint
CREATE UNIQUE INDEX "planned_scenes_client_id_unique" ON "planned_scenes" ("org_id","client_id");--> statement-breakpoint
ALTER TABLE "planned_scenes" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "planned_scenes" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "planned_scenes_org_isolation" ON "planned_scenes" FOR ALL USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.team_reports_to_no_cycle() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE cur uuid := NEW.reports_to; steps int := 0;
BEGIN
  -- Reporting to oneself is project_team_members_not_own_manager's to refuse, by its own name.
  IF NEW.reports_to = NEW.id THEN RETURN NEW; END IF;
  WHILE cur IS NOT NULL LOOP
    IF cur = NEW.id THEN
      RAISE EXCEPTION 'a team member cannot report to someone who reports to them'
        USING ERRCODE = 'check_violation', CONSTRAINT = 'project_team_members_no_cycle';
    END IF;
    steps := steps + 1;
    IF steps > 200 THEN
      RAISE EXCEPTION 'the reporting line is longer than 200 steps'
        USING ERRCODE = 'check_violation', CONSTRAINT = 'project_team_members_no_cycle';
    END IF;
    SELECT reports_to INTO cur FROM project_team_members WHERE id = cur;
  END LOOP;
  RETURN NEW;
END;
$$;--> statement-breakpoint
CREATE TRIGGER "project_team_members_no_cycle" BEFORE INSERT OR UPDATE OF reports_to ON "project_team_members"
  FOR EACH ROW EXECUTE FUNCTION app.team_reports_to_no_cycle();--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.proposal_versions_unedited() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'a sent proposal version is never edited'
    USING ERRCODE = 'check_violation', CONSTRAINT = 'proposal_versions_unedited';
END;
$$;--> statement-breakpoint
CREATE TRIGGER "proposal_versions_unedited" BEFORE UPDATE ON "proposal_versions"
  FOR EACH ROW EXECUTE FUNCTION app.proposal_versions_unedited();
