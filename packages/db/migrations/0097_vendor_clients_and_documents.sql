-- 0097 · Other clients, and study materials.
--
-- Two lists on the tailor profile.
--
-- `vendor_clients` — the design's "private clientele": people and productions
-- the workshop also works for, as noted by YOUR team. It is not the tailor's
-- own client book (there is no tailor login, decision D5); every row is
-- attributed to the member who added it.
--
-- `vendor_documents` — the Measurement Guide's "study materials": a link or an
-- uploaded PDF, never both and never neither (`vendor_documents_has_one_source`).
-- A PDF is stored under a key the server derives (org, production, sha256) and
-- is only ever served as an attachment with `nosniff`, never rendered inline.
CREATE TABLE "vendor_clients" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"vendor_id" uuid NOT NULL,
	"name" text NOT NULL,
	"kind" text DEFAULT 'other' NOT NULL,
	"note" text,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "vendor_clients_name_usable"
	  CHECK (btrim("name") <> '' AND length("name") <= 120),
	CONSTRAINT "vendor_clients_kind_valid"
	  CHECK ("kind" IN ('production','personal','other')),
	CONSTRAINT "vendor_clients_note_usable"
	  CHECK ("note" IS NULL OR (btrim("note") <> '' AND length("note") <= 1000))
);--> statement-breakpoint
ALTER TABLE "vendor_clients" ADD CONSTRAINT "vendor_clients_org_id_orgs_id_fk"
  FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "vendor_clients" ADD CONSTRAINT "vendor_clients_vendor_id_vendors_id_fk"
  FOREIGN KEY ("vendor_id") REFERENCES "vendors"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "vendor_clients" ADD CONSTRAINT "vendor_clients_created_by_users_id_fk"
  FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
CREATE INDEX "vendor_clients_vendor_idx" ON "vendor_clients" ("vendor_id");--> statement-breakpoint
CREATE TABLE "vendor_documents" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"vendor_id" uuid NOT NULL,
	"title" text NOT NULL,
	"url" text,
	"storage_key" text,
	"sha256" text,
	"byte_size" integer,
	"filename" text,
	"note" text,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "vendor_documents_title_usable"
	  CHECK (btrim("title") <> '' AND length("title") <= 200),
	CONSTRAINT "vendor_documents_url_is_https"
	  CHECK ("url" IS NULL OR ("url" ~ '^https://[^[:space:]]+$' AND length("url") <= 500)),
	-- Exactly one source: a link, or a whole stored file (key, digest, size).
	CONSTRAINT "vendor_documents_has_one_source" CHECK (
	  ("url" IS NOT NULL AND "storage_key" IS NULL AND "sha256" IS NULL AND "byte_size" IS NULL)
	  OR ("url" IS NULL AND "storage_key" IS NOT NULL AND "sha256" IS NOT NULL AND "byte_size" IS NOT NULL
	      AND "sha256" ~ '^[0-9a-f]{64}$' AND "byte_size" > 0)
	),
	CONSTRAINT "vendor_documents_filename_usable"
	  CHECK ("filename" IS NULL OR (btrim("filename") <> '' AND length("filename") <= 200)),
	CONSTRAINT "vendor_documents_note_usable"
	  CHECK ("note" IS NULL OR (btrim("note") <> '' AND length("note") <= 1000))
);--> statement-breakpoint
ALTER TABLE "vendor_documents" ADD CONSTRAINT "vendor_documents_org_id_orgs_id_fk"
  FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "vendor_documents" ADD CONSTRAINT "vendor_documents_vendor_id_vendors_id_fk"
  FOREIGN KEY ("vendor_id") REFERENCES "vendors"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "vendor_documents" ADD CONSTRAINT "vendor_documents_created_by_users_id_fk"
  FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
CREATE INDEX "vendor_documents_vendor_idx" ON "vendor_documents" ("vendor_id");--> statement-breakpoint
ALTER TABLE "vendor_clients" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "vendor_clients" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "vendor_clients_org_isolation" ON "vendor_clients" FOR ALL
  USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint
ALTER TABLE "vendor_documents" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "vendor_documents" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "vendor_documents_org_isolation" ON "vendor_documents" FOR ALL
  USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());
