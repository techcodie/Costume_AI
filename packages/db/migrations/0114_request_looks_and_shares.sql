-- 0114 · A RENDERED LOOK AS A REQUEST ITEM, AND WHO A RAW-MATERIAL LIST WENT TO.
--
-- Two things the Prompt 3b API needed that 0111–0113 did not provide.

-- ── 1. A rendered look picked on the Moodboard tab ──────────────────────────
-- "Project looks" are this production's rendered costume images. A
-- `costume_images` row is keyed by the costume's SPAN id, not by a change key,
-- so it cannot be a `costume` item (which requires a derived change key). It
-- is its own kind, pointing at the image row through `ref_id`; nothing is
-- copied. `tailor_request_items_kind_has_its_reference` already requires a
-- `ref_id` for every kind other than costume and character.
ALTER TABLE "tailor_request_items" DROP CONSTRAINT "tailor_request_items_kind_valid";--> statement-breakpoint
ALTER TABLE "tailor_request_items" ADD CONSTRAINT "tailor_request_items_kind_valid" CHECK ("item_kind" IN (
  'costume','character','moodboard_image','costume_image','pattern','inventory_item',
  'material_request','budget_line','shipment','measurement_guide'
));--> statement-breakpoint

-- ── 2. Who a raw-material list was shared with ──────────────────────────────
-- preview25's Raw Material tab shares the two lists three ways: with the
-- workshop (a request, 0111), with "admin (records)" and with chosen team
-- members (both a message in the workshop's team thread, 0100). The lines
-- "Shared <date> with …" under the table read this log, so the record of who
-- was sent what is a row, not a sentence parsed back out of a message.
CREATE TABLE "raw_material_shares" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"vendor_id" uuid NOT NULL,
	"audience" text NOT NULL,
	-- NOT NULL with no default: the writer says who, even when it is nobody.
	"member_ids" uuid[] NOT NULL,
	"request_id" uuid,
	"message_id" uuid,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "raw_material_shares_audience_valid" CHECK ("audience" IN ('tailor','admin','team')),
	-- `audience` and `member_ids` are NOT NULL, and array_position(…, NULL) IS
	-- NULL is total, so every arm is TRUE or FALSE. A team share names one to
	-- fifty members and no NULL; any other share names none.
	CONSTRAINT "raw_material_shares_members_match" CHECK (
	  ("audience" = 'team' AND cardinality("member_ids") BETWEEN 1 AND 50
	     AND array_position("member_ids", NULL) IS NULL)
	  OR ("audience" <> 'team' AND cardinality("member_ids") = 0)
	),
	-- Where the list landed: a request for the workshop, a thread message for
	-- admin and team. IS [NOT] NULL leaves only, so total.
	CONSTRAINT "raw_material_shares_lands_somewhere" CHECK (
	  ("audience" = 'tailor' AND "request_id" IS NOT NULL AND "message_id" IS NULL)
	  OR ("audience" <> 'tailor' AND "message_id" IS NOT NULL AND "request_id" IS NULL)
	)
);--> statement-breakpoint
ALTER TABLE "raw_material_shares" ADD CONSTRAINT "raw_material_shares_org_id_orgs_id_fk"
  FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "raw_material_shares" ADD CONSTRAINT "raw_material_shares_project_id_projects_id_fk"
  FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "raw_material_shares" ADD CONSTRAINT "raw_material_shares_vendor_id_vendors_id_fk"
  FOREIGN KEY ("vendor_id") REFERENCES "vendors"("id") ON DELETE restrict;--> statement-breakpoint
-- CASCADE, not SET NULL: emptying either reference would break
-- _lands_somewhere, and a share whose landing place is gone records nothing.
ALTER TABLE "raw_material_shares" ADD CONSTRAINT "raw_material_shares_request_id_tailor_requests_id_fk"
  FOREIGN KEY ("request_id") REFERENCES "tailor_requests"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "raw_material_shares" ADD CONSTRAINT "raw_material_shares_message_id_messages_id_fk"
  FOREIGN KEY ("message_id") REFERENCES "messages"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "raw_material_shares" ADD CONSTRAINT "raw_material_shares_created_by_users_id_fk"
  FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
CREATE INDEX "raw_material_shares_vendor_idx" ON "raw_material_shares" ("vendor_id", "project_id", "created_at");--> statement-breakpoint

ALTER TABLE "raw_material_shares" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "raw_material_shares" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "raw_material_shares_org_isolation" ON "raw_material_shares" FOR ALL
  USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());
