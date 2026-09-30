-- MOODBOARDS — named collections of reference images a designer gathers for a
-- character or a costume. Human-uploaded references, never model output; see
-- apps/web/README.md's provenance rule and costume_images, which is the other
-- kind of image and must never be confused with this one.
--
-- ══ PHASE 0 — THE SCOPE DECISIONS, RECORDED ══
--
-- ── WHAT A BOARD ATTACHES TO: EITHER, DISCRIMINATED, NOT A NULLABLE-FK MESS ──
--
-- A moodboard is either a CHARACTER's board (the character's whole visual
-- identity) or a COSTUME's board (one look). Both are real needs and neither
-- subsumes the other, so `subject_kind` names which, and exactly one of
-- (`character_id`) or (`script_id`, `costume_key`) is populated to match — the
-- same discriminated-pair shape `specification_garments` already uses for
-- `name`/`identity_id` (0062), not a new idiom.
--
-- ── THE CHARACTER PATH ──
--
-- `character_id` references `characters.id` directly. VERIFIED, not assumed:
-- `characters` is upserted `on conflict (project_id, normalized) do update`
-- (apps/api/src/persist.ts:198) — the row is never deleted and re-inserted the
-- way `scenes` is, so a plain FK is sound here in a way it is not for a scene.
--
-- ── THE COSTUME PATH ──
--
-- NEVER a scenes row uuid — that defect has now been found four times in this
-- schema. `costume_key` stores the same derived identity `garment_choices`
-- anchors on: `changeKey()` (apps/api/src/budget/costumes.ts:419),
-- `` `c:${character}:${firstSceneKey}` ``, where `firstSceneKey` is itself a
-- `p:`/`m:`/`a:` derived scene key, never a row id. Constrained by the EXACT
-- regex 0064:142 already uses for `garment_choices.change_key` — verified by
-- reading that file, not copied from a description of it — width-agnostic
-- `[0-9a-z]+` so a 16-hex `m:` key is not refused by a digit count that
-- happens to fit a `p:` key.
--
-- `script_id` accompanies `costume_key` because the key's hash is meaningful
-- only against one script's scenes; a character has no such scope, which is
-- the other half of why the two paths cannot share columns.
--
-- ── RESOLUTION IS A READ-TIME CONCERN, NOT A WRITE-TIME ONE ──
--
-- This migration checks `costume_key`'s SHAPE, never whether it currently
-- resolves to a costume. Resolving it means deriving every current costume for
-- the script — the same work `/budget` already does — and doing that on every
-- board creation would make a cheap action expensive for a check that a split
-- or merge can invalidate five minutes later regardless. So a costume board
-- that stops resolving is an ORPHAN, collected and named at read time
-- (apps/api/src/breakdown/orphans.ts's "collect, do not apply"), never
-- silently dropped and never re-keyed. See the API route for the collection.
--
-- ── AN IMAGE ROW IS NOT A costume_images ROW ──
--
-- `costume_images` can be model-generated and carries provider/model/cost.
-- This table has none of those columns AT ALL — not nullable ones, none — so
-- the two can never be confused by a query that forgets to filter, because
-- there is nothing to forget: a UNION of the two would fail on mismatched
-- columns before it could mislabel anything.
--
-- `storage_key` is DERIVED SERVER-SIDE from (org, project, content hash) via
-- the existing `storageKeyFor`, exactly as scripts.storageKey now is after
-- "A storage key is derived, never accepted" (Sep 2026) — never taken from the
-- request body. `content_hash` is the client's claimed sha256 (the same value
-- baked into the key, and a CHECK below ties the two together so they cannot
-- independently drift). `byte_size` is the SERVER-OBSERVED size from
-- `storage.head()`, never a client claim. `media_type` is checked against a
-- closed raster-image vocabulary so nothing else can be stored through this
-- path — see storage.ts's own header: the API never reads these bytes, so a
-- HEAD is the full verification this table asks for, not a re-hash of the
-- whole file, which would mean fetching it.
--
-- Left out on purpose: no delete-board endpoint (not asked for), no image
-- ordering or captions, no per-board cover image, and — the one the design
-- calls this tab for — no Pinterest sync of any kind, disabled control
-- included. apps/web/README.md rule 6: do not build UI for data that does not
-- exist, and a disabled "Sync with Pinterest" button is a promise, not a gap.

CREATE TABLE "moodboards" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"subject_kind" text NOT NULL,
	"character_id" uuid,
	"script_id" uuid,
	"costume_key" text,
	"name" text NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "moodboards_subject_kind_valid" CHECK ("subject_kind" in ('character','costume')),
	-- TOTAL BY CONSTRUCTION, not by an "is null or" arm: `subject_kind` is NOT
	-- NULL, and `is null`/`is not null` are themselves total predicates that
	-- never evaluate to UNKNOWN regardless of the tested column's nullability.
	-- Every leaf here is TRUE or FALSE, so the whole expression is too — there
	-- is no UNKNOWN for a stray row to be admitted through.
	CONSTRAINT "moodboards_subject_matches_kind" CHECK (
	  (
	    "subject_kind" = 'character'
	    and "character_id" is not null
	    and "script_id" is null
	    and "costume_key" is null
	  ) or (
	    "subject_kind" = 'costume'
	    and "character_id" is null
	    and "script_id" is not null
	    and "costume_key" is not null
	  )
	),
	-- NULL first: `costume_key` is null for a character board, and that is not
	-- the row this exists to refuse.
	CONSTRAINT "moodboards_costume_key_shape" CHECK (
	  "costume_key" is null or "costume_key" ~ '^c:[^:]+:(p|m|a):[0-9a-z]+$'
	),
	-- NOT NULL, so both comparisons are total.
	CONSTRAINT "moodboards_name_present" CHECK (length(btrim("name")) > 0 and length("name") <= 120)
);--> statement-breakpoint

