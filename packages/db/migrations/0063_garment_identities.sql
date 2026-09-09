-- ══ THE SAME JACKET IN THREE SCENES IS ONE JACKET ══
--
-- ── WHAT 0062 LEFT OPEN ──
--
-- 0062 made a costume several garments, and every one of them belongs to
-- exactly one specification. A specification is one character in one scene, so
-- a leather jacket worn in scenes 12, 14 and 27 is THREE UNRELATED ROWS that
-- happen to have been typed the same way. Nothing in the database says they
-- are the same piece, and so nothing can answer the questions a costume
-- department actually asks:
--
--   Where else is this jacket used?
--   Is its fit consistent across the scenes it appears in?
--   What is its default configuration, and what did scene 14 change?
--   If we rename it, does every sheet say the new name?
--
-- Those are questions about a PIECE, and 0062 has no row that is a piece.
--
-- ── WHY NOT AN EXISTING TABLE ──
--
--   `costumes`               — keyed (character, scene) and belongs to the
--                              costume workspace. It is a SCENE GROUPING: the
--                              look a character wears in one scene. That is the
--                              opposite end of this relation — the thing whose
--                              repetition across scenes we are trying to name.
--                              Its `config` jsonb is documented as read and
--                              written whole, and it has no relation to a
--                              measurement specification at all.
--   `measurement_categories` — org-scoped free text a department invents to
--                              group specs. Its own comment says the database
--                              has no reason to know what a label means. A
--                              garment identity carries a TYPE the fit engine
--                              reads, which is exactly a thing the database
--                              does have to know.
--   `specification_garments` — the fitting itself. It is scoped to one
--                              specification by a NOT NULL FK, which IS the
--                              per-scene assumption this migration exists to
--                              lift.
--   `pom_definitions`        — a reusable library, and the right SHAPE, but it
--                              describes WHERE A MEASUREMENT IS TAKEN. A
--                              garment is not a measurement point.
--
-- ── SCOPE: THE PROJECT, NOT THE ORG ──
--
-- `measurement_specifications.project_id` is NOT NULL, so every fitting already
-- lives in exactly one production. A jacket recurs ACROSS SCENES OF ONE FILM;
-- it does not recur across films, and org scope would put one production's
-- wardrobe in another production's picker. Project is the tightest scope that
-- satisfies the requirement, which is the scope to choose.
--
-- ── NO BACKFILL, AND NO NAME MATCHING ──
--
-- Every 0062 garment keeps `identity_id` NULL and goes on resolving exactly as
-- it did — its own name, its own type, its own fit. Two existing rows both
-- reading "Leather Jacket" are NOT assumed to be one jacket: they may be two
-- physical pieces, or one, and the database cannot tell. Linking is an explicit
-- act a person performs, which is the only way it can be right.

CREATE TABLE "garment_identities" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	-- The stable name of the piece: "Black Leather Jacket". This is the ONE
	-- place that name lives — a fitting that references this identity stores no
	-- name of its own (see the nullability change below), so a rename is a
	-- single UPDATE and cannot fail to reach a scene.
	"name" text NOT NULL,
	-- Nullable, same vocabulary and same meaning as everywhere else: nobody has
	-- said, so the neutral base layer is drawn. Type describes the PIECE — a
	-- jacket is a jacket in every scene — so a fitting never overrides it. A
	-- scene needing a genuinely different type needs a different piece.
	"garment_type" text,
	-- The fit a fitting INHERITS when it has expressed no preference. Scene 12
	-- can leave this alone and scene 27 can override it; changing this moves
	-- every scene that inherited and no scene that did not.
	"default_fit_profile" text DEFAULT 'regular' NOT NULL,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	-- `name` is NOT NULL here, so `length(btrim(...))` cannot return NULL and
	-- neither comparison can be admitted by UNKNOWN.
	CONSTRAINT "garment_identities_name_present"
	  CHECK (length(btrim("name")) > 0 and length("name") <= 120),
	-- The `is null` arm is what makes this TOTAL. It is not what refuses a bad
	-- value: `UNKNOWN AND FALSE` is FALSE, so a wrong string loses on its own.
	CONSTRAINT "garment_identities_type_valid"
	  CHECK (
	    "garment_type" is null
	    or "garment_type" in
	      ('top','tshirt','blouse','jacket','dress','trousers','skirt','shorts',
	       'costume_top','costume_bottom','custom')
	  ),
	-- NOT NULL with a default one line up, so `IN (...)` is never UNKNOWN.
	CONSTRAINT "garment_identities_fit_profile_valid"
	  CHECK ("default_fit_profile" in ('fitted','regular','relaxed','oversized')),
	CONSTRAINT "garment_identities_notes_short"
	  CHECK ("notes" is null or length("notes") <= 500)
);--> statement-breakpoint

