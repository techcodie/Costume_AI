-- PROPOSAL — Update 3, Prompt 4b (D8 = A): the workshop's own desk. Its team,
-- its contacts, its private clients, the characters it linked by hand, its
-- notes, its proposals and its cost sheets.
--
-- ── NOBODY BUT THE WORKSHOP READS THESE ──
--
-- Every table carries ONE policy that requires the organisation AND the
-- workshop: app.current_vendor() (0115) raises when unset, and a member's
-- transaction never sets it, so a member cannot read a workshop's private
-- clients or its cost breakup through any route — the cost sheet in particular
-- is the workshop's own arithmetic, and what a designer is told is the summary
-- it chooses to share.
--
-- One policy, not the org's plus a second: Postgres ORs permissive policies, so
-- a second permissive one would be satisfied by the org's alone, and the rls
-- suite holds every table to exactly one policy anybody can read at a glance.
--
-- ── A CHILD ROW NAMES ITS WORKSHOP TOO ──
--
-- Lines, references and assignments carry `vendor_id` and reference their
-- parent by (id, vendor_id), so a row can never hang under another workshop's
-- proposal, sheet or team member, and the policy applies to it directly rather
-- than through a join somebody might forget.
--
-- ── WHAT A MEMBER'S DELETE DOES HERE ──
--
-- Deleting a production or a character a note mentions clears the mention
-- (SET NULL) rather than deleting the workshop's note: the note is the
-- workshop's, and a member's tidy-up must not take it. A linked character goes
-- with its character, because the link IS the character.

CREATE TABLE "vendor_team_members" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"vendor_id" uuid NOT NULL,
	"name" text NOT NULL,
	"skill" text,
	"phone" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "vendor_team_members_name_usable" CHECK (btrim("name") <> '' AND length("name") <= 120),
	CONSTRAINT "vendor_team_members_skill_usable" CHECK ("skill" IS NULL OR (btrim("skill") <> '' AND length("skill") <= 120)),
	CONSTRAINT "vendor_team_members_phone_usable" CHECK ("phone" IS NULL OR (btrim("phone") <> '' AND length("phone") <= 40)),
	CONSTRAINT "vendor_team_members_id_vendor_unique" UNIQUE ("id", "vendor_id")
);--> statement-breakpoint

CREATE TABLE "vendor_contacts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"vendor_id" uuid NOT NULL,
	"name" text NOT NULL,
	"relation" text NOT NULL,
	"items" text,
	"phone" text,
	"city" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "vendor_contacts_name_usable" CHECK (btrim("name") <> '' AND length("name") <= 120),
	CONSTRAINT "vendor_contacts_relation_valid" CHECK ("relation" IN ('buy_from','sell_to')),
	CONSTRAINT "vendor_contacts_items_usable" CHECK ("items" IS NULL OR (btrim("items") <> '' AND length("items") <= 200)),
	CONSTRAINT "vendor_contacts_phone_usable" CHECK ("phone" IS NULL OR (btrim("phone") <> '' AND length("phone") <= 40)),
	CONSTRAINT "vendor_contacts_city_usable" CHECK ("city" IS NULL OR (btrim("city") <> '' AND length("city") <= 80))
);--> statement-breakpoint

CREATE TABLE "vendor_private_clients" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"vendor_id" uuid NOT NULL,
	"name" text NOT NULL,
	"kind" text,
	"phone" text,
	"city" text,
	-- No default: the writer says how many orders (CLAUDE.md, the fresh-org rule).
	"orders" integer NOT NULL,
	"value_minor" bigint,
	"currency" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "vendor_private_clients_name_usable" CHECK (btrim("name") <> '' AND length("name") <= 120),
	CONSTRAINT "vendor_private_clients_kind_usable" CHECK ("kind" IS NULL OR (btrim("kind") <> '' AND length("kind") <= 80)),
	CONSTRAINT "vendor_private_clients_phone_usable" CHECK ("phone" IS NULL OR (btrim("phone") <> '' AND length("phone") <= 40)),
	CONSTRAINT "vendor_private_clients_city_usable" CHECK ("city" IS NULL OR (btrim("city") <> '' AND length("city") <= 80)),
	CONSTRAINT "vendor_private_clients_orders_non_negative" CHECK ("orders" >= 0),
	-- Money is an amount and its currency, both or neither; IS [NOT] NULL first.
	CONSTRAINT "vendor_private_clients_value_is_money" CHECK (
	  ("value_minor" IS NULL AND "currency" IS NULL)
	  OR ("value_minor" IS NOT NULL AND "currency" IS NOT NULL
	      AND "value_minor" >= 0 AND "currency" ~ '^[A-Z]{3}$')
	)
);--> statement-breakpoint