ALTER TABLE "moodboards" ADD CONSTRAINT "moodboards_org_id_orgs_id_fk"
  FOREIGN KEY ("org_id") REFERENCES "public"."orgs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "moodboards" ADD CONSTRAINT "moodboards_project_id_projects_id_fk"
  FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "moodboards" ADD CONSTRAINT "moodboards_character_id_characters_id_fk"
  FOREIGN KEY ("character_id") REFERENCES "public"."characters"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
-- Not cascade: a script's scenes are what the costume span is measured over, so
-- losing the script leaves the key meaningless — but the board's IMAGES are
-- still real work, and this migration does not delete work over a script
-- record disappearing (scripts are not deleted by anything in this codebase
-- today; restrict is the honest statement that this table never expected to
-- handle it either).
ALTER TABLE "moodboards" ADD CONSTRAINT "moodboards_script_id_scripts_id_fk"
  FOREIGN KEY ("script_id") REFERENCES "public"."scripts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
-- `users` has no write policy (0004) and nothing in this codebase deletes one;
-- restrict is a correct statement of intent even though nothing exercises it.
ALTER TABLE "moodboards" ADD CONSTRAINT "moodboards_created_by_users_id_fk"
  FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint

CREATE INDEX "moodboards_org_idx" ON "moodboards" USING btree ("org_id");--> statement-breakpoint
CREATE INDEX "moodboards_project_idx" ON "moodboards" USING btree ("project_id");--> statement-breakpoint
CREATE INDEX "moodboards_character_idx" ON "moodboards" USING btree ("character_id");--> statement-breakpoint
-- The reverse read this needs: every board possibly orphaned by a re-parse or
-- edit to THIS script, without a table scan.
CREATE INDEX "moodboards_script_idx" ON "moodboards" USING btree ("script_id");--> statement-breakpoint

ALTER TABLE "moodboards" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "moodboards" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS "moodboards_org_isolation" ON "moodboards";--> statement-breakpoint
CREATE POLICY "moodboards_org_isolation" ON "moodboards" FOR ALL
  USING ("org_id" = app.current_org()) WITH CHECK ("org_id" = app.current_org());--> statement-breakpoint

CREATE TABLE "moodboard_images" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"moodboard_id" uuid NOT NULL,
	-- DERIVED, never accepted from the client. See the header.
	"storage_key" text NOT NULL,
	"content_hash" text NOT NULL,
	-- SERVER-OBSERVED via storage.head() at the moment the row is written, not
	-- a client claim — the one fact here about the actual object rather than
	-- about what somebody said about it.
	"byte_size" integer NOT NULL,
	"media_type" text NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "moodboard_images_content_hash_shape" CHECK ("content_hash" ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "moodboard_images_storage_key_shape" CHECK (
	  "storage_key" ~ '^orgs/[0-9a-f-]{36}/projects/[0-9a-f-]{36}/[0-9a-f]{64}$'
	),
	-- TIES the two together on the same row: the key's own last segment must BE
	-- the claimed hash, so an application bug cannot derive a key from one hash
	-- and record a different one beside it — the exact shape of drift this
	-- schema's own header comments keep warning about elsewhere.
	CONSTRAINT "moodboard_images_key_ends_with_hash" CHECK (
	  "storage_key" like ('%/' || "content_hash")
	),
	-- 25 MiB — the ceiling this feature was scoped against (never streamed
	-- through the API either way; see storage.ts). Zero and negative are typos,
	-- not photographs.
	CONSTRAINT "moodboard_images_byte_size_sane" CHECK ("byte_size" > 0 and "byte_size" <= 26214400),
	-- THE CLOSED LIST. Nothing else can be stored through this path — not an
	-- arbitrary file, not a video (the repo has already paid once for a 24.6MB
	-- video committed where it should not have been; this is the same
	-- discipline at the schema layer instead of the gitignore layer). No SVG:
	-- a vector format that can embed script is a different security posture
	-- than a raster photograph, and nothing here needs vector art.
	CONSTRAINT "moodboard_images_media_type_valid" CHECK (
	  "media_type" in ('image/png','image/jpeg','image/webp','image/gif')
	)
);--> statement-breakpoint

ALTER TABLE "moodboard_images" ADD CONSTRAINT "moodboard_images_org_id_orgs_id_fk"
  FOREIGN KEY ("org_id") REFERENCES "public"."orgs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "moodboard_images" ADD CONSTRAINT "moodboard_images_moodboard_id_moodboards_id_fk"
  FOREIGN KEY ("moodboard_id") REFERENCES "public"."moodboards"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "moodboard_images" ADD CONSTRAINT "moodboard_images_created_by_users_id_fk"
  FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint

CREATE INDEX "moodboard_images_org_idx" ON "moodboard_images" USING btree ("org_id");--> statement-breakpoint
CREATE INDEX "moodboard_images_board_idx" ON "moodboard_images" USING btree ("moodboard_id");--> statement-breakpoint
-- The same object added to the same board twice is one add, not two rows.
-- A different board may hold the same image; that is a different fact.
CREATE UNIQUE INDEX "moodboard_images_board_key_unique"
  ON "moodboard_images" USING btree ("moodboard_id", "storage_key");--> statement-breakpoint

ALTER TABLE "moodboard_images" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "moodboard_images" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS "moodboard_images_org_isolation" ON "moodboard_images";--> statement-breakpoint
CREATE POLICY "moodboard_images_org_isolation" ON "moodboard_images" FOR ALL
  USING ("org_id" = app.current_org()) WITH CHECK ("org_id" = app.current_org());
