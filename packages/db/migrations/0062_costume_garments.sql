-- ══ A COSTUME IS SEVERAL GARMENTS, AND THEY SHARE ONE BODY ══
--
-- ── WHY THIS NEEDED SCHEMA AT ALL ──
--
-- 0061 put `garment_type` and `fit_profile` on `measurement_specifications`,
-- which says: one specification, one garment. A scene's costume is routinely
-- three — a shirt, a jacket, trousers — each with its own cut, its own
-- allowance and its own production measurements, all taken off ONE actor.
--
-- Before adding a table the existing ones were checked for somewhere this
-- could live, and none of them can:
--
--   `costumes`                    — keyed on (character, scene), belongs to the
--                                   costume workspace, has no relation to a
--                                   measurement specification at all. Its
--                                   `config` jsonb is documented as read and
--                                   written whole by one editor, which is the
--                                   opposite of what a per-garment allowance
--                                   needs.
--   `measurement_categories`      — deliberately free text. Its own comment says
--                                   the database has no reason to know what a
--                                   label means, and garment coverage is exactly
--                                   a thing the database has to know.
--   `specification_poms`          — a measured point on a BODY. Putting garments
--                                   here would be the second body this phase
--                                   exists to refuse.
--   `specification_ease_overrides` — the closest fit by shape, and keyed
--                                   `(specification_id, body_region)`. That key
--                                   IS the single-garment assumption.
--
-- ── NOTHING IS BACKFILLED, AND NOTHING EXISTING CHANGES MEANING ──
--
-- Every current specification has zero rows here, and zero rows means the
-- application resolves its `garment_type`/`fit_profile` into one garment
-- exactly as it did before — see `resolveGarments` in apps/web/lib/garment.ts.
-- Those two columns are untouched and still read. A specification only stops
-- using them once somebody has deliberately given it a second garment, and the
-- first one is carried across at that moment rather than left behind.

CREATE TABLE "specification_garments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"specification_id" uuid NOT NULL,
	-- What a costume person calls it: "Black Leather Jacket". Distinct from
	-- `garment_type`, which is the structured vocabulary the fit engine reads.
	-- A name is what gets said out loud in a fitting room and a type is what
	-- decides which regions carry an allowance; collapsing them would mean
	-- either a picker full of free text or a costume nobody can refer to.
	"name" text NOT NULL,
	-- NULLABLE, and it means the same thing as on `measurement_specifications`:
	-- nobody has said what this is, so it draws the neutral base layer. It
	-- exists so a legacy specification whose type was never set can be carried
	-- across faithfully when it gains a second garment, rather than being
	-- silently assigned a costume it never had.
	"garment_type" text,
	"fit_profile" text DEFAULT 'regular' NOT NULL,
	-- Explicit ordering, because insertion order is not an order: it is
	-- whatever the storage engine returns, and it changes under an update.
	-- Ties break on (created_at, id) in the query, so the sequence is total
	-- even when two garments share a number.
	"sort_order" integer DEFAULT 0 NOT NULL,
	-- Whether this layer is DRAWN. Not whether it exists — hiding a jacket to
	-- look at the shirt underneath must never be a way to lose the jacket, so
	-- this is a rendering flag and deleting is the separate, explicit act.
	"visible" boolean DEFAULT true NOT NULL,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	-- `name` is NOT NULL, so `length(btrim(...))` cannot return NULL and this
	-- cannot evaluate to UNKNOWN. A garment with a blank name is unusable in
	-- the one place a garment is for — being named in a fitting room.
	CONSTRAINT "specification_garments_name_present"
	  CHECK (length(btrim("name")) > 0 and length("name") <= 120),
	-- The NULL arm is what makes this predicate TOTAL, exactly as in 0061. It
	-- is not what refuses a bad value: `UNKNOWN AND FALSE` is FALSE, so a wrong
	-- string still loses on its own.
	CONSTRAINT "specification_garments_type_valid"
	  CHECK (
	    "garment_type" is null
	    or "garment_type" in
	      ('top','tshirt','blouse','jacket','dress','trousers','skirt','shorts',
	       'costume_top','costume_bottom','custom')
	  ),
	-- NOT NULL with a default one line up, so `IN (...)` is never UNKNOWN.
	CONSTRAINT "specification_garments_fit_profile_valid"
	  CHECK ("fit_profile" in ('fitted','regular','relaxed','oversized')),
	-- NOT NULL with a default, so neither comparison can go UNKNOWN. The upper
	-- bound is a sanity limit on a hand-set field: a costume is a handful of
	-- pieces, and a five-figure sort order is a bug rather than a wardrobe.
	CONSTRAINT "specification_garments_sort_order_sane"
	  CHECK ("sort_order" >= 0 and "sort_order" <= 999)
);--> statement-breakpoint

