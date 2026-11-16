-- 0111 · TAILOR REQUESTS — everything a designer sends a workshop, in one place.
--
-- preview25 (layer 24) makes every tab of a workshop's profile a way of SENDING
-- work to it: a measurement guide, a glossary, a moodboard pick, a pattern, a
-- raw-material list, inventory, a budget, a shipment. Each send lands in the
-- workshop's inbox as a request with a conversation. Update 3's rule: ONE
-- table holds every one of them, so the inbox, the orders board, the counts and
-- the conversation all read the same rows, and a sent thing has no second home.
--
-- A request is production-scoped (it is about one production's costumes) and
-- belongs to one workshop. Its author is either a member (created_by) or the
-- workshop itself (created_by_vendor — a job the workshop added by hand, from
-- Update 3's Prompt 4b) — exactly one of the two, by CHECK.
--
-- Every CHECK on a nullable column decides the NULL case first (CLAUDE.md,
-- the three-valued-logic rule); each is proved to refuse a row by name in
-- packages/db/test/constraints.test.ts.

CREATE TABLE "tailor_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"vendor_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"subject" text NOT NULL,
	"note" text,
	"due_on" date,
	-- No default: every writer names the status it starts in (CLAUDE.md, the
	-- fresh-org rule — a default is a value written by code nobody edited).
	"status" text NOT NULL,
	"quantity" integer,
	"budget_minor" bigint,
	"currency" text,
	"created_by" uuid,
	"created_by_vendor" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "tailor_requests_kind_valid" CHECK ("kind" IN (
	  'manual','looks','measurement_guide','glossary','moodboard','pattern',
	  'raw_material','inventory','budget','shipment','proposal'
	)),
	CONSTRAINT "tailor_requests_subject_usable"
	  CHECK (btrim("subject") <> '' AND length("subject") <= 200),
	CONSTRAINT "tailor_requests_note_usable"
	  CHECK ("note" IS NULL OR (btrim("note") <> '' AND length("note") <= 4000)),
	CONSTRAINT "tailor_requests_status_valid"
	  CHECK ("status" IN ('new','in_progress','quoted','done')),
	CONSTRAINT "tailor_requests_quantity_positive"
	  CHECK ("quantity" IS NULL OR "quantity" > 0),
	-- A budget is money: an amount and its currency, both or neither.
	CONSTRAINT "tailor_requests_budget_is_money" CHECK (
	  ("budget_minor" IS NULL AND "currency" IS NULL)
	  OR ("budget_minor" IS NOT NULL AND "currency" IS NOT NULL
	      AND "budget_minor" >= 0 AND "currency" ~ '^[A-Z]{3}$')
	),
	-- Exactly one author. `created_by_vendor` is NOT NULL and IS [NOT] NULL is
	-- total, so this can never evaluate to UNKNOWN.
	CONSTRAINT "tailor_requests_one_author" CHECK (
	  ("created_by" IS NOT NULL AND "created_by_vendor" = false)
	  OR ("created_by" IS NULL AND "created_by_vendor" = true)
	)
);--> statement-breakpoint
ALTER TABLE "tailor_requests" ADD CONSTRAINT "tailor_requests_org_id_orgs_id_fk"
  FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "tailor_requests" ADD CONSTRAINT "tailor_requests_project_id_projects_id_fk"
  FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "tailor_requests" ADD CONSTRAINT "tailor_requests_vendor_id_vendors_id_fk"
  FOREIGN KEY ("vendor_id") REFERENCES "vendors"("id") ON DELETE restrict;--> statement-breakpoint
ALTER TABLE "tailor_requests" ADD CONSTRAINT "tailor_requests_created_by_users_id_fk"
  FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
CREATE INDEX "tailor_requests_vendor_idx" ON "tailor_requests" ("vendor_id", "status");--> statement-breakpoint
CREATE INDEX "tailor_requests_project_idx" ON "tailor_requests" ("project_id");--> statement-breakpoint

-- What a request is about. One row per costume, character, picked image,
-- pattern, inventory row, raw-material row, budget line, shipment or guide.
-- `ref_id` points at the row of the kind's own table; the API reads it through
-- RLS before writing, so another org's id is refused. A costume is its derived
-- change_key and a scene its derived scene_key — never a row uuid a re-parse
-- would orphan.
CREATE TABLE "tailor_request_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"request_id" uuid NOT NULL,
	"item_kind" text NOT NULL,
	"ref_id" uuid,
	"change_key" text,
	"scene_key" text,
	"character_id" uuid,
	"caption" text,
	"sort_order" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "tailor_request_items_kind_valid" CHECK ("item_kind" IN (
	  'costume','character','moodboard_image','pattern','inventory_item',
	  'material_request','budget_line','shipment','measurement_guide'
	)),
	-- What each kind must carry. Every test is IS NOT NULL (total) against a
	-- NOT NULL kind, so the whole expression is TRUE or FALSE.
	CONSTRAINT "tailor_request_items_kind_has_its_reference" CHECK (
	  ("item_kind" = 'costume' AND "change_key" IS NOT NULL)
	  OR ("item_kind" = 'character' AND "character_id" IS NOT NULL)
	  OR ("item_kind" NOT IN ('costume','character') AND "ref_id" IS NOT NULL)
	),
	CONSTRAINT "tailor_request_items_change_key_is_derived"
	  CHECK ("change_key" IS NULL OR "change_key" ~ '^c:[^:]+:(p|m|a):[0-9a-z]+$'),
	CONSTRAINT "tailor_request_items_scene_key_is_derived"
	  CHECK ("scene_key" IS NULL OR "scene_key" ~ '^(p|m|a):[0-9a-z]+$'),
	CONSTRAINT "tailor_request_items_caption_usable"
	  CHECK ("caption" IS NULL OR (btrim("caption") <> '' AND length("caption") <= 200)),
	CONSTRAINT "tailor_request_items_sort_non_negative" CHECK ("sort_order" >= 0)
);--> statement-breakpoint
ALTER TABLE "tailor_request_items" ADD CONSTRAINT "tailor_request_items_org_id_orgs_id_fk"
  FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "tailor_request_items" ADD CONSTRAINT "tailor_request_items_request_id_tailor_requests_id_fk"
  FOREIGN KEY ("request_id") REFERENCES "tailor_requests"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "tailor_request_items" ADD CONSTRAINT "tailor_request_items_character_id_characters_id_fk"
  FOREIGN KEY ("character_id") REFERENCES "characters"("id") ON DELETE set null;--> statement-breakpoint