ALTER TABLE "garment_identities" ADD CONSTRAINT "garment_identities_org_id_orgs_id_fk"
  FOREIGN KEY ("org_id") REFERENCES "public"."orgs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "garment_identities" ADD CONSTRAINT "garment_identities_project_id_projects_id_fk"
  FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint

CREATE INDEX "garment_identities_org_idx" ON "garment_identities" USING btree ("org_id");--> statement-breakpoint
-- The read path: the wardrobe of one production, in the order a picker lists
-- it. No UNIQUE on (project_id, name) deliberately — two jackets in one film
-- may genuinely both be called "Leather Jacket", and refusing the second would
-- force somebody to invent a name for a real piece. Reuse is made easy by the
-- picker, not compulsory by a constraint.
CREATE INDEX "garment_identities_project_name_idx"
  ON "garment_identities" USING btree ("project_id","name");--> statement-breakpoint

ALTER TABLE "garment_identities" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "garment_identities" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS "garment_identities_org_isolation" ON "garment_identities";--> statement-breakpoint
CREATE POLICY "garment_identities_org_isolation" ON "garment_identities" FOR ALL
  USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint

-- ══ A PIECE'S OWN ALLOWANCES, WHICH A SCENE MAY OVERRIDE ══
--
-- The third tier of one ease lookup, not a second ease system. The order is
-- fitting override → identity default → the fit profile's table in
-- apps/web/lib/garment.ts, and `easeFor` there is still the only code that
-- turns any of it into a number.
--
-- Separate from `specification_ease_overrides` because that table's
-- `specification_id` is NOT NULL: an identity's allowance belongs to no
-- specification, and widening that column to hold both would make the
-- commonest row in the table nullable in the one place its meaning is carried.
CREATE TABLE "garment_identity_ease" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"identity_id" uuid NOT NULL,
	"body_region" text NOT NULL,
	"ease_cm" numeric(5, 2) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	-- Both columns are NOT NULL, so neither of these can go UNKNOWN. That is a
	-- property of the column definitions above, not of the expressions here.
	CONSTRAINT "garment_identity_ease_region_valid"
	  CHECK (
	    "body_region" in
	      ('neck','shoulder','chest','waist','hip','sleeve','inseam','thigh',
	       'knee','ankle','length')
	  ),
	-- Zero is a real answer — "this piece has no allowance here". Negative is
	-- not. The upper bound is a sanity limit on a hand-typed field, never a
	-- tailoring claim. Same band as `specification_ease_overrides_in_range`.
	CONSTRAINT "garment_identity_ease_in_range"
	  CHECK ("ease_cm" >= 0 and "ease_cm" <= 60)
);--> statement-breakpoint

ALTER TABLE "garment_identity_ease" ADD CONSTRAINT "garment_identity_ease_org_id_orgs_id_fk"
  FOREIGN KEY ("org_id") REFERENCES "public"."orgs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "garment_identity_ease" ADD CONSTRAINT "garment_identity_ease_identity_id_garment_identities_id_fk"
  FOREIGN KEY ("identity_id") REFERENCES "public"."garment_identities"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint

CREATE INDEX "garment_identity_ease_org_idx" ON "garment_identity_ease" USING btree ("org_id");--> statement-breakpoint
-- One allowance per region per piece. A plain unique index rather than a
-- partial one, because both columns are NOT NULL: there is no NULL here to be
-- distinct from itself, which is the trap 0062's overrides needed two partial
-- indexes to avoid.
CREATE UNIQUE INDEX "garment_identity_ease_region_key"
  ON "garment_identity_ease" USING btree ("identity_id","body_region");--> statement-breakpoint

ALTER TABLE "garment_identity_ease" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "garment_identity_ease" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS "garment_identity_ease_org_isolation" ON "garment_identity_ease";--> statement-breakpoint
CREATE POLICY "garment_identity_ease_org_isolation" ON "garment_identity_ease" FOR ALL
  USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint

