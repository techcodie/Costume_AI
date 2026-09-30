-- A REFERENCE PERSON IS WORK, NOT A VIEW STATE — AND IT IS A PICTURE FIRST.
--
-- The Body Designer's reference tab takes a picture of a person, lets a
-- designer put the body's twenty-two landmarks and the two ends of the stature
-- on it by hand, and reads proportions off those marks. All of it lived in
-- React state: the picture was an object URL in one browser tab, never
-- uploaded, and the marks and the face region had no column. The surface said
-- so — "not saved — a reload clears them" — which was honest and is not a
-- substitute for keeping the work.
--
-- This finishes the chain the curves (0065), the custom points (0066) and the
-- landmarks (0067) started, and it differs from all three in one way that
-- decides the shape below: THE MARKS ARE MEANINGLESS WITHOUT THE PICTURE.
--
-- ── A REFERENCE IS A ROW PER PICTURE, AND THE MARKS BELONG TO THAT ROW ──
--
-- `specification_references` holds one picture per technical view a
-- specification has a reference for — front and back are two pictures, each
-- with its own marks. The picture is a STORAGE KEY, never bytes and never a
-- URL: the same content-addressed object storage the actor photographs use
-- (0052), the key derived by the API from the organisation it verified, the
-- project the specification belongs to and the file's own digest, and a read
-- presigned at request time. A stored URL is a stored expiry. The CHECK on
-- the key's shape pins that derivation: a key that is not org-prefixed and
-- content-addressed is not one this API produced.
--
-- `specification_reference_marks` hangs off the reference ROW, not off the
-- specification. A mark is a place on ONE picture — normalised to it, (0,0)
-- its top-left — so a mark placed on one picture says nothing about another.
-- Replacing the picture is therefore a new row, and ON DELETE CASCADE takes
-- the old marks with the old row in the same statement. There is no window in
-- which last week's shoulders sit on this week's photograph, and no route can
-- put them there, because the marks are addressed by the row's id.
--
-- ── ABSENCE IS THE STARTING PLACE, AND "PLACED" IS A FACT OF ITS OWN ──
--
-- A mark nobody moved has NO ROW and resolves to where the stand-in's landmark
-- is (`DEFAULT_REFERENCE_MARKS` in `body-reference.ts`), exactly as 0067's
-- landmarks resolve to `DEFAULT_POSITIONS`. But a reference mark carries a
-- second fact the landmarks do not: whether a person PLACED it. An unplaced
-- mark is never read — its position is the stand-in's, not the picture's — and
-- dragging the figure's axis moves all twenty-two while placing only the axis
-- itself. So a row stores the position AND `placed`, and the client writes a
-- row when either differs from the start.
--
-- The crown and the floor are LEVELS: a height on the axis and nothing else.
-- They share the table because they share the `placed` semantics and the
-- reset, and a CHECK says a level has no x rather than storing an x nobody
-- means.
--
-- ── THE FACE IS ONE REGION PER PICTURE; NULL MEANS "WHERE THE MARKS PUT IT" ──
--
-- The face region is an ellipse on the picture that no measurement reads. It
-- has a default derived from the crown, the neck and the picture's aspect, so
-- absence is well defined — four NULL columns mean "follow the marks", four
-- numbers mean "a person put it here". Resetting the face puts the four
-- columns back to NULL, for the reason a reset landmark deletes its row: a
-- default stored as a value would stop following the marks.
--
-- Every CHECK below decides the NULL case first, with a total predicate.

