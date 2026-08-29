-- A CALL THAT CHOSE NOTHING IS A RECORDED OUTCOME.
--
-- ── THE FAILURE THIS MAKES COUNTABLE ──
--
-- The first real proposal run returned an empty field for all 101 garments.
-- Vocabulary hit rate 101/101, zero repairs, zero rejections — every counter
-- read perfect, because a rate over an empty set reads as success. The cause
-- was a prompt rule that told the model an empty field was the better answer,
-- and nothing in the data said so.
--
-- A garment with no attribute is ORDINARY: most garments have no pattern and
-- no era, and rule 5 asks for exactly that. A CALL where nothing was chosen
-- for anything is a different fact, and it is the one that hid a wrong prompt.
--
-- Stored as its own state so it can be counted later without re-deriving it
-- from an absence — the same reason `mood_declined` is distinct from "not
-- analysed", and the same reason `proposal_rejected` exists.
--
-- ── AND IT IS NOT RETRIED ──
--
-- A repair is warranted when the answer was UNUSABLE; naming a word we do not
-- hold changes the question. An empty answer is schema-valid, so re-asking
-- unchanged is a retry, not a repair.
--
-- The stronger reason is the denominator. A retry loop would have rescued some
-- fraction of those 101 and turned a 100%-wrong prompt into a flaky-looking
-- 50% — the reading nobody acts on. The count is what would have said the
-- prompt was wrong, and a retry that sometimes rescues it destroys the count.

ALTER TABLE "garment_choices"
  DROP CONSTRAINT "garment_choices_state_valid";--> statement-breakpoint

ALTER TABLE "garment_choices"
  ADD CONSTRAINT "garment_choices_state_valid"
  CHECK ("state" IN ('chosen', 'not_applicable', 'proposal_rejected', 'proposal_empty'));--> statement-breakpoint

-- `proposal_empty` carries no value, by definition — nothing was chosen. It
-- joins `not_applicable` under the no-value rule; `proposal_rejected` stays
-- out of it, because a partly-usable answer keeps the part we could use.
ALTER TABLE "garment_choices"
  DROP CONSTRAINT "garment_choices_not_applicable_has_no_value";--> statement-breakpoint

ALTER TABLE "garment_choices"
  ADD CONSTRAINT "garment_choices_valueless_states_have_no_value"
  CHECK ("state" NOT IN ('not_applicable', 'proposal_empty') OR "chosen" IS NULL);--> statement-breakpoint
