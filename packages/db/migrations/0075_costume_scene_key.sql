-- A COSTUME'S SCENE LINK MUST SURVIVE A RE-PARSE, AND IT DOES NOT.
--
-- THE FOURTH SIGHTING. `costumes.scene_id` is a bare `scenes.id` uuid with
-- `ON DELETE SET NULL`, confirmed against the live catalogue rather than read
-- off the schema file:
--
--   costumes_scene_id_scenes_id_fk | on delete SET NULL
--   scene_id | uuid | nullable=YES
--
-- `reparse.ts` deletes every `scenes` row for a script and re-inserts the new
-- parse in the SAME transaction:
--
--   -- Delete AFTER matching, inside the same transaction. scene_characters and
--   -- scene_analyses cascade.
--   await tx`delete from scenes where script_id = ${input.scriptId}::uuid`;
--
-- so the FK fires on every re-parse and the link goes NULL. A designer ties a
-- costume to a scene, somebody re-parses, and afterwards nothing distinguishes
-- that from a costume nobody ever linked. It does not error, it does not warn,
-- and the costume simply reads as a character's general look.
--
-- ── WHAT THE THREE EARLIER SIGHTINGS COST ──
--
--   costume_looks.costume_key   a hash OVER scene row uuids. Every costume's
--                               identity changed on re-parse: 110 stored looks
--                               against 56 derived costumes, intersection ZERO
--   costume_looks.scene_keys    the row uuids themselves. 0 of 304 resolved
--   measurement_specifications.scene_id   fixed by 0070, this migration's model
--
-- The second survived the first's repair, because that fix converted on the way
-- OUT and wrote the unconverted value back into the column beside it. That is
-- why BOTH write paths in apps/api/src/routes/costumes.ts change here — the
-- POST insert and the PATCH update — and why `resolveSceneKey` returns the
-- derived key rather than the uuid it was handed, so no raw uuid is in scope to
-- be written by accident.
--
-- ── THE FIX: THE SAME DERIVED KEY EVERYTHING ELSE ON A SCENE USES ──
--
-- `p:<fingerprint>`, computed in exactly one place (`breakdownKeyOf`,
-- apps/api/src/breakdown/keys.ts). It survives a re-parse because the
-- fingerprint hashes the scene's own slug and body, not the row it happens to
-- live in. On the same database and the same twelve-minute window that resolved
-- 0 of 304 row uuids, `p:` keys resolved 194 of 194.
--
-- `u:<old value>` marks a link that cannot be resolved at backfill time — a
-- `scene_id` that no longer names any current scene, which is every costume
-- whose script was re-parsed before this ran. Marked, not dropped: "this
-- costume named a scene we can no longer name" and "this costume named no
-- scene" are different facts, and only the second is NULL.
--
-- ── THE OLD COLUMN ──
--
-- `scene_id` is NOT dropped, matching 0070's decision on the same question.
-- Nothing reads it after this — both write paths and every read join in
-- apps/api/src/routes/costumes.ts go through `scene_key` — but dropping a
-- column is a bigger and less reversible step than the bug requires, and it is
-- Ritik's call.
--
-- ── THE CHECK ──
--
-- The same shape as 0070's, deliberately identical so the two tables cannot
-- drift: `IS NULL` FIRST, then the per-form vocabulary. CLAUDE.md, "A CHECK IS
-- SATISFIED BY TRUE *AND BY UNKNOWN*. PUT IS NOT NULL FIRST" — `scene_key` is
-- nullable (a costume may hang off no scene at all), so a bare regex would be
-- UNKNOWN for every unlinked costume and UNKNOWN is not FALSE.
--
-- The widths are the key scheme's own: a fingerprint is 32 hex, a merge hash is
-- 16, an added scene is a sequence number. A raw uuid matches none of them,
-- which is the point — the column refuses the defect rather than trusting the
-- next writer to remember it.

ALTER TABLE "costumes" ADD COLUMN "scene_key" text;--> statement-breakpoint

-- Resolves everything that CAN still be resolved: any scene_id that still names
-- a CURRENT scene, because nothing has re-parsed since the link was made.
UPDATE "costumes"
SET "scene_key" = 'p:' || "scenes"."fingerprint"
FROM "scenes"
WHERE "costumes"."scene_id" = "scenes"."id";--> statement-breakpoint

-- Everything left with a scene_id and no scene_key is a link a re-parse already
-- broke, sometime before this migration ran. Marked, not dropped.
UPDATE "costumes"
SET "scene_key" = 'u:' || "scene_id"::text
WHERE "scene_id" IS NOT NULL AND "scene_key" IS NULL;--> statement-breakpoint

ALTER TABLE "costumes" ADD CONSTRAINT "costumes_scene_key_shape"
  CHECK ("scene_key" IS NULL OR "scene_key" ~ '^(p:[0-9a-f]{32}|m:[0-9a-f]{16}|a:[0-9]+|u:.+)$');--> statement-breakpoint

COMMENT ON COLUMN "costumes"."scene_key" IS
  'The scene this costume is for, as a DERIVED key: p:<fingerprint> parsed, m:<hash> merged, a:<seq> added, u:<old value> unresolvable. Survives a re-parse, which scene_id did not — reparse.ts deletes every scenes row for a script and the FK emptied this link silently. Fourth sighting of CLAUDE.md''s regenerable-row rule.';--> statement-breakpoint

COMMENT ON COLUMN "costumes"."scene_id" IS
  'LEGACY ROW REFERENCE, UNREAD as of 0075. Emptied by ON DELETE SET NULL on every re-parse, which is the defect scene_key exists to fix. Kept rather than dropped because dropping a column is a bigger step than the bug requires; whether to drop it is Ritik''s call.';
