-- 0149 — A CHARACTER'S PROFILE AS THE TEACHER DRAWS IT ("CostumeAI ·
-- Projects, Characters & Scene Studio", 2 December 2026): the eight tabs.
--
-- For Ritik's review: a packages/ change.
--
-- What already had a home keeps it: measurements (0001, 0131), the profile's
-- age, photo and notes (0107), palettes and their swatches (0107), the actor
-- link (0091), the moodboards and their pins (0073 onwards). What his tabs
-- ask that nothing kept:
--
--   character_identity      his Identity & Contact — who plays the part and
--                           how to reach them, the six costume questions, and
--                           his Hair & Makeup "About the person";
--   character_gallery       his Gallery — photos with a caption, one of which
--                           can become the profile photo;
--   character_looks         his Hair & Makeup looks — a name, a gallery photo,
--                           and his four sections of notes;
--   palette kinds suit / avoid
--                           his "Colours that suit" and "Colours to avoid", as
--                           two palettes of the character, at most one each;
--   moodboard_images        his reference details — an approximate price,
--                           tags, the scenes it is for, what needs to change,
--                           and the edited look uploaded beside the raw one;
--   moodboard_image_annotations
--                           his markers' scene, location and average cost.
--
-- Every CHECK decides a NULL first (docs: "A CHECK IS SATISFIED BY TRUE AND BY
-- UNKNOWN"); money is paise, never negative; an image is whole or absent.

CREATE TABLE "character_identity" (
	"character_id" uuid PRIMARY KEY NOT NULL,
	"org_id" uuid NOT NULL,
	"full_name" text,
	"phone" text,
	"whatsapp" text,
	"email" text,
	"agent" text,
	"city" text,
	"emergency_contact" text,
	"shipping_address" text,
	"q_skin" text,
	"q_layers" text,
	"q_action" text,
	"q_colours" text,
	"q_own_pieces" text,
	"q_hand" text,
	"hair_natural" text,
	"skin_shade" text,
	"product_allergies" text,
	"hair_changes" text,
	"updated_by" uuid NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "character_identity_short_text_usable" CHECK (
		("full_name" IS NULL OR (btrim("full_name") <> '' AND length("full_name") <= 120))
		AND ("phone" IS NULL OR (btrim("phone") <> '' AND length("phone") <= 40))
		AND ("whatsapp" IS NULL OR (btrim("whatsapp") <> '' AND length("whatsapp") <= 40))
		AND ("agent" IS NULL OR (btrim("agent") <> '' AND length("agent") <= 120))
		AND ("city" IS NULL OR (btrim("city") <> '' AND length("city") <= 120))
		AND ("emergency_contact" IS NULL OR (btrim("emergency_contact") <> '' AND length("emergency_contact") <= 200))
		AND ("q_hand" IS NULL OR (btrim("q_hand") <> '' AND length("q_hand") <= 40))),
	CONSTRAINT "character_identity_long_text_usable" CHECK (
		("shipping_address" IS NULL OR (btrim("shipping_address") <> '' AND length("shipping_address") <= 500))
		AND ("q_skin" IS NULL OR (btrim("q_skin") <> '' AND length("q_skin") <= 500))
		AND ("q_colours" IS NULL OR (btrim("q_colours") <> '' AND length("q_colours") <= 500))
		AND ("hair_natural" IS NULL OR (btrim("hair_natural") <> '' AND length("hair_natural") <= 200))
		AND ("skin_shade" IS NULL OR (btrim("skin_shade") <> '' AND length("skin_shade") <= 200))
		AND ("product_allergies" IS NULL OR (btrim("product_allergies") <> '' AND length("product_allergies") <= 500))
		AND ("hair_changes" IS NULL OR (btrim("hair_changes") <> '' AND length("hair_changes") <= 200))),
	CONSTRAINT "character_identity_email_shape" CHECK ("email" IS NULL OR ("email" ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' AND length("email") <= 200)),
	-- His three answers with buttons: exactly his words, or nothing answered yet.
	CONSTRAINT "character_identity_q_layers_valid" CHECK ("q_layers" IS NULL OR "q_layers" IN ('Yes','With breaks','No')),
	CONSTRAINT "character_identity_q_action_valid" CHECK ("q_action" IS NULL OR "q_action" IN ('Yes','Maybe','No')),
	CONSTRAINT "character_identity_q_own_pieces_valid" CHECK ("q_own_pieces" IS NULL OR "q_own_pieces" IN ('Yes','No'))
);--> statement-breakpoint
ALTER TABLE "character_identity" ADD CONSTRAINT "character_identity_character_id_fk" FOREIGN KEY ("character_id") REFERENCES "characters"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "character_identity" ADD CONSTRAINT "character_identity_org_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "character_identity" ADD CONSTRAINT "character_identity_updated_by_fk" FOREIGN KEY ("updated_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
ALTER TABLE "character_identity" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "character_identity" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "character_identity_org_isolation" ON "character_identity" FOR ALL USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint

CREATE TABLE "character_gallery" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"character_id" uuid NOT NULL,
	"caption" text,
	"storage_key" text NOT NULL,
	"sha256" text NOT NULL,
	"media_type" text NOT NULL,
	"byte_size" integer NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "character_gallery_caption_usable" CHECK ("caption" IS NULL OR (btrim("caption") <> '' AND length("caption") <= 200)),
	CONSTRAINT "character_gallery_image_whole" CHECK (
		"sha256" ~ '^[0-9a-f]{64}$' AND "byte_size" > 0 AND "media_type" IN ('image/png','image/jpeg','image/webp','image/gif')),
	CONSTRAINT "character_gallery_position_non_negative" CHECK ("position" >= 0)
);--> statement-breakpoint
ALTER TABLE "character_gallery" ADD CONSTRAINT "character_gallery_character_id_fk" FOREIGN KEY ("character_id") REFERENCES "characters"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "character_gallery" ADD CONSTRAINT "character_gallery_org_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "character_gallery" ADD CONSTRAINT "character_gallery_created_by_fk" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
CREATE INDEX "character_gallery_character_idx" ON "character_gallery" ("character_id");--> statement-breakpoint
ALTER TABLE "character_gallery" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "character_gallery" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "character_gallery_org_isolation" ON "character_gallery" FOR ALL USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint

CREATE TABLE "character_looks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"character_id" uuid NOT NULL,
	"name" text,
	"gallery_id" uuid,
	"scenes_note" text,
	"story_when" text,
	"worn_with" text,
	"hair_style" text,
	"hair_colour" text,
	"hair_length" text,
	"wig" text,
	"products" text,
	"makeup_base" text,
	"makeup_eyes" text,
	"makeup_lips" text,
	"prosthetics" text,
	"makeup_notes" text,
	"continuity" text,
	"position" integer DEFAULT 0 NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "character_looks_name_usable" CHECK ("name" IS NULL OR (btrim("name") <> '' AND length("name") <= 120)),
	CONSTRAINT "character_looks_notes_usable" CHECK (
		("scenes_note" IS NULL OR (btrim("scenes_note") <> '' AND length("scenes_note") <= 200))
		AND ("story_when" IS NULL OR (btrim("story_when") <> '' AND length("story_when") <= 200))
		AND ("worn_with" IS NULL OR (btrim("worn_with") <> '' AND length("worn_with") <= 200))
		AND ("hair_style" IS NULL OR (btrim("hair_style") <> '' AND length("hair_style") <= 200))
		AND ("hair_colour" IS NULL OR (btrim("hair_colour") <> '' AND length("hair_colour") <= 200))
		AND ("hair_length" IS NULL OR (btrim("hair_length") <> '' AND length("hair_length") <= 200))
		AND ("wig" IS NULL OR (btrim("wig") <> '' AND length("wig") <= 200))
		AND ("products" IS NULL OR (btrim("products") <> '' AND length("products") <= 500))
		AND ("makeup_base" IS NULL OR (btrim("makeup_base") <> '' AND length("makeup_base") <= 200))
		AND ("makeup_eyes" IS NULL OR (btrim("makeup_eyes") <> '' AND length("makeup_eyes") <= 200))
		AND ("makeup_lips" IS NULL OR (btrim("makeup_lips") <> '' AND length("makeup_lips") <= 200))
		AND ("prosthetics" IS NULL OR (btrim("prosthetics") <> '' AND length("prosthetics") <= 500))
		AND ("makeup_notes" IS NULL OR (btrim("makeup_notes") <> '' AND length("makeup_notes") <= 1000))
		AND ("continuity" IS NULL OR (btrim("continuity") <> '' AND length("continuity") <= 1000))),
	CONSTRAINT "character_looks_position_non_negative" CHECK ("position" >= 0)
);--> statement-breakpoint
ALTER TABLE "character_looks" ADD CONSTRAINT "character_looks_character_id_fk" FOREIGN KEY ("character_id") REFERENCES "characters"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "character_looks" ADD CONSTRAINT "character_looks_org_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
-- A photo that goes leaves the look standing, without its picture.
ALTER TABLE "character_looks" ADD CONSTRAINT "character_looks_gallery_id_fk" FOREIGN KEY ("gallery_id") REFERENCES "character_gallery"("id") ON DELETE set null;--> statement-breakpoint
ALTER TABLE "character_looks" ADD CONSTRAINT "character_looks_created_by_fk" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
CREATE INDEX "character_looks_character_idx" ON "character_looks" ("character_id");--> statement-breakpoint
ALTER TABLE "character_looks" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "character_looks" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "character_looks_org_isolation" ON "character_looks" FOR ALL USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint

-- His two lists of colours are two palettes of the character, at most one of each.
ALTER TABLE "character_palettes" DROP CONSTRAINT "character_palettes_kind_valid";--> statement-breakpoint
ALTER TABLE "character_palettes" ADD CONSTRAINT "character_palettes_kind_valid" CHECK ("kind" IN ('film','scene','beat','personal','suit','avoid'));--> statement-breakpoint
CREATE UNIQUE INDEX "character_palettes_one_suit_one_avoid" ON "character_palettes" ("character_id", "kind") WHERE "kind" IN ('suit','avoid');--> statement-breakpoint

-- His reference details on a moodboard image.
ALTER TABLE "moodboard_images"
	ADD COLUMN "price_minor" bigint,
	ADD COLUMN "tags" text[] DEFAULT '{}'::text[] NOT NULL,
	ADD COLUMN "scene_label" text,
	ADD COLUMN "change_note" text,
	ADD COLUMN "edited_storage_key" text,
	ADD COLUMN "edited_sha256" text,
	ADD COLUMN "edited_media_type" text,
	ADD COLUMN "edited_byte_size" integer;--> statement-breakpoint
ALTER TABLE "moodboard_images"
	ADD CONSTRAINT "moodboard_images_price_non_negative" CHECK ("price_minor" IS NULL OR "price_minor" >= 0),
	-- A CHECK cannot look inside the array element by element; the API holds each tag to 40 characters, trimmed.
	ADD CONSTRAINT "moodboard_images_tags_usable" CHECK (cardinality("tags") <= 12 AND array_position("tags", NULL) IS NULL
		AND array_position("tags", '') IS NULL AND length(array_to_string("tags", '')) <= 480),
	ADD CONSTRAINT "moodboard_images_scene_label_usable" CHECK ("scene_label" IS NULL OR (btrim("scene_label") <> '' AND length("scene_label") <= 60)),
	ADD CONSTRAINT "moodboard_images_change_note_usable" CHECK ("change_note" IS NULL OR (btrim("change_note") <> '' AND length("change_note") <= 1000)),
	ADD CONSTRAINT "moodboard_images_edited_whole" CHECK (
		("edited_storage_key" IS NULL AND "edited_sha256" IS NULL AND "edited_media_type" IS NULL AND "edited_byte_size" IS NULL)
		OR ("edited_storage_key" IS NOT NULL AND "edited_sha256" IS NOT NULL AND "edited_media_type" IS NOT NULL AND "edited_byte_size" IS NOT NULL
			AND "edited_sha256" ~ '^[0-9a-f]{64}$' AND "edited_byte_size" > 0
			AND "edited_media_type" IN ('image/png','image/jpeg','image/webp','image/gif')));--> statement-breakpoint

-- His markers' scene, location and average cost.
ALTER TABLE "moodboard_image_annotations"
	ADD COLUMN "scene_label" text,
	ADD COLUMN "location" text,
	ADD COLUMN "cost_minor" bigint;--> statement-breakpoint
ALTER TABLE "moodboard_image_annotations"
	ADD CONSTRAINT "moodboard_image_annotations_scene_label_usable" CHECK ("scene_label" IS NULL OR (btrim("scene_label") <> '' AND length("scene_label") <= 60)),
	ADD CONSTRAINT "moodboard_image_annotations_location_usable" CHECK ("location" IS NULL OR (btrim("location") <> '' AND length("location") <= 120)),
	ADD CONSTRAINT "moodboard_image_annotations_cost_non_negative" CHECK ("cost_minor" IS NULL OR "cost_minor" >= 0);