CREATE INDEX "tailor_request_items_request_idx" ON "tailor_request_items" ("request_id", "sort_order");--> statement-breakpoint

-- The conversation. The first message of a request is written in the same
-- transaction as the request, so a request with no message cannot exist (the
-- API's test asserts it). A message is by a member OR by the workshop.
CREATE TABLE "tailor_request_messages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"request_id" uuid NOT NULL,
	"body" text NOT NULL,
	"author_user_id" uuid,
	"author_vendor_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "tailor_request_messages_body_usable"
	  CHECK (btrim("body") <> '' AND length("body") <= 4000),
	CONSTRAINT "tailor_request_messages_one_author" CHECK (
	  ("author_user_id" IS NOT NULL AND "author_vendor_id" IS NULL)
	  OR ("author_user_id" IS NULL AND "author_vendor_id" IS NOT NULL)
	)
);--> statement-breakpoint
ALTER TABLE "tailor_request_messages" ADD CONSTRAINT "tailor_request_messages_org_id_orgs_id_fk"
  FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "tailor_request_messages" ADD CONSTRAINT "tailor_request_messages_request_id_tailor_requests_id_fk"
  FOREIGN KEY ("request_id") REFERENCES "tailor_requests"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "tailor_request_messages" ADD CONSTRAINT "tailor_request_messages_author_user_id_users_id_fk"
  FOREIGN KEY ("author_user_id") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
ALTER TABLE "tailor_request_messages" ADD CONSTRAINT "tailor_request_messages_author_vendor_id_vendors_id_fk"
  FOREIGN KEY ("author_vendor_id") REFERENCES "vendors"("id") ON DELETE cascade;--> statement-breakpoint
CREATE INDEX "tailor_request_messages_request_idx" ON "tailor_request_messages" ("request_id", "created_at");--> statement-breakpoint

-- A message's attachments: images and PDFs, stored by derived key and served
-- only as attachments. Every column is NOT NULL — a file is whole or absent.
CREATE TABLE "tailor_request_files" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"message_id" uuid NOT NULL,
	"storage_key" text NOT NULL,
	"sha256" text NOT NULL,
	"media_type" text NOT NULL,
	"byte_size" integer NOT NULL,
	"file_name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "tailor_request_files_is_whole" CHECK (
	  btrim("storage_key") <> '' AND "sha256" ~ '^[0-9a-f]{64}$'
	  AND "byte_size" > 0 AND "byte_size" <= 20971520
	  AND "media_type" IN ('image/png','image/jpeg','image/webp','image/gif','application/pdf')
	),
	CONSTRAINT "tailor_request_files_name_usable"
	  CHECK (btrim("file_name") <> '' AND length("file_name") <= 200)
);--> statement-breakpoint
ALTER TABLE "tailor_request_files" ADD CONSTRAINT "tailor_request_files_org_id_orgs_id_fk"
  FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "tailor_request_files" ADD CONSTRAINT "tailor_request_files_message_id_tailor_request_messages_id_fk"
  FOREIGN KEY ("message_id") REFERENCES "tailor_request_messages"("id") ON DELETE cascade;--> statement-breakpoint
CREATE INDEX "tailor_request_files_message_idx" ON "tailor_request_files" ("message_id");--> statement-breakpoint

ALTER TABLE "tailor_requests" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "tailor_requests" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "tailor_requests_org_isolation" ON "tailor_requests" FOR ALL
  USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint
ALTER TABLE "tailor_request_items" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "tailor_request_items" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "tailor_request_items_org_isolation" ON "tailor_request_items" FOR ALL
  USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint
ALTER TABLE "tailor_request_messages" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "tailor_request_messages" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "tailor_request_messages_org_isolation" ON "tailor_request_messages" FOR ALL
  USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint
ALTER TABLE "tailor_request_files" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "tailor_request_files" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "tailor_request_files_org_isolation" ON "tailor_request_files" FOR ALL
  USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());
