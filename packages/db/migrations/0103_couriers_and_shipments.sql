-- 0103 · Couriers and shipments, recorded by hand.
--
-- The design's Shipping tab and Courier Partners screen show a Shiprocket
-- integration, live tracking and on-time rates. There is no integration: a
-- shipment is a row a member records, and the courier "on time N of M" is
-- computed from those rows. The Shiprocket card says "Not connected".
--
-- ── A TRACKING LINK IS A PATTERN, NOT A SCRAPE ──
--
-- `tracking_url_pattern` is an https link containing `{ref}`; Track opens it with
-- the shipment's reference substituted. Nothing here calls a courier.
--
-- ── MONEY IS A PAIR ──
--
-- A cost and its currency are both set or both null — an amount with no
-- currency is a number, not money. Delivery, as with orders, carries its date.
CREATE TABLE "couriers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"name" text NOT NULL,
	"service" text,
	"usual_days" text,
	"usual_cost_minor" bigint,
	"currency" text,
	"tracking_url_pattern" text,
	"note" text,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "couriers_name_usable" CHECK (btrim("name") <> '' AND length("name") <= 80),
	CONSTRAINT "couriers_service_usable"
	  CHECK ("service" IS NULL OR (btrim("service") <> '' AND length("service") <= 80)),
	CONSTRAINT "couriers_usual_days_usable"
	  CHECK ("usual_days" IS NULL OR (btrim("usual_days") <> '' AND length("usual_days") <= 40)),
	CONSTRAINT "couriers_cost_is_money" CHECK (
	  ("usual_cost_minor" IS NULL AND "currency" IS NULL)
	  OR ("usual_cost_minor" IS NOT NULL AND "currency" IS NOT NULL
	      AND "usual_cost_minor" >= 0 AND "currency" ~ '^[A-Z]{3}$')
	),
	CONSTRAINT "couriers_tracking_pattern_shape" CHECK (
	  "tracking_url_pattern" IS NULL
	  OR ("tracking_url_pattern" ~ '^https://[^[:space:]]+$' AND position('{ref}' in "tracking_url_pattern") > 0
	      AND length("tracking_url_pattern") <= 300)
	),
	CONSTRAINT "couriers_note_usable" CHECK ("note" IS NULL OR (btrim("note") <> '' AND length("note") <= 1000))
);--> statement-breakpoint
ALTER TABLE "couriers" ADD CONSTRAINT "couriers_org_id_orgs_id_fk"
  FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "couriers" ADD CONSTRAINT "couriers_created_by_users_id_fk"
  FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
CREATE TABLE "shipments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"title" text NOT NULL,
	"from_label" text NOT NULL,
	"to_label" text NOT NULL,
	"vendor_id" uuid,
	"courier_id" uuid,
	"purchase_order_id" uuid,
	"tracking_ref" text,
	"cost_minor" bigint,
	"currency" text,
	"status" text DEFAULT 'pickup_pending' NOT NULL,
	"shipped_on" date,
	"due_on" date,
	"delivered_on" date,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "shipments_title_usable" CHECK (btrim("title") <> '' AND length("title") <= 200),
	CONSTRAINT "shipments_from_usable" CHECK (btrim("from_label") <> '' AND length("from_label") <= 120),
	CONSTRAINT "shipments_to_usable" CHECK (btrim("to_label") <> '' AND length("to_label") <= 120),
	CONSTRAINT "shipments_tracking_ref_usable"
	  CHECK ("tracking_ref" IS NULL OR (btrim("tracking_ref") <> '' AND length("tracking_ref") <= 80)),
	CONSTRAINT "shipments_cost_is_money" CHECK (
	  ("cost_minor" IS NULL AND "currency" IS NULL)
	  OR ("cost_minor" IS NOT NULL AND "currency" IS NOT NULL
	      AND "cost_minor" >= 0 AND "currency" ~ '^[A-Z]{3}$')
	),
	CONSTRAINT "shipments_status_valid"
	  CHECK ("status" IN ('pickup_pending','in_transit','delivered','cancelled')),
	CONSTRAINT "shipments_delivery_is_dated" CHECK ("status" <> 'delivered' OR "delivered_on" IS NOT NULL),
	CONSTRAINT "shipments_due_after_shipped"
	  CHECK ("due_on" IS NULL OR "shipped_on" IS NULL OR "due_on" >= "shipped_on")
);--> statement-breakpoint
ALTER TABLE "shipments" ADD CONSTRAINT "shipments_org_id_orgs_id_fk"
  FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "shipments" ADD CONSTRAINT "shipments_created_by_users_id_fk"
  FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
ALTER TABLE "shipments" ADD CONSTRAINT "shipments_project_id_projects_id_fk"
  FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "shipments" ADD CONSTRAINT "shipments_vendor_id_vendors_id_fk"
  FOREIGN KEY ("vendor_id") REFERENCES "vendors"("id") ON DELETE set null;--> statement-breakpoint
ALTER TABLE "shipments" ADD CONSTRAINT "shipments_courier_id_couriers_id_fk"
  FOREIGN KEY ("courier_id") REFERENCES "couriers"("id") ON DELETE set null;--> statement-breakpoint
ALTER TABLE "shipments" ADD CONSTRAINT "shipments_purchase_order_id_purchase_orders_id_fk"
  FOREIGN KEY ("purchase_order_id") REFERENCES "purchase_orders"("id") ON DELETE set null;--> statement-breakpoint
CREATE INDEX "shipments_project_idx" ON "shipments" ("project_id");--> statement-breakpoint
ALTER TABLE "couriers" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "couriers" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "couriers_org_isolation" ON "couriers" FOR ALL
  USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint
ALTER TABLE "shipments" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "shipments" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "shipments_org_isolation" ON "shipments" FOR ALL
  USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());
