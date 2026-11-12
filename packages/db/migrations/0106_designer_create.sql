-- 0106 · Designer Home's Create section: reference images for actors and
-- clients, styling saves, a measurement sheet shared with a workshop, and tech packs.
--
-- ── library_items: two more lists, columns nullable, nothing rewritten ──
--
-- `m2m` — reference images for an actor (`performer_id`) or a personal client
-- (`personal_client_id`), exactly one of them. A character's references are
-- its moodboards, so a character is not an owner here.
--
-- `styling` — a saved 2D styling preview: the image (an upload or a moodboard
-- image of the production), the garment shape it was laid on, and how. A
-- try-on has a colour and an opacity; a print is tiled, so it has neither.
-- Nothing here claims a 3D render, and the screen says so.
--
-- ── vendor_documents: a link inside this app ──
--
-- "Share with tailor" puts a person's measurement sheet on the workshop's
-- Measurement Guide. The sheet lives in this app, so its address is a path,
-- not an https:// URL; `app_path` is a third source beside a link and a file,
-- still exactly one. The path is derived by the server from the person's id —
-- never accepted from a client.
--
-- ── tech_packs and tech_pack_items ──
--
-- A request to make a design, scoped to one production: title, category,
-- quantity, fabric, target date, notes, priority, status, who it is assigned
-- to (a member — checked by the API, since a membership is not a row a FK can
-- name alone), and optionally the character whose measurements print with it.
-- Items are the chosen designs: a moodboard image or a library item, exactly one.
ALTER TABLE "library_items" ADD COLUMN "performer_id" uuid;--> statement-breakpoint
ALTER TABLE "library_items" ADD COLUMN "personal_client_id" uuid;--> statement-breakpoint
ALTER TABLE "library_items" ADD COLUMN "garment" text;--> statement-breakpoint
ALTER TABLE "library_items" ADD COLUMN "colour_hex" text;--> statement-breakpoint
ALTER TABLE "library_items" ADD COLUMN "opacity_pct" integer;--> statement-breakpoint
ALTER TABLE "library_items" ADD COLUMN "styling_mode" text;--> statement-breakpoint
ALTER TABLE "library_items" ADD CONSTRAINT "library_items_performer_id_performers_id_fk"
  FOREIGN KEY ("performer_id") REFERENCES "performers"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "library_items" ADD CONSTRAINT "library_items_personal_client_id_fk"
  FOREIGN KEY ("personal_client_id") REFERENCES "personal_clients"("id") ON DELETE cascade;--> statement-breakpoint
CREATE INDEX "library_items_performer_idx" ON "library_items" ("performer_id");--> statement-breakpoint
CREATE INDEX "library_items_personal_client_idx" ON "library_items" ("personal_client_id");--> statement-breakpoint
ALTER TABLE "library_items" DROP CONSTRAINT "library_items_library_valid";--> statement-breakpoint
ALTER TABLE "library_items" ADD CONSTRAINT "library_items_library_valid"
  CHECK ("library" IN ('vendor_work','vendor_capability','request_ref','closet','m2m','styling'));--> statement-breakpoint