-- ══ A FITTING POINTS AT A PIECE, AND STOPS SPELLING ITS NAME ══
--
-- `ON DELETE restrict`, not cascade. Deleting a piece that scenes still use
-- would silently take those scenes' garments with it, and a costume vanishing
-- from a scene nobody was looking at is indistinguishable from a costume
-- nobody added. The API turns the refusal into a message naming the scenes.
ALTER TABLE "specification_garments"
  ADD COLUMN "identity_id" uuid;--> statement-breakpoint
ALTER TABLE "specification_garments"
  ADD CONSTRAINT "specification_garments_identity_id_garment_identities_id_fk"
  FOREIGN KEY ("identity_id") REFERENCES "public"."garment_identities"("id")
  ON DELETE restrict ON UPDATE no action;--> statement-breakpoint

-- The reverse read: every scene one piece is used in. Without it, "used in 3
-- scenes" is a sequential scan of every garment in the org.
CREATE INDEX "specification_garments_identity_idx"
  ON "specification_garments" USING btree ("identity_id");--> statement-breakpoint

-- ══ TWO COLUMNS WIDEN, AND NEITHER LOSES A ROW ══
--
-- `name` and `fit_profile` are NOT REMOVED and NOT RENAMED. They become
-- NULLABLE, and NULL acquires one meaning in each: THE PIECE ANSWERS THIS.
--
-- Every existing row is non-NULL in both, so every existing row reads exactly
-- as it did — an unlinked garment with its own name and its own fit. Nothing is
-- backfilled and no existing write path changes behaviour: `fit_profile` keeps
-- its DEFAULT, so an insert that omits it still gets 'regular' as it always
-- did.
--
-- WHY NULL RATHER THAN A COPY. The alternative is to keep both NOT NULL and
-- copy the piece's name into every fitting at link time. That is two spellings
-- of one fact, and it fails in the specific way this repository has been bitten
-- by before: a rename has to be PROPAGATED, propagation can be missed, and a
-- missed one leaves two sheets naming the same jacket differently with nothing
-- to say which is current. A NULL cannot go stale. It makes the failure
-- impossible instead of merely tested for.
ALTER TABLE "specification_garments" ALTER COLUMN "name" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "specification_garments" ALTER COLUMN "fit_profile" DROP NOT NULL;--> statement-breakpoint

-- Both replacements gain an `is null` arm, which is TOTAL and is evaluated
-- first. Neither weakens the refusal of a bad value: `UNKNOWN AND FALSE` is
-- FALSE, so a blank name or a misspelt profile still loses on its own.
ALTER TABLE "specification_garments"
  DROP CONSTRAINT IF EXISTS "specification_garments_name_present";--> statement-breakpoint
ALTER TABLE "specification_garments"
  ADD CONSTRAINT "specification_garments_name_present"
  CHECK ("name" is null or (length(btrim("name")) > 0 and length("name") <= 120));--> statement-breakpoint
ALTER TABLE "specification_garments"
  DROP CONSTRAINT IF EXISTS "specification_garments_fit_profile_valid";--> statement-breakpoint
ALTER TABLE "specification_garments"
  ADD CONSTRAINT "specification_garments_fit_profile_valid"
  CHECK ("fit_profile" is null or "fit_profile" in ('fitted','regular','relaxed','oversized'));--> statement-breakpoint

-- ══ AND A NULL MUST HAVE SOMEWHERE TO INHERIT FROM ══
--
-- The widening above admits one row it must not: a garment with no identity AND
-- no name, or no identity and no fit — a fitting that inherits from nothing and
-- resolves to nothing at all. These two refuse it at the only level that cannot
-- be bypassed.
--
-- `IS NULL` / `IS NOT NULL` are TOTAL predicates: they return TRUE or FALSE for
-- every input including NULL, so neither of these can be admitted by UNKNOWN.
-- That is the whole reason they are written as null tests rather than as
-- comparisons against the columns' values.
ALTER TABLE "specification_garments"
  ADD CONSTRAINT "specification_garments_named"
  CHECK ("name" is not null or "identity_id" is not null);--> statement-breakpoint
ALTER TABLE "specification_garments"
  ADD CONSTRAINT "specification_garments_fit_resolvable"
  CHECK ("fit_profile" is not null or "identity_id" is not null);
