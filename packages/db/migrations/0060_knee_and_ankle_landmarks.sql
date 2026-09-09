-- ── TWO MORE PLACES A TAPE GOES, AND WHY THAT IS NOT A SIMULATION CHANGE ──
--
-- The region vocabulary has been carrying two jobs at once since 0054: it says
-- WHERE ON A BODY a measurement was taken, and it says WHICH SHAPE the croquis
-- knows how to resize. Those were the same list only because the croquis was
-- the only thing that read it.
--
-- They are not the same question. A costume department measures a knee and an
-- ankle — a trouser hem and a boot opening both need one — and the fact that
-- this product's schematic figure has no knee or ankle geometry to resize is a
-- fact about the drawing, not about the body.
--
-- So the vocabulary grows to where a tape actually goes, and the reader in
-- `BodySimulationPanel` narrows it to the nine shapes the figure can draw.
-- A knee measurement is therefore stored, typed, tagged, drawn on the actor
-- photograph and reported in the table, and moves nothing on the croquis —
-- which is honest, and is what "not built yet" should look like. Nothing in
-- the deformation mathematics is touched by this migration.
--
-- WHY BOTH TABLES. `pom_definitions.body_region` is the library default and
-- `specification_poms.body_region` is the measurement's own answer (0058).
-- Widening only one of them would mean a region a person can pick on a
-- measurement but cannot save on the library entry that proposes it, which
-- reads as an arbitrary failure at exactly the moment somebody is tidying up.
--
-- WHY THE NULL ARM STAYS AND WHAT IT IS FOR. `body_region is null or ...` is
-- not what refuses a bad value — `UNKNOWN AND FALSE` is FALSE, so a wrong
-- string loses the conjunction on its own. The arm makes the predicate TOTAL,
-- so the untagged rows (most of them) are admitted deliberately rather than by
-- falling through a hole. Removing it would refuse every untagged row.
--
-- WIDENING IS SAFE ON EXISTING DATA. Every value the old CHECK admitted, the
-- new one admits. No row can be invalidated by this and none is rewritten:
-- nothing is backfilled, because no existing measurement has been examined by
-- a person and found to be a knee.

ALTER TABLE "pom_definitions"
  DROP CONSTRAINT "pom_definitions_body_region_valid";--> statement-breakpoint

ALTER TABLE "pom_definitions"
  ADD CONSTRAINT "pom_definitions_body_region_valid"
  CHECK (
    "body_region" is null
    or "body_region" in
      ('neck','shoulder','chest','waist','hip','sleeve','inseam','thigh',
       'knee','ankle','length')
  );--> statement-breakpoint

ALTER TABLE "specification_poms"
  DROP CONSTRAINT "specification_poms_body_region_valid";--> statement-breakpoint

ALTER TABLE "specification_poms"
  ADD CONSTRAINT "specification_poms_body_region_valid"
  CHECK (
    "body_region" is null
    or "body_region" in
      ('neck','shoulder','chest','waist','hip','sleeve','inseam','thigh',
       'knee','ankle','length')
  );
