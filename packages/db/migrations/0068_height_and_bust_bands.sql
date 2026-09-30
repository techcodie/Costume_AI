-- THREE MORE PLACES A TAPE GOES — AND, DELIBERATELY, NOT THREE MORE SHAPES.
--
-- Height, upper bust and under bust are measurements this product has defined
-- since the Body Designer's measurement table was built: `BODY_MEASUREMENTS`
-- carries each one with its unit, its bounds and its landmarks. What none of
-- them had was a REGION, and a body measurement here is stored as a POM row
-- tagged with its region — so the three were held in React state, labelled
-- "no column stores it yet", and gone on reload. Seven of ten body
-- measurements persisted; these did not.
--
-- ── 0060's DISTINCTION, TAKEN ALL THE WAY ──
--
-- 0060 said the vocabulary carries two jobs: WHERE ON A BODY a tape goes, and
-- WHICH SHAPE the croquis resizes. It widened the first for the knee and the
-- ankle and left the drawing to narrow. The drawing has since grown a knee and
-- an ankle, so that narrowing was paid off — which means the two lists are ONE
-- list again today, and a region added here would be put straight into the
-- deformation loop: scaled, given a callout, expected to be drawn.
--
-- Height is not a girth and cannot be a band on a figure; the two bust bands
-- have no warp geometry — the body engine records `region: null` for both. So
-- this migration widens where a tape goes, and the client re-establishes the
-- narrowing in the one place the drawing asks its own question:
-- `SimulationRegion` becomes `Exclude<BodyRegion, …>` for these three, the
-- form it had before 0060. Nothing in the deformation mathematics, the
-- baselines or the callouts is touched, and the figure keeps eleven regions.
--
-- ── WHY ALL THREE TABLES, AND WHY THE NULL ARMS STAY ──
--
-- Exactly 0060's reasoning. A region a person can pick on a measurement but
-- cannot save on the library entry that proposes it, or cannot override ease
-- for, reads as an arbitrary failure. And on the two nullable columns the
-- `is null or` arm is what makes the predicate TOTAL — untagged rows, which is
-- most of them, are admitted on purpose rather than by falling through UNKNOWN.
-- The ease table's column is NOT NULL and has no arm to keep.
--
-- ── WIDENING IS SAFE ON EXISTING DATA ──
--
-- Every value the old CHECKs admitted, the new ones admit. No row is rewritten
-- and nothing is backfilled: no existing measurement has been examined by a
-- person and found to be a height, an upper bust or an under bust. A legacy
-- row NAMED "under bust" with no tag keeps driving whatever it drives today —
-- the name-inference words for the new regions are deliberately empty.
--
ALTER TABLE "pom_definitions"
  DROP CONSTRAINT "pom_definitions_body_region_valid";--> statement-breakpoint
ALTER TABLE "pom_definitions"
  ADD CONSTRAINT "pom_definitions_body_region_valid"
  CHECK (
    "body_region" is null
    or "body_region" in
      ('neck','shoulder','chest','waist','hip','sleeve','inseam','thigh',
       'knee','ankle','length','height','upper-bust','under-bust')
  );--> statement-breakpoint
ALTER TABLE "specification_poms"
  DROP CONSTRAINT "specification_poms_body_region_valid";--> statement-breakpoint
ALTER TABLE "specification_poms"
  ADD CONSTRAINT "specification_poms_body_region_valid"
  CHECK (
    "body_region" is null
    or "body_region" in
      ('neck','shoulder','chest','waist','hip','sleeve','inseam','thigh',
       'knee','ankle','length','height','upper-bust','under-bust')
  );--> statement-breakpoint
ALTER TABLE "specification_ease_overrides"
  DROP CONSTRAINT "specification_ease_overrides_region_valid";--> statement-breakpoint
ALTER TABLE "specification_ease_overrides"
  ADD CONSTRAINT "specification_ease_overrides_region_valid"
  CHECK (
    "body_region" in
      ('neck','shoulder','chest','waist','hip','sleeve','inseam','thigh',
       'knee','ankle','length','height','upper-bust','under-bust')
  );
--> statement-breakpoint
-- THE FOURTH TABLE. A garment identity carries its own per-region ease (0063),
-- validated by the same API vocabulary. Widening three tables and not this one
-- would be an override the API accepts and the database refuses — a 500 at
-- exactly the moment somebody sets ease on a bust band. NOT NULL column, no
-- null arm to keep.
ALTER TABLE "garment_identity_ease"
  DROP CONSTRAINT "garment_identity_ease_region_valid";--> statement-breakpoint
ALTER TABLE "garment_identity_ease"
  ADD CONSTRAINT "garment_identity_ease_region_valid"
  CHECK (
    "body_region" in
      ('neck','shoulder','chest','waist','hip','sleeve','inseam','thigh',
       'knee','ankle','length','height','upper-bust','under-bust')
  );
