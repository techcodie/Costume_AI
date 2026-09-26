-- WHERE A DESIGNER PUT THE LANDMARKS IS WORK, NOT A VIEW STATE.
--
-- The body's twenty-two anatomical landmarks lived in React state and nowhere
-- else: `BodyPointPositions` is a map held by `ActorReferenceWorkspace`, and a
-- reload returned every one of them to the standard position. The surface said
-- so — "Landmarks are not saved yet" — which was honest and is not a substitute
-- for saving them. Placing a neck, a bust and two hips on a photograph is the
-- work the rest of that screen is derived FROM.
--
-- This is the third and last of the Body Designer's authoring tools to be
-- stored, after the curves (0065) and the custom points (0066), and it follows
-- both.
--
-- ── ABSENCE IS THE STANDARD POSITION ──
--
-- A landmark nobody moved has NO ROW. `DEFAULT_POSITIONS` in `body-points.ts`
-- is a static catalogue — it is computed from the point definitions at module
-- load and does not depend on body type, measurements or any photograph — so
-- "no row" resolves to a position that is well defined without asking anything
-- else. A row means a person put that landmark somewhere deliberately.
--
-- That distinction is not decoration, and it is the same one 0065 draws for a
-- curve at rest. The day the standard positions are revised, a landmark nobody
-- touched should FOLLOW the revision and a landmark somebody placed by hand
-- should NOT. Storing the default for every landmark would make those two
-- indistinguishable and freeze twenty-two decisions nobody made.
--
-- ── WHY THE DEFAULT IS NOT REFUSED BY A CHECK, WHERE A ZERO BEND IS ──
--
-- 0065 forbids a stored zero outright, because one number says whether a curve
-- was bent. Here the equivalent constraint would be forty-four coordinates
-- frozen into SQL — the whole default catalogue, restated in a migration and
-- re-migrated every time the body model is adjusted. That is the trade 0065
-- refused for the per-curve stops, for the same reason: a tuning catalogue
-- belongs in the code that owns it. So the client deletes the row when a
-- landmark returns to its standard position, and the schema refuses only what
-- is not a position at all.
--
-- ── ONE SET OF LANDMARKS, SEEN FROM BOTH SIDES ──
--
-- No `view` column. The workspace passes ONE `positions` map to the canvas
-- whichever way the body is facing; only the NAME changes between views, so
-- that the left of the picture can be called the subject's right. A `view`
-- column would let the same neck sit in two places, and there is one neck.
--
CREATE TABLE "specification_landmarks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"specification_id" uuid NOT NULL,
	"landmark_key" text NOT NULL,
	-- Fractions of the model frame, which is what the renderer already holds.
	-- `movePoint` rounds every coordinate to six places, so six is exact here
	-- and a stored landmark round-trips without moving at all.
	"x" numeric(9, 6) NOT NULL,
	"y" numeric(9, 6) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	-- The catalogue in body-points.ts, as a closed set. NOT NULL, so the `in`
	-- list is total. A key outside it is a stored landmark nothing draws, and
	-- nobody finds out until they reload and their work is missing.
	CONSTRAINT "specification_landmarks_key_valid"
	  CHECK ("landmark_key" in (
	    'neck','upper-bust','bust','under-bust','waist','body-centre',
	    'left-shoulder','right-shoulder','left-upper-arm','right-upper-arm',
	    'left-elbow','right-elbow','left-wrist','right-wrist',
	    'left-hip','right-hip','left-thigh','right-thigh',
	    'left-knee','right-knee','left-ankle','right-ankle'
	  )),
	-- ONE CLAIM, TWO COLUMNS: the landmark is inside the frame. `movePoint`
	-- clamps both axes to 0..1 before it ever returns, so a value outside that
	-- did not come from the product. Both columns are NOT NULL, so every
	-- comparison here is total.
	CONSTRAINT "specification_landmarks_position_in_range"
	  CHECK ("x" >= 0 and "x" <= 1 and "y" >= 0 and "y" <= 1)
);--> statement-breakpoint
ALTER TABLE "specification_landmarks" ADD CONSTRAINT "specification_landmarks_org_id_orgs_id_fk"
  FOREIGN KEY ("org_id") REFERENCES "public"."orgs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "specification_landmarks" ADD CONSTRAINT "specification_landmarks_specification_id_measurement_specifications_id_fk"
  FOREIGN KEY ("specification_id") REFERENCES "public"."measurement_specifications"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "specification_landmarks_org_idx" ON "specification_landmarks" USING btree ("org_id");--> statement-breakpoint
-- One row per landmark per specification. A second row for the same neck would
-- be two answers to where the neck is.
CREATE UNIQUE INDEX "specification_landmarks_spec_key"
  ON "specification_landmarks" USING btree ("specification_id","landmark_key");--> statement-breakpoint
ALTER TABLE "specification_landmarks" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "specification_landmarks" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS "specification_landmarks_org_isolation" ON "specification_landmarks";--> statement-breakpoint
CREATE POLICY "specification_landmarks_org_isolation" ON "specification_landmarks" FOR ALL
  USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());
