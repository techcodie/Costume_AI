-- HOW MANY TIMES WAS THIS ASKED, AND HOW MANY OF THOSE WERE REFUSED
--
-- `gpt-5-nano` cannot take `temperature: 0`, so a look is a DRAW. Four looks
-- refused on one run came back compliant on the next with no code change, and
-- the panel had been reporting that sampling outcome as a property of the
-- script.
--
-- Measured since: three complete runs over the same 112-scene script, same
-- prompt, same model, produced grand totals of 8,59,625 / 10,25,570 / 7,90,050
-- and refusal counts of 7 / 1 / 4. A refusal count is not a stable number.
--
-- So a refused look is now drawn N times and the counts are stored WITH the
-- answer, because they qualify it:
--
--   refused 3 of 3   a finding about the SCRIPT — something here the
--                    validator will not accept
--   refused 1 of 3   a finding about the MODEL — the script is blameless and
--                    the accepted draw is the one that got stored
--
-- WHY BOTH NUMBERS AND NOT A RATIO. `draws` is 1 for the ordinary case where
-- the first answer was accepted, and N only when it was not, so the
-- denominator varies per row. A stored ratio would lose which it was, and "1
-- of 1" and "3 of 3" are not the same claim.
--
-- WHY NOT RETRY-UNTIL-GREEN. All N draws are taken even after one is accepted.
-- Stopping at the first pass would be the flaky-test wrong-green with a label
-- on it: it turns "the model is unreliable here" into "this look is fine",
-- and the less reliable the model the more often it would appear to succeed.
-- Taking every draw is what makes the count a measurement rather than a search.
--
-- BACKFILL: existing rows get draws = 1, refused_draws = 0. True for every
-- accepted row. For a row already stored as `invalid` it understates — it was
-- one draw and that draw was refused — but writing 1 there would claim a
-- measurement that was never taken. The row's own `status` still says it was
-- refused; `refused_draws = 0` beside it means "not counted", and the panel
-- reads the pair rather than either alone.
ALTER TABLE "costume_looks"
  ADD COLUMN "draws" integer NOT NULL DEFAULT 1,
  ADD COLUMN "refused_draws" integer NOT NULL DEFAULT 0;--> statement-breakpoint

ALTER TABLE "costume_looks"
  ADD CONSTRAINT "costume_looks_draws_positive" CHECK ("draws" >= 1);--> statement-breakpoint

-- Refusals cannot exceed the draws they were counted from. A pair that fails
-- this is not a row with a bad number in it, it is a row nobody can interpret.
ALTER TABLE "costume_looks"
  ADD CONSTRAINT "costume_looks_refused_draws_in_range"
  CHECK ("refused_draws" >= 0 AND "refused_draws" <= "draws");--> statement-breakpoint

COMMENT ON COLUMN "costume_looks"."draws" IS
  'How many times this span was asked. 1 when the first answer was accepted, N when it was refused and redrawn.';--> statement-breakpoint

COMMENT ON COLUMN "costume_looks"."refused_draws" IS
  'How many of those draws the validator refused. Read WITH draws: "3 of 3" is a finding about the script, "1 of 3" is a finding about the model. 0 on a row whose status is invalid means the refusal predates this counting.';
