-- REMOVE THE OTHER EDIT MECHANISM, BEFORE SOMEBODY BUILDS ON IT.
--
-- `scenes.origin`, `scenes.merged_from` and `scenes.user_overrides` are from
-- the original design, where a user edit was an UPDATE to the scene row:
-- origin 'manual' for an added scene, merged_from for a merged one, and a
-- jsonb overlay for per-field corrections.
--
-- That design has been replaced by `breakdown_operations` (migration 0009):
-- the parse is immutable and edits are an append-only log applied on read. The
-- two cannot both be right. Nothing writes these columns except the parser
-- insert that sets them to their defaults, and nothing reads them at all.
--
-- WHY DROP THEM RATHER THAN LEAVE THEM UNUSED. A column named `merged_from`
-- sitting beside a working merge that does not use it is not inert — it is an
-- invitation. The next person to need "which scenes did this come from" finds
-- the column before they find the log, uses it, and now there are two answers
-- to one question with no rule about which wins. That is the shape of every
-- long-lived data bug in this codebase's history.
--
-- A comment in schema.ts is not protection: nobody reads a comment in a file
-- they have not opened, and the person most likely to be caught by this is the
-- one who has never opened it.
--
-- WHAT IS DELIBERATELY KEPT: `scenes.status`. It is the approval state, and
-- approval is becoming an operation rather than a column — but the re-parse
-- path carries it forward today and removing it in the same change would
-- conflate two decisions. It goes when `approve` supersedes it.

ALTER TABLE "scenes" DROP CONSTRAINT IF EXISTS "scenes_origin_valid";--> statement-breakpoint

ALTER TABLE "scenes" DROP COLUMN IF EXISTS "origin";--> statement-breakpoint
ALTER TABLE "scenes" DROP COLUMN IF EXISTS "merged_from";--> statement-breakpoint
ALTER TABLE "scenes" DROP COLUMN IF EXISTS "user_overrides";
