-- 0092 · The budget plan: line items per costume, and the plan's own settings.
--
-- The prototype's Budget Calculator plans a wardrobe line by line: raw
-- material, tailoring, sourcing and overhead, quantity × rate. Until now the
-- only estimate here was the rate card's tier figure per costume — right as a
-- first number, coarse as a plan. A designer refines it costume by costume.
--
-- ── A LINE BELONGS TO A COSTUME, NOT TO A SCENE ──
--
-- A costume is made once and worn across scenes; a scene-by-scene budget counts
-- the same coat in every scene it appears in. So a line anchors where the
-- costume change BEGINS, by the derived key wardrobe_spend and
-- costume_vendor_assignments already use (`c:CHARACTER:<scene key>`), which a
-- re-parse does not orphan. A costume_split that moves the anchor CAN leave a
-- line pointing at a change that no longer begins anywhere; the API collects
-- and names those, it never re-keys them silently.
--
-- ── TWO KINDS OF MONEY, STILL ──
--
-- Every amount here is an ESTIMATE, in the plan's currency's minor units. It is
-- never added to `wardrobe_spend` (what was invoiced) and never to
-- `usage_events` (API spend, USD, org-wide). See docs/wardrobe-spend.md §3.
--
-- ── NOTHING HERE IS WRITTEN BY A MODEL ──
--
-- A person types every line. No default fills a rate.
CREATE TABLE "budget_plans" (
	"script_id" uuid PRIMARY KEY NOT NULL,
	"org_id" uuid NOT NULL,
	"currency" text NOT NULL,
	"wastage_bps" integer DEFAULT 0 NOT NULL,
	"contingency_bps" integer DEFAULT 0 NOT NULL,
	"tax_bps" integer DEFAULT 0 NOT NULL,
	"locked_at" timestamp with time zone,
	"locked_by" uuid,
	"updated_by" uuid NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "budget_plans_currency_shape" CHECK ("currency" ~ '^[A-Z]{3}$'),
	CONSTRAINT "budget_plans_buffers_in_range" CHECK (
	  "wastage_bps" BETWEEN 0 AND 5000
	  AND "contingency_bps" BETWEEN 0 AND 5000
	  AND "tax_bps" BETWEEN 0 AND 5000
	),
	CONSTRAINT "budget_plans_lock_is_attributed" CHECK (
	  ("locked_at" IS NULL AND "locked_by" IS NULL)
	  OR ("locked_at" IS NOT NULL AND "locked_by" IS NOT NULL)
	)
);--> statement-breakpoint
CREATE TABLE "budget_lines" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"script_id" uuid NOT NULL,
	"change_key" text NOT NULL,
	"category" text NOT NULL,
	"description" text NOT NULL,
	"supplier" text,
	"quantity" numeric(10, 2) NOT NULL,
	"unit" text NOT NULL,
	"unit_rate_minor" bigint NOT NULL,
	"currency" text NOT NULL,
	"note" text,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "budget_lines_change_key_is_anchored"
	  CHECK ("change_key" ~ '^c:[^:]+:(p|m|a):[0-9a-z]+$'),
	CONSTRAINT "budget_lines_category_valid"
	  CHECK ("category" IN ('material','tailoring','sourcing','overhead')),
	CONSTRAINT "budget_lines_description_usable"
	  CHECK (btrim("description") <> '' AND length("description") <= 200),
	CONSTRAINT "budget_lines_supplier_usable"
	  CHECK ("supplier" IS NULL OR (btrim("supplier") <> '' AND length("supplier") <= 200)),
	CONSTRAINT "budget_lines_quantity_positive"
	  CHECK ("quantity" > 0 AND "quantity" <= 100000),
	CONSTRAINT "budget_lines_unit_valid"
	  CHECK ("unit" IN ('m','pc','set','pair','lot','day','hr')),
	CONSTRAINT "budget_lines_rate_non_negative" CHECK ("unit_rate_minor" >= 0),
	CONSTRAINT "budget_lines_currency_shape" CHECK ("currency" ~ '^[A-Z]{3}$'),
	CONSTRAINT "budget_lines_note_usable"
	  CHECK ("note" IS NULL OR (btrim("note") <> '' AND length("note") <= 500))
);--> statement-breakpoint
ALTER TABLE "budget_plans" ADD CONSTRAINT "budget_plans_script_id_scripts_id_fk"
  FOREIGN KEY ("script_id") REFERENCES "public"."scripts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "budget_plans" ADD CONSTRAINT "budget_plans_org_id_orgs_id_fk"
  FOREIGN KEY ("org_id") REFERENCES "public"."orgs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "budget_plans" ADD CONSTRAINT "budget_plans_locked_by_users_id_fk"
  FOREIGN KEY ("locked_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "budget_plans" ADD CONSTRAINT "budget_plans_updated_by_users_id_fk"
  FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "budget_lines" ADD CONSTRAINT "budget_lines_org_id_orgs_id_fk"
  FOREIGN KEY ("org_id") REFERENCES "public"."orgs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "budget_lines" ADD CONSTRAINT "budget_lines_script_id_scripts_id_fk"
  FOREIGN KEY ("script_id") REFERENCES "public"."scripts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "budget_lines" ADD CONSTRAINT "budget_lines_created_by_users_id_fk"
  FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "budget_lines_script_change_idx"
  ON "budget_lines" USING btree ("script_id","change_key");--> statement-breakpoint
ALTER TABLE "budget_plans" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "budget_plans" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS "budget_plans_org_isolation" ON "budget_plans";--> statement-breakpoint
CREATE POLICY "budget_plans_org_isolation" ON "budget_plans" FOR ALL
  USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint
ALTER TABLE "budget_lines" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "budget_lines" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS "budget_lines_org_isolation" ON "budget_lines";--> statement-breakpoint
CREATE POLICY "budget_lines_org_isolation" ON "budget_lines" FOR ALL
  USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint
COMMENT ON CONSTRAINT "budget_lines_change_key_is_anchored" ON "budget_lines" IS
  'c:CHARACTER:<derived scene key>, where the costume change BEGINS. The same anchor wardrobe_spend uses, so a re-parse does not orphan a line, and a scenes row uuid is refused.';
