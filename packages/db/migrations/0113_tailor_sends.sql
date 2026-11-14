-- 0113 · WHAT THE OTHER PROFILE TABS SEND (preview25, layers 24–25).
--
-- Patterns are tagged to a production and carry the sizes they cover. Raw
-- material is two lists, "we are sending" and "tailor to arrange", each row
-- with its unit and the supplier it comes from. Inventory can be earmarked for
-- a workshop and then dispatched to it. A workshop's budget is set scene by
-- scene and character by character. A shipment records its box and its pickup.
-- Every send writes a request (0111); these are the rows the requests point at.

-- ── Patterns ────────────────────────────────────────────────────────────────
-- The reference code is derived from the id on read ("PT-" + eight hex
-- characters), the way a purchase order's is — never a counter in a column.
ALTER TABLE "patterns" ADD COLUMN "project_id" uuid;--> statement-breakpoint
ALTER TABLE "patterns" ADD COLUMN "sizes" text;--> statement-breakpoint
ALTER TABLE "patterns" ADD CONSTRAINT "patterns_project_id_projects_id_fk"
  FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE set null;--> statement-breakpoint
ALTER TABLE "patterns" ADD CONSTRAINT "patterns_sizes_usable"
  CHECK ("sizes" IS NULL OR (btrim("sizes") <> '' AND length("sizes") <= 40));--> statement-breakpoint

-- ── Raw material ────────────────────────────────────────────────────────────
-- NOT NULL with NO DEFAULT: every writer says which list a row is on. The rows
-- that exist were requests a workshop was asked to fill, which is "arrange".
ALTER TABLE "material_requests" ADD COLUMN "direction" text;--> statement-breakpoint
UPDATE "material_requests" SET "direction" = 'arrange' WHERE "direction" IS NULL;--> statement-breakpoint
ALTER TABLE "material_requests" ALTER COLUMN "direction" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "material_requests" ADD CONSTRAINT "material_requests_direction_valid"
  CHECK ("direction" IN ('send','arrange'));--> statement-breakpoint
ALTER TABLE "material_requests" ADD COLUMN "unit" text;--> statement-breakpoint
ALTER TABLE "material_requests" ADD COLUMN "supplier_name" text;--> statement-breakpoint
ALTER TABLE "material_requests" ADD CONSTRAINT "material_requests_unit_usable"
  CHECK ("unit" IS NULL OR (btrim("unit") <> '' AND length("unit") <= 20));--> statement-breakpoint
ALTER TABLE "material_requests" ADD CONSTRAINT "material_requests_supplier_usable"
  CHECK ("supplier_name" IS NULL OR (btrim("supplier_name") <> '' AND length("supplier_name") <= 120));--> statement-breakpoint

-- ── Inventory: earmarked for a workshop, then dispatched to it ──────────────
-- "We have":            vendor_id IS NULL AND dispatch_vendor_id IS NULL
-- "We're sending":      dispatch_vendor_id = the workshop AND dispatched_at IS NULL
-- After "Send":         dispatched_at is set and vendor_id becomes the workshop
ALTER TABLE "inventory_items" ADD COLUMN "dispatch_vendor_id" uuid;--> statement-breakpoint
ALTER TABLE "inventory_items" ADD COLUMN "dispatched_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "inventory_items" ADD CONSTRAINT "inventory_items_dispatch_vendor_id_vendors_id_fk"
  FOREIGN KEY ("dispatch_vendor_id") REFERENCES "vendors"("id") ON DELETE set null;--> statement-breakpoint
-- A dispatch has somewhere it went. Both sides are IS [NOT] NULL — total.
ALTER TABLE "inventory_items" ADD CONSTRAINT "inventory_items_dispatch_has_a_workshop"
  CHECK ("dispatched_at" IS NULL OR "dispatch_vendor_id" IS NOT NULL);--> statement-breakpoint
CREATE INDEX "inventory_items_dispatch_idx" ON "inventory_items" ("dispatch_vendor_id");--> statement-breakpoint

