-- 0100 · Material requests, and the team thread about a workshop.
--
-- The design's "Raw Material Requests and chat": a request form (title, the
-- character, the scene, quantity, urgency, a specification, reference photos)
-- and beside it a chat with the tailor. There is no tailor login (decision D5),
-- so the chat is a TEAM THREAD ABOUT the tailor: members of this organisation
-- talking about the work, each message attributed. Nothing here pretends a
-- tailor is reading it, and there is no "Online" dot.
--
-- ── A SCENE IS NAMED BY ITS DERIVED KEY ──
--
-- `scene_key` is `p:`/`m:`/`a:` — the identity that survives a re-parse
-- (CLAUDE.md). A scene row id is refused by the CHECK, not merely discouraged.
--
-- ── THREADS ARE GENERAL; THIS PROMPT USES TWO KINDS ──
--
-- `kind` is `vendor` (a thread about one workshop; `vendor_id` set exactly
-- then) or `group` (a titled conversation). A later prompt adds `assignment`
-- and `direct` and reuses both tables for class chat and feedback.
--
-- Reference photos are `library_items` with library `request_ref`, owned by the
-- request; the owner CHECK is recreated with the new library, every earlier
-- value still admitted.
CREATE TABLE "material_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"vendor_id" uuid NOT NULL,
	"title" text NOT NULL,
	"character_id" uuid,
	"scene_key" text,
	"quantity" text,
	"urgency" text DEFAULT 'standard' NOT NULL,
	"spec" text,
	"status" text DEFAULT 'open' NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "material_requests_title_usable" CHECK (btrim("title") <> '' AND length("title") <= 200),
	CONSTRAINT "material_requests_scene_key_is_derived"
	  CHECK ("scene_key" IS NULL OR "scene_key" ~ '^(p|m|a):[0-9a-z]+$'),
	CONSTRAINT "material_requests_quantity_usable"
	  CHECK ("quantity" IS NULL OR (btrim("quantity") <> '' AND length("quantity") <= 60)),
	CONSTRAINT "material_requests_urgency_valid" CHECK ("urgency" IN ('standard','priority','urgent')),
	CONSTRAINT "material_requests_spec_usable"
	  CHECK ("spec" IS NULL OR (btrim("spec") <> '' AND length("spec") <= 2000)),
	CONSTRAINT "material_requests_status_valid"
	  CHECK ("status" IN ('open','approved','ordered','received','cancelled'))
);--> statement-breakpoint
ALTER TABLE "material_requests" ADD CONSTRAINT "material_requests_org_id_orgs_id_fk"
  FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "material_requests" ADD CONSTRAINT "material_requests_created_by_users_id_fk"
  FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
ALTER TABLE "material_requests" ADD CONSTRAINT "material_requests_project_id_projects_id_fk"
  FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "material_requests" ADD CONSTRAINT "material_requests_vendor_id_vendors_id_fk"
  FOREIGN KEY ("vendor_id") REFERENCES "vendors"("id") ON DELETE restrict;--> statement-breakpoint
ALTER TABLE "material_requests" ADD CONSTRAINT "material_requests_character_id_characters_id_fk"
  FOREIGN KEY ("character_id") REFERENCES "characters"("id") ON DELETE set null;--> statement-breakpoint
CREATE INDEX "material_requests_vendor_idx" ON "material_requests" ("vendor_id");--> statement-breakpoint
CREATE TABLE "message_threads" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"vendor_id" uuid,
	"title" text,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "message_threads_kind_valid" CHECK ("kind" IN ('vendor','group')),
	-- vendor_id set exactly when the thread is about a vendor; a group has a title.
	CONSTRAINT "message_threads_subject_matches_kind" CHECK (
	  ("kind" = 'vendor' AND "vendor_id" IS NOT NULL)
	  OR ("kind" <> 'vendor' AND "vendor_id" IS NULL)
	),
	CONSTRAINT "message_threads_group_is_titled" CHECK (
	  "kind" <> 'group' OR ("title" IS NOT NULL AND btrim("title") <> '' AND length("title") <= 120)
	),
	CONSTRAINT "message_threads_title_usable"
	  CHECK ("title" IS NULL OR (btrim("title") <> '' AND length("title") <= 120))
);--> statement-breakpoint
ALTER TABLE "message_threads" ADD CONSTRAINT "message_threads_org_id_orgs_id_fk"
  FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "message_threads" ADD CONSTRAINT "message_threads_created_by_users_id_fk"
  FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
