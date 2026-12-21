-- A PERSON'S CORRECTION TO A SCENE HEADING IS AN OPERATION.
--
-- ── WHAT IT IS ──
--
-- `correct_heading` records that a person corrected a scene's heading facts —
-- INT/EXT, the place, the time of day — and what the script said for each.
-- Sir's 10 December Scene Studio has an "Edit scene" form; this is the honest
-- form of it. The parse is never rewritten: the scene row keeps what the parser
-- read, and the correction is applied BESIDE it when the breakdown is read
-- (`apps/api/src/breakdown/heading-correction.ts`), so every screen can say
-- "corrected — the script says …" and Undo is one more entry.
--
-- Scene boundaries, numbers and cast are NOT correctable this way. They are the
-- parser's; `add` and `merge` exist for boundaries.
--
-- ── WHAT THIS MIGRATION DOES ──
--
-- Widens `kind_valid` by one value, and adds one CHECK. No new table, no new
-- column, no backfill, nothing dropped or deleted. `kind_valid` is recreated
-- because a CHECK cannot gain a permitted value in place; its list is 0057's
-- with one name added.
--
-- ── WHY A SECOND AUTHOR CHECK RATHER THAN WIDENING THE STORY-DAY ONE ──
--
-- `breakdown_operations_story_day_is_authored_and_keyed` would govern this kind
-- just as well, and its name would then say something false about it. A
-- constraint is read by its name in every refusal a person sees, so the new
-- kind gets its own, written to the same shape. `AUTHORED_KINDS` in
-- `apps/api/src/breakdown/types.ts` lists it, and
-- `the-check-and-the-type-agree.test.ts` holds both constraints to that list.

ALTER TABLE "breakdown_operations"
  DROP CONSTRAINT "breakdown_operations_kind_valid";--> statement-breakpoint

ALTER TABLE "breakdown_operations"
  ADD CONSTRAINT "breakdown_operations_kind_valid"
  CHECK ("kind" = ANY (ARRAY[
    'merge', 'undo', 'add', 'approve', 'override',
    'costume_split', 'costume_join', 'tag', 'untag', 'choose_garment',
    -- 0056.
    'story_day_start', 'story_day_continue',
    -- 0057.
    'story_day_examined',
    -- 0241. A person corrected a scene's heading facts.
    'correct_heading'
  ]));--> statement-breakpoint

-- A HEADING CORRECTION NAMES ITS AUTHOR, AND NAMES ITS SCENE BY A DERIVED KEY.
--
-- ── THE NULL CASE IS DECIDED FIRST, BY A TOTAL PREDICATE ──
--
-- A CHECK is satisfied by TRUE **and by UNKNOWN**. `body ->> 'sceneKey'` is NULL
-- when the key is absent, and `NULL ~ '...'` is UNKNOWN — which would SATISFY
-- the constraint and admit the one row it exists to refuse (the 0039 hole). So
-- every arm leads with `IS NOT NULL` before any comparison, and the permitted
-- case — a kind this does not govern — is its own first arm, total because
-- `kind` is NOT NULL.
--
-- ── AUTHORED ──
--
-- A correction overrules what the parser read. With no author it would be a
-- judgement nobody made, and "who decided this scene is at night" is exactly
-- the question the log exists to answer.
--
-- ── KEYED, NEVER A ROW ID ──
--
-- `p:<fingerprint>` parsed, `m:<hash>` merged, `a:<seq>` added. A re-parse
-- rebuilds every `scenes` row, so a stored uuid would be a reference with a
-- shelf life and nothing marking its expiry. Anchored at both ends, and a
-- uuid-shaped value is refused outright.
ALTER TABLE "breakdown_operations"
  ADD CONSTRAINT "breakdown_operations_heading_is_authored_and_keyed"
  CHECK (
    -- 1. Not a heading correction. Total: `kind` is NOT NULL.
    ("kind" IS NOT NULL AND "kind" NOT IN ('correct_heading'))
    OR (
      -- 2. It is one, so it names a person...
      "created_by" IS NOT NULL
      -- ...and carries a scene key at all, tested before it is matched...
      AND ("body" ->> 'sceneKey') IS NOT NULL
      -- ...which is DERIVED.
      AND ("body" ->> 'sceneKey') ~ '^[pma]:[A-Za-z0-9_.:-]+$'
      AND ("body" ->> 'sceneKey') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-'
    )
  );--> statement-breakpoint

COMMENT ON CONSTRAINT "breakdown_operations_heading_is_authored_and_keyed"
  ON "breakdown_operations" IS
  'A heading correction is a person overruling what the parser read, so it names its author and addresses its scene by a derived key (p:/m:/a:) that survives a re-parse. Every arm leads with IS NOT NULL because a CHECK is satisfied by UNKNOWN as well as TRUE.';
