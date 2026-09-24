-- A POINT A DESIGNER PLACED IS WORK. IT IS ALSO THE SLOWEST WORK ON THAT SCREEN.
--
-- Custom body points — "Pocket opening", "Dart apex", "Collar drop" — lived in
-- React state and nowhere else. The panel said so: "Custom points are not saved
-- yet — a reload removes them. The specification has nowhere to store them so
-- far." That was honest, and `body-custom-points.ts` had already written the
-- document a column would hold and the reader that would load it. This is the
-- column. The note becomes a save state in the same change.
--
-- ── WHY A TABLE AND NOT THE DOCUMENT THE CODE ALREADY SERIALISES ──
--
-- `serializeCustomPoints` produces one JSON document for the whole list, and a
-- single document column is one row for every point at once. That makes every
-- write a whole-list write, and a whole-list write is precisely where an edit
-- to one point erases an edit to another: two handles moved inside one debounce
-- window, and the second snapshot silently discards the first. 0065 chose a row
-- per curve for that reason and this follows it — a row per POINT, addressed by
-- the point's own minted id, so that editing one cannot touch another and
-- deleting one cannot delete another. Not by convention: structurally.
--
-- The document reader survives unchanged. It now reads rows instead of a
-- string, which is one function either way.
--
-- ── WHAT IS STORED IS AN ATTACHMENT, NOT A POSITION ──
--
-- No pixels, no viewport, no zoom, no which-view-was-open. A custom point
-- stores WHERE ON THE BODY it is, and the drawn (x, y) is derived from that on
-- whatever body is currently on screen:
--
--   head   a rigid offset from the base of the neck        (dx, dy)
--   body   between two consecutive levels of the torso-and-leg column,
--          a fraction `t` of the way down and a fraction `v` of the
--          body's half-width across                        (from, t, v)
--   limb   on one segment of an arm or a leg, `u` along and `v` across
--          as a fraction of that limb's radius              (side, joint, u, v)
--
-- So a point placed at one window size is at the same ANATOMICAL place at every
-- other, and stays there when a measurement changes the body under it. That is
-- the whole reason the coordinate model exists, and storing a bare (x, y) would
-- have thrown it away at the last step.
--
-- ── THE UNION IS SPELLED OUT, NOT FLATTENED ──
--
-- Three attachment shapes, three sets of columns, and a CHECK that admits
-- exactly one set at a time. The tempting alternative is two generic numeric
-- columns — every shape has one "along" and one "across" — and it is a lie
-- about meaning: `dx` is an offset in frame units, `t` is a fraction of a
-- bracket, `u` is a fraction of a limb. Naming them for what they are costs
-- five nullable columns and makes the round trip obviously correct.
--
-- ── WHY THERE ARE THIS MANY CHECKS ──
--
-- Not thoroughness for its own sake. `parseCustomPoints` REFUSES a malformed
-- point rather than repairing it — deliberately, because a coordinate moved to
-- 0 is a point drawn in the corner of the frame and nobody can tell that from
-- one somebody put there. So every row shape the reader would refuse is a row
-- that stores fine, loads as nothing, and reads to a designer as work that
-- vanished. Each CHECK below refuses one such row at the point it is written,
-- where the API can still answer with an error somebody can act on. The reader
-- also now REPORTS what it refused, so the two guards do not depend on each
-- other being complete.
--
-- Every one of them decides its NULL case first: `IS NOT NULL` before any
-- comparison on a nullable column, because a CHECK admits UNKNOWN and an
-- enumeration over a NULL column is UNKNOWN, not FALSE.
--
-- ── THE RANGES ARE THE READER'S OWN, TO THE DIGIT ──
--
-- |dx|,|dy| <= 1, |t|,|u| <= 20, |v| <= 100, a measurement in 0.5..300cm.
-- These are not new numbers: they are what `readAttachment` and
-- CUSTOM_MEASUREMENT_BOUNDS already accept. 0065 deliberately kept the curve
-- stops OUT of the schema because they are rendering tuning constants that
-- would make every adjustment a migration. These are the opposite — they are
-- the boundary between a value that loads and a value that disappears, so the
-- schema and the reader agree on them exactly.
--
CREATE TABLE "specification_custom_points" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"specification_id" uuid NOT NULL,
	-- The id the browser minted, `custom-` and 32 hex characters. Stable for
	-- the life of the point and never derived from the label, so a rename is a
	-- rename rather than a delete and an insert.
	"point_key" text NOT NULL,
	"label" text NOT NULL,
	"view" text NOT NULL,
	"symmetry" text NOT NULL,
	"attach_on" text NOT NULL,
	"attach_from" text,
	"attach_side" text,
	"attach_joint" text,
	"attach_dx" numeric(12, 9),
	"attach_dy" numeric(12, 9),
	"attach_t" numeric(12, 9),
	"attach_u" numeric(12, 9),
	"attach_v" numeric(12, 9),
	-- NULL kind is "no measurement on this point". A kind with a NULL value is
	-- "this is a vertical distance and nobody has taken it yet", which is a
	-- different fact from 0 and is kept distinct on purpose.
	"measurement_kind" text,
	"measurement_value_cm" numeric(6, 1),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	-- NOT NULL, so the match is total. A key of another shape is a point the
	-- reader will not load.
	CONSTRAINT "specification_custom_points_key_shape"
	  CHECK ("point_key" ~ '^custom-[A-Za-z0-9-]{1,64}$'),
	-- LABEL_MAX is 48. NOT NULL, so both arms are total.
	CONSTRAINT "specification_custom_points_label_usable"
	  CHECK (btrim("label") <> '' and length("label") <= 48),
	CONSTRAINT "specification_custom_points_view_valid"
	  CHECK ("view" in ('front','side','back')),
	/*
	 * ONE ATTACHMENT SHAPE AT A TIME. `attach_on` is NOT NULL so the CASE
	 * always selects an arm, and `ELSE false` refuses a discriminant that is
	 * not one of the three. Inside each arm every nullable column is tested
	 * with IS NULL / IS NOT NULL before it is compared, so no arm can
	 * evaluate to UNKNOWN.
	 */
	CONSTRAINT "specification_custom_points_attachment_valid" CHECK (
	  case "attach_on"
	    when 'head' then
	      "attach_dx" is not null and "attach_dy" is not null
	      and "attach_from" is null and "attach_side" is null and "attach_joint" is null
	      and "attach_t" is null and "attach_u" is null and "attach_v" is null
	    when 'body' then
	      "attach_from" is not null
	      and "attach_from" in (
	        'neck','left-shoulder','upper-bust','bust','under-bust','waist',
	        'left-hip','left-thigh','left-knee'
	      )
	      and "attach_t" is not null and "attach_v" is not null
	      and "attach_side" is null and "attach_joint" is null
	      and "attach_dx" is null and "attach_dy" is null and "attach_u" is null
	    when 'limb' then
	      "attach_side" is not null and "attach_side" in ('left','right')
	      and "attach_joint" is not null
	      and "attach_joint" in ('upper-arm','elbow','wrist','thigh','knee','ankle')
	      and "attach_u" is not null and "attach_v" is not null
	      and "attach_from" is null and "attach_dx" is null and "attach_dy" is null
	      and "attach_t" is null
	    else false
	  end
	),
	-- The reader's own bounds. Each arm opens with IS NULL, which is total, so
	-- an absent column is permitted and a present one is compared.
	CONSTRAINT "specification_custom_points_attachment_in_range" CHECK (
	  ("attach_dx" is null or ("attach_dx" >= -1 and "attach_dx" <= 1))
	  and ("attach_dy" is null or ("attach_dy" >= -1 and "attach_dy" <= 1))
	  and ("attach_t" is null or ("attach_t" >= -20 and "attach_t" <= 20))
	  and ("attach_u" is null or ("attach_u" >= -20 and "attach_u" <= 20))
	  and ("attach_v" is null or ("attach_v" >= -100 and "attach_v" <= 100))
	),
	/*
	 * BELOW THE HIPS THERE IS NO BODY WIDTH, ONLY LEGS. The torso column ends
	 * at the waist-to-hip bracket; a bracket below that has nothing for `v` to
	 * be a fraction OF, so the only place on "the body" down there is the
	 * centre line. The reader refuses a non-zero `v` there and would drop the
	 * point; this refuses the row instead.
	 */
	CONSTRAINT "specification_custom_points_below_hip_is_centre" CHECK (
	  "attach_on" <> 'body'
	  or "attach_from" is null
	  or "attach_from" in ('neck','left-shoulder','upper-bust','bust','under-bust','waist')
	  or ("attach_v" is not null and "attach_v" = 0)
	),
	/*
	 * A POINT MUST BE WHERE ITS SYMMETRY SAYS IT IS.
	 *
	 * THIS ALSO CARRIES THE COLUMN'S DOMAIN, and the two cannot be separated.
	 * A separate `symmetry in (...)` check would be unreachable: every value
	 * outside the four fails every arm here as well, so which of the two
	 * Postgres reported would be an ordering nobody controls — and a
	 * constraint that can never be shown to fire is the shape this file exists
	 * to refuse.
	 *
	 * A symmetric point stores ONE attachment, its LEFT marker's; the right
	 * marker is the mirror and has no row. So "symmetric" and "left only" both
	 * sit on the left or on the axis, "right only" on the right or on the axis,
	 * and "centre" only on the axis. A stored point that disagrees with its own
	 * setting would be drawn somewhere its name says it is not — and the reader
	 * refuses it, which is the same work lost.
	 */
	CONSTRAINT "specification_custom_points_symmetry_agrees" CHECK (
	  case "attach_on"
	    when 'limb' then
	      "attach_side" is not null
	      and (("symmetry" in ('symmetric','left') and "attach_side" = 'left')
	           or ("symmetry" = 'right' and "attach_side" = 'right'))
	    when 'head' then
	      "attach_dx" is not null
	      and (("symmetry" in ('symmetric','left') and "attach_dx" <= 0)
	           or ("symmetry" = 'right' and "attach_dx" >= 0)
	           or ("symmetry" = 'centre' and "attach_dx" = 0))
	    when 'body' then
	      "attach_v" is not null
	      and (("symmetry" in ('symmetric','left') and "attach_v" <= 0)
	           or ("symmetry" = 'right' and "attach_v" >= 0)
	           or ("symmetry" = 'centre' and "attach_v" = 0))
	    else false
	  end
	),
	/*
	 * The same six kinds the predefined measurements carry, never a new unit
	 * system; a value cannot exist without a kind to say what it measures; and
	 * the bounds refuse what no body or garment could be — under half a
	 * centimetre is a typo, over three metres is a unit mistake. Every arm
	 * opens on IS NULL, so all three are total.
	 */
	CONSTRAINT "specification_custom_points_measurement_readable" CHECK (
	  ("measurement_kind" is null or "measurement_kind" in (
	    'width','circumference','half-circumference','height','vertical','point-to-point'
	  ))
	  and ("measurement_value_cm" is null or "measurement_kind" is not null)
	  and ("measurement_value_cm" is null
	       or ("measurement_value_cm" >= 0.5 and "measurement_value_cm" <= 300))
	)
);--> statement-breakpoint
ALTER TABLE "specification_custom_points" ADD CONSTRAINT "specification_custom_points_org_id_orgs_id_fk"
  FOREIGN KEY ("org_id") REFERENCES "public"."orgs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "specification_custom_points" ADD CONSTRAINT "specification_custom_points_specification_id_measurement_specifications_id_fk"
  FOREIGN KEY ("specification_id") REFERENCES "public"."measurement_specifications"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "specification_custom_points_org_idx" ON "specification_custom_points" USING btree ("org_id");--> statement-breakpoint
CREATE UNIQUE INDEX "specification_custom_points_spec_key"
  ON "specification_custom_points" USING btree ("specification_id","point_key");--> statement-breakpoint
-- Two points on one view with the same name are two facts nobody can tell apart
-- when the name is read out at a fitting, and the reader refuses the second —
-- so the second would be the one that disappears. `labelProblem` refuses it in
-- the panel, case-insensitively, and this is the same rule where the rows are.
-- A different view may reuse a name: a front and a back pocket are different
-- points.
CREATE UNIQUE INDEX "specification_custom_points_spec_view_label"
  ON "specification_custom_points" USING btree ("specification_id","view",lower("label"));--> statement-breakpoint
ALTER TABLE "specification_custom_points" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "specification_custom_points" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS "specification_custom_points_org_isolation" ON "specification_custom_points";--> statement-breakpoint
CREATE POLICY "specification_custom_points_org_isolation" ON "specification_custom_points" FOR ALL
  USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());
