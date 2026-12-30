-- Closet (sir's prototype): what a piece is, the week and occasions it is planned on, and saved looks.
-- The pieces stay library_items rows, so nothing already kept moves. Every nullable column's CHECK decides NULL first.
ALTER TABLE "library_items" ADD COLUMN "closet_group" text;--> statement-breakpoint
ALTER TABLE "library_items" ADD COLUMN "closet_type" text;--> statement-breakpoint
ALTER TABLE "library_items" ADD COLUMN "closet_colour" text;--> statement-breakpoint
ALTER TABLE "library_items" ADD COLUMN "closet_occasions" text[] DEFAULT '{}' NOT NULL;--> statement-breakpoint
ALTER TABLE "library_items" ADD CONSTRAINT "library_items_closet_group_valid" CHECK (
  "closet_group" IS NULL OR ("library" = 'closet' AND "closet_group" IN
    ('Fashion Casuals','Fashion Couture','Fashion Ethnic','Fashion Basics','Accessories','Footwear & headwear','Jewellery')));--> statement-breakpoint
ALTER TABLE "library_items" ADD CONSTRAINT "library_items_closet_type_usable" CHECK (
  "closet_type" IS NULL OR ("library" = 'closet' AND btrim("closet_type") <> '' AND length("closet_type") <= 40));--> statement-breakpoint
ALTER TABLE "library_items" ADD CONSTRAINT "library_items_closet_colour_hex" CHECK (
  "closet_colour" IS NULL OR ("library" = 'closet' AND "closet_colour" ~ '^#[0-9a-f]{6}$'));--> statement-breakpoint
ALTER TABLE "library_items" ADD CONSTRAINT "library_items_closet_occasions_bounded" CHECK (
  cardinality("closet_occasions") <= 8 AND array_position("closet_occasions", NULL) IS NULL AND array_position("closet_occasions", '') IS NULL
  AND ("library" = 'closet' OR cardinality("closet_occasions") = 0));--> statement-breakpoint

CREATE TABLE "closet_occasions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL REFERENCES "orgs"("id") ON DELETE cascade,
	"name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "closet_occasions_name_usable" CHECK (btrim("name") <> '' AND length("name") <= 40)
);--> statement-breakpoint
CREATE UNIQUE INDEX "closet_occasions_org_name" ON "closet_occasions" ("org_id", lower("name"));--> statement-breakpoint

CREATE TABLE "closet_plan" (
	"org_id" uuid NOT NULL REFERENCES "orgs"("id") ON DELETE cascade,
	"slot" text NOT NULL,
	"item_id" uuid NOT NULL REFERENCES "library_items"("id") ON DELETE cascade,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	PRIMARY KEY ("org_id", "slot", "item_id"),
	CONSTRAINT "closet_plan_slot_valid" CHECK ("slot" ~ '^(d:(Mon|Tue|Wed|Thu|Fri|Sat|Sun)|o:.{1,40})$')
);--> statement-breakpoint

CREATE TABLE "closet_looks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL REFERENCES "orgs"("id") ON DELETE cascade,
	"name" text NOT NULL,
	"slot" text,
	"tags" text[] DEFAULT '{}' NOT NULL,
	"notes" text,
	"created_by" uuid NOT NULL REFERENCES "users"("id") ON DELETE restrict,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "closet_looks_name_usable" CHECK (btrim("name") <> '' AND length("name") <= 120),
	CONSTRAINT "closet_looks_slot_valid" CHECK ("slot" IS NULL OR "slot" ~ '^(d:(Mon|Tue|Wed|Thu|Fri|Sat|Sun)|o:.{1,40})$'),
	CONSTRAINT "closet_looks_tags_bounded" CHECK (cardinality("tags") <= 6 AND array_position("tags", NULL) IS NULL AND array_position("tags", '') IS NULL),
	CONSTRAINT "closet_looks_notes_usable" CHECK ("notes" IS NULL OR (btrim("notes") <> '' AND length("notes") <= 2000))
);--> statement-breakpoint
CREATE INDEX "closet_looks_org" ON "closet_looks" ("org_id", "updated_at");--> statement-breakpoint

CREATE TABLE "closet_look_items" (
	"look_id" uuid NOT NULL REFERENCES "closet_looks"("id") ON DELETE cascade,
	"item_id" uuid NOT NULL REFERENCES "library_items"("id") ON DELETE cascade,
	"org_id" uuid NOT NULL REFERENCES "orgs"("id") ON DELETE cascade,
	"x" integer NOT NULL,
	"y" integer NOT NULL,
	"scale_pct" integer NOT NULL,
	"z" integer NOT NULL,
	PRIMARY KEY ("look_id", "item_id"),
	CONSTRAINT "closet_look_items_place_on_board" CHECK ("x" BETWEEN 0 AND 4000 AND "y" BETWEEN 0 AND 4000 AND "scale_pct" BETWEEN 40 AND 220 AND "z" BETWEEN 0 AND 1000)
);--> statement-breakpoint

ALTER TABLE "closet_occasions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "closet_occasions" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "closet_occasions_org_isolation" ON "closet_occasions" FOR ALL
  USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint
ALTER TABLE "closet_plan" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "closet_plan" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "closet_plan_org_isolation" ON "closet_plan" FOR ALL
  USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint
ALTER TABLE "closet_looks" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "closet_looks" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "closet_looks_org_isolation" ON "closet_looks" FOR ALL
  USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint
ALTER TABLE "closet_look_items" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "closet_look_items" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "closet_look_items_org_isolation" ON "closet_look_items" FOR ALL
  USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());
