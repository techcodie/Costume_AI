-- 0134 · Preview36 completion — Operations & money (23 November 2026).
--
-- Billing's create forms, as preview36 draws them (17171–17235, `BILL` and
-- `billDoc`), for the kinds the app could not write before:
--
--   cash_expenses     a cash expense: where it was spent, from whom, what for,
--                     its category, the quantity and amount, how it was paid,
--                     a description and an optional receipt (an `org_files`
--                     row, uploaded through the existing path)
--   cash_vouchers     a voucher for a payment that has no bill (an auto fare, a
--                     street stall): who was paid, how, why there is no bill,
--                     and who approved it — a name a person typed, as on paper
--   purchase_orders   may now be issued to a tailor, a freelancer, a vendor or a
--                     category the studio names, who need not be a workshop of
--                     the network: `vendor_id` becomes nullable, and exactly one
--                     of (`vendor_id`, `party_name`) says who the order is for
--   sales_bill_sends  every time a sales bill was emailed, with the mail that
--                     carried it, so a screen says whether it went
--
-- ── HOW IT WAS PAID IS NOW RECORDED ──
--
-- The audit parked "payment mode on vouchers" because nothing recorded it.
-- `cash_vouchers.pay_mode` and `cash_expenses.paid_by` do, with the design's
-- own options; the map tag stays parked (the expense's place is typed text).
--
-- ── TAGS ARE IDENTITIES THAT SURVIVE A RE-PARSE ──
--
-- A production by id, a character by id (upserted by production and name, so
-- a re-parse keeps it), a scene by its derived breakdown key — never a scenes
-- row id, which a re-parse deletes. The key's vocabulary is a CHECK. A scene or
-- a character is only ever tagged together with its production.
--
-- ── MONEY ──
--
-- Minor units in a bigint with the currency beside it, as every money column
-- here. A reference (EX-…, VC-…) is derived from the id by the API, so it
-- cannot collide or be edited.
--
-- Every nullable column's CHECK decides NULL first; each one is watched
-- refusing its row in packages/db/test/constraints.test.ts.

-- ── cash_expenses ──
CREATE TABLE "cash_expenses" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"spent_on" date NOT NULL,
	"place" text,
	"vendor_name" text NOT NULL,
	"purpose" text,
	"category" text NOT NULL,
	"quantity" numeric(12, 3),
	"amount_minor" bigint NOT NULL,
	"currency" text NOT NULL,
	"paid_by" text NOT NULL,
	"description" text,
	"receipt_file_id" uuid,
	"project_id" uuid,
	"scene_key" text,
	"character_id" uuid,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "cash_expenses_place_usable" CHECK ("place" IS NULL OR (btrim("place") <> '' AND length("place") <= 200)),
	CONSTRAINT "cash_expenses_vendor_name_usable" CHECK ("vendor_name" IS NOT NULL AND btrim("vendor_name") <> '' AND length("vendor_name") <= 200),
	CONSTRAINT "cash_expenses_purpose_usable" CHECK ("purpose" IS NULL OR (btrim("purpose") <> '' AND length("purpose") <= 300)),
	CONSTRAINT "cash_expenses_category_valid" CHECK ("category" IS NOT NULL AND "category" IN ('Fabric','Trims','Tailoring','Transport','Food','Rentals','Dry-clean','Other')),
	CONSTRAINT "cash_expenses_quantity_positive" CHECK ("quantity" IS NULL OR "quantity" > 0),
	CONSTRAINT "cash_expenses_amount_non_negative" CHECK ("amount_minor" IS NOT NULL AND "amount_minor" >= 0),
	CONSTRAINT "cash_expenses_currency_shape" CHECK ("currency" IS NOT NULL AND "currency" ~ '^[A-Z]{3}$'),
	CONSTRAINT "cash_expenses_paid_by_valid" CHECK ("paid_by" IS NOT NULL AND "paid_by" IN ('Cash','UPI','Card','Company account')),
	CONSTRAINT "cash_expenses_description_usable" CHECK ("description" IS NULL OR (btrim("description") <> '' AND length("description") <= 1000)),
	CONSTRAINT "cash_expenses_scene_key_is_derived" CHECK ("scene_key" IS NULL OR "scene_key" ~ '^(p|m|a):[0-9a-z]+$'),
	CONSTRAINT "cash_expenses_tag_has_production" CHECK (("scene_key" IS NULL AND "character_id" IS NULL) OR "project_id" IS NOT NULL)
);--> statement-breakpoint
ALTER TABLE "cash_expenses" ADD CONSTRAINT "cash_expenses_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "cash_expenses" ADD CONSTRAINT "cash_expenses_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
ALTER TABLE "cash_expenses" ADD CONSTRAINT "cash_expenses_project_id_fk" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "cash_expenses" ADD CONSTRAINT "cash_expenses_character_id_fk" FOREIGN KEY ("character_id") REFERENCES "characters"("id") ON DELETE set null;--> statement-breakpoint
ALTER TABLE "cash_expenses" ADD CONSTRAINT "cash_expenses_receipt_file_id_fk" FOREIGN KEY ("receipt_file_id") REFERENCES "org_files"("id") ON DELETE restrict;--> statement-breakpoint
CREATE INDEX "cash_expenses_by_day" ON "cash_expenses" ("org_id", "spent_on" DESC, "created_at" DESC);--> statement-breakpoint
ALTER TABLE "cash_expenses" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "cash_expenses" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "cash_expenses_org_isolation" ON "cash_expenses" FOR ALL USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint
CREATE TRIGGER "cash_expenses_archived_refuses" BEFORE INSERT OR UPDATE OR DELETE ON "cash_expenses"
  FOR EACH ROW EXECUTE FUNCTION app.archived_production_refuses();--> statement-breakpoint

