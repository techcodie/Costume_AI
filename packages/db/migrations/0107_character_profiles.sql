-- 0107 · Characters: a profile, colour palettes, hair & makeup references,
-- and an actor's contact details.
--
-- ── character_profiles: one per character, everything optional ──
--
-- What the team writes about a character the script does not say: age as
-- written ("40s"), gender as the team records it (nullable — "not recorded"
-- is a state of its own, never a default), a casting note, a bio, up to ten
-- tags, and a photo (an upload or one of the character's moodboard images,
-- stored whole: key, digest, type, size, or none of them).
--
-- ── character_palettes and palette_swatches ──
--
-- A named palette of a kind (film, scene, beat, personal). A scene palette
-- names its scene by DERIVED key only (`p:` / `m:` / `a:`) — a scene row id
-- would not survive a re-parse. Swatches are hex, unique per palette.
--
-- ── library_items: hair & makeup references for a character ──
--
-- `hair_makeup` items belong to a character (`character_id`) and a section.
-- At most one HAIR reference per character is chosen — a partial unique index,
-- because "the chosen hairstyle" is a single fact and two would contradict.
--
-- ── performers: phone, email, agent (D4) ──
--
-- Nullable, inside the org only; no print route renders them.
CREATE TABLE "character_profiles" (
	"character_id" uuid PRIMARY KEY NOT NULL,
	"org_id" uuid NOT NULL,
	"age_text" text,
	"gender" text,
	"role_note" text,
	"bio" text,
	"tags" text[] DEFAULT '{}'::text[] NOT NULL,
	"photo_storage_key" text,
	"photo_sha256" text,
	"photo_media_type" text,
	"photo_byte_size" integer,
	"updated_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "character_profiles_age_usable" CHECK ("age_text" IS NULL OR (btrim("age_text") <> '' AND length("age_text") <= 40)),
	CONSTRAINT "character_profiles_gender_valid" CHECK ("gender" IS NULL OR "gender" IN ('female','male','non_binary','other')),
	CONSTRAINT "character_profiles_role_usable" CHECK ("role_note" IS NULL OR (btrim("role_note") <> '' AND length("role_note") <= 200)),
	CONSTRAINT "character_profiles_bio_usable" CHECK ("bio" IS NULL OR (btrim("bio") <> '' AND length("bio") <= 2000)),
	CONSTRAINT "character_profiles_tags_bounded" CHECK (cardinality("tags") <= 10),
	CONSTRAINT "character_profiles_photo_is_whole" CHECK (
	  ("photo_storage_key" IS NULL AND "photo_sha256" IS NULL AND "photo_media_type" IS NULL AND "photo_byte_size" IS NULL)
	  OR ("photo_storage_key" IS NOT NULL AND "photo_sha256" IS NOT NULL AND "photo_media_type" IS NOT NULL AND "photo_byte_size" IS NOT NULL
	      AND "photo_sha256" ~ '^[0-9a-f]{64}$' AND "photo_byte_size" > 0)
	)
);--> statement-breakpoint
ALTER TABLE "character_profiles" ADD CONSTRAINT "character_profiles_character_id_fk"
  FOREIGN KEY ("character_id") REFERENCES "characters"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "character_profiles" ADD CONSTRAINT "character_profiles_org_id_orgs_id_fk"
  FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "character_profiles" ADD CONSTRAINT "character_profiles_updated_by_users_id_fk"
  FOREIGN KEY ("updated_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
CREATE TABLE "character_palettes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"character_id" uuid NOT NULL,
	"name" text NOT NULL,
	"kind" text DEFAULT 'personal' NOT NULL,
	"scene_key" text,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "character_palettes_name_usable" CHECK (btrim("name") <> '' AND length("name") <= 80),
	CONSTRAINT "character_palettes_kind_valid" CHECK ("kind" IN ('film','scene','beat','personal')),
	-- A derived scene key, never a row id. Only a scene palette names one.
	CONSTRAINT "character_palettes_scene_key_derived" CHECK (
	  ("scene_key" IS NULL) OR ("kind" = 'scene' AND "scene_key" ~ '^(p|m|a):[0-9A-Za-z_-]+$' AND length("scene_key") <= 120)
	)
);--> statement-breakpoint
ALTER TABLE "character_palettes" ADD CONSTRAINT "character_palettes_org_id_orgs_id_fk"
  FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "character_palettes" ADD CONSTRAINT "character_palettes_character_id_fk"
  FOREIGN KEY ("character_id") REFERENCES "characters"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "character_palettes" ADD CONSTRAINT "character_palettes_created_by_users_id_fk"
  FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
