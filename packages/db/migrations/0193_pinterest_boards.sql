-- 0193 · sir's Pinterest mood board (his "v3", 10 December file), wired to a real Pinterest account.
--
-- His board app has three tabs: Pinterest boards, Plan your mood board, Generated images. The boards and their pins
-- are the studio's reference boards (0141) with a remark and a place in the plan (0178). Three things had nowhere to
-- live:
--
--   1. WHERE A PIN CAME FROM ON PINTEREST. A board imported through the person's own Pinterest connection keeps each
--      pin's id, so importing the same Pinterest board again adds only the pins that are new. The de-duplication is a
--      UNIQUE index on (board, pin id), not a check in code: two imports racing each other cannot both add a pin.
--      The board keeps which Pinterest board it was last imported from, so "Import new pins" knows where to look.
--
--   2. HIS PLAN SHEET'S TYPED FIELDS. "character / scene", "model", "main fabric", "lining", "colour", "features" and
--      "country of origin" (his FIELDS, in his order), the mood board's name and the prompt as last edited, one row
--      per board. NULL is "not written", never an empty string.
--
--   3. HIS GENERATED IMAGES. A picture drawn from the plan's prompt is an `image_generations` receipt over an
--      `org_files` picture (the same receipt the Image workspace, hairstyles and the Look studio write, so it counts
--      against the plan's monthly pictures), linked here to the board it was drawn for. "Save to board" puts it among
--      the board's pins as an image that names the receipt, once.
--
-- IDENTITY (CLAUDE.md). A Pinterest pin id and a Pinterest board id are Pinterest's own and survive anything we do; a
-- generation is its receipt's id. Nothing here stores a position.
--
-- NULLS (CLAUDE.md). Every CHECK decides its NULL first with IS [NOT] NULL, so none can be UNKNOWN. The nullable
-- columns that carry a shape say so in their own arm (`col IS NULL OR …`). No new column has a DEFAULT a write path
-- relies on except the times and the ids.

-- ── 1 · where a board and a pin came from on Pinterest ──

ALTER TABLE "reference_boards" ADD COLUMN "pinterest_board_id" text;--> statement-breakpoint
ALTER TABLE "reference_boards" ADD COLUMN "pinterest_board_name" text;--> statement-breakpoint
ALTER TABLE "reference_boards" ADD COLUMN "pinterest_imported_at" timestamp with time zone;--> statement-breakpoint
-- All three or none: a board imported from Pinterest names the board, what it was called and when.
ALTER TABLE "reference_boards" ADD CONSTRAINT "reference_boards_pinterest_whole" CHECK (
	("pinterest_board_id" IS NULL AND "pinterest_board_name" IS NULL AND "pinterest_imported_at" IS NULL)
	OR ("pinterest_board_id" IS NOT NULL AND "pinterest_board_name" IS NOT NULL AND "pinterest_imported_at" IS NOT NULL
		AND "pinterest_board_id" ~ '^[0-9]{1,25}$'
		AND btrim("pinterest_board_name") <> '' AND length("pinterest_board_name") <= 200)
);--> statement-breakpoint

ALTER TABLE "reference_board_items" ADD COLUMN "pinterest_pin_id" text;--> statement-breakpoint
ALTER TABLE "reference_board_items" ADD COLUMN "generation_id" uuid;--> statement-breakpoint
-- An imported pin is a pin, with its copied picture, its consent time and its canonical link, which is the link
-- Pinterest's API names for that very id — so the attribution and the identity cannot disagree.
ALTER TABLE "reference_board_items" ADD CONSTRAINT "reference_board_items_pinterest_pin_whole" CHECK (
	"pinterest_pin_id" IS NULL
	OR ("pinterest_pin_id" ~ '^[0-9]{1,25}$'
		AND "kind" IS NOT NULL AND "kind" = 'pin'
		AND "file_id" IS NOT NULL
		AND "pin_consented_at" IS NOT NULL
		AND "pin_url" IS NOT NULL AND "pin_url" = 'https://www.pinterest.com/pin/' || "pinterest_pin_id" || '/')
);--> statement-breakpoint
-- A generated picture saved to the board is an image with its picture; it is never a Pinterest pin.
ALTER TABLE "reference_board_items" ADD CONSTRAINT "reference_board_items_generation_whole" CHECK (
	"generation_id" IS NULL
	OR ("kind" IS NOT NULL AND "kind" = 'image' AND "file_id" IS NOT NULL AND "pinterest_pin_id" IS NULL)
);--> statement-breakpoint
ALTER TABLE "reference_board_items" ADD CONSTRAINT "reference_board_items_generation_id_fk" FOREIGN KEY ("generation_id") REFERENCES "image_generations"("id") ON DELETE restrict;--> statement-breakpoint
-- THE DE-DUPLICATION: one Pinterest pin once on a board, and one generated picture once.
CREATE UNIQUE INDEX "reference_board_items_pin_once" ON "reference_board_items" ("board_id", "pinterest_pin_id") WHERE "pinterest_pin_id" IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "reference_board_items_generation_once" ON "reference_board_items" ("board_id", "generation_id") WHERE "generation_id" IS NOT NULL;--> statement-breakpoint

-- ── 2 · his plan sheet ──

CREATE TABLE "reference_board_plans" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"board_id" uuid NOT NULL,
	-- His seven fields, in his order. "character / scene" is `made_for`.
	"made_for" text,
	"model" text,
	"fabric" text,
	"lining" text,
	"colour" text,
	"features" text,
	"origin" text,
	-- "Mood board name" and the complete prompt as the person last saved it (NULL: built from the sheet).
	"name" text,
	"prompt" text,
	"updated_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "reference_board_plans_one_per_board" UNIQUE ("board_id"),
	CONSTRAINT "reference_board_plans_fields_usable" CHECK (
		("made_for" IS NULL OR (btrim("made_for") <> '' AND length("made_for") <= 200))
		AND ("model" IS NULL OR (btrim("model") <> '' AND length("model") <= 200))
		AND ("fabric" IS NULL OR (btrim("fabric") <> '' AND length("fabric") <= 200))
		AND ("lining" IS NULL OR (btrim("lining") <> '' AND length("lining") <= 200))
		AND ("colour" IS NULL OR (btrim("colour") <> '' AND length("colour") <= 200))
		AND ("features" IS NULL OR (btrim("features") <> '' AND length("features") <= 1000))
		AND ("origin" IS NULL OR (btrim("origin") <> '' AND length("origin") <= 200))
	),
	CONSTRAINT "reference_board_plans_name_usable" CHECK ("name" IS NULL OR (btrim("name") <> '' AND length("name") <= 120)),
	-- 8,000: what image_generations.prompt holds, so a saved prompt can always be sent as it is.
	CONSTRAINT "reference_board_plans_prompt_usable" CHECK ("prompt" IS NULL OR (btrim("prompt") <> '' AND length("prompt") <= 8000))
);--> statement-breakpoint
ALTER TABLE "reference_board_plans" ADD CONSTRAINT "reference_board_plans_org_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "reference_board_plans" ADD CONSTRAINT "reference_board_plans_board_id_fk" FOREIGN KEY ("board_id") REFERENCES "reference_boards"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "reference_board_plans" ADD CONSTRAINT "reference_board_plans_updated_by_fk" FOREIGN KEY ("updated_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
ALTER TABLE "reference_board_plans" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "reference_board_plans" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "reference_board_plans_org_isolation" ON "reference_board_plans" FOR ALL USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint

-- ── 3 · his generated images ──

CREATE TABLE "reference_board_generations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"board_id" uuid NOT NULL,
	-- The receipt: its picture, the model that drew it and the exact words sent are kept there, once.
	"generation_id" uuid NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "reference_board_generations_one_board" UNIQUE ("generation_id")
);--> statement-breakpoint
ALTER TABLE "reference_board_generations" ADD CONSTRAINT "reference_board_generations_org_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "reference_board_generations" ADD CONSTRAINT "reference_board_generations_board_id_fk" FOREIGN KEY ("board_id") REFERENCES "reference_boards"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "reference_board_generations" ADD CONSTRAINT "reference_board_generations_generation_id_fk" FOREIGN KEY ("generation_id") REFERENCES "image_generations"("id") ON DELETE restrict;--> statement-breakpoint
ALTER TABLE "reference_board_generations" ADD CONSTRAINT "reference_board_generations_created_by_fk" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
CREATE INDEX "reference_board_generations_board" ON "reference_board_generations" ("board_id", "created_at", "id");--> statement-breakpoint
ALTER TABLE "reference_board_generations" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "reference_board_generations" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "reference_board_generations_org_isolation" ON "reference_board_generations" FOR ALL USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());
