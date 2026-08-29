-- A CONDITION STATE NAME IS A PHRASE, AND THE SHAPE RULE FORBADE ONE.
--
-- ── WHAT THE OLD CONSTRAINT SAID, AND WHY IT WAS RIGHT ──
--
-- 0034 gave every term `^[a-z0-9]+(-[a-z0-9]+)*$`, and the reason is sound for
-- the kinds it was written for: those words are matched against text a token at
-- a time, so a term containing a space could never be matched. It would sit in
-- the vocabulary looking available and silently never fire.
--
-- ── WHY IT DOES NOT REACH A CONDITION STATE ──
--
-- A state name is not matched against anything. It is compared WHOLE, by
-- equality, against `garment_states.state_name`. So the reason does not apply —
-- and the rule locked out `blood stage one`, which the condition-state design
-- uses as its canonical example twice and which is how a costume department
-- actually writes it. A vocabulary that cannot express its own example is a
-- fixed list of thirty words with the word "vocabulary" over it.
--
-- ── AND WHY A PHRASE MAY NOT BE `choosable` ──
--
-- A CHOSEN attribute reaches the image prompt, where the containment scan
-- checks it a word at a time. A phrase is invisible to that scan: `blood stage
-- one` is never a token, so it would be the one value able to reach a prompt
-- unchecked. Only a state NAME may be a phrase, and a state name is never
-- chosen — so the exemption is conditioned on `choosable = false` rather than
-- left to the write path to remember.
--
-- Two to four words. Four is a name; five is a description, and two people will
-- write a description two ways. `addTerm`'s MAX_PHRASE_WORDS is the same
-- number, and a test asserts this constraint refuses the five-word case.
--
-- ── THE NULL CASE IS DECIDED FIRST, BY A TOTAL PREDICATE ──
--
-- `word`, `kind` and `choosable` are all NOT NULL, so nothing here can yield
-- UNKNOWN. It is written with `IS NOT NULL` leading anyway: a CHECK is
-- satisfied by UNKNOWN as well as TRUE, so a constraint that is sound only
-- because of a NOT NULL on another line stops being sound the moment somebody
-- relaxes that line, and nothing says so.

ALTER TABLE "attribute_vocabulary"
  DROP CONSTRAINT "attribute_vocabulary_word_shape";--> statement-breakpoint

ALTER TABLE "attribute_vocabulary"
  ADD CONSTRAINT "attribute_vocabulary_word_shape"
  CHECK (
    "word" IS NOT NULL
    AND (
      -- One word, hyphens allowed. Every kind, unchanged from 0034.
      "word" ~ '^[a-z0-9]+(-[a-z0-9]+)*$'
      OR (
        -- Two to four words, and ONLY as an unchoosable condition name.
        "kind" IS NOT NULL AND "kind" = 'condition'
        AND "choosable" IS NOT NULL AND "choosable" = false
        AND "word" ~ '^[a-z0-9]+(-[a-z0-9]+)*( [a-z0-9]+(-[a-z0-9]+)*){1,3}$'
      )
    )
  );--> statement-breakpoint

COMMENT ON COLUMN "attribute_vocabulary"."word" IS
  'One lowercase word, hyphens allowed — matched against text a token at a time. A `condition` term that is not choosable may be a two-to-four word phrase instead, because a state name is compared whole and never matched.';
