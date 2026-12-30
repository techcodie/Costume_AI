-- Client Directory, Vendor Directory and My Contacts (sir's prototype): one list, told apart by category, so a
-- contact moves between them without being copied. Every nullable column's CHECK decides NULL first.
CREATE TABLE "directory_contacts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"category" text NOT NULL,
	"name" text NOT NULL,
	"type" text,
	"segment" text,
	"location" text,
	"team_size" text,
	"description" text,
	"response" text,
	"order_value" text,
	"phone" text,
	"company" text,
	"linkedin" text,
	"instagram" text,
	"facebook" text,
	"youtube" text,
	"indiamart" text,
	"email" text,
	"tags" text[] DEFAULT '{}' NOT NULL,
	"saved" boolean DEFAULT false NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "directory_contacts_name_usable" CHECK (btrim("name") <> '' AND length("name") <= 120),
	CONSTRAINT "directory_contacts_type_usable" CHECK ("type" IS NULL OR (btrim("type") <> '' AND length("type") <= 60)),
	CONSTRAINT "directory_contacts_segment_usable" CHECK ("segment" IS NULL OR (btrim("segment") <> '' AND length("segment") <= 60)),
	CONSTRAINT "directory_contacts_location_usable" CHECK ("location" IS NULL OR (btrim("location") <> '' AND length("location") <= 120)),
	CONSTRAINT "directory_contacts_team_size_usable" CHECK ("team_size" IS NULL OR (btrim("team_size") <> '' AND length("team_size") <= 40)),
	CONSTRAINT "directory_contacts_description_usable" CHECK ("description" IS NULL OR (btrim("description") <> '' AND length("description") <= 1000)),
	CONSTRAINT "directory_contacts_response_usable" CHECK ("response" IS NULL OR (btrim("response") <> '' AND length("response") <= 40)),
	CONSTRAINT "directory_contacts_order_value_usable" CHECK ("order_value" IS NULL OR (btrim("order_value") <> '' AND length("order_value") <= 40)),
	CONSTRAINT "directory_contacts_phone_usable" CHECK ("phone" IS NULL OR (btrim("phone") <> '' AND length("phone") <= 60)),
	CONSTRAINT "directory_contacts_company_usable" CHECK ("company" IS NULL OR (btrim("company") <> '' AND length("company") <= 120)),
	CONSTRAINT "directory_contacts_linkedin_is_https" CHECK ("linkedin" IS NULL OR ("linkedin" ~ '^https://' AND length("linkedin") <= 500)),
	CONSTRAINT "directory_contacts_instagram_is_https" CHECK ("instagram" IS NULL OR ("instagram" ~ '^https://' AND length("instagram") <= 500)),
	CONSTRAINT "directory_contacts_facebook_is_https" CHECK ("facebook" IS NULL OR ("facebook" ~ '^https://' AND length("facebook") <= 500)),
	CONSTRAINT "directory_contacts_youtube_is_https" CHECK ("youtube" IS NULL OR ("youtube" ~ '^https://' AND length("youtube") <= 500)),
	CONSTRAINT "directory_contacts_indiamart_is_https" CHECK ("indiamart" IS NULL OR ("indiamart" ~ '^https://' AND length("indiamart") <= 500)),
	CONSTRAINT "directory_contacts_category_valid" CHECK ("category" IN ('client','vendor','own')),
	CONSTRAINT "directory_contacts_email_shape"
	  CHECK ("email" IS NULL OR ("email" ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' AND length("email") <= 200)),
	CONSTRAINT "directory_contacts_tags_bounded"
	  CHECK (cardinality("tags") <= 20 AND array_position("tags", NULL) IS NULL AND array_position("tags", '') IS NULL)
);--> statement-breakpoint
ALTER TABLE "directory_contacts" ADD CONSTRAINT "directory_contacts_org_id_orgs_id_fk"
  FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "directory_contacts" ADD CONSTRAINT "directory_contacts_created_by_users_id_fk"
  FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
CREATE INDEX "directory_contacts_org_category" ON "directory_contacts" ("org_id", "category");--> statement-breakpoint
ALTER TABLE "directory_contacts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "directory_contacts" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "directory_contacts_org_isolation" ON "directory_contacts" FOR ALL
  USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());
