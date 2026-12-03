-- 0147 — THE SIZE UNIVERSE'S CHARTS (the teacher's design, "Production
-- Houses, Budget & Size Universe", 2 December 2026).
--
-- For Ritik's review: a packages/ change.
--
-- His Size charts tab draws a chart per country, gender and garment category,
-- with every value editable, a title, a brand, a colour, the measurements it
-- shows and the size range it covers. Here each chart a studio keeps is a row,
-- and each value is a cell. (Not 0142's `size_charts`: that is the
-- Measurement Library's one Indian chart per gender, a different screen.)
--
-- ── WHERE A VALUE CAME FROM ──
--
-- His file fills every chart from one Indian table multiplied by a factor per
-- country, and says under it: "Starting values … adjusted per country. Check
-- them against your own fit block before production." Those are a template,
-- not any country's published sizes, so they are never shown as a chart of
-- the studio's own: a chart is empty until a person fills it, by typing, or
-- by choosing to start from his values. Each cell records which (`source`),
-- and a starting value stays marked as one until somebody types over it.
--
-- Measurements are his keys; values are body measurements in centimetres (the
-- page converts to inches for display only).
CREATE TABLE "size_universe_charts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"country" text NOT NULL,
	"gender" text NOT NULL,
	"category" text NOT NULL,
	"title" text,
	"brand" text,
	"theme" text,
	"measures" text[],
	"size_from" integer DEFAULT 0 NOT NULL,
	"size_to" integer DEFAULT 7 NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "size_universe_charts_country_valid" CHECK ("country" IN ('US','UK','EU','IN','JP','KR','CN','ID','AF')),
	CONSTRAINT "size_universe_charts_gender_valid" CHECK ("gender" IN ('women','men','kids')),
	CONSTRAINT "size_universe_charts_category_usable" CHECK (btrim("category") <> '' AND length("category") <= 60),
	CONSTRAINT "size_universe_charts_text_usable" CHECK (
	  ("title" IS NULL OR (btrim("title") <> '' AND length("title") <= 200))
	  AND ("brand" IS NULL OR (btrim("brand") <> '' AND length("brand") <= 120))),
	CONSTRAINT "size_universe_charts_theme_shape" CHECK ("theme" IS NULL OR "theme" ~ '^#[0-9a-f]{6}$'),
	-- NULL is his category's own measurements; a list is the person's choice, each one of his keys.
	CONSTRAINT "size_universe_charts_measures_known" CHECK ("measures" IS NULL OR (
	  cardinality("measures") <= 30
	  AND array_position("measures", NULL) IS NULL
	  AND (cardinality("measures") = 0 OR array_to_string("measures", chr(10)) !~
	    '(?n)^(?!(chest|bust|waist|hip|shoulder|sleeve|toplen|neck|underbust|thigh|rise|inseam|outseam|dresslen|kurtalen|skirtlen|lehlen|jacketlen|shortlen|height)$)'))),
	CONSTRAINT "size_universe_charts_range_ordered" CHECK ("size_from" BETWEEN 0 AND 7 AND "size_to" BETWEEN "size_from" AND 7)
);--> statement-breakpoint
CREATE TABLE "size_universe_values" (
	"chart_id" uuid NOT NULL,
	"org_id" uuid NOT NULL,
	"measure" text NOT NULL,
	"size_index" integer NOT NULL,
	"value_cm" numeric(6, 1) NOT NULL,
	"source" text NOT NULL,
	"updated_by" uuid NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "size_universe_values_pk" PRIMARY KEY ("chart_id", "measure", "size_index"),
	CONSTRAINT "size_universe_values_measure_known" CHECK ("measure" IN
	  ('chest','bust','waist','hip','shoulder','sleeve','toplen','neck','underbust','thigh','rise','inseam','outseam',
	   'dresslen','kurtalen','skirtlen','lehlen','jacketlen','shortlen','height')),
	CONSTRAINT "size_universe_values_size_in_range" CHECK ("size_index" BETWEEN 0 AND 7),
	CONSTRAINT "size_universe_values_cm_plausible" CHECK ("value_cm" > 0 AND "value_cm" < 300),
	-- A starting value is his template's, until a person types over it; then it is theirs.
	CONSTRAINT "size_universe_values_source_valid" CHECK ("source" IN ('start','typed'))
);--> statement-breakpoint
ALTER TABLE "size_universe_charts" ADD CONSTRAINT "size_universe_charts_org_id_fk"
  FOREIGN KEY ("org_id") REFERENCES "public"."orgs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "size_universe_charts" ADD CONSTRAINT "size_universe_charts_created_by_fk"
  FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "size_universe_charts_one_per_kind" ON "size_universe_charts" USING btree ("org_id", "country", "gender", "category");--> statement-breakpoint
ALTER TABLE "size_universe_values" ADD CONSTRAINT "size_universe_values_chart_id_fk"
  FOREIGN KEY ("chart_id") REFERENCES "public"."size_universe_charts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "size_universe_values" ADD CONSTRAINT "size_universe_values_org_id_fk"
  FOREIGN KEY ("org_id") REFERENCES "public"."orgs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "size_universe_values" ADD CONSTRAINT "size_universe_values_updated_by_fk"
  FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "size_universe_charts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "size_universe_charts" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "size_universe_charts_org_isolation" ON "size_universe_charts" FOR ALL
  USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint
ALTER TABLE "size_universe_values" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "size_universe_values" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "size_universe_values_org_isolation" ON "size_universe_values" FOR ALL
  USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());
