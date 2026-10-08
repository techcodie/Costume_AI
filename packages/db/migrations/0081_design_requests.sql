-- REFERENCE -> ANNOTATION -> DESIGN REQUEST -> (optional) GENERATED CONCEPT.
-- packages/db is Ritik's; this is a proposal nobody merges today, not a
-- change made on his behalf without saying so — same discipline 0073/0080
-- already recorded for themselves.
--
-- ══ FOUR TABLES, DELIBERATELY NOT FEWER AND NOT MORE ══
--
-- `moodboard_image_annotations` — a marked point on one reference image: a
-- normalised (x, y), a closed-vocabulary `type`, a short `label`, and a
-- required `comment` — WHAT, WHERE, and WHAT SHOULD HAPPEN, the brief's own
-- three parts, none of them optional. A point, not a span: the brief asks
-- for "click/tap the image" to drop a marker, not a two-corner region, so
-- this is ONE coordinate pair per row, not the (start, end) shape
-- `specification_poms` uses for a measurement span — a different question
-- with a different shape, not a smaller version of the same one.
--
-- `design_requests` — the structured, user-editable request a designer
-- builds FROM a reference and (optionally) its annotations. `requested_
-- changes` is free text, seeded from annotations by the client and then
-- independently owned by this row — editing or deleting an annotation after
-- the request exists must not retroactively rewrite what was asked for.
--
-- `design_request_annotations` — which annotations informed a request, a
-- plain many-to-many join. Kept separate from `design_requests` itself
-- rather than a uuid[] column so each link is a real foreign key, the same
-- choice this schema makes everywhere a set of ids needs referential
-- integrity rather than a convention nothing enforces.
--
-- `design_request_concepts` — ANY generated image for a request, APPEND-ONLY
-- like `costume_images` and for the identical reason stated there: an image
-- is what the provider actually returned, and editing that record would be
-- editing evidence. Regeneration is a new row, never an overwrite, so a
-- request's history of attempts is never destroyed.
--
-- ══ THE REFERENCE AND THE TARGET ARE BOTH "SET NULL", NEVER CASCADE ══
--
-- A `design_requests` row survives its reference image being deleted
-- (`moodboard_image_id` -> SET NULL) and survives its target product being
-- deleted (`target_merchandise_product_id` -> SET NULL) for the same reason
-- `merchandise_designs.print_source_moodboard_image_id` already does this
-- (0080): the row is real work — a structured ask, possibly a spent-money
-- generated concept — and losing the thing it pointed at must not take the
-- request down with it. "This request's reference is no longer available"
-- is the honest state the UI renders; it is not the same fact as "this
-- request never existed."
--
-- ══ THE TARGET IS A DISCRIMINATED PAIR, THE SAME SHAPE moodboards ALREADY
-- USES, NOT A NEW IDIOM ══
--
-- `target_kind` is 'unset' | 'merchandise' | 'costume'. The costume arm is
-- (`target_script_id`, `target_costume_key`) — NEVER a `characters.id`
-- alongside it, because the character is already encoded inside
-- `changeKey()`'s own `c:<character>:<p|m|a>:<hash>` shape; a second column
-- naming the same character would be two spellings of one fact. This is
-- EXACTLY the pair `moodboards`'s own costume path (0073) already uses —
-- reused on purpose, not reinvented, per the standing rule against inventing
-- a second identity scheme for a context that already has one.
--
-- ══ WHAT THIS MIGRATION DOES NOT DO ══
--
-- No `status` column on `design_requests`. Whether a request has a generated
-- concept is answered by whether `design_request_concepts` has a row for
-- it — a read-time question, not a second field that could drift from the
-- table it would be summarising. That drift is the exact shape of bug this
-- schema's own comments spend their time removing elsewhere.
--
-- No spend-ceiling table. `costume_images`' ceiling
-- (`assertUnderImageCeiling`) is keyed on `costumeKey`/`scriptId`, which a
-- merchandise-targeted request does not have — inventing a parallel ceiling
-- scheme for a surface this phase has not yet measured usage on would be the
-- "blindly implement all of these" the brief explicitly warns against. Every
-- generation still goes through `recordUsage`, the org-wide ledger, which is
-- the real safety net; a per-request ceiling is deferred, not forgotten.

