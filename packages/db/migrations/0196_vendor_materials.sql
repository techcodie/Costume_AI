-- ════════════════════════════════════════════════════════════════════════════
-- 0196 · A SUPPLIER'S PRICE LIST — preview36's Fabric Library.
--
--   preview36's Tailors page ends on a fabric supplier's card; it opens
--   "Fabric Library — Available materials for this scene", a list of materials
--   with a price per metre or per piece, and "Add Fabric" puts one into the
--   costing ("Fabric added to costing"). The app had the suppliers (`vendors`,
--   kind 'fabric') and the costing (`budget_lines`, category 'material'), and
--   nothing in between: no supplier said what it sells or for how much.
--
--   `vendor_materials` is that list, one row per material a supplier sells, in
--   the studio's own words and prices. Adding one to a costume's costing writes
--   an ordinary `budget_lines` row (category 'material', the supplier's name,
--   the unit and rate copied), so the costing keeps what was agreed even if the
--   supplier's price changes later.
--
--   Units are budget_lines' own goods units ('m', 'pc', 'set', 'pair', 'lot'),
--   so a material always fits a line. Every column a CHECK reads is NOT NULL
--   except `note`, whose CHECK names its NULL arm first.
-- ════════════════════════════════════════════════════════════════════════════
CREATE TABLE "vendor_materials" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"vendor_id" uuid NOT NULL,
	"name" text NOT NULL,
	"unit" text NOT NULL,
	"price_minor" bigint NOT NULL,
	"currency" text NOT NULL,
	"note" text,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "vendor_materials_name_usable" CHECK (btrim("name") <> '' AND length("name") <= 120),
	CONSTRAINT "vendor_materials_unit_valid" CHECK ("unit" IN ('m', 'pc', 'set', 'pair', 'lot')),
	CONSTRAINT "vendor_materials_price_in_range" CHECK ("price_minor" >= 0 AND "price_minor" <= 100000000000),
	CONSTRAINT "vendor_materials_currency_shape" CHECK ("currency" ~ '^[A-Z]{3}$'),
	CONSTRAINT "vendor_materials_note_usable" CHECK ("note" IS NULL OR (btrim("note") <> '' AND length("note") <= 500))
);--> statement-breakpoint
ALTER TABLE "vendor_materials" ADD CONSTRAINT "vendor_materials_org_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "vendor_materials" ADD CONSTRAINT "vendor_materials_vendor_id_fk" FOREIGN KEY ("vendor_id") REFERENCES "vendors"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "vendor_materials" ADD CONSTRAINT "vendor_materials_created_by_fk" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
-- One row per material per supplier, case and spacing aside: a second "Charcoal wool" is the first one.
CREATE UNIQUE INDEX "vendor_materials_name_once" ON "vendor_materials" ("vendor_id", lower(btrim("name")));--> statement-breakpoint
CREATE INDEX "vendor_materials_org_idx" ON "vendor_materials" ("org_id");--> statement-breakpoint
ALTER TABLE "vendor_materials" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "vendor_materials" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "vendor_materials_org_isolation" ON "vendor_materials" FOR ALL USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());
