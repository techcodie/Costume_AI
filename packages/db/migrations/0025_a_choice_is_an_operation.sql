-- "ANKLE BOOTS OR FLATS" IS ONE SLOT WITH TWO CANDIDATES.
--
-- Extraction now returns `alternatives` per garment, because the model was
-- silently picking one — a choice made invisibly, which is the thing this
-- codebase refuses everywhere else, and which the image spike caught it doing.
--
-- Splitting the entry in two is the cheaper fix and it is wrong: it
-- double-counts the wardrobe by exactly the tier rate. That is the
-- phantom-character failure with a price attached.
--
-- So the slot stays undecided until a PERSON decides, and the decision is an
-- OPERATION rather than a column — like every other user decision here, it
-- replays onto a re-parse, it undoes, and it carries who made it and when.
--
-- An undecided costume is not costed. CANNOT ESTIMATE with the remedy named is
-- the honest answer and it is a worse-looking total.

ALTER TABLE "breakdown_operations"
  DROP CONSTRAINT "breakdown_operations_kind_valid";--> statement-breakpoint

ALTER TABLE "breakdown_operations"
  ADD CONSTRAINT "breakdown_operations_kind_valid"
  CHECK ("kind" IN (
    'merge','undo','add','approve','override','costume_split','costume_join',
    'tag','untag','choose_garment'
  ));