CREATE TABLE "specification_references" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"specification_id" uuid NOT NULL,
	"view" text NOT NULL,
	"image_key" text NOT NULL,
	"source" text DEFAULT 'person' NOT NULL,
	"face_cx" numeric(9, 6),
	"face_cy" numeric(9, 6),
	"face_rx" numeric(9, 6),
	"face_ry" numeric(9, 6),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "specification_references_view_valid"
	  CHECK ("view" in ('front','back')),
	CONSTRAINT "specification_references_source_valid"
	  CHECK ("source" in ('person','ai-image','other')),
	CONSTRAINT "specification_references_image_key_shape"
	  CHECK ("image_key" ~ '^orgs/[0-9a-f-]{36}/projects/[0-9a-f-]{36}/[0-9a-f]{64}$'),
	CONSTRAINT "specification_references_face_complete"
	  CHECK (
	    ("face_cx" is null and "face_cy" is null and "face_rx" is null and "face_ry" is null)
	    or ("face_cx" is not null and "face_cy" is not null
	        and "face_rx" is not null and "face_ry" is not null
	        and "face_cx" >= 0 and "face_cx" <= 1 and "face_cy" >= 0 and "face_cy" <= 1
	        and "face_rx" > 0 and "face_rx" <= 1 and "face_ry" > 0 and "face_ry" <= 1)
	  )
);--> statement-breakpoint
ALTER TABLE "specification_references" ADD CONSTRAINT "specification_references_org_id_orgs_id_fk"
  FOREIGN KEY ("org_id") REFERENCES "public"."orgs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "specification_references" ADD CONSTRAINT "specification_references_specification_id_measurement_specifications_id_fk"
  FOREIGN KEY ("specification_id") REFERENCES "public"."measurement_specifications"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "specification_references_org_idx" ON "specification_references" USING btree ("org_id");--> statement-breakpoint
CREATE UNIQUE INDEX "specification_references_spec_view"
  ON "specification_references" USING btree ("specification_id","view");--> statement-breakpoint
ALTER TABLE "specification_references" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "specification_references" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS "specification_references_org_isolation" ON "specification_references";--> statement-breakpoint
CREATE POLICY "specification_references_org_isolation" ON "specification_references" FOR ALL
  USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint

CREATE TABLE "specification_reference_marks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"reference_id" uuid NOT NULL,
	"mark_key" text NOT NULL,
	"x" numeric(9, 6),
	"y" numeric(9, 6) NOT NULL,
	"placed" boolean NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "specification_reference_marks_key_valid"
	  CHECK ("mark_key" in (
	    'neck','upper-bust','bust','under-bust','waist','body-centre',
	    'left-shoulder','right-shoulder','left-upper-arm','right-upper-arm',
	    'left-elbow','right-elbow','left-wrist','right-wrist',
	    'left-hip','right-hip','left-thigh','right-thigh',
	    'left-knee','right-knee','left-ankle','right-ankle',
	    'crown','floor'
	  )),
	CONSTRAINT "specification_reference_marks_level_has_no_x"
	  CHECK (("mark_key" in ('crown','floor')) = ("x" is null)),
	CONSTRAINT "specification_reference_marks_position_in_range"
	  CHECK (("x" is null or ("x" >= 0 and "x" <= 1)) and "y" >= 0 and "y" <= 1)
);--> statement-breakpoint
ALTER TABLE "specification_reference_marks" ADD CONSTRAINT "specification_reference_marks_org_id_orgs_id_fk"
  FOREIGN KEY ("org_id") REFERENCES "public"."orgs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "specification_reference_marks" ADD CONSTRAINT "specification_reference_marks_reference_id_specification_references_id_fk"
  FOREIGN KEY ("reference_id") REFERENCES "public"."specification_references"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "specification_reference_marks_org_idx" ON "specification_reference_marks" USING btree ("org_id");--> statement-breakpoint
CREATE UNIQUE INDEX "specification_reference_marks_reference_key"
  ON "specification_reference_marks" USING btree ("reference_id","mark_key");--> statement-breakpoint
ALTER TABLE "specification_reference_marks" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "specification_reference_marks" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS "specification_reference_marks_org_isolation" ON "specification_reference_marks";--> statement-breakpoint
CREATE POLICY "specification_reference_marks_org_isolation" ON "specification_reference_marks" FOR ALL
  USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());
