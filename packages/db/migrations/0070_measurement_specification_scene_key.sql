-- A SPECIFICATION'S SCENE LINK MUST SURVIVE A RE-PARSE, AND IT DID NOT.
--
-- `measurement_specifications.scene_id` was a bare `scenes.id` uuid,
-- `ON DELETE SET NULL` (0054). `reparse.ts` deletes every `scenes` row for a
-- script and reinserts the new parse in the SAME transaction
-- (`delete from scenes where script_id = ...`), so the FK fired on every
-- re-parse and the link went null — silently, and indistinguishable from a
-- specification nobody ever linked a scene to.
--
-- This is the third sighting of exactly the defect CLAUDE.md's "NEVER STORE
-- A REFERENCE TO A ROW THAT CAN BE REGENERATED" rule names. The first two:
-- `costume_looks.costume_key`, a hash OVER scene row uuids, cost 110 stored
-- looks against 56 derived costumes with intersection ZERO; its sibling
-- `scene_keys` resolved 0 of 304 after the same re-parse. Both are fixed by
-- deriving identity from the scene's content instead of its row — the same
-- scheme this migration brings to a third table.
--
-- ── THE FIX: THE SAME DERIVED KEY EVERYTHING ELSE ON A SCENE USES ──
--
-- `p:<fingerprint>` — the identity `scene_analyses.breakdown_key` and
-- `costume_looks` already key on, computed in exactly one place
-- (`breakdownKeyOf`, apps/api/src/breakdown/keys.ts). It survives a re-parse
-- because the fingerprint hashes the scene's own slug and body, not the row
-- it happens to live in.
--
-- `u:<old value>` marks a link that cannot be resolved — at backfill time, a
-- `scene_id` that no longer names any current scene. "This specification
-- named a scene we can no longer name" and "this specification named no
-- scene" are different facts, and only the second is NULL.
--
-- ── THE OLD COLUMN ──
--
-- `scene_id` is NOT dropped. Nothing reads it any more — every join and every
-- write in apps/api/src/routes/measurement-specs.ts now goes through
-- `scene_key` instead — but dropping a column on a table this migration does
-- not own is a bigger, less reversible step than the bug requires. Whether to
-- drop it once nothing else depends on it is Ritik's call.
--
-- ── THE CHECK ──
--
-- Refuses anything outside the vocabulary the rest of the codebase already
-- uses for a breakdown-scene identity: `p:<32 hex>` (sha256 of the scene,
-- truncated — `scenes.ts`'s `sha256` helper), `m:<16 hex>` (a merge hash,
-- `breakdown/apply.ts`), `a:<digits>` (an added scene's operation-log
-- sequence number), or `u:<anything>` for an unresolvable mark. So the next
-- writer cannot reintroduce a raw uuid here without the column refusing it.
--
-- The NULL case is decided FIRST, with a total predicate — a specification
-- naming no scene at all must not be caught by the vocabulary check. See
-- CLAUDE.md, "A CHECK IS SATISFIED BY TRUE AND BY UNKNOWN. PUT IS NOT NULL
-- FIRST."
--
ALTER TABLE "measurement_specifications" ADD COLUMN "scene_key" text;--> statement-breakpoint

-- Resolves everything that CAN still be resolved: any scene_id that still
-- names a CURRENT scene, because nothing has re-parsed since the link was
-- made.
UPDATE "measurement_specifications"
SET "scene_key" = 'p:' || "scenes"."fingerprint"
FROM "scenes"
WHERE "measurement_specifications"."scene_id" = "scenes"."id";--> statement-breakpoint

-- Everything left with a scene_id and no scene_key is a link a re-parse
-- already broke, sometime before this migration ran. Marked, not dropped.
UPDATE "measurement_specifications"
SET "scene_key" = 'u:' || "scene_id"::text
WHERE "scene_id" IS NOT NULL AND "scene_key" IS NULL;--> statement-breakpoint

ALTER TABLE "measurement_specifications" ADD CONSTRAINT "measurement_specifications_scene_key_shape"
  CHECK ("scene_key" IS NULL OR "scene_key" ~ '^(p:[0-9a-f]{32}|m:[0-9a-f]{16}|a:[0-9]+|u:.+)$');
