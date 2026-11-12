-- AI EDITS OF A MOODBOARD REFERENCE — every result kept as a new version.
-- packages/db is Ritik's; proposed for his review like 0085/0086.
--
-- ── APPEND-ONLY, AND ENFORCED ──
--
-- An edit is what the provider returned for money already spent; editing that
-- record would be editing evidence, and a new attempt is a new row. This repo
-- states append-only "by grant" (0009: GRANT SELECT, INSERT), but 0001's
-- ALTER DEFAULT PRIVILEGES already grants UPDATE and DELETE on every new
-- table, so a GRANT adds nothing and revokes nothing — checked on the test
-- database, where breakdown_operations still has UPDATE and DELETE. This table
-- therefore REVOKEs them (the 0004 pattern) and a test proves the app role is
-- refused. Foreign-key cascades still delete rows when an image goes: they run
-- as the table owner.
--
-- ── ONE CLICK, ONE RUN; ONE IMAGE, ONE SEQUENCE ──
--
-- `run_id` is shared by the front and back edits made by one click. `seq` is
-- 1, 2, 3 per image (UNIQUE with the image), shown as v2, v3, v4: the original
-- is v1. `request_key` is the click's Idempotency-Key, UNIQUE per image, so a
-- retried click finds its stored result instead of paying twice.
--
-- ── A BASE OF THE SAME IMAGE ──
--
-- `base_edit_id` says this edit started from an earlier version. The composite
-- foreign key `(base_edit_id, moodboard_image_id)` -> `(id, moodboard_image_id)`
-- makes a base from ANOTHER image impossible; MATCH SIMPLE skips the check when
-- `base_edit_id` is NULL (started from the original).
--
-- ── WHAT WAS SENT, EXACTLY ──
--
-- `prompt` is the text sent; `pins_snapshot` the pins as they were (a non-empty
-- JSON array), so a later edit of a pin cannot rewrite what a version was
-- asked for.
--
-- ── THE STORED PICTURE ──
--
-- Same shape rules as `moodboard_images`: the key is derived from the output
-- bytes (`orgs/<org>/projects/<project>/<sha256>`) and must end with the hash
-- beside it. Always a PNG; width and height are read from its header.
--
-- ── MONEY ──
--
-- `cost_usd` NULL means UNKNOWN, never zero (the `costume_images` rule). Token
-- counts are what the provider reported. `provider` is 'openai' or 'fake' —
-- the fake's rows are labelled, never passed off as a model's.
--
-- Every CHECK decides NULL first.