CREATE INDEX "character_palettes_character_idx" ON "character_palettes" ("character_id");--> statement-breakpoint
CREATE TABLE "palette_swatches" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"palette_id" uuid NOT NULL,
	"hex" text NOT NULL,
	"sort" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "palette_swatches_hex_shape" CHECK ("hex" ~ '^#[0-9a-f]{6}$')
);--> statement-breakpoint
ALTER TABLE "palette_swatches" ADD CONSTRAINT "palette_swatches_org_id_orgs_id_fk"
  FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "palette_swatches" ADD CONSTRAINT "palette_swatches_palette_id_fk"
  FOREIGN KEY ("palette_id") REFERENCES "character_palettes"("id") ON DELETE cascade;--> statement-breakpoint
CREATE UNIQUE INDEX "palette_swatches_hex_once" ON "palette_swatches" ("palette_id", "hex");--> statement-breakpoint
ALTER TABLE "library_items" ADD COLUMN "character_id" uuid;--> statement-breakpoint
ALTER TABLE "library_items" ADD COLUMN "hm_section" text;--> statement-breakpoint
ALTER TABLE "library_items" ADD COLUMN "chosen" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "library_items" ADD CONSTRAINT "library_items_character_id_characters_id_fk"
  FOREIGN KEY ("character_id") REFERENCES "characters"("id") ON DELETE cascade;--> statement-breakpoint
CREATE INDEX "library_items_character_idx" ON "library_items" ("character_id");--> statement-breakpoint
ALTER TABLE "library_items" DROP CONSTRAINT "library_items_library_valid";--> statement-breakpoint
ALTER TABLE "library_items" ADD CONSTRAINT "library_items_library_valid"
  CHECK ("library" IN ('vendor_work','vendor_capability','request_ref','closet','m2m','styling','hair_makeup'));--> statement-breakpoint
-- A hair & makeup item belongs to a character and a section; nothing else carries either; only hair is chosen.
ALTER TABLE "library_items" ADD CONSTRAINT "library_items_hair_makeup_is_whole" CHECK (
  ("library" <> 'hair_makeup' AND "character_id" IS NULL AND "hm_section" IS NULL AND "chosen" = false)
  OR ("library" = 'hair_makeup' AND "character_id" IS NOT NULL AND "hm_section" IS NOT NULL
      AND "hm_section" IN ('hair','eyebrows','nose','jaw','lips','eyes','beard')
      AND ("chosen" = false OR "hm_section" = 'hair'))
);--> statement-breakpoint
CREATE UNIQUE INDEX "library_items_one_chosen_hair" ON "library_items" ("character_id")
  WHERE "library" = 'hair_makeup' AND "hm_section" = 'hair' AND "chosen" = true;--> statement-breakpoint
ALTER TABLE "performers" ADD COLUMN "phone" text;--> statement-breakpoint
ALTER TABLE "performers" ADD COLUMN "email" text;--> statement-breakpoint
ALTER TABLE "performers" ADD COLUMN "agent" text;--> statement-breakpoint
ALTER TABLE "performers" ADD CONSTRAINT "performers_phone_usable"
  CHECK ("phone" IS NULL OR (btrim("phone") <> '' AND length("phone") <= 60));--> statement-breakpoint
ALTER TABLE "performers" ADD CONSTRAINT "performers_email_shape"
  CHECK ("email" IS NULL OR ("email" ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' AND length("email") <= 200));--> statement-breakpoint
ALTER TABLE "performers" ADD CONSTRAINT "performers_agent_usable"
  CHECK ("agent" IS NULL OR (btrim("agent") <> '' AND length("agent") <= 200));--> statement-breakpoint
ALTER TABLE "character_profiles" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "character_profiles" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "character_profiles_org_isolation" ON "character_profiles" FOR ALL
  USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint
ALTER TABLE "character_palettes" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "character_palettes" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "character_palettes_org_isolation" ON "character_palettes" FOR ALL
  USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint
ALTER TABLE "palette_swatches" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "palette_swatches" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "palette_swatches_org_isolation" ON "palette_swatches" FOR ALL
  USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());
