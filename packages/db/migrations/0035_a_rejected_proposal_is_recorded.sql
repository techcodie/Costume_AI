-- A PROPOSAL THAT COULD NOT BE STORED IS RECORDED, NOT DROPPED.
--
-- ── WHY THIS STATE HAS TO EXIST ──
--
-- The proposer's schema restricts it to the vocabulary, and its answer is
-- re-checked against the table anyway. A word outside the vocabulary was
-- DISCARDED — silently, leaving the garment with no chosen colour and nothing
-- anywhere saying why.
--
-- That is the exact inconsistency this whole feature exists to remove, with a
-- feature on top of it that looks like it works. The renderer then picks a
-- colour, differently in each scope, and the screen says "nothing chosen yet"
-- as though nobody had asked.
--
-- ── THREE STATES, THREE DIFFERENT FACTS ──
--
--   chosen              a decision exists, or is legitimately absent
--   not_applicable      the entry does not denote one garment, so no attribute
--                       can apply. Nothing assigns this yet; the classifier is
--                       out of scope
--   proposal_rejected   we ASKED, the model answered outside the vocabulary,
--                       the repairs were spent, and we did not store it
--
-- The third is not a variant of the first. "Nobody has proposed anything" and
-- "we proposed and could not keep the answer" send a designer to different
-- places: one to a button, the other to the vocabulary.
--
-- `reason` carries the words that were rejected, so the finding is actionable.
-- If it says `oxblood, ecru` then the vocabulary is too small and that is a
-- decision somebody can make; if it says something nobody would ever add, the
-- prompt is wrong. Neither is visible without the words.

ALTER TABLE "garment_choices"
  DROP CONSTRAINT "garment_choices_state_valid";--> statement-breakpoint

ALTER TABLE "garment_choices"
  ADD CONSTRAINT "garment_choices_state_valid"
  CHECK ("state" IN ('chosen', 'not_applicable', 'proposal_rejected'));--> statement-breakpoint

-- A REASON IFF THE STATE IS NOT `chosen`.
--
-- Generalised from the previous "iff not_applicable". Both non-default states
-- are findings a person acts on, and a finding with no reason is a shrug.
ALTER TABLE "garment_choices"
  DROP CONSTRAINT "garment_choices_reason_matches_state";--> statement-breakpoint

ALTER TABLE "garment_choices"
  ADD CONSTRAINT "garment_choices_reason_matches_state"
  CHECK (("state" <> 'chosen') = ("reason" IS NOT NULL));--> statement-breakpoint

-- ONLY `not_applicable` FORBIDS A VALUE — and `proposal_rejected` must NOT.
--
-- A first draft forbade a value in BOTH non-default states, and that was a new
-- silent discard wearing a label. A proposal can be PARTLY usable: the model
-- asks for `wool` and `chartreuse`, we hold `wool` and not `chartreuse`, and
-- throwing `wool` away because its neighbour failed loses a decision that was
-- perfectly good.
--
-- So `proposal_rejected` means "we asked, and could not keep all of it". The
-- part we kept is in `chosen`; the part we could not is in `reason`. Both
-- facts, both visible.
--
-- `not_applicable` is different and still forbids a value: an entry that does
-- not denote one garment cannot hold an attribute at all, so a value there
-- would be a record claiming something it has just said is impossible.
ALTER TABLE "garment_choices"
  DROP CONSTRAINT "garment_choices_not_applicable_has_no_chosen";--> statement-breakpoint

ALTER TABLE "garment_choices"
  ADD CONSTRAINT "garment_choices_not_applicable_has_no_value"
  CHECK ("state" <> 'not_applicable' OR "chosen" IS NULL);--> statement-breakpoint

-- HOW MANY REPAIRS IT TOOK, recorded whether or not it worked.
--
-- Capped at 2 by the caller. The RATE is the finding: if a proposal routinely
-- needs two repairs, the prompt or the vocabulary is wrong, and retries would
-- otherwise paper over exactly that. NULL on a row nobody proposed for.
ALTER TABLE "garment_choices"
  ADD COLUMN "repairs" integer;--> statement-breakpoint

ALTER TABLE "garment_choices"
  ADD CONSTRAINT "garment_choices_repairs_in_range"
  CHECK ("repairs" IS NULL OR ("repairs" >= 0 AND "repairs" <= 2));--> statement-breakpoint

COMMENT ON COLUMN "garment_choices"."repairs" IS
  'How many repair attempts this garment needed. 0 means the first answer was usable. NULL means nothing was proposed for it. Capped at 2 by the caller: a routine 2 means the prompt or the vocabulary is wrong, and that is the finding.';
