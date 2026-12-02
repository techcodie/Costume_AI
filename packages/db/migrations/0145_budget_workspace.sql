-- 0145 — THE BUDGET WORKSPACE (the teacher's Budgeting, "Production Houses,
-- Budget & Size Universe", 2 December 2026).
--
-- For Ritik's review: a packages/ change.
--
-- His Budgeting plans a production end to end: costumes line by line or from a
-- garment rate card, the costume team's salaries, miscellaneous spend month by
-- month, buffers, savings levers, a target allocated across four heads, and a
-- monthly phasing. What the app already held is kept and read, never copied:
--
--   target            rate_cards.total_budget (a new version supersedes)
--   buffers + lock    budget_plans, per script draft
--   lines             budget_lines, anchored on the costume change key
--   paid so far       wardrobe_spend, invoices standing
--
-- What is new:
--
--   budget_settings   per production: his price tier, savings goal, months,
--                     phasing, allocation by head and overrun record. Every one
--                     NULL until a person sets it — none of his sample figures
--                     is a default.
--   budget_garments   his rate card, one per studio: a garment's materials,
--                     tailoring, sourcing and overhead per unit. EMPTY until a
--                     person adds a garment; his twelve are sample prices.
--   budget_costumes   a garment and a quantity for a costume, and the costumes
--                     a person adds by hand (a group's sets, a retake double).
--                     A costume the script derived is named by its change key;
--                     one added by hand is its own row and owns its lines.
--   budget_team       the costume team: monthly or day rates, months worked.
--   budget_misc       transport, couriers, fittings… by month.
--   budget_levers     his savings planner: a saving on one head, on or off.
--
-- Every CHECK on a nullable column decides NULL first (CLAUDE.md), and each
-- array CHECK refuses a NULL element explicitly: `0 <= ALL(arr)` is UNKNOWN,
-- not FALSE, on an array holding a NULL.

CREATE TABLE "budget_settings" (
	"project_id" uuid PRIMARY KEY NOT NULL,
	"org_id" uuid NOT NULL,
	"price_tier" text,
	"savings_goal_bps" integer,
	"start_month" date,
	"months" integer,
	"phase_bps" integer[] DEFAULT '{}'::integer[] NOT NULL,
	"alloc_costumes_bps" integer,
	"alloc_team_bps" integer,
	"alloc_misc_bps" integer,
	"alloc_buffers_bps" integer,
	-- His overrun record, for a projection over the target: who approved how much more, and why.
	"overrun_status" text,
	"overrun_approved_minor" bigint,
	"overrun_approver" text,
	"overrun_reason" text,
	-- The production's currency and target when it has no rate card yet. A rate card, once there, is
	-- the target (rate_cards.total_budget, superseded by a new version); this column is read only
	-- while there is none — one source at a time, and no rate card is ever made just to hold a target
	-- (its zero standing rates would price every costume at nothing).
	"currency" text,
	"target_minor" bigint,
	-- His lock, on the PRODUCTION: a new draft does not unlock it. Mirrored onto the current draft's
	-- budget_plans lock, which the per-draft plan page reads.
	"locked_at" timestamp with time zone,
	"locked_by" uuid,
	"updated_by" uuid NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "budget_settings_price_tier_valid"
	  CHECK ("price_tier" IS NULL OR "price_tier" IN ('economy','standard','premium')),
	CONSTRAINT "budget_settings_savings_goal_in_range"
	  CHECK ("savings_goal_bps" IS NULL OR "savings_goal_bps" BETWEEN 0 AND 10000),
	CONSTRAINT "budget_settings_start_is_a_month"
	  CHECK ("start_month" IS NULL OR extract(day from "start_month") = 1),
	CONSTRAINT "budget_settings_months_in_range"
	  CHECK ("months" IS NULL OR "months" BETWEEN 1 AND 36),
	CONSTRAINT "budget_settings_phase_usable"
	  CHECK (cardinality("phase_bps") <= 36
	    AND array_position("phase_bps", NULL) IS NULL
	    AND 0 <= ALL("phase_bps") AND 10000 >= ALL("phase_bps")),
	CONSTRAINT "budget_settings_alloc_in_range"
	  CHECK (("alloc_costumes_bps" IS NULL OR "alloc_costumes_bps" BETWEEN 0 AND 10000)
	    AND ("alloc_team_bps" IS NULL OR "alloc_team_bps" BETWEEN 0 AND 10000)
	    AND ("alloc_misc_bps" IS NULL OR "alloc_misc_bps" BETWEEN 0 AND 10000)
	    AND ("alloc_buffers_bps" IS NULL OR "alloc_buffers_bps" BETWEEN 0 AND 10000)),
	CONSTRAINT "budget_settings_overrun_status_valid"
	  CHECK ("overrun_status" IS NULL OR "overrun_status" IN ('open','review','approved','revise')),
	CONSTRAINT "budget_settings_overrun_approved_non_negative"
	  CHECK ("overrun_approved_minor" IS NULL OR "overrun_approved_minor" >= 0),
	CONSTRAINT "budget_settings_overrun_text_usable"
	  CHECK (("overrun_approver" IS NULL OR (btrim("overrun_approver") <> '' AND length("overrun_approver") <= 120))
	    AND ("overrun_reason" IS NULL OR (btrim("overrun_reason") <> '' AND length("overrun_reason") <= 2000))),
	CONSTRAINT "budget_settings_currency_shape" CHECK ("currency" IS NULL OR "currency" ~ '^[A-Z]{3}$'),
	CONSTRAINT "budget_settings_target_non_negative" CHECK ("target_minor" IS NULL OR "target_minor" >= 0),
	-- A target is money in a currency: no target without one.
	CONSTRAINT "budget_settings_target_has_currency" CHECK ("target_minor" IS NULL OR "currency" IS NOT NULL),
	CONSTRAINT "budget_settings_lock_is_attributed" CHECK (
	  ("locked_at" IS NULL AND "locked_by" IS NULL) OR ("locked_at" IS NOT NULL AND "locked_by" IS NOT NULL))
);--> statement-breakpoint
CREATE TABLE "budget_garments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"name" text NOT NULL,
	"kind" text NOT NULL,
	"currency" text NOT NULL,
	"material_minor" bigint NOT NULL,
	"tailoring_minor" bigint NOT NULL,
	"sourcing_minor" bigint NOT NULL,
	"overhead_minor" bigint NOT NULL,
	"pieces" integer DEFAULT 1 NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "budget_garments_name_usable" CHECK (btrim("name") <> '' AND length("name") <= 120),
	CONSTRAINT "budget_garments_kind_usable" CHECK (btrim("kind") <> '' AND length("kind") <= 60),
	CONSTRAINT "budget_garments_currency_shape" CHECK ("currency" ~ '^[A-Z]{3}$'),
	CONSTRAINT "budget_garments_rates_non_negative"
	  CHECK ("material_minor" >= 0 AND "tailoring_minor" >= 0 AND "sourcing_minor" >= 0 AND "overhead_minor" >= 0),
	CONSTRAINT "budget_garments_pieces_in_range" CHECK ("pieces" BETWEEN 1 AND 100),
	CONSTRAINT "budget_garments_position_non_negative" CHECK ("position" >= 0)
);--> statement-breakpoint
CREATE TABLE "budget_costumes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"script_id" uuid NOT NULL,
	"change_key" text,
	"character_name" text,
	"label" text,
	"garment_id" uuid,
	"quantity" integer DEFAULT 1 NOT NULL,
	"scene_keys" text[] DEFAULT '{}'::text[] NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	-- A costume the script derived is named by its change key and nothing else
	-- (its character and scenes are the script's); one a person added names its
	-- character or group and its own scenes. Exactly one of the two shapes.
	CONSTRAINT "budget_costumes_one_shape" CHECK (
	  ("change_key" IS NOT NULL AND "character_name" IS NULL AND cardinality("scene_keys") = 0)
	  OR ("change_key" IS NULL AND "character_name" IS NOT NULL)
	),
	CONSTRAINT "budget_costumes_change_key_is_anchored"
	  CHECK ("change_key" IS NULL OR "change_key" ~ '^c:[^:]+:(p|m|a):[0-9a-z]+$'),
	CONSTRAINT "budget_costumes_character_usable"
	  CHECK ("character_name" IS NULL OR (btrim("character_name") <> '' AND length("character_name") <= 120)),
	CONSTRAINT "budget_costumes_label_usable"
	  CHECK ("label" IS NULL OR (btrim("label") <> '' AND length("label") <= 200)),
	CONSTRAINT "budget_costumes_quantity_in_range" CHECK ("quantity" BETWEEN 1 AND 10000),
	-- Scenes by their derived keys, which survive a re-parse (CLAUDE.md): never a row id. 0032's form:
	-- every entry carries its kind, and a NULL element (skipped by array_to_string) is refused apart.
	CONSTRAINT "budget_costumes_scene_keys_derived"
	  CHECK (cardinality("scene_keys") <= 2000
	    AND (cardinality("scene_keys") = 0 OR array_to_string("scene_keys", chr(10)) !~ '(?n)^(?![pmau]:)')
	    AND array_position("scene_keys", NULL) IS NULL)
);--> statement-breakpoint
CREATE TABLE "budget_team" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"role" text NOT NULL,
	"head_count" integer DEFAULT 1 NOT NULL,
	"pay" text NOT NULL,
	"rate_minor" bigint NOT NULL,
	"days" numeric(6, 1),
	"allocation_bps" integer DEFAULT 10000 NOT NULL,
	"from_month" integer NOT NULL,
	"to_month" integer NOT NULL,
	"currency" text NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "budget_team_role_usable" CHECK (btrim("role") <> '' AND length("role") <= 120),
	CONSTRAINT "budget_team_head_count_in_range" CHECK ("head_count" BETWEEN 1 AND 1000),
	-- Paid by the month, or by the day for a number of days: a day rate with no days is no cost at all.
	CONSTRAINT "budget_team_pay_shape" CHECK (
	  ("pay" = 'month' AND "days" IS NULL)
	  OR ("pay" = 'day' AND "days" IS NOT NULL AND "days" >= 0 AND "days" <= 3650)
	),
	CONSTRAINT "budget_team_rate_non_negative" CHECK ("rate_minor" >= 0),
	CONSTRAINT "budget_team_allocation_in_range" CHECK ("allocation_bps" BETWEEN 0 AND 10000),
	CONSTRAINT "budget_team_months_ordered" CHECK ("from_month" BETWEEN 1 AND 36 AND "to_month" BETWEEN "from_month" AND 36),
	CONSTRAINT "budget_team_currency_shape" CHECK ("currency" ~ '^[A-Z]{3}$'),
	CONSTRAINT "budget_team_position_non_negative" CHECK ("position" >= 0)
);--> statement-breakpoint
CREATE TABLE "budget_misc" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"month" integer NOT NULL,
	"category" text NOT NULL,
	"description" text NOT NULL,
	"vendor" text,
	"amount_minor" bigint NOT NULL,
	"currency" text NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "budget_misc_month_in_range" CHECK ("month" BETWEEN 1 AND 36),
	CONSTRAINT "budget_misc_category_valid" CHECK ("category" IN (
	  'transport','courier','fittings','laundry','packaging','permits','crew','other')),
	CONSTRAINT "budget_misc_description_usable" CHECK (btrim("description") <> '' AND length("description") <= 200),
	CONSTRAINT "budget_misc_vendor_usable"
	  CHECK ("vendor" IS NULL OR (btrim("vendor") <> '' AND length("vendor") <= 200)),
	CONSTRAINT "budget_misc_amount_non_negative" CHECK ("amount_minor" >= 0),
	CONSTRAINT "budget_misc_currency_shape" CHECK ("currency" ~ '^[A-Z]{3}$')
);--> statement-breakpoint
CREATE TABLE "budget_levers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"name" text NOT NULL,
	"applies_to" text NOT NULL,
	"saving_bps" integer NOT NULL,
	"enabled" boolean DEFAULT false NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "budget_levers_name_usable" CHECK (btrim("name") <> '' AND length("name") <= 120),
	CONSTRAINT "budget_levers_applies_to_valid"
	  CHECK ("applies_to" IN ('material','tailoring','sourcing','overhead','team','misc')),
	CONSTRAINT "budget_levers_saving_in_range" CHECK ("saving_bps" BETWEEN 0 AND 10000),
	CONSTRAINT "budget_levers_position_non_negative" CHECK ("position" >= 0)
);--> statement-breakpoint
-- A line belongs to a costume the script derived (its change key) or to one a
-- person added (its row) — exactly one. The old CHECK required the change key
-- on every line; it is replaced under the same name, NULL-first.
ALTER TABLE "budget_lines" ADD COLUMN "budget_costume_id" uuid;--> statement-breakpoint
ALTER TABLE "budget_lines" ALTER COLUMN "change_key" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "budget_lines" DROP CONSTRAINT "budget_lines_change_key_is_anchored";--> statement-breakpoint
ALTER TABLE "budget_lines" ADD CONSTRAINT "budget_lines_change_key_is_anchored" CHECK (
  ("change_key" IS NOT NULL AND "budget_costume_id" IS NULL AND "change_key" ~ '^c:[^:]+:(p|m|a):[0-9a-z]+$')
  OR ("change_key" IS NULL AND "budget_costume_id" IS NOT NULL)
);--> statement-breakpoint
ALTER TABLE "budget_lines" ADD CONSTRAINT "budget_lines_budget_costume_id_fk"
  FOREIGN KEY ("budget_costume_id") REFERENCES "public"."budget_costumes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "budget_lines_budget_costume_idx" ON "budget_lines" USING btree ("budget_costume_id");--> statement-breakpoint