CREATE TABLE "vendor_linked_characters" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"vendor_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"character_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "vendor_linked_characters_once" UNIQUE ("vendor_id", "character_id")
);--> statement-breakpoint

CREATE TABLE "vendor_notes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"vendor_id" uuid NOT NULL,
	"title" text,
	"body" text,
	"project_id" uuid,
	"scene_key" text,
	"character_id" uuid,
	"assignee_id" uuid,
	"locked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "vendor_notes_title_usable" CHECK ("title" IS NULL OR (btrim("title") <> '' AND length("title") <= 200)),
	CONSTRAINT "vendor_notes_body_usable" CHECK ("body" IS NULL OR (btrim("body") <> '' AND length("body") <= 20000)),
	CONSTRAINT "vendor_notes_scene_key_is_derived" CHECK ("scene_key" IS NULL OR "scene_key" ~ '^(p|m|a):[0-9a-z]+$'),
	-- A locked note is a document: it has a title or a body. Every arm is
	-- IS [NOT] NULL, so this is never UNKNOWN.
	CONSTRAINT "vendor_notes_locked_has_content" CHECK (
	  "locked_at" IS NULL OR "title" IS NOT NULL OR "body" IS NOT NULL
	)
);--> statement-breakpoint

CREATE TABLE "vendor_proposals" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"vendor_id" uuid NOT NULL,
	"title" text NOT NULL,
	"client_name" text NOT NULL,
	"project_id" uuid,
	"delivery_days" integer NOT NULL,
	"terms" text,
	-- No default: a proposal is written as a draft by the one route that writes it.
	"status" text NOT NULL,
	"sent_at" timestamp with time zone,
	"request_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "vendor_proposals_title_usable" CHECK (btrim("title") <> '' AND length("title") <= 200),
	CONSTRAINT "vendor_proposals_client_usable" CHECK (btrim("client_name") <> '' AND length("client_name") <= 120),
	CONSTRAINT "vendor_proposals_days_positive" CHECK ("delivery_days" > 0),
	CONSTRAINT "vendor_proposals_terms_usable" CHECK ("terms" IS NULL OR (btrim("terms") <> '' AND length("terms") <= 2000)),
	CONSTRAINT "vendor_proposals_status_valid" CHECK ("status" IN ('draft','sent')),
	-- A sent proposal has the time it was sent, and no other has one. Only
	-- sent_at is this CHECK's business: a status outside the list is
	-- _status_valid's. `status` is NOT NULL and sent_at's test is IS [NOT] NULL,
	-- so every arm is TRUE or FALSE.
	CONSTRAINT "vendor_proposals_sent_whole" CHECK (
	  ("status" = 'sent' AND "sent_at" IS NOT NULL)
	  OR ("status" <> 'sent' AND "sent_at" IS NULL)
	),
	CONSTRAINT "vendor_proposals_id_vendor_unique" UNIQUE ("id", "vendor_id")
);--> statement-breakpoint

CREATE TABLE "vendor_proposal_lines" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"vendor_id" uuid NOT NULL,
	"proposal_id" uuid NOT NULL,
	"style" text NOT NULL,
	"quantity" integer NOT NULL,
	"rate_minor" bigint NOT NULL,
	"currency" text NOT NULL,
	"sort_order" integer NOT NULL,
	CONSTRAINT "vendor_proposal_lines_style_usable" CHECK (btrim("style") <> '' AND length("style") <= 200),
	CONSTRAINT "vendor_proposal_lines_quantity_positive" CHECK ("quantity" > 0),
	CONSTRAINT "vendor_proposal_lines_rate_non_negative" CHECK ("rate_minor" >= 0),
	CONSTRAINT "vendor_proposal_lines_currency_valid" CHECK ("currency" ~ '^[A-Z]{3}$'),
	CONSTRAINT "vendor_proposal_lines_sort_non_negative" CHECK ("sort_order" >= 0)
);--> statement-breakpoint

CREATE TABLE "vendor_proposal_refs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"vendor_id" uuid NOT NULL,
	"proposal_id" uuid NOT NULL,
	-- One of THIS workshop's gallery pieces; the API checks the library and the
	-- workshop, because a CHECK cannot read another row.
	"library_item_id" uuid NOT NULL,
	CONSTRAINT "vendor_proposal_refs_once" UNIQUE ("proposal_id", "library_item_id")
);--> statement-breakpoint

CREATE TABLE "vendor_cost_sheets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"vendor_id" uuid NOT NULL,
	"request_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "vendor_cost_sheets_one_per_request" UNIQUE ("request_id"),
	CONSTRAINT "vendor_cost_sheets_id_vendor_unique" UNIQUE ("id", "vendor_id")
);--> statement-breakpoint

