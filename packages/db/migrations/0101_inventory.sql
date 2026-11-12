-- 0101 · Inventory: what is on hand, where, and when to reorder.
--
-- One table for the tailor profile's Inventory tab (items held at that workshop,
-- `vendor_id` set) and Designer Home's master inventory (every location). The
-- status the design colours — In stock, Low, Out — is COMPUTED from `on_hand`
-- and `reorder_level` on every read, never stored, so it cannot go stale.
-- Quantities are numeric: 2.5 metres is real.
CREATE TABLE "inventory_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"name" text NOT NULL,
	"category" text NOT NULL,
	"unit" text NOT NULL,
	"on_hand" numeric(12, 3) DEFAULT 0 NOT NULL,
	"received" numeric(12, 3),
	"reorder_level" numeric(12, 3),
	"vendor_id" uuid,
	"location_note" text,
	"storage_key" text,
	"sha256" text,
	"media_type" text,
	"byte_size" integer,
	"note" text,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "inventory_items_name_usable" CHECK (btrim("name") <> '' AND length("name") <= 120),
	CONSTRAINT "inventory_items_category_valid" CHECK ("category" IN
	  ('fabric','garment','trim','button','embroidery','accessory','footwear','prop','jewellery','other')),
	CONSTRAINT "inventory_items_unit_valid" CHECK ("unit" IN ('m','pc','pk','spool','set','kg')),
	CONSTRAINT "inventory_items_on_hand_non_negative" CHECK ("on_hand" >= 0),
	CONSTRAINT "inventory_items_received_non_negative" CHECK ("received" IS NULL OR "received" >= 0),
	CONSTRAINT "inventory_items_reorder_non_negative" CHECK ("reorder_level" IS NULL OR "reorder_level" >= 0),
	CONSTRAINT "inventory_items_location_usable"
	  CHECK ("location_note" IS NULL OR (btrim("location_note") <> '' AND length("location_note") <= 200)),
	CONSTRAINT "inventory_items_image_is_whole" CHECK (
	  ("storage_key" IS NULL AND "sha256" IS NULL AND "media_type" IS NULL AND "byte_size" IS NULL)
	  OR ("storage_key" IS NOT NULL AND "sha256" IS NOT NULL AND "media_type" IS NOT NULL
	      AND "byte_size" IS NOT NULL AND "sha256" ~ '^[0-9a-f]{64}$' AND "byte_size" > 0
	      AND "media_type" IN ('image/png','image/jpeg','image/webp','image/gif'))
	),
	CONSTRAINT "inventory_items_note_usable"
	  CHECK ("note" IS NULL OR (btrim("note") <> '' AND length("note") <= 1000))
);--> statement-breakpoint
ALTER TABLE "inventory_items" ADD CONSTRAINT "inventory_items_org_id_orgs_id_fk"
  FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "inventory_items" ADD CONSTRAINT "inventory_items_created_by_users_id_fk"
  FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
ALTER TABLE "inventory_items" ADD CONSTRAINT "inventory_items_vendor_id_vendors_id_fk"
  FOREIGN KEY ("vendor_id") REFERENCES "vendors"("id") ON DELETE set null;--> statement-breakpoint
CREATE INDEX "inventory_items_vendor_idx" ON "inventory_items" ("vendor_id");--> statement-breakpoint
ALTER TABLE "inventory_items" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "inventory_items" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "inventory_items_org_isolation" ON "inventory_items" FOR ALL
  USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());