ALTER TABLE "budget_settings" ADD CONSTRAINT "budget_settings_project_id_fk"
  FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "budget_settings" ADD CONSTRAINT "budget_settings_org_id_fk"
  FOREIGN KEY ("org_id") REFERENCES "public"."orgs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "budget_settings" ADD CONSTRAINT "budget_settings_updated_by_fk"
  FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "budget_settings" ADD CONSTRAINT "budget_settings_locked_by_fk"
  FOREIGN KEY ("locked_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "budget_garments" ADD CONSTRAINT "budget_garments_org_id_fk"
  FOREIGN KEY ("org_id") REFERENCES "public"."orgs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "budget_garments" ADD CONSTRAINT "budget_garments_created_by_fk"
  FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "budget_garments_name_once" ON "budget_garments" USING btree ("org_id", lower(btrim("name")));--> statement-breakpoint
ALTER TABLE "budget_costumes" ADD CONSTRAINT "budget_costumes_org_id_fk"
  FOREIGN KEY ("org_id") REFERENCES "public"."orgs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "budget_costumes" ADD CONSTRAINT "budget_costumes_project_id_fk"
  FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "budget_costumes" ADD CONSTRAINT "budget_costumes_script_id_fk"
  FOREIGN KEY ("script_id") REFERENCES "public"."scripts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
-- A garment in use is not deleted from under its costumes: the API refuses it and says how many use it.
ALTER TABLE "budget_costumes" ADD CONSTRAINT "budget_costumes_garment_id_fk"
  FOREIGN KEY ("garment_id") REFERENCES "public"."budget_garments"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "budget_costumes" ADD CONSTRAINT "budget_costumes_created_by_fk"
  FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "budget_costumes_change_once" ON "budget_costumes" USING btree ("script_id", "change_key") WHERE "change_key" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "budget_costumes_project_idx" ON "budget_costumes" USING btree ("project_id");--> statement-breakpoint
ALTER TABLE "budget_team" ADD CONSTRAINT "budget_team_org_id_fk"
  FOREIGN KEY ("org_id") REFERENCES "public"."orgs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "budget_team" ADD CONSTRAINT "budget_team_project_id_fk"
  FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "budget_team" ADD CONSTRAINT "budget_team_created_by_fk"
  FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "budget_team_project_idx" ON "budget_team" USING btree ("project_id");--> statement-breakpoint
ALTER TABLE "budget_misc" ADD CONSTRAINT "budget_misc_org_id_fk"
  FOREIGN KEY ("org_id") REFERENCES "public"."orgs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "budget_misc" ADD CONSTRAINT "budget_misc_project_id_fk"
  FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "budget_misc" ADD CONSTRAINT "budget_misc_created_by_fk"
  FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "budget_misc_project_idx" ON "budget_misc" USING btree ("project_id");--> statement-breakpoint
ALTER TABLE "budget_levers" ADD CONSTRAINT "budget_levers_org_id_fk"
  FOREIGN KEY ("org_id") REFERENCES "public"."orgs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "budget_levers" ADD CONSTRAINT "budget_levers_project_id_fk"
  FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "budget_levers" ADD CONSTRAINT "budget_levers_created_by_fk"
  FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "budget_levers_project_idx" ON "budget_levers" USING btree ("project_id");--> statement-breakpoint
ALTER TABLE "budget_settings" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "budget_settings" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "budget_settings_org_isolation" ON "budget_settings" FOR ALL
  USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint
ALTER TABLE "budget_garments" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "budget_garments" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "budget_garments_org_isolation" ON "budget_garments" FOR ALL
  USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint
ALTER TABLE "budget_costumes" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "budget_costumes" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "budget_costumes_org_isolation" ON "budget_costumes" FOR ALL
  USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint
ALTER TABLE "budget_team" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "budget_team" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "budget_team_org_isolation" ON "budget_team" FOR ALL
  USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint
ALTER TABLE "budget_misc" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "budget_misc" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "budget_misc_org_isolation" ON "budget_misc" FOR ALL
  USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint
ALTER TABLE "budget_levers" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "budget_levers" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "budget_levers_org_isolation" ON "budget_levers" FOR ALL
  USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());