CREATE TABLE "moodboard_image_annotations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"moodboard_image_id" uuid NOT NULL,
	"type" text NOT NULL,
	"label" text NOT NULL,
	"comment" text NOT NULL,
	-- Normalised to the image: (0,0) top-left, (1,1) bottom-right — the exact
	-- convention `specification_poms.anchor_ax`/`anchor_ay` already documents
	-- for the same reason: no viewport quantity (zoom, pan, canvas size) is
	-- stored, so none of them can move a stored point.
	"x" numeric(7, 6) NOT NULL,
	"y" numeric(7, 6) NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	-- NOT NULL, so every arm here is total — no NULL hole to reason about.
	CONSTRAINT "moodboard_image_annotations_type_valid" CHECK (
	  "type" in ('garment', 'silhouette', 'neckline', 'sleeve', 'fabric',
	             'print', 'embroidery', 'color', 'detail', 'other')
	),
	CONSTRAINT "moodboard_image_annotations_label_present" CHECK (
	  length(btrim("label")) > 0 and length("label") <= 120
	),
	-- The instruction is not optional: a marker with no comment says WHERE
	-- without saying WHAT SHOULD HAPPEN, which is not an annotation this
	-- feature exists to produce — see the brief's own three-part shape.
	CONSTRAINT "moodboard_image_annotations_comment_present" CHECK (
	  length(btrim("comment")) > 0 and length("comment") <= 1000
	),
	CONSTRAINT "moodboard_image_annotations_x_in_range" CHECK ("x" >= 0 and "x" <= 1),
	CONSTRAINT "moodboard_image_annotations_y_in_range" CHECK ("y" >= 0 and "y" <= 1)
);--> statement-breakpoint

ALTER TABLE "moodboard_image_annotations" ADD CONSTRAINT "moodboard_image_annotations_org_id_orgs_id_fk"
  FOREIGN KEY ("org_id") REFERENCES "public"."orgs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "moodboard_image_annotations" ADD CONSTRAINT "moodboard_image_annotations_image_id_fk"
  FOREIGN KEY ("moodboard_image_id") REFERENCES "public"."moodboard_images"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "moodboard_image_annotations" ADD CONSTRAINT "moodboard_image_annotations_created_by_users_id_fk"
  FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint

CREATE INDEX "moodboard_image_annotations_org_idx" ON "moodboard_image_annotations" USING btree ("org_id");--> statement-breakpoint
CREATE INDEX "moodboard_image_annotations_image_idx" ON "moodboard_image_annotations" USING btree ("moodboard_image_id");--> statement-breakpoint

ALTER TABLE "moodboard_image_annotations" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "moodboard_image_annotations" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS "moodboard_image_annotations_org_isolation" ON "moodboard_image_annotations";--> statement-breakpoint
CREATE POLICY "moodboard_image_annotations_org_isolation" ON "moodboard_image_annotations" FOR ALL
  USING ("org_id" = app.current_org()) WITH CHECK ("org_id" = app.current_org());--> statement-breakpoint

