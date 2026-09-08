-- AN IDENTITY DERIVED FROM A SET IS DESTROYED BY EDITING THE SET.
--
-- ── THE DEFECT, MEASURED BEFORE IT WAS FIXED ──
--
-- `garment_choices` keyed on `(script_id, costume_key, aggregation_key)`, and
-- `costume_key` is `c:CHARACTER:sha256(the span's derived scene keys)`. The
-- extent of the span IS the identity. So editing the extent — which is exactly
-- what `costume_split` does, and what the continuity panel now offers a button
-- for — produces two new keys, and the designer's choices belong to neither.
--
-- Proved on a scratch copy of the dev database, through the real endpoint:
--
--     BEFORE   56 spans, 12 choice keys, 109 rows, ORPHANED 0
--     POST /v1/scripts/:id/operations  kind=costume_split   (accepted, seq 6)
--     AFTER    57 spans, 12 choice keys, 109 rows, ORPHANED 1 key / 3 rows
--
-- Nothing failed. No error, no conflict, no warning. The three attribute
-- decisions stayed in the table addressed by a key nothing would ever ask for
-- again, and the screen looked correct afterwards.
--
-- ── WHY THE FIX IS AN ANCHOR AND NOT A LOOSER KEY ──
--
-- A costume plot lists a CHANGE — a new costume — its description, and the
-- scenes it is worn in. The description belongs to the change; the scene list
-- is an attribute of it. `hash(span)` inverts that relationship, which is why
-- editing the span destroys the record.
--
-- So the choice is keyed on WHERE THE CHANGE BEGINS: the derived key of the
-- span's first scene, with the character. Two different belts are two changes,
-- told apart by where each begins — not by a set that a designer is expected to
-- edit.
--
-- `(script_id, character, aggregation_key)` was considered and refused: it
-- cannot hold two changes for one character, which is most of a feature.
--
-- ── WHAT IS DELIBERATELY NOT CHANGED ──
--
-- `costume_looks.costume_key` stays extent-sensitive, and that is correct. A
-- LOOK is an answer computed across a specific set of scenes; when the set
-- changes the answer no longer describes it, and the look must stop matching.
-- `budget/costumes.ts` records that `costume_key` USED to be character + first
-- scene and was moved off it for that reason — after a split the first half
-- kept its key and silently kept the parent's outfit.
--
-- That failure is the intended behaviour here, one table over. After a split
-- the first half is still the same change and keeps its choices; the second
-- half is a NEW change with nothing said about it yet. Same shape, opposite
-- verdict, because a look and a choice are different kinds of record.
--
-- ── AND THE SHAPE IS THE FUTURE PAYLOAD, ON PURPOSE ──
--
-- `c:<CHARACTER>:<scene key>` is a character plus a scene reference, which is
-- what `costume_split` already anchors on and what replays onto the next draft.
-- `choose_garment` is declared in the operation vocabulary and written by
-- nothing. When choices move onto the log, that migration writes the EVENT — it
-- is not re-keying this record a second time.

ALTER TABLE "garment_choices" ADD COLUMN "change_key" text;--> statement-breakpoint

-- THE BACKFILL IS EXACT, NOT BEST-EFFORT.
--
-- The anchor cannot be recovered from `costume_key` — it is a hash. It is
-- recovered instead from `costume_looks.scene_keys[1]`: the span's own derived
-- scene keys, in document order, which 0032 established and constrains.
--
-- Measured on the dev database before writing this: 140 of 140 choice rows have
-- a current look under the same key, and every `scene_keys[1]` is `p:` (122) or
-- `m:` (18). No `u:`, no uuid, nothing unresolvable. DISTINCT ON picks one look
-- deterministically where a key has several, ordering the same way the read
-- path does.
--
-- A row that cannot be anchored is left NULL and refused by the NOT NULL below,
-- so a partial backfill fails the migration rather than shipping a table where
-- some choices are reachable and some are not.
UPDATE "garment_choices" gc
SET "change_key" = 'c:' || cl."character" || ':' || cl."scene_keys"[1]
FROM (
  SELECT DISTINCT ON ("script_id", "costume_key")
    "script_id", "costume_key", "character", "scene_keys"
  FROM "costume_looks"
  WHERE "is_current"
  ORDER BY "script_id", "costume_key", "created_at" DESC
) cl
WHERE cl."script_id" = gc."script_id"
  AND cl."costume_key" = gc."costume_key"
  AND cl."scene_keys"[1] IS NOT NULL;--> statement-breakpoint

