-- 0104 · Designer Home, part 1: research notes, personal clients, brands,
-- shop bookmarks, saved articles, and a closet.
--
-- The approved design's Designer Home is a designer's own workspace across
-- productions. These are the records its first screens stand on. Each is a
-- row a person typed; nothing here is fetched, scraped or generated.
--
-- ── RESEARCH NOTES ARE PRIVATE TO THEIR AUTHOR ──
--
-- The design's "Private AI Research" is, by decision D2, a notes composer: the
-- AI half is a disabled "not connected yet" control. RLS scopes notes to the
-- org like every table; the API scopes them further to the member who wrote
-- them, on every read and write. A note can be tagged to a production.
--
-- ── LISTS ARE text[], NEVER NULL ──
--
-- Tags, sources and categories are NOT NULL text[] defaulting to the empty list,
-- so "no tags" has one spelling and a CHECK over the array cannot go UNKNOWN.
-- Each list is bounded and refuses an empty-string item; the API trims and
-- deduplicates before writing.
--
-- ── NO REAL BUSINESSES IN THE DATA ──
--
-- The design names real fashion houses and real shops. None is copied: brands
-- and bookmarks are what a designer adds, and the demo seed invents its own.
--
-- ── THE CLOSET IS A library_items LIST ──
--
-- `closet` joins the shared image library (0098), owned by nobody but the org
-- — a designer's reference pieces — with a new nullable `brand` column. Its
-- category, when given, is from the closet's own small vocabulary.
CREATE TABLE "research_notes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"project_id" uuid,
	"title" text NOT NULL,
	"body" text,
	"sources" text[] DEFAULT '{}' NOT NULL,
	"tags" text[] DEFAULT '{}' NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "research_notes_title_usable" CHECK (btrim("title") <> '' AND length("title") <= 200),
	CONSTRAINT "research_notes_body_usable"
	  CHECK ("body" IS NULL OR (btrim("body") <> '' AND length("body") <= 20000)),
	CONSTRAINT "research_notes_sources_bounded" CHECK (cardinality("sources") <= 20 AND array_position("sources", '') IS NULL),
	CONSTRAINT "research_notes_tags_bounded" CHECK (cardinality("tags") <= 20 AND array_position("tags", '') IS NULL)
);--> statement-breakpoint
ALTER TABLE "research_notes" ADD CONSTRAINT "research_notes_org_id_orgs_id_fk"
  FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "research_notes" ADD CONSTRAINT "research_notes_created_by_users_id_fk"
  FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
ALTER TABLE "research_notes" ADD CONSTRAINT "research_notes_project_id_projects_id_fk"
  FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE set null;--> statement-breakpoint
CREATE INDEX "research_notes_author_idx" ON "research_notes" ("created_by");--> statement-breakpoint
CREATE TABLE "personal_clients" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"name" text NOT NULL,
	"focus" text,
	"city" text,
	"email" text,
	"phone" text,
	"note" text,
	"performer_id" uuid,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "personal_clients_name_usable" CHECK (btrim("name") <> '' AND length("name") <= 120),
	CONSTRAINT "personal_clients_focus_usable"
	  CHECK ("focus" IS NULL OR (btrim("focus") <> '' AND length("focus") <= 120)),
	CONSTRAINT "personal_clients_city_usable"
	  CHECK ("city" IS NULL OR (btrim("city") <> '' AND length("city") <= 120)),
	CONSTRAINT "personal_clients_email_shape"
	  CHECK ("email" IS NULL OR "email" ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'),
	CONSTRAINT "personal_clients_phone_usable"
	  CHECK ("phone" IS NULL OR (btrim("phone") <> '' AND length("phone") <= 60)),
	CONSTRAINT "personal_clients_note_usable"
	  CHECK ("note" IS NULL OR (btrim("note") <> '' AND length("note") <= 1000))
);--> statement-breakpoint
ALTER TABLE "personal_clients" ADD CONSTRAINT "personal_clients_org_id_orgs_id_fk"
  FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "personal_clients" ADD CONSTRAINT "personal_clients_created_by_users_id_fk"
  FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
ALTER TABLE "personal_clients" ADD CONSTRAINT "personal_clients_performer_id_performers_id_fk"
  FOREIGN KEY ("performer_id") REFERENCES "performers"("id") ON DELETE set null;--> statement-breakpoint
CREATE TABLE "brands" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"name" text NOT NULL,
	"city" text,
	"since_year" integer,
	"description" text,
	"categories" text[] DEFAULT '{}' NOT NULL,
	"favourite" boolean DEFAULT false NOT NULL,
	"storage_key" text,
	"sha256" text,
	"media_type" text,
	"byte_size" integer,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "brands_name_usable" CHECK (btrim("name") <> '' AND length("name") <= 120),
	CONSTRAINT "brands_city_usable"
	  CHECK ("city" IS NULL OR (btrim("city") <> '' AND length("city") <= 120)),
	CONSTRAINT "brands_since_in_range" CHECK ("since_year" IS NULL OR "since_year" BETWEEN 1800 AND 2100),
	CONSTRAINT "brands_description_usable"
	  CHECK ("description" IS NULL OR (btrim("description") <> '' AND length("description") <= 1000)),
	CONSTRAINT "brands_categories_bounded" CHECK (cardinality("categories") <= 12 AND array_position("categories", '') IS NULL),
	CONSTRAINT "brands_logo_is_whole" CHECK (
	  ("storage_key" IS NULL AND "sha256" IS NULL AND "media_type" IS NULL AND "byte_size" IS NULL)
	  OR ("storage_key" IS NOT NULL AND "sha256" IS NOT NULL AND "media_type" IS NOT NULL AND "byte_size" IS NOT NULL
	      AND "sha256" ~ '^[0-9a-f]{64}$' AND "byte_size" > 0
	      AND "media_type" IN ('image/png','image/jpeg','image/webp','image/gif'))
	)
);--> statement-breakpoint
ALTER TABLE "brands" ADD CONSTRAINT "brands_org_id_orgs_id_fk"
  FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "brands" ADD CONSTRAINT "brands_created_by_users_id_fk"
  FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
