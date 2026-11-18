-- 0122 · Update 5, Prompt 5 — operations, houses, people, the cart, briefs and transcripts move to the server.
--
-- What Update 4 still kept in each browser (C.2 rows 17–24): paper bills and
-- bank statements (`lib/billing-preview.ts`), a merchandise design's
-- production details (`MerchProductionPanel.tsx`), a production house's
-- profile (`HouseProfileKept.tsx`), a person's documents, notes and charges
-- (`TalentExtras.tsx`; their messages wait for Prompt 7), the shop's saved
-- pieces and cart (`lib/shop.ts`), image briefs with their markers
-- (`lib/image-briefs.ts`) and video transcripts (`lib/transcripts.ts`).
--
-- ── identity ──
--
-- As in 0120 and 0121: the browser's id is `client_id`, NOT NULL. It is
-- unique per org — or per org AND owner where the owner is the scope of the
-- list (a person's cart and saves, a talent's documents and charges), so two
-- people can each save the same catalogue piece. A record that is one per
-- owner (a design's production details, a house's profile, a talent's notes)
-- carries its owner's id as its client id and a unique index on the owner.
--
-- ── rules kept from Update 4 ──
--
-- A paper bill counts towards nothing until it is recorded on a budget. The
-- prompt drew `recorded_bill_id → the purchase bill`; there is no purchase
-- bill table (purchases are purchase orders and budget expenses) and nothing
-- records a paper bill yet, so the column waits for the prompt that does. A
-- marker number is an identity: `UNIQUE (brief_id, n)`, and `highest_marker`
-- remembers the highest ever given so a removed number is never reused. A
-- transcript outlives its video: `transcripts.video_id` is the one
-- `ON DELETE SET NULL` in Update 5, and the screen says "the video was
-- removed; the transcript is kept". A charge is kept as the person quoted it
-- (`charge_text`), never computed. A bank statement keeps only the last four
-- digits of the account.
CREATE TABLE "paper_bills" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"client_id" text NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"kind" text NOT NULL,
	"party" text,
	"reference" text,
	"bill_on" date,
	"amount_minor" bigint,
	"currency" text DEFAULT 'INR' NOT NULL,
	"category" text,
	"pay_mode" text,
	"paid_by" text,
	"note" text,
	"project_id" uuid,
	"scene_key" text,
	"character_id" uuid,
	"file_id" uuid,
	"file_name" text,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "paper_bills_client_id_usable" CHECK (btrim("client_id") <> '' AND length("client_id") <= 200),
	CONSTRAINT "paper_bills_position_non_negative" CHECK ("position" >= 0),
	CONSTRAINT "paper_bills_kind_valid" CHECK ("kind" IN ('purchase','sales')),
	CONSTRAINT "paper_bills_party_usable" CHECK ("party" IS NULL OR (btrim("party") <> '' AND length("party") <= 200)),
	CONSTRAINT "paper_bills_reference_usable" CHECK ("reference" IS NULL OR (btrim("reference") <> '' AND length("reference") <= 80)),
	CONSTRAINT "paper_bills_amount_minor_non_negative" CHECK ("amount_minor" IS NULL OR "amount_minor" >= 0),
	CONSTRAINT "paper_bills_currency_shape" CHECK ("currency" ~ '^[A-Z]{3}$'),
	CONSTRAINT "paper_bills_category_valid" CHECK ("category" IS NULL OR "category" IN ('Fabric','Trims','Tailoring','Transport','Food','Rentals','Dry-clean','Other')),
	CONSTRAINT "paper_bills_pay_mode_valid" CHECK ("pay_mode" IS NULL OR "pay_mode" IN ('Cash','UPI','Card','Bank transfer','Company account')),
	CONSTRAINT "paper_bills_paid_by_usable" CHECK ("paid_by" IS NULL OR (btrim("paid_by") <> '' AND length("paid_by") <= 120)),
	CONSTRAINT "paper_bills_note_usable" CHECK ("note" IS NULL OR (btrim("note") <> '' AND length("note") <= 2000)),
	CONSTRAINT "paper_bills_scene_key_is_derived" CHECK ("scene_key" IS NULL OR "scene_key" ~ '^(p|m|a):[0-9a-z]+$'),
	CONSTRAINT "paper_bills_file_name_usable" CHECK ("file_name" IS NULL OR (btrim("file_name") <> '' AND length("file_name") <= 255))
);--> statement-breakpoint
ALTER TABLE "paper_bills" ADD CONSTRAINT "paper_bills_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "paper_bills" ADD CONSTRAINT "paper_bills_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
ALTER TABLE "paper_bills" ADD CONSTRAINT "paper_bills_project_id_fk" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "paper_bills" ADD CONSTRAINT "paper_bills_character_id_fk" FOREIGN KEY ("character_id") REFERENCES "characters"("id") ON DELETE set null;--> statement-breakpoint
ALTER TABLE "paper_bills" ADD CONSTRAINT "paper_bills_file_id_fk" FOREIGN KEY ("file_id") REFERENCES "org_files"("id") ON DELETE restrict;--> statement-breakpoint
CREATE UNIQUE INDEX "paper_bills_client_id_unique" ON "paper_bills" ("org_id","client_id");--> statement-breakpoint
ALTER TABLE "paper_bills" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "paper_bills" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "paper_bills_org_isolation" ON "paper_bills" FOR ALL USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint
CREATE TABLE "bank_statements" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"client_id" text NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"bank" text NOT NULL,
	"last4" text,
	"from_on" date,
	"to_on" date,
	"file_id" uuid,
	"file_name" text,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "bank_statements_client_id_usable" CHECK (btrim("client_id") <> '' AND length("client_id") <= 200),
	CONSTRAINT "bank_statements_position_non_negative" CHECK ("position" >= 0),
	CONSTRAINT "bank_statements_bank_usable" CHECK (btrim("bank") <> '' AND length("bank") <= 120),
	CONSTRAINT "bank_statements_last4_shape" CHECK ("last4" IS NULL OR "last4" ~ '^[0-9]{4}$'),
	CONSTRAINT "bank_statements_file_name_usable" CHECK ("file_name" IS NULL OR (btrim("file_name") <> '' AND length("file_name") <= 255)),
	CONSTRAINT "bank_statements_ordered" CHECK ("to_on" IS NULL OR "from_on" IS NULL OR "to_on" >= "from_on")
);--> statement-breakpoint
ALTER TABLE "bank_statements" ADD CONSTRAINT "bank_statements_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "bank_statements" ADD CONSTRAINT "bank_statements_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
ALTER TABLE "bank_statements" ADD CONSTRAINT "bank_statements_file_id_fk" FOREIGN KEY ("file_id") REFERENCES "org_files"("id") ON DELETE restrict;--> statement-breakpoint
CREATE UNIQUE INDEX "bank_statements_client_id_unique" ON "bank_statements" ("org_id","client_id");--> statement-breakpoint
ALTER TABLE "bank_statements" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "bank_statements" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "bank_statements_org_isolation" ON "bank_statements" FOR ALL USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint
CREATE TABLE "merch_design_production" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"client_id" text NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"design_id" uuid NOT NULL,
	"print_type" text,
	"character_id" uuid,
	"scene_key" text,
	"sizes" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"unit_cost_minor" bigint,
	"currency" text DEFAULT 'INR' NOT NULL,
	"lead_time_text" text,
	"notes" text,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "merch_design_production_client_id_usable" CHECK (btrim("client_id") <> '' AND length("client_id") <= 200),
	CONSTRAINT "merch_design_production_position_non_negative" CHECK ("position" >= 0),
	CONSTRAINT "merch_design_production_print_type_usable" CHECK ("print_type" IS NULL OR (btrim("print_type") <> '' AND length("print_type") <= 40)),
	CONSTRAINT "merch_design_production_scene_key_is_derived" CHECK ("scene_key" IS NULL OR "scene_key" ~ '^(p|m|a):[0-9a-z]+$'),
	CONSTRAINT "merch_design_production_sizes_object" CHECK (jsonb_typeof("sizes") = 'object'),
	CONSTRAINT "merch_design_production_unit_cost_minor_non_negative" CHECK ("unit_cost_minor" IS NULL OR "unit_cost_minor" >= 0),
	CONSTRAINT "merch_design_production_currency_shape" CHECK ("currency" ~ '^[A-Z]{3}$'),
	CONSTRAINT "merch_design_production_lead_time_text_usable" CHECK ("lead_time_text" IS NULL OR (btrim("lead_time_text") <> '' AND length("lead_time_text") <= 80)),
	CONSTRAINT "merch_design_production_notes_usable" CHECK ("notes" IS NULL OR (btrim("notes") <> '' AND length("notes") <= 2000))
);--> statement-breakpoint
ALTER TABLE "merch_design_production" ADD CONSTRAINT "merch_design_production_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "merch_design_production" ADD CONSTRAINT "merch_design_production_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
ALTER TABLE "merch_design_production" ADD CONSTRAINT "merch_design_production_design_id_fk" FOREIGN KEY ("design_id") REFERENCES "merchandise_designs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "merch_design_production" ADD CONSTRAINT "merch_design_production_character_id_fk" FOREIGN KEY ("character_id") REFERENCES "characters"("id") ON DELETE set null;--> statement-breakpoint
CREATE UNIQUE INDEX "merch_design_production_client_id_unique" ON "merch_design_production" ("org_id","client_id");--> statement-breakpoint
CREATE UNIQUE INDEX "merch_design_production_design_once" ON "merch_design_production" ("design_id");--> statement-breakpoint
ALTER TABLE "merch_design_production" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "merch_design_production" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "merch_design_production_org_isolation" ON "merch_design_production" FOR ALL USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint
CREATE TABLE "house_profiles" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"client_id" text NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"house_id" uuid NOT NULL,
	"about" text,
	"contact_name" text,
	"contact_role" text,
	"email" text,
	"phone" text,
	"website" text,
	"formats" text[] DEFAULT '{}'::text[] NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "house_profiles_client_id_usable" CHECK (btrim("client_id") <> '' AND length("client_id") <= 200),
	CONSTRAINT "house_profiles_position_non_negative" CHECK ("position" >= 0),
	CONSTRAINT "house_profiles_about_usable" CHECK ("about" IS NULL OR (btrim("about") <> '' AND length("about") <= 4000)),
	CONSTRAINT "house_profiles_contact_name_usable" CHECK ("contact_name" IS NULL OR (btrim("contact_name") <> '' AND length("contact_name") <= 120)),
	CONSTRAINT "house_profiles_contact_role_usable" CHECK ("contact_role" IS NULL OR (btrim("contact_role") <> '' AND length("contact_role") <= 120)),
	CONSTRAINT "house_profiles_email_shape" CHECK ("email" IS NULL OR ("email" ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' AND length("email") <= 200)),
	CONSTRAINT "house_profiles_phone_usable" CHECK ("phone" IS NULL OR (btrim("phone") <> '' AND length("phone") <= 40)),
	CONSTRAINT "house_profiles_website_shape" CHECK ("website" IS NULL OR ("website" ~ '^https://\S+$' AND length("website") <= 500)),
	CONSTRAINT "house_profiles_formats_bounded" CHECK (cardinality("formats") <= 30)
);--> statement-breakpoint
ALTER TABLE "house_profiles" ADD CONSTRAINT "house_profiles_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "house_profiles" ADD CONSTRAINT "house_profiles_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
ALTER TABLE "house_profiles" ADD CONSTRAINT "house_profiles_house_id_fk" FOREIGN KEY ("house_id") REFERENCES "production_houses"("id") ON DELETE cascade;--> statement-breakpoint
CREATE UNIQUE INDEX "house_profiles_client_id_unique" ON "house_profiles" ("org_id","client_id");--> statement-breakpoint
CREATE UNIQUE INDEX "house_profiles_house_once" ON "house_profiles" ("house_id");--> statement-breakpoint
ALTER TABLE "house_profiles" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "house_profiles" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "house_profiles_org_isolation" ON "house_profiles" FOR ALL USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint
CREATE TABLE "talent_documents" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"client_id" text NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"talent_id" uuid NOT NULL,
	"file_id" uuid NOT NULL,
	"file_name" text,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "talent_documents_client_id_usable" CHECK (btrim("client_id") <> '' AND length("client_id") <= 200),
	CONSTRAINT "talent_documents_position_non_negative" CHECK ("position" >= 0),
	CONSTRAINT "talent_documents_file_name_usable" CHECK ("file_name" IS NULL OR (btrim("file_name") <> '' AND length("file_name") <= 255))
);--> statement-breakpoint
ALTER TABLE "talent_documents" ADD CONSTRAINT "talent_documents_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "talent_documents" ADD CONSTRAINT "talent_documents_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
ALTER TABLE "talent_documents" ADD CONSTRAINT "talent_documents_talent_id_fk" FOREIGN KEY ("talent_id") REFERENCES "talent_profiles"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "talent_documents" ADD CONSTRAINT "talent_documents_file_id_fk" FOREIGN KEY ("file_id") REFERENCES "org_files"("id") ON DELETE restrict;--> statement-breakpoint
CREATE UNIQUE INDEX "talent_documents_client_id_unique" ON "talent_documents" ("org_id","talent_id","client_id");--> statement-breakpoint
ALTER TABLE "talent_documents" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "talent_documents" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "talent_documents_org_isolation" ON "talent_documents" FOR ALL USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint
CREATE TABLE "talent_notes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"client_id" text NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"talent_id" uuid NOT NULL,
	"body" text NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "talent_notes_client_id_usable" CHECK (btrim("client_id") <> '' AND length("client_id") <= 200),
	CONSTRAINT "talent_notes_position_non_negative" CHECK ("position" >= 0),
	CONSTRAINT "talent_notes_body_usable" CHECK (btrim("body") <> '' AND length("body") <= 20000)
);--> statement-breakpoint
ALTER TABLE "talent_notes" ADD CONSTRAINT "talent_notes_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "talent_notes" ADD CONSTRAINT "talent_notes_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
ALTER TABLE "talent_notes" ADD CONSTRAINT "talent_notes_talent_id_fk" FOREIGN KEY ("talent_id") REFERENCES "talent_profiles"("id") ON DELETE cascade;--> statement-breakpoint
CREATE UNIQUE INDEX "talent_notes_client_id_unique" ON "talent_notes" ("org_id","client_id");--> statement-breakpoint
CREATE UNIQUE INDEX "talent_notes_talent_once" ON "talent_notes" ("talent_id");--> statement-breakpoint
ALTER TABLE "talent_notes" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "talent_notes" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "talent_notes_org_isolation" ON "talent_notes" FOR ALL USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint
CREATE TABLE "talent_charges" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"client_id" text NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"talent_id" uuid NOT NULL,
	"service" text NOT NULL,
	"unit" text,
	"charge_text" text,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "talent_charges_client_id_usable" CHECK (btrim("client_id") <> '' AND length("client_id") <= 200),
	CONSTRAINT "talent_charges_position_non_negative" CHECK ("position" >= 0),
	CONSTRAINT "talent_charges_service_usable" CHECK (btrim("service") <> '' AND length("service") <= 120),
	CONSTRAINT "talent_charges_unit_usable" CHECK ("unit" IS NULL OR (btrim("unit") <> '' AND length("unit") <= 60)),
	CONSTRAINT "talent_charges_charge_text_usable" CHECK ("charge_text" IS NULL OR (btrim("charge_text") <> '' AND length("charge_text") <= 120))
);--> statement-breakpoint
ALTER TABLE "talent_charges" ADD CONSTRAINT "talent_charges_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "talent_charges" ADD CONSTRAINT "talent_charges_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
ALTER TABLE "talent_charges" ADD CONSTRAINT "talent_charges_talent_id_fk" FOREIGN KEY ("talent_id") REFERENCES "talent_profiles"("id") ON DELETE cascade;--> statement-breakpoint
CREATE UNIQUE INDEX "talent_charges_client_id_unique" ON "talent_charges" ("org_id","talent_id","client_id");--> statement-breakpoint
ALTER TABLE "talent_charges" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "talent_charges" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "talent_charges_org_isolation" ON "talent_charges" FOR ALL USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint
CREATE TABLE "shop_saves" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"client_id" text NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"user_id" uuid NOT NULL,
	"item_id" uuid NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "shop_saves_client_id_usable" CHECK (btrim("client_id") <> '' AND length("client_id") <= 200),
	CONSTRAINT "shop_saves_position_non_negative" CHECK ("position" >= 0)
);--> statement-breakpoint
ALTER TABLE "shop_saves" ADD CONSTRAINT "shop_saves_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "shop_saves" ADD CONSTRAINT "shop_saves_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
ALTER TABLE "shop_saves" ADD CONSTRAINT "shop_saves_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "shop_saves" ADD CONSTRAINT "shop_saves_item_id_fk" FOREIGN KEY ("item_id") REFERENCES "library_items"("id") ON DELETE cascade;--> statement-breakpoint
CREATE UNIQUE INDEX "shop_saves_client_id_unique" ON "shop_saves" ("org_id","user_id","client_id");--> statement-breakpoint
CREATE UNIQUE INDEX "shop_saves_item_once" ON "shop_saves" ("user_id","item_id");--> statement-breakpoint
ALTER TABLE "shop_saves" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "shop_saves" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "shop_saves_org_isolation" ON "shop_saves" FOR ALL USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint
CREATE TABLE "shop_cart_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"client_id" text NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"user_id" uuid NOT NULL,
	"item_id" uuid NOT NULL,
	"quantity" numeric(12,3) NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "shop_cart_items_client_id_usable" CHECK (btrim("client_id") <> '' AND length("client_id") <= 200),
	CONSTRAINT "shop_cart_items_position_non_negative" CHECK ("position" >= 0),
	CONSTRAINT "shop_cart_items_quantity_positive" CHECK ("quantity" > 0)
);--> statement-breakpoint
ALTER TABLE "shop_cart_items" ADD CONSTRAINT "shop_cart_items_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "shop_cart_items" ADD CONSTRAINT "shop_cart_items_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
ALTER TABLE "shop_cart_items" ADD CONSTRAINT "shop_cart_items_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "shop_cart_items" ADD CONSTRAINT "shop_cart_items_item_id_fk" FOREIGN KEY ("item_id") REFERENCES "library_items"("id") ON DELETE cascade;--> statement-breakpoint
CREATE UNIQUE INDEX "shop_cart_items_client_id_unique" ON "shop_cart_items" ("org_id","user_id","client_id");--> statement-breakpoint
CREATE UNIQUE INDEX "shop_cart_items_item_once" ON "shop_cart_items" ("user_id","item_id");--> statement-breakpoint
ALTER TABLE "shop_cart_items" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "shop_cart_items" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "shop_cart_items_org_isolation" ON "shop_cart_items" FOR ALL USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint
CREATE TABLE "image_briefs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"client_id" text NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"reference_file_id" uuid,
	"reference_name" text,
	"prompt" text,
	"size" text DEFAULT '1024' NOT NULL,
	"highest_marker" integer DEFAULT 0 NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "image_briefs_client_id_usable" CHECK (btrim("client_id") <> '' AND length("client_id") <= 200),
	CONSTRAINT "image_briefs_position_non_negative" CHECK ("position" >= 0),
	CONSTRAINT "image_briefs_reference_name_usable" CHECK ("reference_name" IS NULL OR (btrim("reference_name") <> '' AND length("reference_name") <= 255)),
	CONSTRAINT "image_briefs_prompt_usable" CHECK ("prompt" IS NULL OR (btrim("prompt") <> '' AND length("prompt") <= 4000)),
	CONSTRAINT "image_briefs_size_valid" CHECK ("size" IN ('512','1024','2048','4096')),
	CONSTRAINT "image_briefs_highest_marker_non_negative" CHECK ("highest_marker" >= 0)
);--> statement-breakpoint
ALTER TABLE "image_briefs" ADD CONSTRAINT "image_briefs_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "image_briefs" ADD CONSTRAINT "image_briefs_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
ALTER TABLE "image_briefs" ADD CONSTRAINT "image_briefs_reference_file_id_fk" FOREIGN KEY ("reference_file_id") REFERENCES "org_files"("id") ON DELETE restrict;--> statement-breakpoint
CREATE UNIQUE INDEX "image_briefs_client_id_unique" ON "image_briefs" ("org_id","client_id");--> statement-breakpoint
ALTER TABLE "image_briefs" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "image_briefs" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "image_briefs_org_isolation" ON "image_briefs" FOR ALL USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint
CREATE TABLE "image_brief_markers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"client_id" text NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"brief_id" uuid NOT NULL,
	"n" integer NOT NULL,
	"x" numeric(5,2) NOT NULL,
	"y" numeric(5,2) NOT NULL,
	"note" text,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "image_brief_markers_client_id_usable" CHECK (btrim("client_id") <> '' AND length("client_id") <= 200),
	CONSTRAINT "image_brief_markers_position_non_negative" CHECK ("position" >= 0),
	CONSTRAINT "image_brief_markers_n_positive" CHECK ("n" > 0),
	CONSTRAINT "image_brief_markers_x_range" CHECK ("x" >= 0 AND "x" <= 100),
	CONSTRAINT "image_brief_markers_y_range" CHECK ("y" >= 0 AND "y" <= 100),
	CONSTRAINT "image_brief_markers_note_usable" CHECK ("note" IS NULL OR (btrim("note") <> '' AND length("note") <= 1000))
);--> statement-breakpoint
ALTER TABLE "image_brief_markers" ADD CONSTRAINT "image_brief_markers_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "image_brief_markers" ADD CONSTRAINT "image_brief_markers_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
ALTER TABLE "image_brief_markers" ADD CONSTRAINT "image_brief_markers_brief_id_fk" FOREIGN KEY ("brief_id") REFERENCES "image_briefs"("id") ON DELETE cascade;--> statement-breakpoint
CREATE UNIQUE INDEX "image_brief_markers_client_id_unique" ON "image_brief_markers" ("org_id","client_id");--> statement-breakpoint
CREATE UNIQUE INDEX "image_brief_markers_number_once" ON "image_brief_markers" ("brief_id","n");--> statement-breakpoint
ALTER TABLE "image_brief_markers" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "image_brief_markers" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "image_brief_markers_org_isolation" ON "image_brief_markers" FOR ALL USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint
CREATE TABLE "transcript_videos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"client_id" text NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"title" text NOT NULL,
	"video_url" text,
	"file_id" uuid,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "transcript_videos_client_id_usable" CHECK (btrim("client_id") <> '' AND length("client_id") <= 200),
	CONSTRAINT "transcript_videos_position_non_negative" CHECK ("position" >= 0),
	CONSTRAINT "transcript_videos_title_usable" CHECK (btrim("title") <> '' AND length("title") <= 200),
	CONSTRAINT "transcript_videos_video_url_shape" CHECK ("video_url" IS NULL OR ("video_url" ~ '^https?://\S+$' AND length("video_url") <= 1000)),
	CONSTRAINT "transcript_videos_one_source" CHECK (("video_url" IS NULL) <> ("file_id" IS NULL))
);--> statement-breakpoint
ALTER TABLE "transcript_videos" ADD CONSTRAINT "transcript_videos_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "transcript_videos" ADD CONSTRAINT "transcript_videos_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
ALTER TABLE "transcript_videos" ADD CONSTRAINT "transcript_videos_file_id_fk" FOREIGN KEY ("file_id") REFERENCES "org_files"("id") ON DELETE restrict;--> statement-breakpoint
CREATE UNIQUE INDEX "transcript_videos_client_id_unique" ON "transcript_videos" ("org_id","client_id");--> statement-breakpoint
ALTER TABLE "transcript_videos" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "transcript_videos" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "transcript_videos_org_isolation" ON "transcript_videos" FOR ALL USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint
CREATE TABLE "transcripts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"client_id" text NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"video_id" uuid,
	"title" text NOT NULL,
	"folder" text DEFAULT 'Transcripts' NOT NULL,
	"transcribed_by" text DEFAULT 'person' NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "transcripts_client_id_usable" CHECK (btrim("client_id") <> '' AND length("client_id") <= 200),
	CONSTRAINT "transcripts_position_non_negative" CHECK ("position" >= 0),
	CONSTRAINT "transcripts_title_usable" CHECK (btrim("title") <> '' AND length("title") <= 200),
	CONSTRAINT "transcripts_folder_usable" CHECK (btrim("folder") <> '' AND length("folder") <= 80),
	CONSTRAINT "transcripts_transcribed_by_shape" CHECK ("transcribed_by" ~ '^(person|[a-z0-9-]+:[A-Za-z0-9._-]+)$')
);--> statement-breakpoint
ALTER TABLE "transcripts" ADD CONSTRAINT "transcripts_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "transcripts" ADD CONSTRAINT "transcripts_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
ALTER TABLE "transcripts" ADD CONSTRAINT "transcripts_video_id_fk" FOREIGN KEY ("video_id") REFERENCES "transcript_videos"("id") ON DELETE set null;--> statement-breakpoint
CREATE UNIQUE INDEX "transcripts_client_id_unique" ON "transcripts" ("org_id","client_id");--> statement-breakpoint
ALTER TABLE "transcripts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "transcripts" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "transcripts_org_isolation" ON "transcripts" FOR ALL USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint
CREATE TABLE "transcript_lines" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"client_id" text NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"transcript_id" uuid NOT NULL,
	"at_text" text,
	"text" text NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "transcript_lines_client_id_usable" CHECK (btrim("client_id") <> '' AND length("client_id") <= 200),
	CONSTRAINT "transcript_lines_position_non_negative" CHECK ("position" >= 0),
	CONSTRAINT "transcript_lines_at_text_shape" CHECK ("at_text" IS NULL OR "at_text" ~ '^[0-9]{1,2}:[0-9]{2}(:[0-9]{2})?$'),
	CONSTRAINT "transcript_lines_text_usable" CHECK (btrim("text") <> '' AND length("text") <= 4000)
);--> statement-breakpoint
ALTER TABLE "transcript_lines" ADD CONSTRAINT "transcript_lines_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "transcript_lines" ADD CONSTRAINT "transcript_lines_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
ALTER TABLE "transcript_lines" ADD CONSTRAINT "transcript_lines_transcript_id_fk" FOREIGN KEY ("transcript_id") REFERENCES "transcripts"("id") ON DELETE cascade;--> statement-breakpoint
CREATE UNIQUE INDEX "transcript_lines_client_id_unique" ON "transcript_lines" ("org_id","client_id");--> statement-breakpoint
ALTER TABLE "transcript_lines" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "transcript_lines" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "transcript_lines_org_isolation" ON "transcript_lines" FOR ALL USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());
