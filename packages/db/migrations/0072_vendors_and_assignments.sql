-- THE TAILOR NETWORK: who a production works with, and who is making what.
--
-- PROPOSAL. This is `packages/**`, which is Ritik's area; it is on
-- `web/tailor-network` to be read, not merged today.
--
-- ── WHAT THE PROTOTYPE PROMISED, AND WHAT IS ACTUALLY BUILDABLE ──
--
-- The design calls this "Verified tailors for the scene" and the prototype's
-- sidebar read `Tailor Network 24`. All 24 were invented for the mockup, and
-- there is no verification mechanism, no credential, no rating and nobody to
-- do any verifying. `design/README.md`: a count is a claim and an invented
-- count is a false one; a badge reading VERIFIED on a row somebody typed is a
-- fabricated claim about a real business.
--
-- So THE WORD "VERIFIED" APPEARS NOWHERE in this feature, and no column here
-- is a system judgement about a supplier. `standing` records what A PERSON
-- asserted, and the constraint below refuses the assertion unless it says who
-- and when.
--
-- ── NO VENDOR PRICING IN V1, AND THIS IS A DECISION RATHER THAN AN OMISSION ──
--
-- `rate_cards` holds what THIS PRODUCTION budgets per costume tier, and on a
-- fresh org those are seeded EXAMPLE RATES. A price a vendor quoted answers a
-- different question, and the two must never be summed, compared, or
-- substituted for one another.
--
-- Two things decided it. First, the one column in this schema that ever held a
-- tailoring cost — `rate_cards.tailoring_per_garment` (0012) — is READ NOWHERE
-- outside migrations today: the budget moved to per-tier costume rates and
-- left it behind. Adding a vendor quote now would put a second dead-or-live
-- money figure beside a live one with nothing on screen saying which is which.
-- Second, the directory plus the assignment is a complete and useful feature
-- without it.
--
-- If a quote is ever wanted it goes in its own table with its own name, never
-- in a column a budget query could reach by accident.
--
-- ── WHY TWO TABLES, AND WHY THEY ARE SCOPED DIFFERENTLY ──
--
--   `vendors`              ORG-scoped. A production house reuses its tailors
--                          across films. Scoping to a script or a project would
--                          mean retyping the same workshop for every
--                          production, and a directory somebody has to retype
--                          is a directory that stops being kept.
--
--   `costume_vendor_assignments`
--                          SCRIPT-scoped. Who is making a costume is a fact
--                          about one draft of one production, not about the
--                          house.
--
-- ── IDENTITY: THE DERIVED CHANGE KEY, NEVER A ROW UUID ──
--
-- An assignment names a COSTUME CHANGE by `c:CHARACTER:<derived scene key>` —
-- `changeKey()` in `apps/api/src/budget/costumes.ts`, the identity 0064 moved
-- `garment_choices` onto.
--
-- A `scenes` row uuid would be the defect this schema has met FOUR times:
-- `costume_looks.costume_key` hashed row uuids and left 110 stored looks
-- against 56 derived costumes with intersection ZERO; its sibling `scene_keys`
-- resolved 0 of 304 after one re-parse; `measurement_specifications.scene_id`
-- empties on every re-parse. Every one was silent.
--
-- The CHECK is width-agnostic on the hash, exactly as 0064's is: `p:` is 32 hex
-- and `m:` is 16, so pinning {32} would refuse a legitimate merged-scene
-- anchor. Its job is to refuse a ROW UUID and pin the vocabulary — a uuid has
-- no `c:` prefix and its hyphens fail `[0-9a-z]+` besides.
--
-- ── EVERY CHECK DECIDES ITS NULL CASE FIRST ──
--
-- `TRUE AND UNKNOWN` is `UNKNOWN`, `UNKNOWN` is not `FALSE`, and a CHECK admits
-- a row unless the expression is FALSE — so a comparison touching a nullable
-- column silently admits the row it exists to refuse. Caught three times here
-- (0028's iff, the operation log's array_to_string, 0039's swatch hex). Every
-- nullable column below is `col IS NULL OR <predicate>`, where `IS NULL` is
-- total.

CREATE TABLE "vendors" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,

	"name" text NOT NULL,
	-- What they do. A closed vocabulary so a picker can group them; `other`
	-- exists so a real supplier is never unrepresentable.
	"kind" text NOT NULL DEFAULT 'tailor',

	-- Contact. All optional: a workshop somebody knows by name and visits in
	-- person is a real entry, and demanding an email would push somebody to
	-- invent one.
	"contact_name" text,
	"phone" text,
	"email" text,
	"city" text,
	"notes" text,

	-- ── STANDING: WHAT A PERSON ASSERTED, NEVER A SYSTEM JUDGEMENT ──
	--
	-- `none` is the default and means nobody has said anything — NOT "unproven"
	-- and NOT "unverified". `preferred` and `do_not_use` are this production
	-- house's own working opinions, and they are only meaningful with an author
	-- and a date attached, which the constraint below enforces.
	--
	-- There is deliberately no `verified` value, no rating, and no score.
	"standing" text NOT NULL DEFAULT 'none',
	"standing_note" text,
	"standing_set_by" uuid,
	"standing_set_at" timestamp with time zone,

	-- ── RETIRED, NOT DELETED ──
	--
	-- A vendor with assignments records that a real business really did the
	-- work. Deleting the row would either orphan that fact or cascade it away,
	-- and "this tailor is no longer used" is a different statement from "this
	-- tailor never existed". Retiring hides them from the picker and leaves
	-- every assignment resolving.
	"retired_at" timestamp with time zone,
	"retired_reason" text,

	-- Nothing enters a claim without a human behind it. architecture.md §4.4b.
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,

	-- ── NOT NULL columns: total by construction ──
	CONSTRAINT "vendors_name_usable"
	  CHECK (btrim("name") <> '' AND length("name") <= 200),
	CONSTRAINT "vendors_kind_valid"
	  CHECK ("kind" IN ('tailor','fabric','rental','embroidery','dyer','other')),
	-- No 'verified'. See the header.
	CONSTRAINT "vendors_standing_valid"
	  CHECK ("standing" IN ('none','preferred','do_not_use')),

	-- ── AN ASSERTION MUST NAME ITS AUTHOR AND ITS DATE ──
	--
	-- An iff, and it is the whole reason `standing` is allowed to exist at all.
	-- A `preferred` with no author is an opinion presented as a property of the
	-- business. `standing` is NOT NULL so the discriminant is total, and each
	-- arm decides the nullable columns explicitly rather than comparing them.
	CONSTRAINT "vendors_standing_is_attributed" CHECK (
	  ("standing" = 'none'
	     AND "standing_set_by" IS NULL AND "standing_set_at" IS NULL)
	  OR ("standing" <> 'none'
	     AND "standing_set_by" IS NOT NULL AND "standing_set_at" IS NOT NULL)
	),

	-- ── NULLABLE columns: each decides NULL first, with a total predicate ──
	--
	-- `btrim(col) <> ''` ALONE would go UNKNOWN on a NULL and admit it.
	CONSTRAINT "vendors_contact_name_usable"
	  CHECK ("contact_name" IS NULL OR btrim("contact_name") <> ''),
	CONSTRAINT "vendors_phone_usable"
	  CHECK ("phone" IS NULL OR btrim("phone") <> ''),
	-- Shape only, and deliberately loose: this is a hand-typed field and a
	-- strict RFC pattern would refuse real addresses. It refuses a value that
	-- is plainly not an address, nothing more.
	CONSTRAINT "vendors_email_shape"
	  CHECK ("email" IS NULL OR "email" ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'),
	CONSTRAINT "vendors_city_usable"
	  CHECK ("city" IS NULL OR btrim("city") <> ''),
	CONSTRAINT "vendors_notes_short"
	  CHECK ("notes" IS NULL OR length("notes") <= 2000),
	CONSTRAINT "vendors_standing_note_usable"
	  CHECK ("standing_note" IS NULL OR btrim("standing_note") <> ''),
	-- A reason is allowed only where there is a retirement to explain, and both
	-- arms open on IS NULL so neither can go UNKNOWN.
	CONSTRAINT "vendors_retired_reason_needs_retirement"
	  CHECK ("retired_reason" IS NULL
	         OR ("retired_at" IS NOT NULL AND btrim("retired_reason") <> ''))
);--> statement-breakpoint

CREATE TABLE "costume_vendor_assignments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"script_id" uuid NOT NULL,

	-- `c:CHARACTER:<p|m|a>:<key>`. NOT a scenes row uuid. See the header.
	"change_key" text NOT NULL,
	"vendor_id" uuid NOT NULL,

	-- What this vendor is doing for this costume. Several vendors may work on
	-- one costume — a maker and a supplier are both real — so this is
	-- descriptive rather than exclusive.
	"role" text NOT NULL DEFAULT 'making',
	"note" text,

	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,

	CONSTRAINT "cva_change_key_is_anchored"
	  CHECK ("change_key" ~ '^c:[^:]+:(p|m|a):[0-9a-z]+$'),
	CONSTRAINT "cva_role_valid"
	  CHECK ("role" IN ('making','supplying','altering','embroidery')),
	CONSTRAINT "cva_note_short"
	  CHECK ("note" IS NULL OR (btrim("note") <> '' AND length("note") <= 500))
);--> statement-breakpoint