ALTER TABLE "message_threads" ADD CONSTRAINT "message_threads_vendor_id_vendors_id_fk"
  FOREIGN KEY ("vendor_id") REFERENCES "vendors"("id") ON DELETE cascade;--> statement-breakpoint
CREATE UNIQUE INDEX "message_threads_one_per_vendor" ON "message_threads" ("vendor_id") WHERE "kind" = 'vendor';--> statement-breakpoint
CREATE TABLE "messages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"thread_id" uuid NOT NULL,
	"body" text NOT NULL,
	"request_id" uuid,
	"image_storage_key" text,
	"image_sha256" text,
	"image_media_type" text,
	"image_byte_size" integer,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "messages_body_usable" CHECK (btrim("body") <> '' AND length("body") <= 4000),
	CONSTRAINT "messages_image_is_whole" CHECK (
	  ("image_storage_key" IS NULL AND "image_sha256" IS NULL AND "image_media_type" IS NULL AND "image_byte_size" IS NULL)
	  OR ("image_storage_key" IS NOT NULL AND "image_sha256" IS NOT NULL AND "image_media_type" IS NOT NULL
	      AND "image_byte_size" IS NOT NULL AND "image_sha256" ~ '^[0-9a-f]{64}$' AND "image_byte_size" > 0
	      AND "image_media_type" IN ('image/png','image/jpeg','image/webp','image/gif'))
	)
);--> statement-breakpoint
ALTER TABLE "messages" ADD CONSTRAINT "messages_org_id_orgs_id_fk"
  FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "messages" ADD CONSTRAINT "messages_created_by_users_id_fk"
  FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
ALTER TABLE "messages" ADD CONSTRAINT "messages_thread_id_message_threads_id_fk"
  FOREIGN KEY ("thread_id") REFERENCES "message_threads"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "messages" ADD CONSTRAINT "messages_request_id_material_requests_id_fk"
  FOREIGN KEY ("request_id") REFERENCES "material_requests"("id") ON DELETE set null;--> statement-breakpoint
CREATE INDEX "messages_thread_idx" ON "messages" ("thread_id", "created_at");--> statement-breakpoint
ALTER TABLE "library_items" ADD COLUMN "request_id" uuid;--> statement-breakpoint
ALTER TABLE "library_items" ADD CONSTRAINT "library_items_request_id_material_requests_id_fk"
  FOREIGN KEY ("request_id") REFERENCES "material_requests"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "library_items" DROP CONSTRAINT "library_items_library_valid";--> statement-breakpoint
ALTER TABLE "library_items" ADD CONSTRAINT "library_items_library_valid"
  CHECK ("library" IN ('vendor_work','vendor_capability','request_ref'));--> statement-breakpoint
ALTER TABLE "library_items" DROP CONSTRAINT "library_items_owner_matches_library";--> statement-breakpoint
ALTER TABLE "library_items" ADD CONSTRAINT "library_items_owner_matches_library" CHECK (
  ("library" NOT IN ('vendor_work','vendor_capability') OR "vendor_id" IS NOT NULL)
  AND ("library" <> 'request_ref' OR "request_id" IS NOT NULL)
);--> statement-breakpoint
CREATE INDEX "library_items_request_idx" ON "library_items" ("request_id");--> statement-breakpoint
ALTER TABLE "material_requests" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "material_requests" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "material_requests_org_isolation" ON "material_requests" FOR ALL
  USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint
ALTER TABLE "message_threads" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "message_threads" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "message_threads_org_isolation" ON "message_threads" FOR ALL
  USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint
ALTER TABLE "messages" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "messages" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "messages_org_isolation" ON "messages" FOR ALL
  USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());