-- The ten heads are preview25's `COST_HEADS` (design line 16287). Each is the
-- workshop's own figure, in minor units, or nothing; the total is computed on
-- read and never stored.
CREATE TABLE "vendor_cost_lines" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"vendor_id" uuid NOT NULL,
	"sheet_id" uuid NOT NULL,
	"label" text NOT NULL,
	"sub" text,
	"change_key" text,
	"budget_minor" bigint,
	"master_minor" bigint,
	"stitching_minor" bigint,
	"finishing_minor" bigint,
	"embroidery_minor" bigint,
	"raw_material_minor" bigint,
	"pattern_minor" bigint,
	"packaging_minor" bigint,
	"wastage_minor" bigint,
	"transport_minor" bigint,
	"other_minor" bigint,
	"days" integer,
	"currency" text NOT NULL,
	"sort_order" integer NOT NULL,
	CONSTRAINT "vendor_cost_lines_label_usable" CHECK (btrim("label") <> '' AND length("label") <= 200),
	CONSTRAINT "vendor_cost_lines_sub_usable" CHECK ("sub" IS NULL OR (btrim("sub") <> '' AND length("sub") <= 200)),
	CONSTRAINT "vendor_cost_lines_change_key_is_derived" CHECK ("change_key" IS NULL OR "change_key" ~ '^c:[^:]+:(p|m|a):[0-9a-z]+$'),
	-- Each figure is NULL (not entered) or 0 or more. A comparison against a
	-- nullable column is UNKNOWN on NULL, so each arm says IS NULL first.
	CONSTRAINT "vendor_cost_lines_figures_non_negative" CHECK (
	  ("budget_minor" IS NULL OR "budget_minor" >= 0)
	  AND ("master_minor" IS NULL OR "master_minor" >= 0)
	  AND ("stitching_minor" IS NULL OR "stitching_minor" >= 0)
	  AND ("finishing_minor" IS NULL OR "finishing_minor" >= 0)
	  AND ("embroidery_minor" IS NULL OR "embroidery_minor" >= 0)
	  AND ("raw_material_minor" IS NULL OR "raw_material_minor" >= 0)
	  AND ("pattern_minor" IS NULL OR "pattern_minor" >= 0)
	  AND ("packaging_minor" IS NULL OR "packaging_minor" >= 0)
	  AND ("wastage_minor" IS NULL OR "wastage_minor" >= 0)
	  AND ("transport_minor" IS NULL OR "transport_minor" >= 0)
	  AND ("other_minor" IS NULL OR "other_minor" >= 0)
	),
	CONSTRAINT "vendor_cost_lines_days_non_negative" CHECK ("days" IS NULL OR "days" >= 0),
	CONSTRAINT "vendor_cost_lines_currency_valid" CHECK ("currency" ~ '^[A-Z]{3}$'),
	CONSTRAINT "vendor_cost_lines_sort_non_negative" CHECK ("sort_order" >= 0)
);--> statement-breakpoint

