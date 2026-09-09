-- ── EASE IS THE THIRD NUMBER, AND IT HAS NEVER BEEN STORED ──
--
-- This schema already draws the line the costume workflow actually needs:
-- `character_measurements` is a BODY ("what someone's chest measures") and
-- `measurement_specifications` is a GARMENT ("what a jacket's chest measures").
-- What it has never held is the quantity BETWEEN them — how much room the
-- garment has over the body it is cut for.
--
-- Until now the simulation had no way to say it either. The croquis drew a
-- garment layer at a fixed 1.4-unit inset in the SVG's own coordinate space:
-- not centimetres, not per region, not per garment, and not a number anybody
-- could read, print, or work to. It was a drawing offset that looked like an
-- allowance.
--
-- Two columns and one table make it a real quantity:
--
--   garment_type   WHAT the costume is. Controlled vocabulary, because it
--                  decides WHICH regions get ease at all — a skirt has no
--                  chest ease and a t-shirt has no inseam. `measurement_
--                  categories` cannot do this job: it is deliberately free
--                  text ("Period Drama", "Jackets & Coats"), a label a
--                  department invents to organise its own specs, and its own
--                  comment says the database has no reason to know what one
--                  means. A fit calculation does need to know, so this is a
--                  second, narrower thing rather than a reinterpretation of
--                  the first.
--
--   fit_profile    HOW MUCH room. Four steps, NOT NULL with a default,
--                  because every garment has a fit whether or not anybody has
--                  said so and 'regular' is the least surprising answer.
--
--   specification_ease_overrides
--                  One region's ease, set by hand, overriding what the
--                  profile would give. A separate table rather than a jsonb
--                  column on the spec, for the reason this schema's own
--                  header gives for preferring tables: these are individually
--                  addressable — one region is written at a time by one
--                  control, and a CHECK can then actually refuse a bad
--                  region or an absurd allowance, which no jsonb blob can.
--
-- ── WHAT IS *NOT* HERE, ON PURPOSE ──
--
-- The ease VALUES are not in the database. They are product defaults in
-- `apps/web/lib/garment.ts`, per garment type and fit profile, and they are
-- configurable assumptions rather than industry standards — the comment there
-- says so in those words. Storing them here would freeze a guess into the
-- schema and make every future adjustment a migration.
--
-- Nor is a garment MEASUREMENT stored. A garment measurement is
-- `body + ease`, derived on every read from two numbers that are stored. A
-- third stored column would be a value that can silently disagree with the
-- two it comes from, which is the class of defect this repository keeps
-- finding.
--
-- `specification_poms.tolerance_cm` is NOT this and must not be confused with
-- it. Its own comment is explicit: tolerance is a manufacturing allowance a
-- tailor works to, never an adjustment to the number. Ease IS an adjustment
-- to the number — it is the difference between the body and the garment. The
-- two stay separate columns because they answer different questions.
--
-- ── NOTHING IS BACKFILLED AND NOTHING CHANGES SHAPE ──
--
-- `garment_type` is NULL on every existing row and NULL means "nobody has
-- said". The simulation renders a neutral base layer for that, which is
-- exactly what it rendered before this migration, so no existing
-- specification looks different until somebody chooses a costume.

ALTER TABLE "measurement_specifications"
  ADD COLUMN "garment_type" text;--> statement-breakpoint

ALTER TABLE "measurement_specifications"
  ADD COLUMN "fit_profile" text DEFAULT 'regular' NOT NULL;--> statement-breakpoint

-- The NULL arm is what makes this predicate TOTAL. Without it every existing
-- row — all of which have a NULL garment_type — would be refused, and the
-- migration would fail on any non-empty database. It is not what refuses a bad
-- value: `UNKNOWN AND FALSE` is FALSE, so a wrong string loses on its own.
ALTER TABLE "measurement_specifications"
  ADD CONSTRAINT "measurement_specifications_garment_type_valid"
  CHECK (
    "garment_type" is null
    or "garment_type" in
      ('top','tshirt','blouse','jacket','dress','trousers','skirt','shorts',
       'costume_top','costume_bottom','custom')
  );--> statement-breakpoint

-- NOT NULL with a default, so `IN (...)` is never UNKNOWN here. Said out loud
-- because the soundness of this constraint rests on the NOT NULL one line
-- above it, and a later relaxation of that would quietly open a hole.
ALTER TABLE "measurement_specifications"
  ADD CONSTRAINT "measurement_specifications_fit_profile_valid"
  CHECK ("fit_profile" in ('fitted','regular','relaxed','oversized'));--> statement-breakpoint

CREATE TABLE "specification_ease_overrides" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"specification_id" uuid NOT NULL,
	"body_region" text NOT NULL,
	"ease_cm" numeric(5, 2) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	-- Both columns are NOT NULL, so neither expression below can evaluate to
	-- UNKNOWN and be admitted by it. That is a property of the column
	-- definitions two lines up, not of these CHECKs, and it is the reason
	-- neither needs an `is not null` arm the way the nullable columns
	-- elsewhere in this schema do.
	--
	-- The vocabulary is 0060's, in full: every place a tape goes, including
	-- the knee and the ankle a trouser hem needs.
	CONSTRAINT "specification_ease_overrides_region_valid"
	  CHECK ("body_region" in
	    ('neck','shoulder','chest','waist','hip','sleeve','inseam','thigh',
	     'knee','ankle','length')),
	-- Zero is allowed: "this garment has no ease here" is a real answer a
	-- costume person may want. NEGATIVE is not — a garment smaller than the
	-- body it is drawn on would render inside the figure, which the
	-- simulation treats as an impossible state rather than a tight fit. This
	-- product has no stretch model, and pretending a negative number means one
	-- would be inventing tailoring it cannot do. The upper bound is a
	-- sanity limit on a hand-typed field, not a tailoring claim.
	CONSTRAINT "specification_ease_overrides_in_range"
	  CHECK ("ease_cm" >= 0 and "ease_cm" <= 60)
);--> statement-breakpoint

ALTER TABLE "specification_ease_overrides" ADD CONSTRAINT "specification_ease_overrides_org_id_orgs_id_fk"
  FOREIGN KEY ("org_id") REFERENCES "public"."orgs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "specification_ease_overrides" ADD CONSTRAINT "specification_ease_overrides_specification_id_measurement_specifications_id_fk"
  FOREIGN KEY ("specification_id") REFERENCES "public"."measurement_specifications"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint

CREATE INDEX "specification_ease_overrides_org_idx" ON "specification_ease_overrides" USING btree ("org_id");--> statement-breakpoint
-- One override per region per spec. The UI edits a region in place, so a
-- second row for the same region is not a second opinion — it is two answers
-- to one question with nothing to say which is current.
CREATE UNIQUE INDEX "specification_ease_overrides_spec_region_key"
  ON "specification_ease_overrides" USING btree ("specification_id","body_region");--> statement-breakpoint

-- RLS, following 0050 and 0059 exactly. rls.test.ts enumerates pg_class
-- directly, so this table would fail that test the moment it existed without
-- a policy — which is why it is here in the same migration rather than a
-- separate one nobody remembers to write.
ALTER TABLE "specification_ease_overrides" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "specification_ease_overrides" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS "specification_ease_overrides_org_isolation" ON "specification_ease_overrides";--> statement-breakpoint
CREATE POLICY "specification_ease_overrides_org_isolation" ON "specification_ease_overrides" FOR ALL
  USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());
