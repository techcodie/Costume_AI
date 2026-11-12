-- 0102 · Style quotes: a workshop's figure for making one style.
--
-- The tailor profile's Budgeting tab is "Quote from <tailor>": labour, then
-- embroidery and pattern, then misc and shipping, each line an amount, some with
-- hours × rate. A QUOTE IS THE TAILOR'S FIGURE. It is never added to the
-- production's budget plan (0092) or to recorded spend (0071) — three kinds of
-- money, kept apart, as docs/wardrobe-spend.md §3 already insists.
--
-- ── AN AMOUNT THAT CAN BE COMPUTED IS NOT TYPED TWICE ──
--
-- Where hours and a rate are both given, the API computes the amount and
-- refuses a different one. The table cannot see "both given" without a
-- multiplication rule it should not own, so it holds the simpler fact: an
-- amount is never negative.
CREATE TABLE "style_quotes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"vendor_id" uuid NOT NULL,
	"change_key" text,
	"title" text NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"currency" text NOT NULL,
	"approved_budget_minor" bigint,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "style_quotes_title_usable" CHECK (btrim("title") <> '' AND length("title") <= 200),
	CONSTRAINT "style_quotes_change_key_is_anchored"
	  CHECK ("change_key" IS NULL OR "change_key" ~ '^c:[^:]+:(p|m|a):[0-9a-z]+$'),
	CONSTRAINT "style_quotes_status_valid" CHECK ("status" IN ('draft','under_review','approved')),
	CONSTRAINT "style_quotes_currency_shape" CHECK ("currency" ~ '^[A-Z]{3}$'),
	CONSTRAINT "style_quotes_budget_non_negative"
	  CHECK ("approved_budget_minor" IS NULL OR "approved_budget_minor" >= 0)
);--> statement-breakpoint
ALTER TABLE "style_quotes" ADD CONSTRAINT "style_quotes_org_id_orgs_id_fk"
  FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "style_quotes" ADD CONSTRAINT "style_quotes_created_by_users_id_fk"
  FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
ALTER TABLE "style_quotes" ADD CONSTRAINT "style_quotes_project_id_projects_id_fk"
  FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "style_quotes" ADD CONSTRAINT "style_quotes_vendor_id_vendors_id_fk"
  FOREIGN KEY ("vendor_id") REFERENCES "vendors"("id") ON DELETE restrict;--> statement-breakpoint
CREATE INDEX "style_quotes_vendor_idx" ON "style_quotes" ("vendor_id");--> statement-breakpoint
CREATE TABLE "style_quote_lines" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"quote_id" uuid NOT NULL,
	"section" text NOT NULL,
	"label" text NOT NULL,
	"hours" numeric(10, 2),
	"quantity_note" text,
	"rate_minor" bigint,
	"amount_minor" bigint NOT NULL,
	"sort" integer DEFAULT 0 NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "style_quote_lines_section_valid"
	  CHECK ("section" IN ('labor','embroidery_pattern','misc_shipping')),
	CONSTRAINT "style_quote_lines_label_usable" CHECK (btrim("label") <> '' AND length("label") <= 120),
	CONSTRAINT "style_quote_lines_hours_positive" CHECK ("hours" IS NULL OR "hours" > 0),
	CONSTRAINT "style_quote_lines_quantity_usable"
	  CHECK ("quantity_note" IS NULL OR (btrim("quantity_note") <> '' AND length("quantity_note") <= 60)),
	CONSTRAINT "style_quote_lines_rate_non_negative" CHECK ("rate_minor" IS NULL OR "rate_minor" >= 0),
	CONSTRAINT "style_quote_lines_amount_non_negative" CHECK ("amount_minor" >= 0)
);--> statement-breakpoint
ALTER TABLE "style_quote_lines" ADD CONSTRAINT "style_quote_lines_org_id_orgs_id_fk"
  FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "style_quote_lines" ADD CONSTRAINT "style_quote_lines_created_by_users_id_fk"
  FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
ALTER TABLE "style_quote_lines" ADD CONSTRAINT "style_quote_lines_quote_id_style_quotes_id_fk"
  FOREIGN KEY ("quote_id") REFERENCES "style_quotes"("id") ON DELETE cascade;--> statement-breakpoint
CREATE INDEX "style_quote_lines_quote_idx" ON "style_quote_lines" ("quote_id");--> statement-breakpoint
ALTER TABLE "style_quotes" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "style_quotes" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "style_quotes_org_isolation" ON "style_quotes" FOR ALL
  USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint
ALTER TABLE "style_quote_lines" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "style_quote_lines" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "style_quote_lines_org_isolation" ON "style_quote_lines" FOR ALL
  USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());
