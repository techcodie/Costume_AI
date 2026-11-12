-- 0094 · A workshop's own details: the tailor profile's hero and Profile tab.
--
-- The approved design opens every tailor into a full profile — a cover image,
-- a workshop walkthrough, a tagline, the master tailor, team size, founding
-- year, speciality, address, website and branches, and a row of tags on the
-- library tile. 0072 stored a name, a kind, contact fields and a standing.
-- This adds the rest, ADDITIVELY: every new column on `vendors` is nullable,
-- nothing existing is rewritten, and two new tables hold the lists.
--
-- ── NOTHING HERE IS A CLAIM ABOUT THE BUSINESS ──
--
-- Every field is what the team typed. There is still no `verified`, no rating
-- column and no score (0072's header). A rating is computed from the team's
-- own reviews (0095) and always says whose they are.
--
-- ── A VIDEO IS A LINK, NOT AN UPLOAD ──
--
-- The design shows a "workshop walkthrough" video. Hosting video is a storage
-- and moderation commitment nothing else here makes, so it is an https link the
-- team adds, opened in a new tab. https only: a link a browser would open in
-- the clear is refused at the table.
--
-- ── THE COVER IS AN UPLOADED IMAGE, DERIVED KEY ──
--
-- The same sequence as moodboard images: the browser uploads to a presigned
-- URL, the server derives the key from the authenticated org, the production
-- and the sha256, and checks the object exists. The three columns travel
-- together — all set, or none — so a half-recorded cover cannot exist.
--
-- ── FOUNDED YEAR: A FIXED UPPER BOUND HERE, "NOT IN THE FUTURE" IN THE API ──
--
-- A CHECK that read now() would not be immutable: a row valid today could be
-- refused by a dump restored next year. The table refuses the absurd (before
-- 1800, after 2100); the API refuses a year after the current one.
--
-- ── TWO NEW KINDS ──
--
-- The design's tailor library filters by Raw materials and Factories, which
-- 0072's vocabulary could not represent. `vendors_kind_valid` is dropped and
-- recreated with the full list, old values first and unchanged.

ALTER TABLE "vendors" ADD COLUMN "tagline" text;--> statement-breakpoint
ALTER TABLE "vendors" ADD COLUMN "speciality" text;--> statement-breakpoint
ALTER TABLE "vendors" ADD COLUMN "master_tailor" text;--> statement-breakpoint
ALTER TABLE "vendors" ADD COLUMN "team_size" integer;--> statement-breakpoint
ALTER TABLE "vendors" ADD COLUMN "founded_year" integer;--> statement-breakpoint
ALTER TABLE "vendors" ADD COLUMN "address" text;--> statement-breakpoint
ALTER TABLE "vendors" ADD COLUMN "website" text;--> statement-breakpoint
ALTER TABLE "vendors" ADD COLUMN "video_url" text;--> statement-breakpoint
ALTER TABLE "vendors" ADD COLUMN "video_set_by" uuid;--> statement-breakpoint
ALTER TABLE "vendors" ADD COLUMN "video_set_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "vendors" ADD COLUMN "cover_storage_key" text;--> statement-breakpoint
ALTER TABLE "vendors" ADD COLUMN "cover_sha256" text;--> statement-breakpoint
ALTER TABLE "vendors" ADD COLUMN "cover_media_type" text;--> statement-breakpoint

ALTER TABLE "vendors" ADD CONSTRAINT "vendors_video_set_by_users_id_fk"
  FOREIGN KEY ("video_set_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint

-- Every nullable column decides NULL first, with a total predicate.
ALTER TABLE "vendors" ADD CONSTRAINT "vendors_tagline_usable" CHECK (
  "tagline" IS NULL OR (btrim("tagline") <> '' AND length("tagline") <= 120)
);--> statement-breakpoint
ALTER TABLE "vendors" ADD CONSTRAINT "vendors_speciality_usable" CHECK (
  "speciality" IS NULL OR (btrim("speciality") <> '' AND length("speciality") <= 1000)
);--> statement-breakpoint
ALTER TABLE "vendors" ADD CONSTRAINT "vendors_master_tailor_usable" CHECK (
  "master_tailor" IS NULL OR (btrim("master_tailor") <> '' AND length("master_tailor") <= 120)
);--> statement-breakpoint
ALTER TABLE "vendors" ADD CONSTRAINT "vendors_team_size_in_range" CHECK (
  "team_size" IS NULL OR "team_size" BETWEEN 1 AND 10000
);--> statement-breakpoint
ALTER TABLE "vendors" ADD CONSTRAINT "vendors_founded_year_in_range" CHECK (
  "founded_year" IS NULL OR "founded_year" BETWEEN 1800 AND 2100
);--> statement-breakpoint
ALTER TABLE "vendors" ADD CONSTRAINT "vendors_address_usable" CHECK (
  "address" IS NULL OR (btrim("address") <> '' AND length("address") <= 300)
);--> statement-breakpoint
ALTER TABLE "vendors" ADD CONSTRAINT "vendors_website_is_https" CHECK (
  "website" IS NULL OR ("website" ~ '^https://[^[:space:]]+$' AND length("website") <= 300)
);--> statement-breakpoint
-- A video link names who added it and when — the hero says so.
ALTER TABLE "vendors" ADD CONSTRAINT "vendors_video_is_https_and_attributed" CHECK (
  ("video_url" IS NULL AND "video_set_by" IS NULL AND "video_set_at" IS NULL)
  OR ("video_url" IS NOT NULL AND "video_set_by" IS NOT NULL AND "video_set_at" IS NOT NULL
      AND "video_url" ~ '^https://[^[:space:]]+$' AND length("video_url") <= 300)
);--> statement-breakpoint
-- All three, or none. The media types are the moodboard upload's.
ALTER TABLE "vendors" ADD CONSTRAINT "vendors_cover_is_whole" CHECK (
  ("cover_storage_key" IS NULL AND "cover_sha256" IS NULL AND "cover_media_type" IS NULL)
  OR ("cover_storage_key" IS NOT NULL AND "cover_sha256" IS NOT NULL AND "cover_media_type" IS NOT NULL
      AND "cover_sha256" ~ '^[0-9a-f]{64}$'
      AND "cover_media_type" IN ('image/png','image/jpeg','image/webp','image/gif'))
);--> statement-breakpoint

ALTER TABLE "vendors" DROP CONSTRAINT "vendors_kind_valid";--> statement-breakpoint
ALTER TABLE "vendors" ADD CONSTRAINT "vendors_kind_valid" CHECK (
  "kind" IN ('tailor','fabric','rental','embroidery','dyer','other','raw_material','factory')
);--> statement-breakpoint

-- ── BRANCHES: a workshop in more than one place ──
CREATE TABLE "vendor_branches" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"vendor_id" uuid NOT NULL,
	"label" text NOT NULL,
	"address" text,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "vendor_branches_label_usable"
	  CHECK (btrim("label") <> '' AND length("label") <= 80),
	CONSTRAINT "vendor_branches_address_usable"
	  CHECK ("address" IS NULL OR (btrim("address") <> '' AND length("address") <= 300))
);--> statement-breakpoint
ALTER TABLE "vendor_branches" ADD CONSTRAINT "vendor_branches_org_id_orgs_id_fk"
  FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "vendor_branches" ADD CONSTRAINT "vendor_branches_vendor_id_vendors_id_fk"
  FOREIGN KEY ("vendor_id") REFERENCES "vendors"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "vendor_branches" ADD CONSTRAINT "vendor_branches_created_by_users_id_fk"
  FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
CREATE INDEX "vendor_branches_vendor_idx" ON "vendor_branches" ("vendor_id");--> statement-breakpoint

-- ── TAGS: the team's words for what a workshop does ──
-- Unique per vendor, case-insensitively, so "Military" and "military" are one tag.
CREATE TABLE "vendor_tags" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"vendor_id" uuid NOT NULL,
	"tag" text NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "vendor_tags_tag_usable"
	  CHECK (btrim("tag") <> '' AND length("tag") <= 40)
);--> statement-breakpoint
ALTER TABLE "vendor_tags" ADD CONSTRAINT "vendor_tags_org_id_orgs_id_fk"
  FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "vendor_tags" ADD CONSTRAINT "vendor_tags_vendor_id_vendors_id_fk"
  FOREIGN KEY ("vendor_id") REFERENCES "vendors"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "vendor_tags" ADD CONSTRAINT "vendor_tags_created_by_users_id_fk"
  FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
CREATE UNIQUE INDEX "vendor_tags_one_per_vendor" ON "vendor_tags" ("vendor_id", lower("tag"));--> statement-breakpoint

ALTER TABLE "vendor_branches" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "vendor_branches" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "vendor_branches_org_isolation" ON "vendor_branches" FOR ALL
  USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint
ALTER TABLE "vendor_tags" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "vendor_tags" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "vendor_tags_org_isolation" ON "vendor_tags" FOR ALL
  USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());
