-- 0096 · Purchase orders: what a production asked a workshop to make.
--
-- The tailor profile's stats — active orders, delivered, average turnaround,
-- on time — were invented in the design. They are computed here from these
-- rows, and each says how many orders it is from.
--
-- ── PRODUCTION-SCOPED, AND ANCHORED THE WAY A COSTUME IS ──
--
-- An order belongs to one production. It may name a costume by its derived
-- change key (`c:CHARACTER:<scene key>`, the key wardrobe_spend and
-- costume_vendor_assignments already use, which a re-parse does not orphan) and
-- a character by id (characters are upserted by (project, normalized), so the
-- id survives a re-parse). Never a scene row id.
--
-- ── DATES ARE BUSINESS DATES; DELIVERY IS A FACT WITH A DATE ──
--
-- `ordered_on`, `due_on` and `delivered_on` are `date`s. A delivered order
-- must say when (`purchase_orders_delivery_is_dated`), or "on time" could not
-- be computed for it and it would silently drop out of the figure.
--
-- ── MONEY ──
--
-- Lines carry `rate_minor` in the order's currency's minor units, quantity a
-- numeric (2.5 metres is real). The total is computed, never stored, so it
-- cannot disagree with its lines. The reference shown ("PO-1A2B3C4D") is
-- derived from the id, the way vouchers are, so it cannot collide or be edited.
--
-- A cancelled or delivered order is kept. Only a draft may be deleted (the API).
CREATE TABLE "purchase_orders" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"vendor_id" uuid NOT NULL,
	"title" text NOT NULL,
	"change_key" text,
	"character_id" uuid,
	"status" text DEFAULT 'draft' NOT NULL,
	"ordered_on" date NOT NULL,
	"due_on" date,
	"delivered_on" date,
	"currency" text NOT NULL,
	"note" text,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "purchase_orders_title_usable"
	  CHECK (btrim("title") <> '' AND length("title") <= 200),
	CONSTRAINT "purchase_orders_change_key_is_anchored"
	  CHECK ("change_key" IS NULL OR "change_key" ~ '^c:[^:]+:(p|m|a):[0-9a-z]+$'),
	CONSTRAINT "purchase_orders_status_valid" CHECK ("status" IN
	  ('draft','sent','accepted','in_progress','ready','delivered','cancelled')),
	CONSTRAINT "purchase_orders_delivery_is_dated"
	  CHECK ("status" <> 'delivered' OR "delivered_on" IS NOT NULL),
	CONSTRAINT "purchase_orders_due_after_order"
	  CHECK ("due_on" IS NULL OR "due_on" >= "ordered_on"),
	CONSTRAINT "purchase_orders_delivered_after_order"
	  CHECK ("delivered_on" IS NULL OR "delivered_on" >= "ordered_on"),
	CONSTRAINT "purchase_orders_currency_shape" CHECK ("currency" ~ '^[A-Z]{3}$'),
	CONSTRAINT "purchase_orders_note_usable"
	  CHECK ("note" IS NULL OR (btrim("note") <> '' AND length("note") <= 1000))
);--> statement-breakpoint
ALTER TABLE "purchase_orders" ADD CONSTRAINT "purchase_orders_org_id_orgs_id_fk"
  FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "purchase_orders" ADD CONSTRAINT "purchase_orders_project_id_projects_id_fk"
  FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "purchase_orders" ADD CONSTRAINT "purchase_orders_vendor_id_vendors_id_fk"
  FOREIGN KEY ("vendor_id") REFERENCES "vendors"("id") ON DELETE restrict;--> statement-breakpoint
ALTER TABLE "purchase_orders" ADD CONSTRAINT "purchase_orders_character_id_characters_id_fk"
  FOREIGN KEY ("character_id") REFERENCES "characters"("id") ON DELETE set null;--> statement-breakpoint
ALTER TABLE "purchase_orders" ADD CONSTRAINT "purchase_orders_created_by_users_id_fk"
  FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
CREATE INDEX "purchase_orders_vendor_idx" ON "purchase_orders" ("vendor_id");--> statement-breakpoint
CREATE INDEX "purchase_orders_project_idx" ON "purchase_orders" ("project_id");--> statement-breakpoint
CREATE TABLE "purchase_order_lines" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"purchase_order_id" uuid NOT NULL,
	"description" text NOT NULL,
	"quantity" numeric(12, 3) NOT NULL,
	"unit" text NOT NULL,
	"rate_minor" bigint NOT NULL,
	"sort" integer DEFAULT 0 NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "purchase_order_lines_description_usable"
	  CHECK (btrim("description") <> '' AND length("description") <= 200),
	CONSTRAINT "purchase_order_lines_quantity_positive" CHECK ("quantity" > 0),
	CONSTRAINT "purchase_order_lines_unit_valid"
	  CHECK ("unit" IN ('m','pc','set','pair','lot','kg','hr')),
	CONSTRAINT "purchase_order_lines_rate_non_negative" CHECK ("rate_minor" >= 0)
);--> statement-breakpoint
ALTER TABLE "purchase_order_lines" ADD CONSTRAINT "purchase_order_lines_org_id_orgs_id_fk"
  FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "purchase_order_lines" ADD CONSTRAINT "purchase_order_lines_po_id_fk"
  FOREIGN KEY ("purchase_order_id") REFERENCES "purchase_orders"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "purchase_order_lines" ADD CONSTRAINT "purchase_order_lines_created_by_users_id_fk"
  FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
CREATE INDEX "purchase_order_lines_po_idx" ON "purchase_order_lines" ("purchase_order_id");--> statement-breakpoint
ALTER TABLE "purchase_orders" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "purchase_orders" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "purchase_orders_org_isolation" ON "purchase_orders" FOR ALL
  USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint
ALTER TABLE "purchase_order_lines" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "purchase_order_lines" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "purchase_order_lines_org_isolation" ON "purchase_order_lines" FOR ALL
  USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());