CREATE TABLE "moodboard_image_edits" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"moodboard_image_id" uuid NOT NULL,
	"run_id" uuid NOT NULL,
	"seq" integer NOT NULL,
	"base_edit_id" uuid,
	"request_key" text NOT NULL,
	"prompt" text NOT NULL,
	"pins_snapshot" jsonb NOT NULL,
	"storage_key" text NOT NULL,
	"content_hash" text NOT NULL,
	"byte_size" integer NOT NULL,
	"media_type" text NOT NULL,
	"width" integer NOT NULL,
	"height" integer NOT NULL,
	"provider" text NOT NULL,
	"model" text NOT NULL,
	"input_tokens" integer NOT NULL,
	"output_tokens" integer NOT NULL,
	"cost_usd" numeric(12, 8),
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "moodboard_image_edits_seq_positive" CHECK ("seq" >= 1),
	CONSTRAINT "moodboard_image_edits_request_key_present" CHECK (length(btrim("request_key")) between 1 and 200),
	CONSTRAINT "moodboard_image_edits_prompt_present" CHECK (length(btrim("prompt")) > 0),
	-- CASE, not AND: Postgres does not promise to evaluate AND left to right,
	-- and jsonb_array_length on a non-array raises instead of answering false.
	CONSTRAINT "moodboard_image_edits_pins_snapshot_shape" CHECK (
	  case when jsonb_typeof("pins_snapshot") = 'array' then jsonb_array_length("pins_snapshot") > 0 else false end
	),
	CONSTRAINT "moodboard_image_edits_content_hash_shape" CHECK ("content_hash" ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "moodboard_image_edits_storage_key_shape" CHECK (
	  "storage_key" ~ '^orgs/[0-9a-f-]{36}/projects/[0-9a-f-]{36}/[0-9a-f]{64}$'
	),
	CONSTRAINT "moodboard_image_edits_key_ends_with_hash" CHECK ("storage_key" like ('%/' || "content_hash")),
	CONSTRAINT "moodboard_image_edits_byte_size_sane" CHECK ("byte_size" > 0 and "byte_size" <= 26214400),
	CONSTRAINT "moodboard_image_edits_media_type_png" CHECK ("media_type" = 'image/png'),
	CONSTRAINT "moodboard_image_edits_dimensions_positive" CHECK ("width" > 0 and "height" > 0),
	CONSTRAINT "moodboard_image_edits_provider_valid" CHECK ("provider" in ('openai', 'fake')),
	CONSTRAINT "moodboard_image_edits_model_present" CHECK (length(btrim("model")) > 0),
	CONSTRAINT "moodboard_image_edits_tokens_non_negative" CHECK ("input_tokens" >= 0 and "output_tokens" >= 0),
	CONSTRAINT "moodboard_image_edits_cost_non_negative" CHECK ("cost_usd" is null or "cost_usd" >= 0),
	CONSTRAINT "moodboard_image_edits_seq_unique" UNIQUE ("moodboard_image_id", "seq"),
	CONSTRAINT "moodboard_image_edits_request_key_unique" UNIQUE ("moodboard_image_id", "request_key"),
	CONSTRAINT "moodboard_image_edits_id_image_unique" UNIQUE ("id", "moodboard_image_id")
);--> statement-breakpoint

ALTER TABLE "moodboard_image_edits" ADD CONSTRAINT "moodboard_image_edits_org_id_orgs_id_fk"
  FOREIGN KEY ("org_id") REFERENCES "public"."orgs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "moodboard_image_edits" ADD CONSTRAINT "moodboard_image_edits_project_id_projects_id_fk"
  FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "moodboard_image_edits" ADD CONSTRAINT "moodboard_image_edits_image_id_fk"
  FOREIGN KEY ("moodboard_image_id") REFERENCES "public"."moodboard_images"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "moodboard_image_edits" ADD CONSTRAINT "moodboard_image_edits_base_same_image_fk"
  FOREIGN KEY ("base_edit_id", "moodboard_image_id")
  REFERENCES "public"."moodboard_image_edits"("id", "moodboard_image_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "moodboard_image_edits" ADD CONSTRAINT "moodboard_image_edits_created_by_users_id_fk"
  FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint

CREATE INDEX "moodboard_image_edits_org_month_idx" ON "moodboard_image_edits" USING btree ("org_id", "created_at");--> statement-breakpoint
CREATE INDEX "moodboard_image_edits_image_idx" ON "moodboard_image_edits" USING btree ("moodboard_image_id");--> statement-breakpoint

ALTER TABLE "moodboard_image_edits" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "moodboard_image_edits" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS "moodboard_image_edits_org_isolation" ON "moodboard_image_edits";--> statement-breakpoint
CREATE POLICY "moodboard_image_edits_org_isolation" ON "moodboard_image_edits" FOR ALL
  USING ("org_id" = app.current_org()) WITH CHECK ("org_id" = app.current_org());--> statement-breakpoint

-- APPEND-ONLY, ENFORCED. See the header: the GRANT alone would revoke nothing.
REVOKE UPDATE, DELETE ON "moodboard_image_edits" FROM costume_app;--> statement-breakpoint
GRANT SELECT, INSERT ON "moodboard_image_edits" TO costume_app;