ALTER TABLE "specification_garments" ADD CONSTRAINT "specification_garments_org_id_orgs_id_fk"
  FOREIGN KEY ("org_id") REFERENCES "public"."orgs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "specification_garments" ADD CONSTRAINT "specification_garments_specification_id_measurement_specifications_id_fk"
  FOREIGN KEY ("specification_id") REFERENCES "public"."measurement_specifications"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint

CREATE INDEX "specification_garments_org_idx" ON "specification_garments" USING btree ("org_id");--> statement-breakpoint
-- The read path: every garment of one specification, in order. Ordering lives
-- in the index so the list a costume person reads is not a sort in memory over
-- rows the planner happened to return first.
CREATE INDEX "specification_garments_spec_order_idx"
  ON "specification_garments" USING btree ("specification_id","sort_order","created_at");--> statement-breakpoint

ALTER TABLE "specification_garments" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "specification_garments" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS "specification_garments_org_isolation" ON "specification_garments";--> statement-breakpoint
CREATE POLICY "specification_garments_org_isolation" ON "specification_garments" FOR ALL
  USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint

-- ══ AN ALLOWANCE BELONGS TO A GARMENT, NOT TO A SPECIFICATION ══
--
-- A shirt's chest allowance and a jacket's are different numbers about the same
-- chest, so `(specification_id, body_region)` can no longer be the key. The
-- column is added rather than the table replaced: every existing row keeps its
-- value, keeps its specification, and gets a NULL `garment_id` — which is
-- precisely "this override belongs to the specification's own legacy garment",
-- the one thing those rows have always meant.
ALTER TABLE "specification_ease_overrides"
  ADD COLUMN "garment_id" uuid;--> statement-breakpoint

ALTER TABLE "specification_ease_overrides"
  ADD CONSTRAINT "specification_ease_overrides_garment_id_specification_garments_id_fk"
  FOREIGN KEY ("garment_id") REFERENCES "public"."specification_garments"("id")
  ON DELETE cascade ON UPDATE no action;--> statement-breakpoint

-- The old index enforced one override per region per SPECIFICATION, which is
-- now wrong in the direction that loses data: it would refuse a jacket's chest
-- allowance because a shirt already had one. Two partial indexes replace it and
-- together enforce strictly more than it did — one row per region per garment,
-- and one row per region for the legacy garment that has no record.
--
-- Partial rather than a single index on (specification_id, garment_id,
-- body_region), because NULLs are distinct in a unique index: that version
-- would admit any number of legacy rows for one region, which is the exact
-- ambiguity the original index existed to refuse.
DROP INDEX IF EXISTS "specification_ease_overrides_spec_region_key";--> statement-breakpoint
CREATE UNIQUE INDEX "specification_ease_overrides_garment_region_key"
  ON "specification_ease_overrides" USING btree ("garment_id","body_region")
  WHERE "garment_id" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "specification_ease_overrides_legacy_region_key"
  ON "specification_ease_overrides" USING btree ("specification_id","body_region")
  WHERE "garment_id" is null;