CREATE TABLE "brand_productions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"brand_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
ALTER TABLE "brand_productions" ADD CONSTRAINT "brand_productions_org_id_orgs_id_fk"
  FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "brand_productions" ADD CONSTRAINT "brand_productions_created_by_users_id_fk"
  FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
ALTER TABLE "brand_productions" ADD CONSTRAINT "brand_productions_brand_id_brands_id_fk"
  FOREIGN KEY ("brand_id") REFERENCES "brands"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "brand_productions" ADD CONSTRAINT "brand_productions_project_id_projects_id_fk"
  FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE cascade;--> statement-breakpoint
CREATE UNIQUE INDEX "brand_productions_once" ON "brand_productions" ("brand_id", "project_id");--> statement-breakpoint
CREATE TABLE "shop_bookmarks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"name" text NOT NULL,
	"url" text NOT NULL,
	"description" text,
	"tags" text[] DEFAULT '{}' NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "shop_bookmarks_name_usable" CHECK (btrim("name") <> '' AND length("name") <= 120),
	CONSTRAINT "shop_bookmarks_url_is_https" CHECK ("url" ~ '^https://[^[:space:]]+$' AND length("url") <= 500),
	CONSTRAINT "shop_bookmarks_description_usable"
	  CHECK ("description" IS NULL OR (btrim("description") <> '' AND length("description") <= 500)),
	CONSTRAINT "shop_bookmarks_tags_bounded" CHECK (cardinality("tags") <= 12 AND array_position("tags", '') IS NULL)
);--> statement-breakpoint
ALTER TABLE "shop_bookmarks" ADD CONSTRAINT "shop_bookmarks_org_id_orgs_id_fk"
  FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "shop_bookmarks" ADD CONSTRAINT "shop_bookmarks_created_by_users_id_fk"
  FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
CREATE TABLE "saved_articles" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"project_id" uuid,
	"title" text NOT NULL,
	"url" text NOT NULL,
	"publisher" text,
	"read_minutes" integer,
	"note" text,
	"tags" text[] DEFAULT '{}' NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "saved_articles_title_usable" CHECK (btrim("title") <> '' AND length("title") <= 300),
	CONSTRAINT "saved_articles_url_is_https" CHECK ("url" ~ '^https://[^[:space:]]+$' AND length("url") <= 500),
	CONSTRAINT "saved_articles_publisher_usable"
	  CHECK ("publisher" IS NULL OR (btrim("publisher") <> '' AND length("publisher") <= 120)),
	CONSTRAINT "saved_articles_read_minutes_in_range" CHECK ("read_minutes" IS NULL OR "read_minutes" BETWEEN 1 AND 600),
	CONSTRAINT "saved_articles_note_usable"
	  CHECK ("note" IS NULL OR (btrim("note") <> '' AND length("note") <= 2000)),
	CONSTRAINT "saved_articles_tags_bounded" CHECK (cardinality("tags") <= 12 AND array_position("tags", '') IS NULL)
);--> statement-breakpoint
ALTER TABLE "saved_articles" ADD CONSTRAINT "saved_articles_org_id_orgs_id_fk"
  FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "saved_articles" ADD CONSTRAINT "saved_articles_created_by_users_id_fk"
  FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
ALTER TABLE "saved_articles" ADD CONSTRAINT "saved_articles_project_id_projects_id_fk"
  FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE set null;--> statement-breakpoint
ALTER TABLE "library_items" ADD COLUMN "brand" text;--> statement-breakpoint
ALTER TABLE "library_items" ADD CONSTRAINT "library_items_brand_usable"
  CHECK ("brand" IS NULL OR (btrim("brand") <> '' AND length("brand") <= 120));--> statement-breakpoint
ALTER TABLE "library_items" DROP CONSTRAINT "library_items_library_valid";--> statement-breakpoint
ALTER TABLE "library_items" ADD CONSTRAINT "library_items_library_valid"
  CHECK ("library" IN ('vendor_work','vendor_capability','request_ref','closet'));--> statement-breakpoint
ALTER TABLE "library_items" ADD CONSTRAINT "library_items_closet_category_valid" CHECK (
  "library" <> 'closet' OR "category" IS NULL
  OR "category" IN ('outerwear','top','bottom','dress','footwear','accessory','other')
);--> statement-breakpoint
ALTER TABLE "research_notes" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "research_notes" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "research_notes_org_isolation" ON "research_notes" FOR ALL
  USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint
ALTER TABLE "personal_clients" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "personal_clients" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "personal_clients_org_isolation" ON "personal_clients" FOR ALL
  USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint
ALTER TABLE "brands" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "brands" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "brands_org_isolation" ON "brands" FOR ALL
  USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint
ALTER TABLE "brand_productions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "brand_productions" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "brand_productions_org_isolation" ON "brand_productions" FOR ALL
  USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint
ALTER TABLE "shop_bookmarks" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "shop_bookmarks" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "shop_bookmarks_org_isolation" ON "shop_bookmarks" FOR ALL
  USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint
ALTER TABLE "saved_articles" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "saved_articles" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "saved_articles_org_isolation" ON "saved_articles" FOR ALL
  USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());
