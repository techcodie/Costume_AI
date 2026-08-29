-- DETECTION AND CHOICE ARE TWO SETS. THE TABLE HELD ONE.
--
-- ── THE LEAK ──
--
-- `attribute_vocabulary` is seeded from the hardcoded LEXICON, and the LEXICON
-- exists to DETECT attribute words in a prompt. Detection needs `muted`,
-- `bright`, `monochrome` and `vivid` so it can catch them; a designer must
-- never be offered them as colours to pick, because they are not colours.
--
-- The seed copied the detection list wholesale, so the picker's grid offered
-- `dark`, `deep`, `light`, `pale`, `neon`, `colourful` and `multicoloured`
-- alongside `burgundy` and `teal` — modifiers presented as choices.
--
-- Same list, two purposes, serving one of them badly. Fourth time this shape
-- has come up in this codebase.
--
-- ── THIS MIGRATION ONLY CLEANS WHAT EXISTS ──
--
-- The SEED is where the leak was: the column defaults to true, so without a
-- matching change in `seedVocabulary` every new org would re-introduce the
-- modifiers as choosable. The list lives in `attributes.ts` as `NOT_CHOOSABLE`
-- and is read by the seed; the words below are the same set, applied once to
-- rows that predate it.
--
-- ── A FLAG, NOT A DELETION ──
--
-- The rows stay. A word being un-choosable is a fact worth recording, and
-- deleting it would make "we know this word and you may not pick it"
-- indistinguishable from "we have never heard of it" — which are different
-- answers to a designer asking why `muted` is not there.
--
-- ── AND THE DUPLICATE SPELLINGS ──
--
-- `gray`/`grey` and `gold`/`golden` are one colour each. Detection wants both,
-- because a script may use either. Choice wants one, because offering a
-- designer the same colour twice under two spellings is offering a decision
-- that is not a decision. The British spelling wins, matching `colour`
-- everywhere else in this codebase.

ALTER TABLE "attribute_vocabulary"
  ADD COLUMN "choosable" boolean NOT NULL DEFAULT true;--> statement-breakpoint

-- MODIFIERS. Every one describes HOW a colour is, not WHICH colour it is.
UPDATE "attribute_vocabulary" SET "choosable" = false
WHERE "kind" = 'colour' AND "word" IN (
  'bright', 'colorful', 'colourful', 'dark', 'deep', 'light',
  'monochrome', 'multicolored', 'multicoloured', 'muted', 'neon',
  'pale', 'vivid'
);--> statement-breakpoint

-- DUPLICATE SPELLINGS. One colour each; the picker offers one.
UPDATE "attribute_vocabulary" SET "choosable" = false
WHERE "kind" = 'colour' AND "word" IN ('gray', 'golden');--> statement-breakpoint

COMMENT ON COLUMN "attribute_vocabulary"."choosable" IS
  'Whether a designer may PICK this term. Detection needs words like `muted` and `bright` so it can catch them in a prompt; choice must never offer them, because they are not colours. False also on the duplicate spelling of a colour we already offer.';