ALTER TABLE "vendors" ADD CONSTRAINT "vendors_org_id_orgs_id_fk"
  FOREIGN KEY ("org_id") REFERENCES "public"."orgs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
-- RESTRICT, not SET NULL: `created_by` is NOT NULL, and an author who entered
-- directory rows is not erasable without somebody deciding what happens to them.
ALTER TABLE "vendors" ADD CONSTRAINT "vendors_created_by_users_id_fk"
  FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vendors" ADD CONSTRAINT "vendors_standing_set_by_users_id_fk"
  FOREIGN KEY ("standing_set_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint

ALTER TABLE "costume_vendor_assignments" ADD CONSTRAINT "cva_org_id_orgs_id_fk"
  FOREIGN KEY ("org_id") REFERENCES "public"."orgs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "costume_vendor_assignments" ADD CONSTRAINT "cva_script_id_scripts_id_fk"
  FOREIGN KEY ("script_id") REFERENCES "public"."scripts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
-- RESTRICT IS THE POINT. A vendor carrying assignments cannot be deleted out
-- from under them; the API refuses the delete and offers retirement instead.
-- CASCADE here would silently erase who made a costume.
ALTER TABLE "costume_vendor_assignments" ADD CONSTRAINT "cva_vendor_id_vendors_id_fk"
  FOREIGN KEY ("vendor_id") REFERENCES "public"."vendors"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "costume_vendor_assignments" ADD CONSTRAINT "cva_created_by_users_id_fk"
  FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint

CREATE INDEX "vendors_org_idx" ON "vendors" USING btree ("org_id","name");--> statement-breakpoint
CREATE INDEX "cva_script_idx"
  ON "costume_vendor_assignments" USING btree ("script_id","change_key");--> statement-breakpoint
CREATE INDEX "cva_vendor_idx"
  ON "costume_vendor_assignments" USING btree ("vendor_id");--> statement-breakpoint
-- ONE VENDOR PER COSTUME PER ROLE. Two rows saying the same workshop is making
-- the same costume is a double entry, not two facts. A second vendor in a
-- DIFFERENT role, or a different vendor in the same role, are both allowed —
-- a maker and a supplier are both real, and so are two suppliers.
CREATE UNIQUE INDEX "cva_one_row_per_vendor_role"
  ON "costume_vendor_assignments" ("script_id","change_key","vendor_id","role");--> statement-breakpoint

ALTER TABLE "vendors" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "vendors" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS "vendors_org_isolation" ON "vendors";--> statement-breakpoint
CREATE POLICY "vendors_org_isolation" ON "vendors" FOR ALL
  USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint

ALTER TABLE "costume_vendor_assignments" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "costume_vendor_assignments" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS "costume_vendor_assignments_org_isolation" ON "costume_vendor_assignments";--> statement-breakpoint
CREATE POLICY "costume_vendor_assignments_org_isolation" ON "costume_vendor_assignments" FOR ALL
  USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint

COMMENT ON CONSTRAINT "vendors_standing_is_attributed" ON "vendors" IS
  'A standing is an assertion a PERSON made, so a non-default value must name its author and its date. There is no verified value and no rating: this product has no verification mechanism, and a badge on a row somebody typed would be a fabricated claim about a real business.';--> statement-breakpoint
COMMENT ON CONSTRAINT "cva_change_key_is_anchored" ON "costume_vendor_assignments" IS
  'c:CHARACTER:<derived scene key>. Anchored on where the costume change BEGINS, so a re-parse does not orphan who is making it. Width-agnostic: p: is 32 hex and m: is 16, and this refuses a scenes row uuid rather than validating a digest length.';