-- ── cash_vouchers ──
CREATE TABLE "cash_vouchers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"paid_on" date NOT NULL,
	"paid_to" text NOT NULL,
	"amount_minor" bigint NOT NULL,
	"currency" text NOT NULL,
	"pay_mode" text NOT NULL,
	"purpose" text NOT NULL,
	"approved_by" text,
	"project_id" uuid,
	"scene_key" text,
	"character_id" uuid,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "cash_vouchers_paid_to_usable" CHECK ("paid_to" IS NOT NULL AND btrim("paid_to") <> '' AND length("paid_to") <= 200),
	CONSTRAINT "cash_vouchers_amount_non_negative" CHECK ("amount_minor" IS NOT NULL AND "amount_minor" >= 0),
	CONSTRAINT "cash_vouchers_currency_shape" CHECK ("currency" IS NOT NULL AND "currency" ~ '^[A-Z]{3}$'),
	CONSTRAINT "cash_vouchers_pay_mode_valid" CHECK ("pay_mode" IS NOT NULL AND "pay_mode" IN ('Cash','UPI','Card','Bank transfer')),
	CONSTRAINT "cash_vouchers_purpose_usable" CHECK ("purpose" IS NOT NULL AND btrim("purpose") <> '' AND length("purpose") <= 300),
	CONSTRAINT "cash_vouchers_approved_by_usable" CHECK ("approved_by" IS NULL OR (btrim("approved_by") <> '' AND length("approved_by") <= 120)),
	CONSTRAINT "cash_vouchers_scene_key_is_derived" CHECK ("scene_key" IS NULL OR "scene_key" ~ '^(p|m|a):[0-9a-z]+$'),
	CONSTRAINT "cash_vouchers_tag_has_production" CHECK (("scene_key" IS NULL AND "character_id" IS NULL) OR "project_id" IS NOT NULL)
);--> statement-breakpoint
ALTER TABLE "cash_vouchers" ADD CONSTRAINT "cash_vouchers_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "cash_vouchers" ADD CONSTRAINT "cash_vouchers_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
ALTER TABLE "cash_vouchers" ADD CONSTRAINT "cash_vouchers_project_id_fk" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "cash_vouchers" ADD CONSTRAINT "cash_vouchers_character_id_fk" FOREIGN KEY ("character_id") REFERENCES "characters"("id") ON DELETE set null;--> statement-breakpoint
CREATE INDEX "cash_vouchers_by_day" ON "cash_vouchers" ("org_id", "paid_on" DESC, "created_at" DESC);--> statement-breakpoint
ALTER TABLE "cash_vouchers" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "cash_vouchers" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "cash_vouchers_org_isolation" ON "cash_vouchers" FOR ALL USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint
CREATE TRIGGER "cash_vouchers_archived_refuses" BEFORE INSERT OR UPDATE OR DELETE ON "cash_vouchers"
  FOR EACH ROW EXECUTE FUNCTION app.archived_production_refuses();--> statement-breakpoint