-- ── The budget a designer sets for a workshop ───────────────────────────────
-- Scene by derived key, character by id, an optional costume by change key;
-- garments and a budget per garment. The total is computed on read. A line is
-- stored only when it is complete — the page keeps an unfinished row on screen
-- and says it is not saved yet.
CREATE TABLE "tailor_budget_lines" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"vendor_id" uuid NOT NULL,
	"scene_key" text NOT NULL,
	"character_id" uuid NOT NULL,
	"change_key" text,
	"garments" integer NOT NULL,
	"per_garment_minor" bigint NOT NULL,
	"currency" text NOT NULL,
	"request_id" uuid,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "tailor_budget_lines_scene_key_is_derived"
	  CHECK ("scene_key" ~ '^(p|m|a):[0-9a-z]+$'),
	CONSTRAINT "tailor_budget_lines_change_key_is_derived"
	  CHECK ("change_key" IS NULL OR "change_key" ~ '^c:[^:]+:(p|m|a):[0-9a-z]+$'),
	CONSTRAINT "tailor_budget_lines_garments_positive" CHECK ("garments" > 0),
	CONSTRAINT "tailor_budget_lines_budget_non_negative" CHECK ("per_garment_minor" >= 0),
	CONSTRAINT "tailor_budget_lines_currency_shape" CHECK ("currency" ~ '^[A-Z]{3}$')
);--> statement-breakpoint
ALTER TABLE "tailor_budget_lines" ADD CONSTRAINT "tailor_budget_lines_org_id_orgs_id_fk"
  FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "tailor_budget_lines" ADD CONSTRAINT "tailor_budget_lines_project_id_projects_id_fk"
  FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "tailor_budget_lines" ADD CONSTRAINT "tailor_budget_lines_vendor_id_vendors_id_fk"
  FOREIGN KEY ("vendor_id") REFERENCES "vendors"("id") ON DELETE restrict;--> statement-breakpoint
ALTER TABLE "tailor_budget_lines" ADD CONSTRAINT "tailor_budget_lines_character_id_characters_id_fk"
  FOREIGN KEY ("character_id") REFERENCES "characters"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "tailor_budget_lines" ADD CONSTRAINT "tailor_budget_lines_request_id_tailor_requests_id_fk"
  FOREIGN KEY ("request_id") REFERENCES "tailor_requests"("id") ON DELETE set null;--> statement-breakpoint
ALTER TABLE "tailor_budget_lines" ADD CONSTRAINT "tailor_budget_lines_created_by_users_id_fk"
  FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
CREATE INDEX "tailor_budget_lines_vendor_idx" ON "tailor_budget_lines" ("vendor_id", "project_id");--> statement-breakpoint

-- ── A shipment's box and pickup ─────────────────────────────────────────────
-- `tracking_ref` (0103) stays the AWB, and only when the courier issued one.
ALTER TABLE "shipments" ADD COLUMN "length_cm" numeric(6, 1);--> statement-breakpoint
ALTER TABLE "shipments" ADD COLUMN "width_cm" numeric(6, 1);--> statement-breakpoint
ALTER TABLE "shipments" ADD COLUMN "height_cm" numeric(6, 1);--> statement-breakpoint
ALTER TABLE "shipments" ADD COLUMN "weight_kg" numeric(6, 2);--> statement-breakpoint
ALTER TABLE "shipments" ADD COLUMN "pickup_on" date;--> statement-breakpoint
ALTER TABLE "shipments" ADD COLUMN "pickup_slot" text;--> statement-breakpoint
ALTER TABLE "shipments" ADD COLUMN "pickup_address" text;--> statement-breakpoint
ALTER TABLE "shipments" ADD COLUMN "deliver_address" text;--> statement-breakpoint
ALTER TABLE "shipments" ADD CONSTRAINT "shipments_box_non_negative" CHECK (
  ("length_cm" IS NULL OR "length_cm" >= 0) AND ("width_cm" IS NULL OR "width_cm" >= 0)
  AND ("height_cm" IS NULL OR "height_cm" >= 0) AND ("weight_kg" IS NULL OR "weight_kg" >= 0)
);--> statement-breakpoint
ALTER TABLE "shipments" ADD CONSTRAINT "shipments_pickup_slot_usable"
  CHECK ("pickup_slot" IS NULL OR (btrim("pickup_slot") <> '' AND length("pickup_slot") <= 40));--> statement-breakpoint
ALTER TABLE "shipments" ADD CONSTRAINT "shipments_pickup_address_usable"
  CHECK ("pickup_address" IS NULL OR (btrim("pickup_address") <> '' AND length("pickup_address") <= 300));--> statement-breakpoint
ALTER TABLE "shipments" ADD CONSTRAINT "shipments_deliver_address_usable"
  CHECK ("deliver_address" IS NULL OR (btrim("deliver_address") <> '' AND length("deliver_address") <= 300));--> statement-breakpoint

ALTER TABLE "tailor_budget_lines" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "tailor_budget_lines" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "tailor_budget_lines_org_isolation" ON "tailor_budget_lines" FOR ALL
  USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());
