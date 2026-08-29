-- COSTUME BOUNDARIES BECOME OPERATIONS, so a director can correct them.
--
-- The kind CHECK from 0009 enumerated the kinds that existed plus the three
-- then-planned ones. `costume_split` and `costume_join` were not among them,
-- because the costume model did not exist yet. Extending the constraint is the
-- honest move: the alternative — smuggling them through as `override` with a
-- discriminator in the payload — would make `kind` stop meaning what it says,
-- and `kind` is what the body CHECK is compared against.
--
-- WHY THESE ARE OPERATIONS AND NOT A COLUMN. A derived span is a guess: the
-- deterministic rules cannot fire on a script with no time-of-day, and the
-- model's own detector missed a change its look-call had already described. A
-- director who cannot correct that will not trust the total, and a total nobody
-- trusts is worse than no total. As an operation the correction survives a
-- re-parse, is attributable, and is undoable — like merge, add and approve.
ALTER TABLE "breakdown_operations"
  DROP CONSTRAINT "breakdown_operations_kind_valid";--> statement-breakpoint

ALTER TABLE "breakdown_operations"
  ADD CONSTRAINT "breakdown_operations_kind_valid"
  CHECK ("kind" IN (
    'merge','undo','add','approve','override','costume_split','costume_join'
  ));
