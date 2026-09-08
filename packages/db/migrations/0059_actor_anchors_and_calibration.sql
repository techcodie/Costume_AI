-- A MEASUREMENT POINT ON AN ACTOR IS A FACT ABOUT THE ACTOR, NOT ABOUT A SCREEN.
--
-- The actor-overlay points added in 6cc7d2c lived in React state and in the
-- mannequin's coordinate space: `pointFromAnchor` places a point relative to a
-- BODY REGION's anchor, so the point moves when a measurement deforms the
-- figure, and it is gone entirely on reload. That is correct for annotating a
-- schematic and wrong for marking a photograph — a shoulder is at a fixed
-- place on a photograph no matter what anybody types into the table.
--
-- ── WHAT IS STORED, AND IN WHICH SPACE ──
--
-- Anchors are NORMALISED to the reference image: (0,0) is its top-left corner,
-- (1,1) its bottom-right. Nothing about a viewport is stored — not pixels, not
-- zoom, not pan, not which of Single/Split/Triple was on screen. The renderer
-- projects actor space -> screen on every frame, so resizing the window,
-- zooming, panning or changing layout cannot move a point: there is no screen
-- quantity in the stored value to become stale.
--
--     stored:   ax = 0.42, ay = 0.31          (actor space)
--     drawn:    ax * imageWidth  + panX ...   (derived, never persisted)
--
-- The four columns live on `specification_poms` rather than in a table of
-- their own because they describe THE MEASUREMENT — the same row that already
-- owns `view`, `measurement_type` and `body_region`. A separate table would be
-- a second place a measurement's geometry could live, and reconciling the two
-- is the "parallel measurement system" this product keeps refusing to build.
--
-- `view` is reused as-is and is what makes Front and Side independent
-- coordinate spaces: a front photo and a side photo are different images, so
-- (0.42, 0.31) means a different place in each. Nothing has to be added for
-- that; a measurement already knows which view it was taken on.
--
-- Sketch coordinates (`start_x`..`end_y`, in grid units) are UNTOUCHED and
-- remain independent. A measurement drawn on the grid has sketch coordinates
-- and no anchors; one marked on the photo has anchors and no sketch
-- coordinates. Both are complete measurements; neither is derived from the
-- other, and there is deliberately no lossy projection between them — the
-- old `bodyPointToGrid` round-trip is what this replaces.
--
-- ── CALIBRATION IS A ROW, NOT A NUMBER ──
--
-- A photograph does not know its own scale. `specification_calibrations`
-- stores the two points somebody clicked and the real distance they said lies
-- between them, per specification per view, and the scale is DERIVED:
--
--     cmPerUnit = known_cm / hypot(bx - ax, by - ay)
--
-- Storing the evidence rather than the quotient means a calibration can be
-- read back, shown, checked and corrected. A bare `scale` column would be a
-- number nobody could audit — and the same reasoning as
-- `specification_pom_values.source`: the input is worth keeping, not just the
-- result.
--
-- One row per (specification, view): front and side photographs are different
-- images at different distances, and one scale cannot describe both. This is
-- separate from `measurement_specifications.sketch_scale_cm_per_unit`, which
-- calibrates the drawn GRID and is unchanged.
--
-- ── THE CHECKS, AND THE NULL CASE IN EACH ──
--
-- A CHECK is satisfied by TRUE *and by UNKNOWN*, so every constraint below
-- decides its NULL case explicitly rather than letting one fall through:
--
--   anchors_complete    all four present or all four absent — the same shape
--                       as `specification_poms_coords_complete`, and total in
--                       both directions rather than a comparison that goes
--                       UNKNOWN when a column is NULL.
--   anchors_in_range    each column is `IS NULL OR` in [0,1].
--
--                       AND AN HONEST NOTE ABOUT WHAT THAT ARM DOES, because
--                       it was checked rather than assumed: it is NOT what
--                       refuses a bad value. Removing one arm and re-running
--                       this file's tests changes nothing, because `UNKNOWN
--                       AND FALSE` is FALSE — an out-of-range column still
--                       loses the conjunction on its own. And the all-NULL
--                       row is ACCEPTED either way, which is the correct
--                       outcome for an unanchored measurement.
--
--                       What the arms buy is that the predicate is TOTAL: it
--                       evaluates to TRUE, not UNKNOWN, on the common
--                       unanchored row, and it survives being restructured
--                       later (an OR, a NOT, an extra arm) without silently
--                       acquiring the hole. `anchors_complete` above is what
--                       actually forbids the half-anchored case.
--   calibration_*       every column is NOT NULL, so the range and positivity
--                       tests have no NULL to be evaluated against.
--   calibration_points_distinct
--                       the one that is easy to miss: two IDENTICAL points
--                       have zero distance, and `known_cm / 0` is Infinity.
--                       That is not a bad scale, it is a value no arithmetic
--                       downstream can survive, so it is refused at the
--                       boundary rather than guarded at ten call sites.
--
-- All five are registered in packages/db/test/constraints.test.ts with a test
-- that watches each reject a row.

ALTER TABLE "specification_poms" ADD COLUMN "anchor_ax" numeric(7, 6);--> statement-breakpoint
ALTER TABLE "specification_poms" ADD COLUMN "anchor_ay" numeric(7, 6);--> statement-breakpoint
ALTER TABLE "specification_poms" ADD COLUMN "anchor_bx" numeric(7, 6);--> statement-breakpoint
ALTER TABLE "specification_poms" ADD COLUMN "anchor_by" numeric(7, 6);--> statement-breakpoint

ALTER TABLE "specification_poms"
  ADD CONSTRAINT "specification_poms_anchors_complete"
  CHECK (
    ("anchor_ax" is null and "anchor_ay" is null and "anchor_bx" is null and "anchor_by" is null)
    or ("anchor_ax" is not null and "anchor_ay" is not null
        and "anchor_bx" is not null and "anchor_by" is not null)
  );--> statement-breakpoint

ALTER TABLE "specification_poms"
  ADD CONSTRAINT "specification_poms_anchors_in_range"
  CHECK (
    ("anchor_ax" is null or ("anchor_ax" >= 0 and "anchor_ax" <= 1))
    and ("anchor_ay" is null or ("anchor_ay" >= 0 and "anchor_ay" <= 1))
    and ("anchor_bx" is null or ("anchor_bx" >= 0 and "anchor_bx" <= 1))
    and ("anchor_by" is null or ("anchor_by" >= 0 and "anchor_by" <= 1))
  );--> statement-breakpoint

CREATE TABLE "specification_calibrations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"specification_id" uuid NOT NULL,
	"view" text NOT NULL,
	"ax" numeric(7, 6) NOT NULL,
	"ay" numeric(7, 6) NOT NULL,
	"bx" numeric(7, 6) NOT NULL,
	"by" numeric(7, 6) NOT NULL,
	"known_cm" numeric(6, 2) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "specification_calibrations_view_valid"
	  CHECK ("view" in ('front','side','back')),
	CONSTRAINT "specification_calibrations_known_positive"
	  CHECK ("known_cm" > 0),
	CONSTRAINT "specification_calibrations_in_range"
	  CHECK ("ax" >= 0 and "ax" <= 1 and "ay" >= 0 and "ay" <= 1
	     and "bx" >= 0 and "bx" <= 1 and "by" >= 0 and "by" <= 1),
	CONSTRAINT "specification_calibrations_points_distinct"
	  CHECK ("ax" <> "bx" or "ay" <> "by")
);--> statement-breakpoint

ALTER TABLE "specification_calibrations" ADD CONSTRAINT "specification_calibrations_org_id_orgs_id_fk"
  FOREIGN KEY ("org_id") REFERENCES "public"."orgs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "specification_calibrations" ADD CONSTRAINT "specification_calibrations_specification_id_measurement_specifications_id_fk"
  FOREIGN KEY ("specification_id") REFERENCES "public"."measurement_specifications"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint

CREATE INDEX "specification_calibrations_org_idx" ON "specification_calibrations" USING btree ("org_id");--> statement-breakpoint
CREATE UNIQUE INDEX "specification_calibrations_spec_view_key"
  ON "specification_calibrations" USING btree ("specification_id","view");--> statement-breakpoint

-- RLS, following 0050's pattern exactly. rls.test.ts enumerates pg_class
-- directly, so this table would fail that test the moment it existed without
-- a policy — which is why it is here in the same migration rather than a
-- separate one nobody remembers to write.
ALTER TABLE "specification_calibrations" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "specification_calibrations" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS "specification_calibrations_org_isolation" ON "specification_calibrations";--> statement-breakpoint
CREATE POLICY "specification_calibrations_org_isolation" ON "specification_calibrations" FOR ALL
  USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());
