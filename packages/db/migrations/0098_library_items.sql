-- 0098 · The shared image library.
--
-- The design has a dozen screens that are "a grid of images, each with a name
-- and a few fields": a tailor's catalogue and capabilities, request reference
-- photos, a closet, styling saves, hair and make-up references, prints, styles,
-- posts, portfolios, listings. One table holds every one of them, told apart by
-- `library`, so the upload, the image serving and the validation are written
-- once.
--
-- ── WHO OWNS AN ITEM ──
--
-- Owner columns are nullable foreign keys, each added by the migration that
-- creates the table it points to. This one adds `vendor_id`, for the two
-- libraries the tailor profile needs: `vendor_work` (Catalogue · Past work) and
-- `vendor_capability` (Moodboard · what this workshop can make). A CHECK per
-- library says which owner must be set (`library_items_owner_matches_library`);
-- extending the list means dropping and recreating that CHECK, with a test that
-- every earlier value still passes.
--
-- ── THE IMAGE IS OPTIONAL, AND WHOLE ──
--
-- An item may have no image yet (the screen draws a line drawing instead, never
-- a stock photograph). Where it has one, key, digest, media type and size travel
-- together. The key is derived by the server from the org, the production and
-- the sha256 — never accepted from a client (CLAUDE.md, storage tier).
CREATE TABLE "library_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"library" text NOT NULL,
	"vendor_id" uuid,
	"title" text NOT NULL,
	"category" text,
	"year" integer,
	"note" text,
	"storage_key" text,
	"sha256" text,
	"media_type" text,
	"byte_size" integer,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "library_items_library_valid"
	  CHECK ("library" IN ('vendor_work','vendor_capability')),
	CONSTRAINT "library_items_owner_matches_library" CHECK (
	  "library" NOT IN ('vendor_work','vendor_capability') OR "vendor_id" IS NOT NULL
	),
	CONSTRAINT "library_items_title_usable"
	  CHECK (btrim("title") <> '' AND length("title") <= 120),
	CONSTRAINT "library_items_category_usable"
	  CHECK ("category" IS NULL OR (btrim("category") <> '' AND length("category") <= 60)),
	CONSTRAINT "library_items_year_in_range"
	  CHECK ("year" IS NULL OR "year" BETWEEN 1800 AND 2100),
	CONSTRAINT "library_items_note_usable"
	  CHECK ("note" IS NULL OR (btrim("note") <> '' AND length("note") <= 1000)),
	CONSTRAINT "library_items_image_is_whole" CHECK (
	  ("storage_key" IS NULL AND "sha256" IS NULL AND "media_type" IS NULL AND "byte_size" IS NULL)
	  OR ("storage_key" IS NOT NULL AND "sha256" IS NOT NULL AND "media_type" IS NOT NULL
	      AND "byte_size" IS NOT NULL AND "sha256" ~ '^[0-9a-f]{64}$' AND "byte_size" > 0
	      AND "media_type" IN ('image/png','image/jpeg','image/webp','image/gif'))
	)
);--> statement-breakpoint
ALTER TABLE "library_items" ADD CONSTRAINT "library_items_org_id_orgs_id_fk"
  FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "library_items" ADD CONSTRAINT "library_items_vendor_id_vendors_id_fk"
  FOREIGN KEY ("vendor_id") REFERENCES "vendors"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "library_items" ADD CONSTRAINT "library_items_created_by_users_id_fk"
  FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
CREATE INDEX "library_items_vendor_idx" ON "library_items" ("vendor_id", "library");--> statement-breakpoint
ALTER TABLE "library_items" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "library_items" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "library_items_org_isolation" ON "library_items" FOR ALL
  USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());
