-- 0109 · Graphic Designers (creative talent and jobs) and the Marketplace.
--
-- ── talent_profiles and talent_jobs ──
--
-- People the team works with for graphic, surface, jacquard, pattern and video
-- work. The rate note is shown verbatim, as it was quoted to the team; nothing
-- here is "verified". Portfolio images are `library_items` (`portfolio`) owned
-- by the profile. A job may name who is doing it; Hire is a job with them.
--
-- ── reviews: a vendor OR a talent profile, exactly one ──
--
-- `reviews_subject_is_set` is replaced by `reviews_subject_is_one`. Every
-- existing review names a vendor and no talent, so every existing row passes;
-- the constraint test inserts both shapes and the two bad ones.
--
-- ── market_listings, market_enquiries, market_saves ──
--
-- Listings are posted by members of this organisation; the price and the badge
-- are the seller's own statement. There is no payment: an enquiry goes to the
-- seller (the listing's author), who reads it in an inbox. A save is one per
-- person per listing. Listing images are `library_items` (`listing`).
CREATE TABLE "talent_profiles" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"name" text NOT NULL,
	"role" text NOT NULL,
	"headline" text,
	"skills" text[] DEFAULT '{}'::text[] NOT NULL,
	"rate_note" text,
	"city" text,
	"email" text,
	"phone" text,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "talent_profiles_name_usable" CHECK (btrim("name") <> '' AND length("name") <= 120),
	CONSTRAINT "talent_profiles_role_valid" CHECK ("role" IN ('graphic_design','surface_design','jacquard','pattern_making','video_editing','other')),
	CONSTRAINT "talent_profiles_headline_usable" CHECK ("headline" IS NULL OR (btrim("headline") <> '' AND length("headline") <= 120)),
	CONSTRAINT "talent_profiles_skills_bounded" CHECK (cardinality("skills") <= 12),
	CONSTRAINT "talent_profiles_rate_usable" CHECK ("rate_note" IS NULL OR (btrim("rate_note") <> '' AND length("rate_note") <= 80)),
	CONSTRAINT "talent_profiles_city_usable" CHECK ("city" IS NULL OR (btrim("city") <> '' AND length("city") <= 120)),
	CONSTRAINT "talent_profiles_email_shape" CHECK ("email" IS NULL OR ("email" ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' AND length("email") <= 200)),
	CONSTRAINT "talent_profiles_phone_usable" CHECK ("phone" IS NULL OR (btrim("phone") <> '' AND length("phone") <= 60))
);--> statement-breakpoint
ALTER TABLE "talent_profiles" ADD CONSTRAINT "talent_profiles_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "talent_profiles" ADD CONSTRAINT "talent_profiles_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
CREATE TABLE "talent_jobs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"title" text NOT NULL,
	"brief" text,
	"role" text NOT NULL,
	"budget_note" text,
	"status" text DEFAULT 'open' NOT NULL,
	"talent_id" uuid,
	"project_id" uuid,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "talent_jobs_title_usable" CHECK (btrim("title") <> '' AND length("title") <= 200),
	CONSTRAINT "talent_jobs_brief_usable" CHECK ("brief" IS NULL OR (btrim("brief") <> '' AND length("brief") <= 4000)),
	CONSTRAINT "talent_jobs_role_valid" CHECK ("role" IN ('graphic_design','surface_design','jacquard','pattern_making','video_editing','other')),
	CONSTRAINT "talent_jobs_budget_usable" CHECK ("budget_note" IS NULL OR (btrim("budget_note") <> '' AND length("budget_note") <= 80)),
	CONSTRAINT "talent_jobs_status_valid" CHECK ("status" IN ('open','in_progress','closed')),
	-- In progress means somebody is doing it.
	CONSTRAINT "talent_jobs_in_progress_has_talent" CHECK ("status" <> 'in_progress' OR "talent_id" IS NOT NULL)
);--> statement-breakpoint
ALTER TABLE "talent_jobs" ADD CONSTRAINT "talent_jobs_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "talent_jobs" ADD CONSTRAINT "talent_jobs_talent_fk" FOREIGN KEY ("talent_id") REFERENCES "talent_profiles"("id") ON DELETE set null;--> statement-breakpoint
ALTER TABLE "talent_jobs" ADD CONSTRAINT "talent_jobs_project_fk" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE set null;--> statement-breakpoint
ALTER TABLE "talent_jobs" ADD CONSTRAINT "talent_jobs_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
ALTER TABLE "reviews" ADD COLUMN "talent_id" uuid;--> statement-breakpoint
ALTER TABLE "reviews" ADD CONSTRAINT "reviews_talent_fk" FOREIGN KEY ("talent_id") REFERENCES "talent_profiles"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "reviews" DROP CONSTRAINT "reviews_subject_is_set";--> statement-breakpoint
ALTER TABLE "reviews" ADD CONSTRAINT "reviews_subject_is_one" CHECK (
  ("vendor_id" IS NOT NULL AND "talent_id" IS NULL) OR ("vendor_id" IS NULL AND "talent_id" IS NOT NULL)
);--> statement-breakpoint
CREATE UNIQUE INDEX "reviews_one_per_member_per_talent" ON "reviews" ("created_by", "talent_id") WHERE "talent_id" IS NOT NULL;--> statement-breakpoint
CREATE TABLE "market_listings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"title" text NOT NULL,
	"description" text,
	"maker" text,
	"material" text,
	"price_minor" bigint NOT NULL,
	"currency" text NOT NULL,
	"sizes" text[] DEFAULT '{}'::text[] NOT NULL,
	"category" text NOT NULL,
	"badge" text,
	"status" text DEFAULT 'draft' NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "market_listings_title_usable" CHECK (btrim("title") <> '' AND length("title") <= 200),
	CONSTRAINT "market_listings_description_usable" CHECK ("description" IS NULL OR (btrim("description") <> '' AND length("description") <= 4000)),
	CONSTRAINT "market_listings_maker_usable" CHECK ("maker" IS NULL OR (btrim("maker") <> '' AND length("maker") <= 120)),
	CONSTRAINT "market_listings_material_usable" CHECK ("material" IS NULL OR (btrim("material") <> '' AND length("material") <= 120)),
	CONSTRAINT "market_listings_price_non_negative" CHECK ("price_minor" >= 0),
	CONSTRAINT "market_listings_currency_shape" CHECK ("currency" ~ '^[A-Z]{3}$'),
	CONSTRAINT "market_listings_sizes_bounded" CHECK (cardinality("sizes") <= 20),
	CONSTRAINT "market_listings_category_valid" CHECK ("category" IN ('period','modern','bridal','heritage','embroidered','other')),
	CONSTRAINT "market_listings_badge_valid" CHECK ("badge" IS NULL OR "badge" IN ('film_used','limited','heritage','sustainable','new','military','bridal')),
	CONSTRAINT "market_listings_status_valid" CHECK ("status" IN ('draft','listed','sold','withdrawn'))
);--> statement-breakpoint
ALTER TABLE "market_listings" ADD CONSTRAINT "market_listings_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "market_listings" ADD CONSTRAINT "market_listings_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
CREATE TABLE "market_enquiries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"listing_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"message" text NOT NULL,
	"contact_name" text NOT NULL,
	"contact_email" text NOT NULL,
	"status" text DEFAULT 'new' NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "market_enquiries_kind_valid" CHECK ("kind" IN ('buy','custom')),
	CONSTRAINT "market_enquiries_message_usable" CHECK (btrim("message") <> '' AND length("message") <= 2000),
	CONSTRAINT "market_enquiries_contact_usable" CHECK (btrim("contact_name") <> '' AND length("contact_name") <= 120),
	CONSTRAINT "market_enquiries_email_shape" CHECK ("contact_email" ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' AND length("contact_email") <= 200),
	CONSTRAINT "market_enquiries_status_valid" CHECK ("status" IN ('new','replied','closed'))
);--> statement-breakpoint
ALTER TABLE "market_enquiries" ADD CONSTRAINT "market_enquiries_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "market_enquiries" ADD CONSTRAINT "market_enquiries_listing_fk" FOREIGN KEY ("listing_id") REFERENCES "market_listings"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "market_enquiries" ADD CONSTRAINT "market_enquiries_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
CREATE TABLE "market_saves" (
	"listing_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"org_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "market_saves_pk" PRIMARY KEY ("listing_id", "user_id")
);--> statement-breakpoint
ALTER TABLE "market_saves" ADD CONSTRAINT "market_saves_listing_fk" FOREIGN KEY ("listing_id") REFERENCES "market_listings"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "market_saves" ADD CONSTRAINT "market_saves_user_fk" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "market_saves" ADD CONSTRAINT "market_saves_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "library_items" ADD COLUMN "talent_id" uuid;--> statement-breakpoint
ALTER TABLE "library_items" ADD COLUMN "listing_id" uuid;--> statement-breakpoint
ALTER TABLE "library_items" ADD CONSTRAINT "library_items_talent_fk" FOREIGN KEY ("talent_id") REFERENCES "talent_profiles"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "library_items" ADD CONSTRAINT "library_items_listing_fk" FOREIGN KEY ("listing_id") REFERENCES "market_listings"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "library_items" DROP CONSTRAINT "library_items_library_valid";--> statement-breakpoint
ALTER TABLE "library_items" ADD CONSTRAINT "library_items_library_valid"
  CHECK ("library" IN ('vendor_work','vendor_capability','request_ref','closet','m2m','styling','hair_makeup','print','style','portfolio','listing'));--> statement-breakpoint
-- A portfolio image belongs to a talent profile and a listing image to a listing; nothing else carries either.
ALTER TABLE "library_items" ADD CONSTRAINT "library_items_talent_listing_owner" CHECK (
  ("library" <> 'portfolio' OR "talent_id" IS NOT NULL)
  AND ("library" <> 'listing' OR "listing_id" IS NOT NULL)
  AND ("library" = 'portfolio' OR "talent_id" IS NULL)
  AND ("library" = 'listing' OR "listing_id" IS NULL)
);--> statement-breakpoint
ALTER TABLE "talent_profiles" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "talent_profiles" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "talent_profiles_org_isolation" ON "talent_profiles" FOR ALL USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint
ALTER TABLE "talent_jobs" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "talent_jobs" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "talent_jobs_org_isolation" ON "talent_jobs" FOR ALL USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint
ALTER TABLE "market_listings" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "market_listings" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "market_listings_org_isolation" ON "market_listings" FOR ALL USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint
ALTER TABLE "market_enquiries" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "market_enquiries" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "market_enquiries_org_isolation" ON "market_enquiries" FOR ALL USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint
ALTER TABLE "market_saves" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "market_saves" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "market_saves_org_isolation" ON "market_saves" FOR ALL USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());
