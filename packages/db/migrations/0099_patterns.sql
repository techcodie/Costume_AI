-- 0099 · Patterns: a pattern file per garment, optionally for a workshop or a character.
--
-- The tailor profile's Patterns Library and Designer Home's Patterns screen
-- read the same table. A pattern is a FILE — PDF, DXF, SVG, PNG or JPEG, up to
-- 20 MB — and an optional preview image. Files are stored under a key the
-- server derives (org, production, sha256) and only ever served as an
-- attachment with nosniff: an SVG in particular is never rendered inline,
-- because an SVG can carry script.
--
-- ── DXF HAS NO REGISTERED TYPE ──
--
-- Browsers report a DXF as anything from `application/dxf` to an empty string.
-- It is accepted by its file extension and stored as `application/dxf`, so the
-- table's vocabulary stays closed.
CREATE TABLE "patterns" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"name" text NOT NULL,
	"garment" text NOT NULL,
	"version_label" text,
	"vendor_id" uuid,
	"character_id" uuid,
	"file_storage_key" text NOT NULL,
	"file_sha256" text NOT NULL,
	"file_media_type" text NOT NULL,
	"file_byte_size" integer NOT NULL,
	"file_name" text NOT NULL,
	"preview_storage_key" text,
	"preview_sha256" text,
	"preview_media_type" text,
	"preview_byte_size" integer,
	"note" text,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "patterns_name_usable" CHECK (btrim("name") <> '' AND length("name") <= 120),
	CONSTRAINT "patterns_garment_valid" CHECK ("garment" IN
	  ('coat','jacket','shirt','trouser','skirt','dress','vest','cape','blouse','kurta','other')),
	CONSTRAINT "patterns_version_usable"
	  CHECK ("version_label" IS NULL OR (btrim("version_label") <> '' AND length("version_label") <= 20)),
	CONSTRAINT "patterns_file_is_allowed" CHECK (
	  "file_sha256" ~ '^[0-9a-f]{64}$' AND "file_byte_size" > 0 AND "file_byte_size" <= 20971520
	  AND "file_media_type" IN ('application/pdf','application/dxf','image/svg+xml','image/png','image/jpeg')
	),
	CONSTRAINT "patterns_file_name_usable"
	  CHECK (btrim("file_name") <> '' AND length("file_name") <= 200),
	CONSTRAINT "patterns_preview_image_is_whole" CHECK (
	  ("preview_storage_key" IS NULL AND "preview_sha256" IS NULL AND "preview_media_type" IS NULL AND "preview_byte_size" IS NULL)
	  OR ("preview_storage_key" IS NOT NULL AND "preview_sha256" IS NOT NULL AND "preview_media_type" IS NOT NULL
	      AND "preview_byte_size" IS NOT NULL AND "preview_sha256" ~ '^[0-9a-f]{64}$' AND "preview_byte_size" > 0
	      AND "preview_media_type" IN ('image/png','image/jpeg','image/webp','image/gif'))
	),
	CONSTRAINT "patterns_note_usable"
	  CHECK ("note" IS NULL OR (btrim("note") <> '' AND length("note") <= 1000))
);--> statement-breakpoint
ALTER TABLE "patterns" ADD CONSTRAINT "patterns_org_id_orgs_id_fk"
  FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "patterns" ADD CONSTRAINT "patterns_created_by_users_id_fk"
  FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
ALTER TABLE "patterns" ADD CONSTRAINT "patterns_vendor_id_vendors_id_fk"
  FOREIGN KEY ("vendor_id") REFERENCES "vendors"("id") ON DELETE set null;--> statement-breakpoint
ALTER TABLE "patterns" ADD CONSTRAINT "patterns_character_id_characters_id_fk"
  FOREIGN KEY ("character_id") REFERENCES "characters"("id") ON DELETE set null;--> statement-breakpoint
CREATE INDEX "patterns_vendor_idx" ON "patterns" ("vendor_id");--> statement-breakpoint
ALTER TABLE "patterns" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "patterns" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "patterns_org_isolation" ON "patterns" FOR ALL
  USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());
