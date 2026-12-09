-- 0185 · sir's 7 December Leads: "every enquiry and opportunity on one board,
-- from first contact to a signed job".
--
-- His Leads is a studio's own sales pipeline: a production house asks for a
-- quote, the lead is contacted, quoted and won (or lost). It is NOT the shared
-- Leads board of Freelance gigs (`leads`, 0126: a requirement every studio
-- reads and applies to), and it is not the platform's CMS pipeline
-- (`cms_leads`, 0168: the company's own enquiries). One row per lead, kept by
-- one studio, read by nobody else.
--
--   title             what the work is ("Feature film · period costumes")
--   client            who it is for ("Northlight Films"), as the studio wrote it
--   value_minor       what it is worth, in the currency's minor units (paise);
--   currency          NULL together when nobody has put a figure on it yet — a
--                     new enquiry often has none. The board counts such a lead
--                     and says "no value yet"; it never adds it as zero
--   stage             new | contacted | quoted | won | lost. His four columns,
--                     and lost, so a lead that goes nowhere leaves the board
--                     without being deleted
--   stage_changed_at  when it last moved. "Won this month" is the won leads
--                     whose move to won falls in this month, computed by the
--                     API from these rows on every read
--   note, contact_*   optional, as a person wrote them
--
-- No column has a DEFAULT a write path relies on: the API writes the stage and
-- its time on every insert and every move (CLAUDE.md: a default is a value
-- written by code nobody edited). Every CHECK decides its NULL first.

CREATE TABLE "pipeline_leads" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"title" text NOT NULL,
	"client" text NOT NULL,
	"value_minor" bigint,
	"currency" text,
	"stage" text NOT NULL,
	"stage_changed_at" timestamp with time zone NOT NULL,
	"note" text,
	"contact_name" text,
	"contact_phone" text,
	"contact_email" text,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "pipeline_leads_title_usable" CHECK ("title" IS NOT NULL AND btrim("title") <> '' AND length("title") <= 120),
	CONSTRAINT "pipeline_leads_client_usable" CHECK ("client" IS NOT NULL AND btrim("client") <> '' AND length("client") <= 120),
	CONSTRAINT "pipeline_leads_stage_valid" CHECK ("stage" IS NOT NULL AND "stage" IN ('new', 'contacted', 'quoted', 'won', 'lost')),
	-- A value is money in a currency: both said, or neither. Total on both arms.
	CONSTRAINT "pipeline_leads_value_whole" CHECK (
	  ("value_minor" IS NULL AND "currency" IS NULL)
	  OR ("value_minor" IS NOT NULL AND "currency" IS NOT NULL
	      AND "value_minor" >= 0 AND "value_minor" <= 100000000000000 AND "currency" ~ '^[A-Z]{3}$')),
	CONSTRAINT "pipeline_leads_note_usable" CHECK ("note" IS NULL OR (btrim("note") <> '' AND length("note") <= 2000)),
	CONSTRAINT "pipeline_leads_contact_usable" CHECK (
	  ("contact_name" IS NULL OR (btrim("contact_name") <> '' AND length("contact_name") <= 120))
	  AND ("contact_phone" IS NULL OR "contact_phone" ~ '^\+?[0-9][0-9 ()-]{5,29}$')
	  AND ("contact_email" IS NULL OR ("contact_email" ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' AND length("contact_email") <= 254)))
);--> statement-breakpoint
ALTER TABLE "pipeline_leads" ADD CONSTRAINT "pipeline_leads_org_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "pipeline_leads" ADD CONSTRAINT "pipeline_leads_created_by_fk" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
CREATE INDEX "pipeline_leads_board_idx" ON "pipeline_leads" ("org_id", "stage", "stage_changed_at" DESC);--> statement-breakpoint
ALTER TABLE "pipeline_leads" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "pipeline_leads" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "pipeline_leads_org_isolation" ON "pipeline_leads" FOR ALL
  USING ("org_id" = app.current_org()) WITH CHECK ("org_id" = app.current_org());
