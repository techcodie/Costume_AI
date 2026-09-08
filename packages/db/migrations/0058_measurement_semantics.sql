-- MEASUREMENT SEMANTICS BELONG TO THE MEASUREMENT, NOT TO ITS NAME.
--
-- Before this migration the body simulation worked out which region a
-- measurement described by looking at the POM's NAME:
--
--     regionFor(pom)  ->  pom.pomBodyRegion ?? name.includes('chest') ? ...
--
-- `pomBodyRegion` reads through to `pom_definitions.body_region`, which only
-- exists once a measurement has been NAMED against a library entry. The
-- primary creation path — two clicks on the sketch — deliberately creates a
-- row with `pom_definition_id IS NULL` so that naming can happen afterwards
-- (see the column's own comment in schema.ts). So a freshly drawn measurement
-- had no region by either route, and the panel went on reporting
-- "0 of 9 regions measured" while the value sat correctly in the table.
--
-- That is not a rendering bug. A measurement's TYPE (is this a girth or a
-- straight span?) and its REGION (what part of a body is it?) are facts about
-- the measurement itself. Deriving them from a string means renaming "Chest"
-- to "Front width" silently stops driving the chest, and a custom name like
-- "Back length" drives `length` only by the accident of containing that word.
--
-- Both columns therefore live HERE, on the measurement, and are set at
-- creation. `pom_definitions.body_region` stays exactly as it is and keeps
-- working as the LIBRARY DEFAULT — picking "Chest" from the picker still
-- supplies chest. This column is what that default is copied INTO, so a
-- measurement's region can be corrected without editing an org-wide library
-- entry that other specifications share.
--
-- ── THE TWO CHECKS, AND WHY NEITHER HAS THE UNKNOWN HOLE ──
--
-- A CHECK is satisfied by TRUE *and by UNKNOWN*; it refuses only FALSE. So a
-- vocabulary check over a NULLABLE column admits NULL unless the NULL case is
-- decided explicitly. These two are written on opposite sides of that:
--
--   measurement_type  NOT NULL with a default, so `IN (...)` can never be
--                     UNKNOWN — there is no NULL for it to be evaluated
--                     against. Same shape as `specification_poms_view_valid`.
--
--   body_region       NULLABLE on purpose: "nobody has said yet" is a real
--                     and common state, and it must be distinguishable from
--                     any of the nine regions. So the NULL case is decided
--                     FIRST with a total predicate (`IS NULL OR`), exactly
--                     like `pom_definitions_body_region_valid` already does,
--                     rather than being left to fall through as UNKNOWN.
--
-- Both are registered in packages/db/test/constraints.test.ts with a test
-- that watches each REJECT a row, because a constraint nobody has watched
-- reject anything is a constraint nobody has tested.
--
-- ── EXISTING ROWS ──
--
-- `measurement_type` defaults to 'point_to_point', which is what every row
-- written before today genuinely IS: the create path derives `base_value_cm`
-- from the straight-line distance between two sketch points. No existing
-- value changes meaning and no row is rewritten.
--
-- `body_region` is deliberately left NULL on existing rows rather than
-- backfilled by guessing from names. A guessed region is indistinguishable in
-- the data from one somebody chose, and the guess would bake the very
-- name-matching this migration exists to remove into stored data. Legacy rows
-- keep working through the unchanged name fallback in the reader; the UI shows
-- them as untagged so a person can say what they meant.

ALTER TABLE "specification_poms"
  ADD COLUMN "measurement_type" text DEFAULT 'point_to_point' NOT NULL;--> statement-breakpoint

ALTER TABLE "specification_poms"
  ADD COLUMN "body_region" text;--> statement-breakpoint

ALTER TABLE "specification_poms"
  ADD CONSTRAINT "specification_poms_measurement_type_valid"
  CHECK ("measurement_type" in ('point_to_point','circumference'));--> statement-breakpoint

ALTER TABLE "specification_poms"
  ADD CONSTRAINT "specification_poms_body_region_valid"
  CHECK (
    "body_region" is null
    or "body_region" in
      ('neck','shoulder','chest','waist','hip','sleeve','inseam','thigh','length')
  );
