-- 0105 · Billing: who an invoice was from and when it falls due; sales bills.
--
-- Designer Home's Billing screen has five tabs: purchase bills, sales bills,
-- purchase orders, vouchers and expenses. Purchase bills are the invoices the
-- production already records in `wardrobe_spend` (0071); purchase orders are
-- 0096's. Two things were missing.
--
-- ── wardrobe_spend: three nullable columns, nothing rewritten ──
--
-- `vendor_id` (which workshop sent it — the payee text stays exactly as it was
-- typed), `due_on` and `paid_on`. All three are optional on record and on edit,
-- so the spend ledger behaves exactly as before for anybody who never sets
-- them. Paid / Pending / Overdue is COMPUTED from these on read, never stored.
-- The ledger stays append-only for amounts: a correction is still a new row
-- that supersedes the old one. Marking an invoice paid sets `paid_on` on the
-- current row; it does not change what was invoiced.
--
-- ── sales_bills: what a designer invoices a client ──
--
-- The client is a production house OR a personal client, exactly one
-- (`sales_bills_client_is_one`). A paid bill says when (`sales_bills_paid_is_dated`).
-- Lines carry quantity × rate in minor units; the total is computed, never
-- stored. The reference shown ("INV-1A2B3C4D") is derived from the id, the way
-- vouchers and purchase orders are, so it cannot collide or be edited.
ALTER TABLE "wardrobe_spend" ADD COLUMN "vendor_id" uuid;--> statement-breakpoint
ALTER TABLE "wardrobe_spend" ADD COLUMN "due_on" date;--> statement-breakpoint
ALTER TABLE "wardrobe_spend" ADD COLUMN "paid_on" date;--> statement-breakpoint
ALTER TABLE "wardrobe_spend" ADD CONSTRAINT "wardrobe_spend_vendor_id_vendors_id_fk"
  FOREIGN KEY ("vendor_id") REFERENCES "vendors"("id") ON DELETE set null;--> statement-breakpoint
CREATE INDEX "wardrobe_spend_vendor_idx" ON "wardrobe_spend" ("vendor_id");--> statement-breakpoint
CREATE TABLE "sales_bills" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"production_house_id" uuid,
	"personal_client_id" uuid,
	"project_id" uuid,
	"issued_on" date NOT NULL,
	"due_on" date,
	"paid_on" date,
	"status" text DEFAULT 'draft' NOT NULL,
	"currency" text NOT NULL,
	"note" text,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "sales_bills_client_is_one" CHECK (
	  ("production_house_id" IS NOT NULL AND "personal_client_id" IS NULL)
	  OR ("production_house_id" IS NULL AND "personal_client_id" IS NOT NULL)
	),
	CONSTRAINT "sales_bills_status_valid" CHECK ("status" IN ('draft','sent','paid','void')),
	CONSTRAINT "sales_bills_paid_is_dated" CHECK ("status" <> 'paid' OR "paid_on" IS NOT NULL),
	CONSTRAINT "sales_bills_due_after_issue" CHECK ("due_on" IS NULL OR "due_on" >= "issued_on"),
	CONSTRAINT "sales_bills_currency_shape" CHECK ("currency" ~ '^[A-Z]{3}$'),
	CONSTRAINT "sales_bills_note_usable"
	  CHECK ("note" IS NULL OR (btrim("note") <> '' AND length("note") <= 1000))
);--> statement-breakpoint
ALTER TABLE "sales_bills" ADD CONSTRAINT "sales_bills_org_id_orgs_id_fk"
  FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "sales_bills" ADD CONSTRAINT "sales_bills_created_by_users_id_fk"
  FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
ALTER TABLE "sales_bills" ADD CONSTRAINT "sales_bills_production_house_id_fk"
  FOREIGN KEY ("production_house_id") REFERENCES "production_houses"("id") ON DELETE restrict;--> statement-breakpoint
ALTER TABLE "sales_bills" ADD CONSTRAINT "sales_bills_personal_client_id_fk"
  FOREIGN KEY ("personal_client_id") REFERENCES "personal_clients"("id") ON DELETE restrict;--> statement-breakpoint
ALTER TABLE "sales_bills" ADD CONSTRAINT "sales_bills_project_id_projects_id_fk"
  FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE set null;--> statement-breakpoint
CREATE TABLE "sales_bill_lines" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"sales_bill_id" uuid NOT NULL,
	"description" text NOT NULL,
	"quantity" numeric(12, 3) NOT NULL,
	"rate_minor" bigint NOT NULL,
	"sort" integer DEFAULT 0 NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "sales_bill_lines_description_usable"
	  CHECK (btrim("description") <> '' AND length("description") <= 200),
	CONSTRAINT "sales_bill_lines_quantity_positive" CHECK ("quantity" > 0),
	CONSTRAINT "sales_bill_lines_rate_non_negative" CHECK ("rate_minor" >= 0)
);--> statement-breakpoint
ALTER TABLE "sales_bill_lines" ADD CONSTRAINT "sales_bill_lines_org_id_orgs_id_fk"
  FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "sales_bill_lines" ADD CONSTRAINT "sales_bill_lines_created_by_users_id_fk"
  FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
ALTER TABLE "sales_bill_lines" ADD CONSTRAINT "sales_bill_lines_bill_id_fk"
  FOREIGN KEY ("sales_bill_id") REFERENCES "sales_bills"("id") ON DELETE cascade;--> statement-breakpoint
CREATE INDEX "sales_bill_lines_bill_idx" ON "sales_bill_lines" ("sales_bill_id");--> statement-breakpoint
ALTER TABLE "sales_bills" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "sales_bills" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "sales_bills_org_isolation" ON "sales_bills" FOR ALL
  USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint
ALTER TABLE "sales_bill_lines" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "sales_bill_lines" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "sales_bill_lines_org_isolation" ON "sales_bill_lines" FOR ALL
  USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());