CREATE TABLE "design_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	-- SET NULL, not cascade — see the file header.
	"moodboard_image_id" uuid,
	-- Free text, independently owned once written — see the file header.
	-- NOT NULL with an empty-string default: a freshly created request is a
	-- real draft state, not an absent one, and "nothing written yet" and
	-- "this field does not apply" are different facts best kept apart.
	"requested_changes" text DEFAULT '' NOT NULL,
	"target_kind" text DEFAULT 'unset' NOT NULL,
	"target_merchandise_product_id" uuid,
	"target_script_id" uuid,
	"target_costume_key" text,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "design_requests_target_kind_valid" CHECK (
	  "target_kind" in ('unset', 'merchandise', 'costume')
	),
	-- TOTAL BY CONSTRUCTION: `target_kind` is NOT NULL, and `is null`/
	-- `is not null` never themselves evaluate to UNKNOWN — the same shape
	-- `moodboards_subject_matches_kind` (0073) already uses, extended to a
	-- third arm rather than reinvented.
	-- THE MERCHANDISE ARM DOES NOT REQUIRE "target_merchandise_product_id is
	-- not null". `target_merchandise_product_id` has a live `ON DELETE SET
	-- NULL` foreign key (below) — if the arm demanded it be set, deleting the
	-- targeted product would set it NULL and the row would then violate its
	-- OWN check, which fails the DELETE itself. That is the write-time-
	-- resolution mistake this schema's own comments warn against elsewhere
	-- (`moodboards_costume_key_shape`'s header): SHAPE is a write-time
	-- concern, whether a target still RESOLVES is a read-time one. A
	-- 'merchandise' request whose product_id has gone NULL is an ORPHANED
	-- target, reported as such by the API — same shape moodboards already
	-- reports a costume board whose key stopped resolving — never silently
	-- dropped or re-keyed. The costume arm has no such hazard:
	-- `target_script_id` is RESTRICT (never auto-nulled) and
	-- `target_costume_key` is never touched by this table's own FKs, so that
	-- pair staying required together is sound.
	CONSTRAINT "design_requests_target_matches_kind" CHECK (
	  (
	    "target_kind" = 'unset'
	    and "target_merchandise_product_id" is null
	    and "target_script_id" is null
	    and "target_costume_key" is null
	  ) or (
	    "target_kind" = 'merchandise'
	    and "target_script_id" is null
	    and "target_costume_key" is null
	  ) or (
	    "target_kind" = 'costume'
	    and "target_merchandise_product_id" is null
	    and "target_script_id" is not null
	    and "target_costume_key" is not null
	  )
	),
	-- NULL first: unset/merchandise requests carry no costume key.
	CONSTRAINT "design_requests_costume_key_shape" CHECK (
	  "target_costume_key" is null or "target_costume_key" ~ '^c:[^:]+:(p|m|a):[0-9a-z]+$'
	),
	-- NOT NULL (default ''), so this is total.
	CONSTRAINT "design_requests_requested_changes_shape" CHECK (
	  length("requested_changes") <= 4000
	)
);--> statement-breakpoint

ALTER TABLE "design_requests" ADD CONSTRAINT "design_requests_org_id_orgs_id_fk"
  FOREIGN KEY ("org_id") REFERENCES "public"."orgs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "design_requests" ADD CONSTRAINT "design_requests_project_id_projects_id_fk"
  FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "design_requests" ADD CONSTRAINT "design_requests_moodboard_image_id_fk"
  FOREIGN KEY ("moodboard_image_id") REFERENCES "public"."moodboard_images"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "design_requests" ADD CONSTRAINT "design_requests_target_merchandise_product_id_fk"
  FOREIGN KEY ("target_merchandise_product_id") REFERENCES "public"."merchandise_products"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
-- Not cascade: same reasoning `moodboards_script_id_scripts_id_fk` (0073)
-- already recorded — scripts are not deleted by anything in this codebase,
-- and restrict is the honest statement of intent even though nothing
-- exercises it.
ALTER TABLE "design_requests" ADD CONSTRAINT "design_requests_target_script_id_fk"
  FOREIGN KEY ("target_script_id") REFERENCES "public"."scripts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "design_requests" ADD CONSTRAINT "design_requests_created_by_users_id_fk"
  FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint

CREATE INDEX "design_requests_org_idx" ON "design_requests" USING btree ("org_id");--> statement-breakpoint
CREATE INDEX "design_requests_project_idx" ON "design_requests" USING btree ("project_id");--> statement-breakpoint
CREATE INDEX "design_requests_image_idx" ON "design_requests" USING btree ("moodboard_image_id");--> statement-breakpoint
CREATE INDEX "design_requests_target_product_idx" ON "design_requests" USING btree ("target_merchandise_product_id");--> statement-breakpoint

ALTER TABLE "design_requests" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "design_requests" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS "design_requests_org_isolation" ON "design_requests";--> statement-breakpoint
CREATE POLICY "design_requests_org_isolation" ON "design_requests" FOR ALL
  USING ("org_id" = app.current_org()) WITH CHECK ("org_id" = app.current_org());--> statement-breakpoint

-- Which annotations informed a request. A real join table with real foreign
-- keys, not a uuid[] column — see the file header. THE CROSS-TABLE
-- INVARIANT "this annotation belongs to the same image the request
-- targets" is NOT expressible as a CHECK (a constraint cannot read another
-- table), so it is enforced at the API layer, by the route that creates the
-- link — the same trust boundary this codebase already draws for
-- cross-table facts a CHECK cannot state.
CREATE TABLE "design_request_annotations" (
	"org_id" uuid NOT NULL,
	"design_request_id" uuid NOT NULL,
	"annotation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "design_request_annotations_pk" PRIMARY KEY ("design_request_id", "annotation_id")
);--> statement-breakpoint

ALTER TABLE "design_request_annotations" ADD CONSTRAINT "design_request_annotations_org_id_orgs_id_fk"
  FOREIGN KEY ("org_id") REFERENCES "public"."orgs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "design_request_annotations" ADD CONSTRAINT "design_request_annotations_request_id_fk"
  FOREIGN KEY ("design_request_id") REFERENCES "public"."design_requests"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "design_request_annotations" ADD CONSTRAINT "design_request_annotations_annotation_id_fk"
  FOREIGN KEY ("annotation_id") REFERENCES "public"."moodboard_image_annotations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint

CREATE INDEX "design_request_annotations_org_idx" ON "design_request_annotations" USING btree ("org_id");--> statement-breakpoint
CREATE INDEX "design_request_annotations_annotation_idx" ON "design_request_annotations" USING btree ("annotation_id");--> statement-breakpoint

ALTER TABLE "design_request_annotations" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "design_request_annotations" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS "design_request_annotations_org_isolation" ON "design_request_annotations";--> statement-breakpoint
CREATE POLICY "design_request_annotations_org_isolation" ON "design_request_annotations" FOR ALL
  USING ("org_id" = app.current_org()) WITH CHECK ("org_id" = app.current_org());--> statement-breakpoint

-- Every generated attempt for a request — APPEND-ONLY, see the file header.
CREATE TABLE "design_request_concepts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"design_request_id" uuid NOT NULL,
	"storage_key" text NOT NULL,
	"width" integer NOT NULL,
	"height" integer NOT NULL,
	"provider" text NOT NULL,
	"model" text NOT NULL,
	"prompt" text NOT NULL,
	"input_tokens" integer,
	"output_tokens" integer,
	"cost_usd" numeric(12, 8),
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "design_request_concepts_dimensions_positive" CHECK ("width" > 0 and "height" > 0),
	CONSTRAINT "design_request_concepts_prompt_present" CHECK (length(btrim("prompt")) > 0),
	-- NULL first: cost is unknown, never assumed to be zero — same shape
	-- `costume_images_cost_non_negative` already uses.
	CONSTRAINT "design_request_concepts_cost_non_negative" CHECK (
	  "cost_usd" is null or "cost_usd" >= 0
	)
);--> statement-breakpoint

ALTER TABLE "design_request_concepts" ADD CONSTRAINT "design_request_concepts_org_id_orgs_id_fk"
  FOREIGN KEY ("org_id") REFERENCES "public"."orgs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "design_request_concepts" ADD CONSTRAINT "design_request_concepts_request_id_fk"
  FOREIGN KEY ("design_request_id") REFERENCES "public"."design_requests"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "design_request_concepts" ADD CONSTRAINT "design_request_concepts_created_by_users_id_fk"
  FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint

CREATE INDEX "design_request_concepts_org_idx" ON "design_request_concepts" USING btree ("org_id");--> statement-breakpoint
CREATE INDEX "design_request_concepts_request_idx" ON "design_request_concepts" USING btree ("design_request_id");--> statement-breakpoint

ALTER TABLE "design_request_concepts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "design_request_concepts" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS "design_request_concepts_org_isolation" ON "design_request_concepts";--> statement-breakpoint
CREATE POLICY "design_request_concepts_org_isolation" ON "design_request_concepts" FOR ALL
  USING ("org_id" = app.current_org()) WITH CHECK ("org_id" = app.current_org());--> statement-breakpoint

-- APPEND-ONLY, by convention — same documentation-of-intent
-- `costume_images` (0026) already uses; nothing in this codebase technically
-- enforces it beyond this grant (no REVOKE exists for costume_images
-- either), and this follows that exact precedent rather than inventing
-- stricter enforcement this phase was not asked for.
GRANT SELECT, INSERT, DELETE ON "design_request_concepts" TO costume_app;