--> statement-breakpoint
-- 0133: an archived production is read-only in every table that names one.
CREATE TRIGGER "budget_settings_archived_refuses" BEFORE INSERT OR UPDATE OR DELETE ON "budget_settings"
  FOR EACH ROW EXECUTE FUNCTION app.archived_production_refuses();--> statement-breakpoint
CREATE TRIGGER "budget_costumes_archived_refuses" BEFORE INSERT OR UPDATE OR DELETE ON "budget_costumes"
  FOR EACH ROW EXECUTE FUNCTION app.archived_production_refuses();--> statement-breakpoint
CREATE TRIGGER "budget_team_archived_refuses" BEFORE INSERT OR UPDATE OR DELETE ON "budget_team"
  FOR EACH ROW EXECUTE FUNCTION app.archived_production_refuses();--> statement-breakpoint
CREATE TRIGGER "budget_misc_archived_refuses" BEFORE INSERT OR UPDATE OR DELETE ON "budget_misc"
  FOR EACH ROW EXECUTE FUNCTION app.archived_production_refuses();--> statement-breakpoint
CREATE TRIGGER "budget_levers_archived_refuses" BEFORE INSERT OR UPDATE OR DELETE ON "budget_levers"
  FOR EACH ROW EXECUTE FUNCTION app.archived_production_refuses();
