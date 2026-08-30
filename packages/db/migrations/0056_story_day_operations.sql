-- A STORY DAY IS CORRECTED BY AN OPERATION, AND NOTHING ABOUT IT IS STORED.
--
-- ── WHY THERE IS NO story_day COLUMN ──
--
-- `docs/story-day.md` §9: story day is DERIVED from `scenes.time_of_day`, which
-- already exists and is already populated. A per-scene `story_day` column would
-- be a second copy of a derived value, and it would go stale on the next
-- re-parse — the mistake `costume_looks.costume_key` and `.scene_keys` have
-- each already paid for, at 110 looks and 304 keys respectively.
--
-- So the only thing that needs storing is the thing that CANNOT be derived: a
-- person's assertion that the derivation was wrong. That is an operation, and
-- `breakdown_operations` was built for exactly this — append-only,
-- fingerprint-keyed, and it already carries kinds it did not ship with.
--
-- ── WHAT THIS MIGRATION ACTUALLY DOES ──
--
-- Widens one CHECK by two values, and adds one CHECK that did not exist. No new
-- table, no new column, no backfill, and nothing dropped or deleted.
--
--   story_day_start     a story day BEGINS at this scene, whatever the
--                       derivation said
--   story_day_continue  a story day does NOT begin here, suppressing a
--                       candidate
--
-- Symmetrical, and deliberately so: a derivation a user can only add to is a
-- derivation they cannot correct. Same shape as `costume_split` /
-- `costume_join`, which are already here.

ALTER TABLE "breakdown_operations"
  DROP CONSTRAINT "breakdown_operations_kind_valid";--> statement-breakpoint

ALTER TABLE "breakdown_operations"
  ADD CONSTRAINT "breakdown_operations_kind_valid"
  CHECK ("kind" = ANY (ARRAY[
    'merge', 'undo', 'add', 'approve', 'override',
    'costume_split', 'costume_join', 'tag', 'untag', 'choose_garment',
    -- 0056. The two new ones.
    'story_day_start', 'story_day_continue'
  ]));--> statement-breakpoint

-- A STORY-DAY OPERATION NAMES ITS AUTHOR, AND NAMES THE SCENE BY A DERIVED KEY.
--
-- ── THE NULL CASE IS DECIDED FIRST, BY A TOTAL PREDICATE ──
--
-- `created_by` is NULLABLE on this table and legitimately so: a `merge` written
-- by a migration or a backfill has no user. A story-day correction is different
-- — it exists ONLY because a person overruled the derivation, and a row with no
-- author would be a judgement nobody made, which is the one thing this axis must
-- never contain.
--
-- A CHECK is satisfied by TRUE **and by UNKNOWN**. Written the obvious way —
--
--     CHECK (kind NOT IN ('story_day_start','story_day_continue')
--            OR created_by IS NOT NULL)
--
-- the NULL `created_by` case is still fine, because `IS NOT NULL` is total. But
-- the `body ->> 'sceneKey'` arm below is NOT: `body ->> 'sceneKey'` returns NULL
-- when the key is absent, and `NULL ~ '...'` is UNKNOWN, and UNKNOWN SATISFIES a
-- CHECK. That is the 0039 hole exactly — `TRUE AND UNKNOWN` admitted the one row
-- the constraint existed to refuse.
--
-- So every arm leads with a total `IS NOT NULL` test before any comparison, and
-- the permitted case (a kind this does not govern) is its own first arm rather
-- than something the others fall through to.
--
-- ── AND THE SCENE KEY IS DERIVED, NEVER A ROW ID ──
--
-- `p:<fingerprint>` parsed, `m:<hash>` merged, `a:<seq>` added. A re-parse
-- rebuilds every `scenes` row; a stored uuid would be a reference with a shelf
-- life and nothing marking its expiry. `scene_analyses.breakdown_key` resolved
-- 194 of 194 across a re-parse on this scheme while row uuids resolved 0 of 304.
-- The column refuses anything else so the next writer cannot reintroduce it.
ALTER TABLE "breakdown_operations"
  ADD CONSTRAINT "breakdown_operations_story_day_is_authored_and_keyed"
  CHECK (
    -- 1. Not a story-day operation. Decided first, and total: `kind` is NOT
    --    NULL, so this is TRUE or FALSE and never UNKNOWN.
    ("kind" IS NOT NULL AND "kind" NOT IN ('story_day_start', 'story_day_continue'))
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
  'A story-day correction is a person overruling a derivation, so it names its author and addresses its scene by a derived key (p:/m:/a:) that survives a re-parse. Every arm leads with IS NOT NULL because a CHECK is satisfied by UNKNOWN as well as TRUE.';
