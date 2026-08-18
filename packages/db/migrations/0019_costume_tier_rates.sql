-- THE MONEY STOPS DEPENDING ON THE ITEMISATION
--
-- Measured, three five-draw runs over one 112-scene script: the committed core
-- is stable to 8.9% and covers 4.2 garments per costume out of the ~8 in an
-- outfit. Costing that as the wardrobe underestimates by roughly half, ALWAYS,
-- in the direction that hurts — which is worse than a noisy number, because a
-- systematic error does not average out and does not announce itself.
--
-- So the total is now STRUCTURE x RATES:
--
--   structure   how many costumes, for which characters, worn in how many
--               scenes, and which characters are principal. All from the
--               parser. Exact, reproducible, and the same on every run.
--   rates       cost per COSTUME by tier. The production's own figures.
--
-- That is also how a costume department actually budgets: per costume, by the
-- standing of the character wearing it, not by summing garments.
--
-- ── WHY THE GARMENT RATES ARE DROPPED, NOT KEPT ──
--
-- design_*, fabric_per_garment, tailoring_per_garment and rental_per_garment
-- priced the model's itemisation. Nothing costs from that any more. Leaving
-- them would leave a complete, plausible pricing path sitting in the schema for
-- somebody to cost from again — the same hazard as the rejected approach that
-- survived as a fallback, which this project has already been bitten by once.
-- A dead pricing column is not inert; it is an invitation.
--
-- The itemisation itself stays. It is genuinely useful to a designer and it is
-- shown with its support counts. It is simply no longer where the number comes
-- from.
--
-- ── WHY `principal_count` IS ENTERED AND NOT DERIVED ──
--
-- The tier has to come from structure, and two of the three boundaries do:
--
--   incidental   the character speaks in exactly ONE scene. A day player. This
--                is a real break, not a chosen one — on the measured script 11
--                of 30 characters sit there, 37% of the cast.
--   principal    the top N characters by scenes appeared in.
--
-- N is the thing the script cannot tell us. The measured distribution of scenes
-- per character was 53, 14, 10, 9, 9, 7, 5, 4, 4, 4, then 3 six times, 2 three
-- times, 1 eleven times. There is exactly ONE gap in that — 53 to 14 — and
-- nothing below it. Any principal/supporting boundary under the lead is a number
-- somebody picked, and thresholds are derived, never chosen.
--
-- The production knows how many leads it has. It is one integer, entered once
-- beside their rates, and every assignment it produces is inspectable.
--
-- Ties are broken by FIRST APPEARANCE, which is exact and never null, so the
-- assignment is deterministic for a given parse.
ALTER TABLE "rate_cards"
  ADD COLUMN "costume_principal" bigint NOT NULL DEFAULT 0,
  ADD COLUMN "costume_supporting" bigint NOT NULL DEFAULT 0,
  ADD COLUMN "costume_incidental" bigint NOT NULL DEFAULT 0,
  ADD COLUMN "principal_count" integer NOT NULL DEFAULT 0;--> statement-breakpoint

ALTER TABLE "rate_cards" DROP CONSTRAINT "rate_cards_rates_non_negative";--> statement-breakpoint

ALTER TABLE "rate_cards"
  DROP COLUMN "design_simple",
  DROP COLUMN "design_standard",
  DROP COLUMN "design_complex",
  DROP COLUMN "design_specialist",
  DROP COLUMN "fabric_per_garment",
  DROP COLUMN "tailoring_per_garment",
  DROP COLUMN "rental_per_garment";--> statement-breakpoint

ALTER TABLE "rate_cards"
  ADD CONSTRAINT "rate_cards_rates_non_negative" CHECK (
    "costume_principal" >= 0 AND "costume_supporting" >= 0 AND "costume_incidental" >= 0
  );--> statement-breakpoint

-- A negative count is not a small mistake, it is an assignment nobody can read.
-- Zero is legitimate and means "no principals named", which puts every recurring
-- character in `supporting` — a defensible starting state, not an error.
ALTER TABLE "rate_cards"
  ADD CONSTRAINT "rate_cards_principal_count_non_negative"
  CHECK ("principal_count" >= 0);--> statement-breakpoint

COMMENT ON COLUMN "rate_cards"."principal_count" IS
  'How many characters the production counts as principals. The top N by scenes appeared in, ties broken by first appearance. Entered, not derived: the distribution of scenes per character has no natural break below the lead, so any boundary here is the production''s judgement rather than the script''s.';--> statement-breakpoint

COMMENT ON COLUMN "rate_cards"."costume_principal" IS
  'Cost of one PRINCIPAL costume, minor units. Per costume, not per garment — the itemisation is no longer load-bearing for money.';