-- FAIL WITH THE COUNT AND THE REASON, not with a bare constraint violation.
--
-- The backfill above recovers the anchor from `costume_looks.scene_keys[1]`, so
-- a choice whose look is gone — deleted, superseded without `is_current`, or
-- never written — recovers nothing and stays NULL. That is the correct outcome:
-- a row that cannot be anchored must not ship, because a table where some
-- choices are reachable and some are silently are not is worse than a migration
-- that refused to run.
--
-- But `SET NOT NULL` alone reports `column "change_key" contains null values`,
-- which says nothing about how many, which script, or what to do. This is run
-- on databases nobody here has seen. So it raises first, with the count and the
-- remedy, and the NOT NULL below stays as the belt to this braces.
DO $$
DECLARE
  stranded bigint;
  scripts  bigint;
BEGIN
  SELECT count(*), count(DISTINCT "script_id") INTO stranded, scripts
    FROM "garment_choices" WHERE "change_key" IS NULL;

  IF stranded > 0 THEN
    RAISE EXCEPTION
      '0058 cannot anchor % garment_choices row(s) across % script(s).',
      stranded, scripts
      USING HINT =
        'A choice is anchored to the scene its costume change begins at, and '
        'that scene is recovered from the current costume_looks row for the '
        'same costume_key (its scene_keys[1]). These rows have no current look '
        'under their costume_key, so there is nothing to anchor them to. '
        'Inspect them with:  SELECT script_id, costume_key, aggregation_key '
        'FROM garment_choices WHERE change_key IS NULL;  Then either restore a '
        'current costume_looks row for those costumes and re-run, or delete the '
        'rows if the costume they describe no longer exists. This migration '
        'refuses to make some choices reachable and leave others silently '
        'unreachable, which is the defect it exists to remove.';
  END IF;
END $$;--> statement-breakpoint

ALTER TABLE "garment_choices" ALTER COLUMN "change_key" SET NOT NULL;--> statement-breakpoint

-- THE VOCABULARY IS THE ENFORCEMENT, the same argument as 0032's.
--
-- `c:` then a character then a DERIVED scene key. A future writer cannot put a
-- span hash or a row uuid here without reading this: a uuid has four hyphens
-- and no `[pma]:` prefix, and a span hash has no prefix at all.
--
-- TOTAL BY CONSTRUCTION. `change_key` is NOT NULL as of the statement above, so
-- the regex is never applied to NULL and the expression can never be UNKNOWN —
-- the hole that made three earlier CHECKs in this schema decorative. The
-- NOT NULL is what makes this sound, and `constraints.test.ts` pins that
-- dependency explicitly rather than leaving it to be noticed.
ALTER TABLE "garment_choices"
  ADD CONSTRAINT "garment_choices_change_key_is_anchored"
  CHECK ("change_key" ~ '^c:[^:]+:(p|m|a):[0-9a-z]+$');--> statement-breakpoint

-- THE UNIQUE INDEX MOVES WITH THE KEY.
--
-- This is the line that makes the fix real: while the old index stood, the
-- upsert in `choices-store.ts` still resolved a conflict on the span hash.
DROP INDEX IF EXISTS "garment_choices_identity_key";--> statement-breakpoint

CREATE UNIQUE INDEX "garment_choices_change_identity"
  ON "garment_choices" ("script_id", "change_key", "aggregation_key");--> statement-breakpoint

-- AND THE OLD COLUMN GOES, rather than being left as a dead field.
--
-- Nothing reads it after this migration. The three call sites that did are
-- moved in the same commit:
--
--   `images/choices-store.ts`   choicesFor / storeProposed / storeEdited
--   `routes/scripts.ts`         the PUT /choices and image routes, and the
--                               `orphaned_choices` count on /reparse, which now
--                               asks whether any CURRENT span still begins at
--                               that anchor
--   `breakdown/export-view.ts`  the per-span choice read
--
-- Keeping it as provenance was considered and refused: a column holding the
-- span a choice was made against, which nothing maintains and nothing reads,
-- is a second answer to "which costume is this" that the next reader would
-- believe. `costume_looks` still holds the span identity, which is where that
-- question belongs.
ALTER TABLE "garment_choices" DROP COLUMN "costume_key";--> statement-breakpoint

-- A single literal: COMMENT ON takes one, and `||` is a syntax error here.
COMMENT ON COLUMN "garment_choices"."change_key" IS
  'c:<CHARACTER>:<derived key of the scene the change begins at>. Anchored on where the change starts, never on the set of scenes it covers: editing the extent (costume_split) must not destroy a designer''s choice. See migration 0058 and docs/costume-identity.md.';