-- ── Keys ──
ALTER TABLE "vendor_team_members" ADD CONSTRAINT "vendor_team_members_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "vendor_team_members" ADD CONSTRAINT "vendor_team_members_vendor_id_vendors_id_fk" FOREIGN KEY ("vendor_id") REFERENCES "vendors"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "vendor_contacts" ADD CONSTRAINT "vendor_contacts_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "vendor_contacts" ADD CONSTRAINT "vendor_contacts_vendor_id_vendors_id_fk" FOREIGN KEY ("vendor_id") REFERENCES "vendors"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "vendor_private_clients" ADD CONSTRAINT "vendor_private_clients_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "vendor_private_clients" ADD CONSTRAINT "vendor_private_clients_vendor_id_vendors_id_fk" FOREIGN KEY ("vendor_id") REFERENCES "vendors"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "vendor_linked_characters" ADD CONSTRAINT "vendor_linked_characters_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "vendor_linked_characters" ADD CONSTRAINT "vendor_linked_characters_vendor_id_vendors_id_fk" FOREIGN KEY ("vendor_id") REFERENCES "vendors"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "vendor_linked_characters" ADD CONSTRAINT "vendor_linked_characters_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "vendor_linked_characters" ADD CONSTRAINT "vendor_linked_characters_character_id_characters_id_fk" FOREIGN KEY ("character_id") REFERENCES "characters"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "vendor_notes" ADD CONSTRAINT "vendor_notes_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "vendor_notes" ADD CONSTRAINT "vendor_notes_vendor_id_vendors_id_fk" FOREIGN KEY ("vendor_id") REFERENCES "vendors"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "vendor_notes" ADD CONSTRAINT "vendor_notes_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE set null;--> statement-breakpoint
ALTER TABLE "vendor_notes" ADD CONSTRAINT "vendor_notes_character_id_characters_id_fk" FOREIGN KEY ("character_id") REFERENCES "characters"("id") ON DELETE set null;--> statement-breakpoint
-- MATCH SIMPLE: an unassigned note (assignee_id NULL) is not checked; an
-- assigned one must name a member of the SAME workshop's team.
ALTER TABLE "vendor_notes" ADD CONSTRAINT "vendor_notes_assignee_same_workshop_fk" FOREIGN KEY ("assignee_id", "vendor_id") REFERENCES "vendor_team_members"("id", "vendor_id") ON DELETE set null ("assignee_id");--> statement-breakpoint
ALTER TABLE "vendor_proposals" ADD CONSTRAINT "vendor_proposals_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "vendor_proposals" ADD CONSTRAINT "vendor_proposals_vendor_id_vendors_id_fk" FOREIGN KEY ("vendor_id") REFERENCES "vendors"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "vendor_proposals" ADD CONSTRAINT "vendor_proposals_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE set null;--> statement-breakpoint
ALTER TABLE "vendor_proposals" ADD CONSTRAINT "vendor_proposals_request_id_tailor_requests_id_fk" FOREIGN KEY ("request_id") REFERENCES "tailor_requests"("id") ON DELETE set null;--> statement-breakpoint
ALTER TABLE "vendor_proposal_lines" ADD CONSTRAINT "vendor_proposal_lines_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "vendor_proposal_lines" ADD CONSTRAINT "vendor_proposal_lines_proposal_same_workshop_fk" FOREIGN KEY ("proposal_id", "vendor_id") REFERENCES "vendor_proposals"("id", "vendor_id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "vendor_proposal_refs" ADD CONSTRAINT "vendor_proposal_refs_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "vendor_proposal_refs" ADD CONSTRAINT "vendor_proposal_refs_proposal_same_workshop_fk" FOREIGN KEY ("proposal_id", "vendor_id") REFERENCES "vendor_proposals"("id", "vendor_id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "vendor_proposal_refs" ADD CONSTRAINT "vendor_proposal_refs_library_item_id_library_items_id_fk" FOREIGN KEY ("library_item_id") REFERENCES "library_items"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "vendor_cost_sheets" ADD CONSTRAINT "vendor_cost_sheets_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "vendor_cost_sheets" ADD CONSTRAINT "vendor_cost_sheets_vendor_id_vendors_id_fk" FOREIGN KEY ("vendor_id") REFERENCES "vendors"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "vendor_cost_sheets" ADD CONSTRAINT "vendor_cost_sheets_request_id_tailor_requests_id_fk" FOREIGN KEY ("request_id") REFERENCES "tailor_requests"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "vendor_cost_lines" ADD CONSTRAINT "vendor_cost_lines_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "vendor_cost_lines" ADD CONSTRAINT "vendor_cost_lines_sheet_same_workshop_fk" FOREIGN KEY ("sheet_id", "vendor_id") REFERENCES "vendor_cost_sheets"("id", "vendor_id") ON DELETE cascade;--> statement-breakpoint
CREATE INDEX "vendor_team_members_vendor_idx" ON "vendor_team_members" ("vendor_id");--> statement-breakpoint
CREATE INDEX "vendor_contacts_vendor_idx" ON "vendor_contacts" ("vendor_id");--> statement-breakpoint
CREATE INDEX "vendor_private_clients_vendor_idx" ON "vendor_private_clients" ("vendor_id");--> statement-breakpoint
CREATE INDEX "vendor_notes_vendor_idx" ON "vendor_notes" ("vendor_id");--> statement-breakpoint
CREATE INDEX "vendor_proposals_vendor_idx" ON "vendor_proposals" ("vendor_id");--> statement-breakpoint
CREATE INDEX "vendor_proposal_lines_proposal_idx" ON "vendor_proposal_lines" ("proposal_id");--> statement-breakpoint
CREATE INDEX "vendor_cost_lines_sheet_idx" ON "vendor_cost_lines" ("sheet_id");--> statement-breakpoint

-- ── One policy per table: the organisation's AND the workshop's ──
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'vendor_team_members','vendor_contacts','vendor_private_clients','vendor_linked_characters',
    'vendor_notes','vendor_proposals','vendor_proposal_lines','vendor_proposal_refs',
    'vendor_cost_sheets','vendor_cost_lines'
  ] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY %I ON %I FOR ALL '
      || 'USING (org_id = app.current_org() AND vendor_id = app.current_vendor()) '
      || 'WITH CHECK (org_id = app.current_org() AND vendor_id = app.current_vendor())',
      t || '_workshop_isolation', t);
  END LOOP;
END
$$;
