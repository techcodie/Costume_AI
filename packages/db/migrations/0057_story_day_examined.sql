-- A THIRD STORY-DAY KIND: THE ACT OF LOOKING AT A SILENCE.
--
-- ── WHY THIS IS 0057 AND NOT AN EDIT TO 0056 ──
--
-- The obvious move is to widen 0056's CHECK in place, and it is unsafe. 0056 is
-- already applied, and the migration ledger keys on the FILE NAME: an edited
-- 0056 would never re-run, so a database that already has it would silently
-- lack the third kind. `migration-drift` would not catch that either, because
-- drift compares names and not content. A migration that has been applied
-- anywhere is immutable in practice whatever the intent was.
--
-- ── WHAT THE THIRD KIND RECORDS ──
--
--   story_day_start      there IS a boundary here
--   story_day_continue   there is NO boundary here, contradicting a proposal —
--                        the rule is WRONG
--   story_day_examined   there is NO boundary here and NO PROPOSAL EXISTED —
--                        the rule was SILENT and a person filled the silence
--
-- Kinds 2 and 3 differ by whether a candidate existed, and that difference is
-- the whole point. `story_day_continue` is defined as suppressing a candidate;
-- at a NIGHT -> NIGHT transition the rule proposes none, so writing one there
-- would be a no-op that changes nothing observable. Overloading it would be
-- worse than useless: at a proposed boundary it would mean "the rule is wrong",
-- at an open transition "the rule is right and I checked". Those are opposite
-- facts about the derivation, and a log that cannot tell them apart cannot
-- report either.
--
-- Note the asymmetry that makes only ONE half missing: a designer who decides
-- two consecutive night scenes are two different nights is asserting a
-- boundary, and `story_day_start` already says that. Only the confirming half
-- had no way to be written.
--
-- ── WHY `examined` AND NOT A VERB LIKE ITS TWO SIBLINGS ──
--
-- Every other kind in this table is a base-form verb — merge, undo, add,
-- approve, tag, untag, costume_split, choose_garment — and `story_day_start` /
-- `story_day_continue` read the same way: they describe what the STORY DAY
-- does. Under that convention this kind would have to be named for the story
-- day continuing, which is what `story_day_continue` ALREADY says. The two
-- would be synonyms, and the one thing that separates them — whether the rule
-- had proposed anything — is a fact about the ACT, not about the story.
--
-- So the name records the act. `docs/story-day.md` §8A(a).
--
-- ── WHAT THIS MIGRATION DOES ──
--
-- Recreates two CHECKs so both cover the new kind. No new table, no new column,
-- no backfill, nothing dropped or deleted. The recreation is unavoidable and
-- not a rewrite of 0056's decisions: a CHECK cannot gain a permitted value in
-- place, and a constraint that names the governed kinds by hand does not govern
-- a kind added after it was written.
--
-- Nothing has ever written a story-day row — the flow that would is being built
-- in the same change as this — so there is no existing data either constraint
-- could now refuse.

ALTER TABLE "breakdown_operations"
  DROP CONSTRAINT "breakdown_operations_kind_valid";--> statement-breakpoint

ALTER TABLE "breakdown_operations"
  ADD CONSTRAINT "breakdown_operations_kind_valid"
  CHECK ("kind" = ANY (ARRAY[
    'merge', 'undo', 'add', 'approve', 'override',
    'costume_split', 'costume_join', 'tag', 'untag', 'choose_garment',
    -- 0056.
    'story_day_start', 'story_day_continue',
    -- 0057. The rule was silent and a person filled the silence.
    'story_day_examined'
  ]));--> statement-breakpoint

-- THE AUTHORED-AND-KEYED RULE NOW COVERS ALL THREE.
--
-- ── THE NULL CASE IS STILL DECIDED FIRST, BY A TOTAL PREDICATE ──
--
-- Unchanged from 0056 and restated because it is the reason this shape looks
-- the way it does. A CHECK is satisfied by TRUE **and by UNKNOWN**, so any arm
-- that compares a nullable expression has a hole in it. `body ->> 'sceneKey'`
-- returns NULL when the key is absent and `NULL ~ '...'` is UNKNOWN, which
-- SATISFIES a CHECK — the 0039 hole verbatim, where `TRUE AND UNKNOWN` admitted
-- the one row the constraint existed to refuse.
--
-- So every arm leads with a total `IS NOT NULL` test before any comparison, and
-- the permitted case (a kind this does not govern) is its own FIRST arm rather
-- than something the others fall through to.
--
-- ── AND THE THIRD KIND IS AUTHORED FOR A STRONGER REASON THAN THE OTHER TWO ──
--
-- `story_day_examined` records that a HUMAN LOOKED. An unauthored one would be
-- a claim that somebody examined something, with nobody attached — which is
-- not a weaker version of the fact, it is the opposite of it. The other two
-- kinds at least describe the script; this one describes only the act.
ALTER TABLE "breakdown_operations"
  DROP CONSTRAINT "breakdown_operations_story_day_is_authored_and_keyed";--> statement-breakpoint

ALTER TABLE "breakdown_operations"
  ADD CONSTRAINT "breakdown_operations_story_day_is_authored_and_keyed"
  CHECK (
    -- 1. Not a story-day operation. Decided first, and total: `kind` is NOT
    --    NULL, so this is TRUE or FALSE and never UNKNOWN.
    ("kind" IS NOT NULL
      AND "kind" NOT IN ('story_day_start', 'story_day_continue', 'story_day_examined'))
    OR (
      -- 2. It is one, so it must name a person...
      "created_by" IS NOT NULL
      -- ...and must carry a scene key at all, tested before it is matched.
      AND ("body" ->> 'sceneKey') IS NOT NULL
      -- ...which is DERIVED. Anchored at both ends so `p:` inside a longer
      -- string cannot pass, and a uuid-shaped value is refused outright.
      AND ("body" ->> 'sceneKey') ~ '^[pma]:[A-Za-z0-9_.:-]+$'
      AND ("body" ->> 'sceneKey') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-'
    )
  );--> statement-breakpoint

COMMENT ON CONSTRAINT "breakdown_operations_story_day_is_authored_and_keyed"
  ON "breakdown_operations" IS
  'A story-day correction is a person overruling or confirming a derivation, so it names its author and addresses its scene by a derived key (p:/m:/a:) that survives a re-parse. Covers all three kinds since 0057. Every arm leads with IS NOT NULL because a CHECK is satisfied by UNKNOWN as well as TRUE.';
