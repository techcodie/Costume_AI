-- THEMED MERCHANDISE BUNDLES (Phase 11) — a named grouping of several
-- DIFFERENT existing products within one collection, e.g. "Movie X Fan
-- Pack" = {the T-shirt, the hoodie, the tote}. packages/db is Ritik's;
-- this is a proposal nobody merges today, not a change made on his
-- behalf without saying so — same discipline 0080/0081/0082/0083 already
-- recorded for themselves.
--
-- ══ NOT THE SAME THING AS pack_size, AND NOT A REPLACEMENT FOR IT ══
--
-- `merchandise_products.pack_size` (0080) is N identical units of ONE
-- product/design — a pack of 3 of the same tee. A bundle is the opposite
-- shape: several DIFFERENT products grouped and named as one package. The
-- two compose freely — a bundle's T-shirt member can itself be a
-- pack-of-100 T-shirt — and this migration touches `pack_size` nowhere.
-- 0080's own header already named this exact distinction and deferred it:
-- "A real multi-SKU bundle ... is a real future feature and is not this."
--
-- ══ MEMBERSHIP IS A PRODUCT, NOT A DESIGN ══
--
-- A bundle groups `merchandise_products`, not `merchandise_designs`. A
-- product can carry zero, one, or several saved designs with no "primary"
-- flag anywhere in this schema; the API's own read path picks the most
-- recently updated one (if any) to show as the bundle member's preview,
-- honestly labelled "no saved design yet" when there is none. This means
-- a product can be added to a bundle before it has ever been customised
-- — correct for the brief's own workflow ("select existing products from
-- the collection", not "select existing designs"), and it means deleting
-- or replacing a design later never silently removes the product from
-- the bundle it belongs to: the two identities are independent.
--
-- ══ SCOPED TO ONE COLLECTION, NOT CROSS-COLLECTION ══
--
-- `merchandise_bundles.collection_id` is NOT NULL: a bundle is always one
-- movie's own grouping, matching the brief's own example and the existing
-- collection-per-movie convention. Every member product's own
-- `collection_id` must match the bundle's — this is a CROSS-TABLE
-- invariant a CHECK cannot state (a constraint cannot read another
-- table), so it is enforced at the API write path instead, the same
-- discipline `design_request_annotations` already follows for its own
-- cross-table rule (0081's header).
--
-- ══ NO QUANTITY, NO ORDER-LEVEL CONCEPT ══
--
-- No price, no stock, no cart, no per-item quantity: the brief's own
-- repeated, explicit boundary ("no order, no inventory, no pricing, no
-- cart" — 0080's own header, restated across every merchandise phase this
-- branch has run) makes "2 tees + 1 hoodie per bundle" a kitting question,
-- not a design/production one. `position` exists ONLY for the UI's own
-- member ordering (drag/reorder in a list), never a count.

CREATE TABLE "merchandise_bundles" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"collection_id" uuid NOT NULL,
	"name" text NOT NULL,
	-- NULL first: most bundles may carry no description.
	"description" text,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "merchandise_bundles_name_present" CHECK (length(btrim("name")) > 0 and length("name") <= 120),
	CONSTRAINT "merchandise_bundles_description_shape" CHECK (
	  "description" is null or length("description") <= 2000
	)
);--> statement-breakpoint

ALTER TABLE "merchandise_bundles" ADD CONSTRAINT "merchandise_bundles_org_id_orgs_id_fk"
  FOREIGN KEY ("org_id") REFERENCES "public"."orgs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
-- CASCADE: deleting a collection deletes its bundles too, the same choice
-- 0080 already made for a collection's own products.
ALTER TABLE "merchandise_bundles" ADD CONSTRAINT "merchandise_bundles_collection_id_fk"
  FOREIGN KEY ("collection_id") REFERENCES "public"."merchandise_collections"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "merchandise_bundles" ADD CONSTRAINT "merchandise_bundles_created_by_users_id_fk"
  FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint

CREATE INDEX "merchandise_bundles_org_idx" ON "merchandise_bundles" USING btree ("org_id");--> statement-breakpoint
CREATE INDEX "merchandise_bundles_collection_idx" ON "merchandise_bundles" USING btree ("collection_id");--> statement-breakpoint

ALTER TABLE "merchandise_bundles" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "merchandise_bundles" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS "merchandise_bundles_org_isolation" ON "merchandise_bundles";--> statement-breakpoint
CREATE POLICY "merchandise_bundles_org_isolation" ON "merchandise_bundles" FOR ALL
  USING ("org_id" = app.current_org()) WITH CHECK ("org_id" = app.current_org());--> statement-breakpoint

CREATE TABLE "merchandise_bundle_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"bundle_id" uuid NOT NULL,
	"product_id" uuid NOT NULL,
	-- UI member ordering ONLY — see the file header. Assigned by the API
	-- (append = current max + 1), never a client-supplied index into
	-- anything already stored (the "never address a row by position" rule
	-- is about READING a list positionally; this is the opposite direction,
	-- a STORED display order the API itself assigns and reorders).
	"position" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "merchandise_bundle_items_position_non_negative" CHECK ("position" >= 0)
);--> statement-breakpoint

ALTER TABLE "merchandise_bundle_items" ADD CONSTRAINT "merchandise_bundle_items_org_id_orgs_id_fk"
  FOREIGN KEY ("org_id") REFERENCES "public"."orgs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "merchandise_bundle_items" ADD CONSTRAINT "merchandise_bundle_items_bundle_id_fk"
  FOREIGN KEY ("bundle_id") REFERENCES "public"."merchandise_bundles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
-- CASCADE: if a product is ever deleted (no route does this today — see
-- merchandise.ts's own route list — but the constraint must still state
-- an honest answer), its membership rows go with it. The BUNDLE and every
-- OTHER member survive; only the one row naming the deleted product does
-- not. This never touches `merchandise_designs` — a product's saved
-- designs are a completely separate table, untouched by this cascade.
ALTER TABLE "merchandise_bundle_items" ADD CONSTRAINT "merchandise_bundle_items_product_id_fk"
  FOREIGN KEY ("product_id") REFERENCES "public"."merchandise_products"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint

-- NEVER THE SAME PRODUCT TWICE IN ONE BUNDLE — a real constraint, not
-- only a UI check, same reasoning this file's header gives for not
-- inventing a quantity column: if "the tee, twice" is ever a real need it
-- is quantity, which is deliberately not in scope.
CREATE UNIQUE INDEX "merchandise_bundle_items_bundle_product_unique"
  ON "merchandise_bundle_items" USING btree ("bundle_id", "product_id");--> statement-breakpoint
CREATE INDEX "merchandise_bundle_items_org_idx" ON "merchandise_bundle_items" USING btree ("org_id");--> statement-breakpoint
CREATE INDEX "merchandise_bundle_items_bundle_idx" ON "merchandise_bundle_items" USING btree ("bundle_id");--> statement-breakpoint
CREATE INDEX "merchandise_bundle_items_product_idx" ON "merchandise_bundle_items" USING btree ("product_id");--> statement-breakpoint

ALTER TABLE "merchandise_bundle_items" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "merchandise_bundle_items" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS "merchandise_bundle_items_org_isolation" ON "merchandise_bundle_items";--> statement-breakpoint
CREATE POLICY "merchandise_bundle_items_org_isolation" ON "merchandise_bundle_items" FOR ALL
  USING ("org_id" = app.current_org()) WITH CHECK ("org_id" = app.current_org());