-- ── purchase_orders: issued to somebody who need not be a workshop of the network ──
--
-- A row from before this keeps `vendor_id` and NULL everywhere new: it was
-- raised from a workshop's profile, and the workshop's own kind says what it
-- is. No backfill — a default written into rows nobody looked at is a value
-- nobody chose.
ALTER TABLE "purchase_orders" ALTER COLUMN "vendor_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "purchase_orders" ADD COLUMN "issued_to" text;--> statement-breakpoint
ALTER TABLE "purchase_orders" ADD COLUMN "issued_category" text;--> statement-breakpoint
ALTER TABLE "purchase_orders" ADD COLUMN "party_name" text;--> statement-breakpoint
ALTER TABLE "purchase_orders" ADD COLUMN "scene_key" text;--> statement-breakpoint
ALTER TABLE "purchase_orders" ADD CONSTRAINT "purchase_orders_issued_to_valid"
  CHECK ("issued_to" IS NULL OR "issued_to" IN ('tailor','freelancer','vendor','category'));--> statement-breakpoint
-- Exactly one of: a workshop of the network, or a named party with what kind of party it is.
ALTER TABLE "purchase_orders" ADD CONSTRAINT "purchase_orders_counterparty_is_one" CHECK (
  ("vendor_id" IS NOT NULL AND "party_name" IS NULL)
  OR ("vendor_id" IS NULL AND "party_name" IS NOT NULL AND btrim("party_name") <> '' AND length("party_name") <= 200 AND "issued_to" IS NOT NULL)
);--> statement-breakpoint
-- A named category, exactly when the order is issued to one.
ALTER TABLE "purchase_orders" ADD CONSTRAINT "purchase_orders_category_named" CHECK (
  ("issued_to" IS NOT NULL AND "issued_to" = 'category' AND "issued_category" IS NOT NULL AND btrim("issued_category") <> '' AND length("issued_category") <= 60)
  OR (("issued_to" IS NULL OR "issued_to" <> 'category') AND "issued_category" IS NULL)
);--> statement-breakpoint
ALTER TABLE "purchase_orders" ADD CONSTRAINT "purchase_orders_scene_key_is_derived"
  CHECK ("scene_key" IS NULL OR "scene_key" ~ '^(p|m|a):[0-9a-z]+$');--> statement-breakpoint

-- ── sales_bill_sends ──
CREATE TABLE "sales_bill_sends" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"sales_bill_id" uuid NOT NULL,
	"mail_id" uuid NOT NULL,
	"to_email" text NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "sales_bill_sends_to_shape" CHECK ("to_email" IS NOT NULL AND "to_email" ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' AND length("to_email") <= 200)
);--> statement-breakpoint
ALTER TABLE "sales_bill_sends" ADD CONSTRAINT "sales_bill_sends_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "sales_bill_sends" ADD CONSTRAINT "sales_bill_sends_bill_fk" FOREIGN KEY ("sales_bill_id") REFERENCES "sales_bills"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "sales_bill_sends" ADD CONSTRAINT "sales_bill_sends_mail_fk" FOREIGN KEY ("mail_id") REFERENCES "mail_outbox"("id") ON DELETE restrict;--> statement-breakpoint
ALTER TABLE "sales_bill_sends" ADD CONSTRAINT "sales_bill_sends_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
CREATE INDEX "sales_bill_sends_by_bill" ON "sales_bill_sends" ("sales_bill_id", "created_at" DESC);--> statement-breakpoint
ALTER TABLE "sales_bill_sends" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "sales_bill_sends" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "sales_bill_sends_org_isolation" ON "sales_bill_sends" FOR ALL USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());
