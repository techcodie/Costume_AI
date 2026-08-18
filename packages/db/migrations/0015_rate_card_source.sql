-- WHOSE NUMBERS ARE THESE?
--
-- A seeded rate card exists so the dev stack renders a budget without somebody
-- filling a seven-field form first. That is a convenience, and it sits directly
-- against the rule the whole feature rests on: with no rates entered, every
-- figure reads CANNOT ESTIMATE, never zero and never somebody else's defaults.
--
-- The rule is not weakened, because a seeded card is not a DEFAULT. Nothing in
-- the application falls back to it: `currentRateCard` still returns null for a
-- project with no row, and the panel still refuses to estimate. It is a row in
-- one development project, put there by the seed.
--
-- But a row that produces plausible figures a user did not enter is exactly the
-- thing this codebase refuses everywhere else — the invented `Projects 12`, the
-- stock-photo scene card. So it carries its provenance IN THE DATA rather than
-- in a comment or a UI string, and every surface that shows money from it can
-- say where the money came from.
--
-- `user` is the default: a card entered through the API is somebody's own
-- figures unless it says otherwise, and a seeded one has to opt in.
ALTER TABLE "rate_cards"
  ADD COLUMN "source" text NOT NULL DEFAULT 'user';--> statement-breakpoint

ALTER TABLE "rate_cards"
  ADD CONSTRAINT "rate_cards_source_valid"
  CHECK ("source" IN ('user', 'seed'));--> statement-breakpoint

COMMENT ON COLUMN "rate_cards"."source" IS
  'user = the production entered these figures. seed = an example put here by the dev seed, plausible but nobody''s actual rates. Never a fallback: a project with no row still reads CANNOT ESTIMATE.';