ALTER TABLE "library_items" DROP CONSTRAINT "library_items_owner_matches_library";--> statement-breakpoint
-- Every arm reads only total predicates (`IS [NOT] NULL`, and `library`, which is NOT NULL).
ALTER TABLE "library_items" ADD CONSTRAINT "library_items_owner_matches_library" CHECK (
  ("library" NOT IN ('vendor_work','vendor_capability') OR "vendor_id" IS NOT NULL)
  AND ("library" <> 'request_ref' OR "request_id" IS NOT NULL)
  AND ("library" <> 'm2m' OR (
    ("performer_id" IS NOT NULL AND "personal_client_id" IS NULL)
    OR ("performer_id" IS NULL AND "personal_client_id" IS NOT NULL)
  ))
  AND ("library" = 'm2m' OR ("performer_id" IS NULL AND "personal_client_id" IS NULL))
);--> statement-breakpoint
-- A styling save says how it was made; nothing else carries these columns.
ALTER TABLE "library_items" ADD CONSTRAINT "library_items_styling_is_whole" CHECK (
  ("library" <> 'styling' AND "garment" IS NULL AND "colour_hex" IS NULL AND "opacity_pct" IS NULL AND "styling_mode" IS NULL)
  OR ("library" = 'styling' AND "storage_key" IS NOT NULL AND "styling_mode" IS NOT NULL AND "garment" IS NOT NULL
      AND "garment" IN ('tshirt','hoodie','sweatshirt','pyjama','bag')
      AND (
        ("styling_mode" = 'tryon' AND "colour_hex" IS NOT NULL AND "colour_hex" ~ '^#[0-9a-f]{6}$'
           AND "opacity_pct" IS NOT NULL AND "opacity_pct" BETWEEN 5 AND 100)
        OR ("styling_mode" = 'print' AND "colour_hex" IS NULL AND "opacity_pct" IS NULL)
      ))
);--> statement-breakpoint
ALTER TABLE "vendor_documents" ADD COLUMN "app_path" text;--> statement-breakpoint
ALTER TABLE "vendor_documents" DROP CONSTRAINT "vendor_documents_has_one_source";--> statement-breakpoint
ALTER TABLE "vendor_documents" ADD CONSTRAINT "vendor_documents_has_one_source" CHECK (
  ("url" IS NOT NULL AND "storage_key" IS NULL AND "sha256" IS NULL AND "byte_size" IS NULL AND "app_path" IS NULL)
  OR ("url" IS NULL AND "storage_key" IS NOT NULL AND "sha256" IS NOT NULL AND "byte_size" IS NOT NULL
      AND "sha256" ~ '^[0-9a-f]{64}$' AND "byte_size" > 0 AND "app_path" IS NULL)
  OR ("url" IS NULL AND "storage_key" IS NULL AND "sha256" IS NULL AND "byte_size" IS NULL AND "app_path" IS NOT NULL
      AND "app_path" ~ '^/designer/measurements/sheet\?(character|performer)=[0-9a-f-]{36}$')
);--> statement-breakpoint
CREATE TABLE "tech_packs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"title" text NOT NULL,
	"category" text,
	"quantity" integer DEFAULT 1 NOT NULL,
	"fabric_spec" text,
	"target_on" date,
	"notes" text,
	"priority" text DEFAULT 'standard' NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"assigned_to" uuid,
	"character_id" uuid,
	"sent_at" timestamp with time zone,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "tech_packs_title_usable" CHECK (btrim("title") <> '' AND length("title") <= 200),
	CONSTRAINT "tech_packs_category_usable" CHECK ("category" IS NULL OR (btrim("category") <> '' AND length("category") <= 80)),
	CONSTRAINT "tech_packs_quantity_positive" CHECK ("quantity" > 0 AND "quantity" <= 100000),
	CONSTRAINT "tech_packs_fabric_usable" CHECK ("fabric_spec" IS NULL OR (btrim("fabric_spec") <> '' AND length("fabric_spec") <= 500)),
	CONSTRAINT "tech_packs_notes_usable" CHECK ("notes" IS NULL OR (btrim("notes") <> '' AND length("notes") <= 4000)),
	CONSTRAINT "tech_packs_priority_valid" CHECK ("priority" IN ('standard','priority','urgent')),
	CONSTRAINT "tech_packs_status_valid" CHECK ("status" IN ('draft','sent','in_review','done')),
	-- A pack that has left draft says when it was sent.
	CONSTRAINT "tech_packs_sent_is_dated" CHECK ("status" = 'draft' OR "sent_at" IS NOT NULL)
);--> statement-breakpoint
ALTER TABLE "tech_packs" ADD CONSTRAINT "tech_packs_org_id_orgs_id_fk"
  FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "tech_packs" ADD CONSTRAINT "tech_packs_project_id_projects_id_fk"
  FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "tech_packs" ADD CONSTRAINT "tech_packs_assigned_to_users_id_fk"
  FOREIGN KEY ("assigned_to") REFERENCES "users"("id") ON DELETE set null;--> statement-breakpoint
ALTER TABLE "tech_packs" ADD CONSTRAINT "tech_packs_character_id_characters_id_fk"
  FOREIGN KEY ("character_id") REFERENCES "characters"("id") ON DELETE set null;--> statement-breakpoint
ALTER TABLE "tech_packs" ADD CONSTRAINT "tech_packs_created_by_users_id_fk"
  FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
CREATE INDEX "tech_packs_project_idx" ON "tech_packs" ("project_id", "created_at");--> statement-breakpoint
CREATE TABLE "tech_pack_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"tech_pack_id" uuid NOT NULL,
	"moodboard_image_id" uuid,
	"library_item_id" uuid,
	"sort" integer DEFAULT 0 NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "tech_pack_items_source_is_one" CHECK (
	  ("moodboard_image_id" IS NOT NULL AND "library_item_id" IS NULL)
	  OR ("moodboard_image_id" IS NULL AND "library_item_id" IS NOT NULL)
	)
);--> statement-breakpoint
ALTER TABLE "tech_pack_items" ADD CONSTRAINT "tech_pack_items_org_id_orgs_id_fk"
  FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "tech_pack_items" ADD CONSTRAINT "tech_pack_items_pack_fk"
  FOREIGN KEY ("tech_pack_id") REFERENCES "tech_packs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "tech_pack_items" ADD CONSTRAINT "tech_pack_items_moodboard_image_fk"
  FOREIGN KEY ("moodboard_image_id") REFERENCES "moodboard_images"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "tech_pack_items" ADD CONSTRAINT "tech_pack_items_library_item_fk"
  FOREIGN KEY ("library_item_id") REFERENCES "library_items"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "tech_pack_items" ADD CONSTRAINT "tech_pack_items_created_by_users_id_fk"
  FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
CREATE UNIQUE INDEX "tech_pack_items_image_once" ON "tech_pack_items" ("tech_pack_id", "moodboard_image_id") WHERE "moodboard_image_id" IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "tech_pack_items_library_once" ON "tech_pack_items" ("tech_pack_id", "library_item_id") WHERE "library_item_id" IS NOT NULL;--> statement-breakpoint
ALTER TABLE "tech_packs" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "tech_packs" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "tech_packs_org_isolation" ON "tech_packs" FOR ALL
  USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint
ALTER TABLE "tech_pack_items" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "tech_pack_items" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "tech_pack_items_org_isolation" ON "tech_pack_items" FOR ALL
  USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());
