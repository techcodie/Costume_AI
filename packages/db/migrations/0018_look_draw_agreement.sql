-- AGREEMENT ACROSS DRAWS, AND THE DRAWS THEMSELVES
--
-- Three complete runs of the look pipeline over one 112-scene script produced
-- grand totals of 8,59,625 / 10,25,570 / 7,90,050 — a 26.4% spread on
-- byte-identical input, with 34 of 35 costumes moving. A single draw tells you
-- the model produced an answer, not that the answer is a property of the
-- script.
--
-- So every costume is now drawn N times, and the draws are used for more than a
-- range.
--
-- `agreement` — MEAN SUPPORT RATIO ACROSS THE ACCEPTED DRAWS.
--
--   This is an EMPIRICAL confidence and it replaces the model's own. Every
--   confidence this system has shown a user until now was self-reported, and
--   that number has been caught mismeasuring three separate times here. A count
--   of what our own calls agreed on cannot flatter itself the same way. The
--   model's `confidence` column stays, unused for ranking, because throwing
--   away the provenance of a number we once displayed would make the history
--   unreadable.
--
-- `accepted_draws` — HOW MANY DRAWS THE VALIDATOR TOOK.
--
--   Refused draws contribute no garments. A refused draw failed validation, so
--   its list is KNOWN to contain a defect, and letting it vote would put that
--   defect in the tally with a straight face. Stored separately from `draws`
--   because "3 of 5 agreed" and "3 of 3 agreed, 2 draws were refused" are
--   different facts and the ratio alone cannot tell them apart.
--
-- `draw_items` — EVERY DRAW'S RAW ANSWER, kept.
--
--   The headline is a RANGE across the draws' totals, and a total depends on
--   the rate card, which changes. Storing a computed range would freeze
--   yesterday's rates into today's figure — the same staleness the estimate
--   avoids everywhere else by holding garments rather than money. So the raw
--   answers are kept and the range is recomputed at current rates.
--
--   It also makes the aggregate auditable: a director asking why a garment is
--   marked "named in 2 of 5" can be shown the three draws that did not name it.
--
-- `items[].support` — per garment, how many draws named it. Written into the
--   existing items array rather than a side table: the support belongs to the
--   garment, and a garment that outlives its support count would be a garment
--   whose committed/contingent status nobody can recompute.
--
-- BACKFILL: rows written before this get agreement NULL and accepted_draws 0.
-- NULL is "not measured", which is true of every look asked once, and it is
-- deliberately not 1.0 — a single draw agreeing with itself is not agreement.
ALTER TABLE "costume_looks"
  ADD COLUMN "accepted_draws" integer NOT NULL DEFAULT 0,
  ADD COLUMN "agreement" numeric(4,3),
  ADD COLUMN "draw_items" jsonb NOT NULL DEFAULT '[]'::jsonb;--> statement-breakpoint

ALTER TABLE "costume_looks"
  ADD CONSTRAINT "costume_looks_accepted_draws_in_range"
  CHECK ("accepted_draws" >= 0 AND "accepted_draws" <= "draws");--> statement-breakpoint

-- NULL passes, and that is the intended reading: not measured. A value outside
-- 0..1 is a ratio somebody computed wrongly.
ALTER TABLE "costume_looks"
  ADD CONSTRAINT "costume_looks_agreement_range"
  CHECK ("agreement" IS NULL OR ("agreement" >= 0 AND "agreement" <= 1));--> statement-breakpoint

ALTER TABLE "costume_looks"
  ADD CONSTRAINT "costume_looks_draw_items_is_array"
  CHECK (jsonb_typeof("draw_items") = 'array');--> statement-breakpoint

COMMENT ON COLUMN "costume_looks"."agreement" IS
  'Mean support ratio across accepted draws, 0..1. Empirical, computed from our own calls — not the model self-reporting. NULL means not measured (a look asked once), never 1.0.';--> statement-breakpoint

COMMENT ON COLUMN "costume_looks"."accepted_draws" IS
  'How many draws the validator accepted. Refused draws contribute no garments to the tally.';--> statement-breakpoint

COMMENT ON COLUMN "costume_looks"."draw_items" IS
  'Every draw''s raw item list, kept so the range can be recosted at current rates and so a support count can be audited against the draws behind it.';
