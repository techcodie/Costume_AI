-- A CURVE A DESIGNER BENT IS WORK, NOT A VIEW STATE.
--
-- The body curves added for the fitting surface lived in React state and
-- nowhere else: `CurveBends` is a map held by `ActorReferenceWorkspace`, and a
-- reload returned every edge to its natural shape. The surface said so —
-- "Curves are not saved yet" — which was honest and is not a substitute for
-- saving them. Shaping a body is the slowest thing a designer does on that
-- screen and the only thing on it that was thrown away.
--
-- ── WHAT IS STORED, AND IN WHICH SPACE ──
--
-- One number per curve: how far it is bent, as a FRACTION OF ITS OWN SPAN.
-- Nothing about a viewport is stored — not pixels, not zoom, not pan, not
-- which of Single/Split/Triple was on screen, not which handle was selected.
-- The renderer derives a handle position from the bend and the body's current
-- geometry on every frame, so resizing the window, changing body type or
-- editing a measurement cannot move a stored curve: there is no screen
-- quantity in the value to become stale. This is the rule 0059 set for actor
-- anchors, applied to the other thing on that screen a person authors by hand.
--
--     stored:   bend = -0.1200          (fraction of span)
--     drawn:    derived from bend and the CURRENT figure, never persisted
--
-- ── WHY THERE IS NO `view` COLUMN, WHICH LOOKS LIKE AN OMISSION ──
--
-- Because a bend is not per-view, and storing it per-view would CHANGE the
-- product rather than persist it. `body-curves.ts` divides curves in two:
--
--   outline   the body's own edge — the same silhouette from in front and
--             from behind, so ONE BEND SERVES BOTH VIEWS. Bending the waist
--             from the front is the same act as bending it from the back,
--             because it is the same edge.
--   contour   a line drawn inside the body that only one view shows: the
--             under-bust in front, the blades and the seat behind.
--
-- A `view` column would give the waist a front bend and a back bend that
-- could disagree, and there is no such thing — the figure has one waist. The
-- catalogue's own `views` list is what keeps a contour off the view that does
-- not show it, and it does that in code where the drawing happens. So the key
-- here is the curve, and the curve alone.
--
-- ── ABSENCE IS THE RESET ──
--
-- A curve at rest has no row. `bend <> 0` is enforced rather than left to the
-- writer, so "returned to its natural shape" cannot be recorded as a stored
-- zero: reset DELETES. An explicitly neutral value and a value nobody ever set
-- would otherwise read identically, and only one of them is a decision.
--
-- ── WHY THE RANGE HERE IS WIDER THAN THE PRODUCT'S ──
--
-- Each curve has its own stops in `body-curves.ts` — the waist bends further
-- than the outer thigh — and those are tuning constants chosen so the furthest
-- a drag can go still draws a body. Freezing eight pairs of them into a CHECK
-- would make every future adjustment a migration, which is the reasoning
-- `fit_profile` already records for its ease allowances. So the database
-- refuses only what is not a bend at all, and the exact stops stay in the code
-- that owns them, applied on the way in by `clampBend`.
--
CREATE TABLE "specification_body_curves" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"specification_id" uuid NOT NULL,
	"curve_key" text NOT NULL,
	"bend" numeric(6, 4) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	-- The catalogue in body-curves.ts, as a closed set. A typo here would be a
	-- stored curve nothing draws, which is invisible until somebody reloads.
	CONSTRAINT "specification_body_curves_key_valid"
	  CHECK ("curve_key" in (
	    'shoulder-slope','bust-side','waist-side','hip-side','thigh-side',
	    'under-bust-line','blade-line','seat-line'
	  )),
	-- Every column in this comparison is NOT NULL, so both are total.
	CONSTRAINT "specification_body_curves_bend_in_range"
	  CHECK ("bend" >= -1 and "bend" <= 1),
	CONSTRAINT "specification_body_curves_bend_not_neutral"
	  CHECK ("bend" <> 0)
);--> statement-breakpoint
ALTER TABLE "specification_body_curves" ADD CONSTRAINT "specification_body_curves_org_id_orgs_id_fk"
  FOREIGN KEY ("org_id") REFERENCES "public"."orgs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "specification_body_curves" ADD CONSTRAINT "specification_body_curves_specification_id_measurement_specifications_id_fk"
  FOREIGN KEY ("specification_id") REFERENCES "public"."measurement_specifications"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "specification_body_curves_org_idx" ON "specification_body_curves" USING btree ("org_id");--> statement-breakpoint
CREATE UNIQUE INDEX "specification_body_curves_spec_curve_key"
  ON "specification_body_curves" USING btree ("specification_id","curve_key");--> statement-breakpoint
ALTER TABLE "specification_body_curves" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "specification_body_curves" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS "specification_body_curves_org_isolation" ON "specification_body_curves";--> statement-breakpoint
CREATE POLICY "specification_body_curves_org_isolation" ON "specification_body_curves" FOR ALL
  USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());
