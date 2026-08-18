-- WHY A REFUSAL HAS TO CARRY ITS REASON, AND CARRY IT IN THE ROW
--
-- A look that fails validation is stored with status 'invalid' and excluded
-- from the budget total. Until now that was the whole record: the violations
-- existed for the length of one HTTP response and were then thrown away.
--
-- So the panel could say "the outfit that came back was refused" and nothing
-- more, which is the wrong statement in a specific way. It reads as a fault in
-- the SCRIPT — the material was unclear, nothing to be done. Every refusal we
-- have actually seen is a fault in OUR OUTPUT: a model asked for one garment
-- per entry returned "shirt over t-shirt", and the validator caught it. That is
-- our defect, and a costume director who is shown it as theirs will go looking
-- at the screenplay for a problem that is not in the screenplay.
--
-- WHY STORED, NOT RE-DERIVED
--
-- The items are on the row, and `checkLook` is deterministic, so the violations
-- could be recomputed on read. That is a trap. The validator changes — it has
-- already changed once, when stripping parentheticals stopped it refusing good
-- answers — and recomputing would then show TODAY's verdict beside a status
-- written by YESTERDAY's, silently and with no way to tell which is which. A
-- row would read `status = invalid` with no violations under it.
--
-- The refusal and its reason are one fact, written at the same moment by the
-- same code. They are stored together.
--
-- BACKFILL: the rows that predate this column keep '[]'. They are not
-- retroactively judged by the current validator, for the reason directly above.
-- An empty violations array on an `invalid` row means "refused before the
-- reason was recorded", and the panel says exactly that rather than inventing
-- one.
ALTER TABLE "costume_looks"
  ADD COLUMN "violations" jsonb NOT NULL DEFAULT '[]'::jsonb;--> statement-breakpoint

ALTER TABLE "costume_looks"
  ADD CONSTRAINT "costume_looks_violations_is_array"
  CHECK (jsonb_typeof("violations") = 'array');--> statement-breakpoint

COMMENT ON COLUMN "costume_looks"."violations" IS
  'Why the validator refused this look: [{code, field, detail}]. Written with the status, never recomputed on read — a later validator would otherwise show its own verdict beside an older status. Empty on an invalid row means the refusal predates this column.';
