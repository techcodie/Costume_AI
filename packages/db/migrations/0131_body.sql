-- 0131 · Update 5, Prompt 14 — the body, where people look.
--
-- Body-simulation work requested by techcodie (Update 5, Prompt 14).
--
-- ── the same fifteen columns on both measurement tables ──
--
-- `character_measurements` and `performer_measurements` copy column for column
-- in both directions (0091's own comment), so every column added to one is
-- added to the other, in the same order, with the same type and the same
-- CHECK. `apps/api/test/body-columns.test.ts` asserts the two column sets are
-- equal, so a column added to one table and not the other fails there.
--
--   build              the base body the figure is drawn on. NULL means nobody
--                      has chosen one; the screen then defaults from the
--                      character's recorded gender, or draws nothing.
--   ten measurements   head, upper and under bust, bicep, wrist, knee, calf,
--                      ankle, back length (nape to waist) and outseam — what
--                      headwear, cholis, cuffs, churidars and boots are cut to.
--   shirt and trouser  the sizes as a person wrote them ("40", "32/32").
--   measured on / by   when the numbers were TAKEN (not typed) and by whom —
--                      who may not be a user ("Wardrobe — fitting 2").
--
-- `character_measurements.updated_by` is new; `performer_measurements` has had
-- it since 0091. Rows written before this migration keep NULL: nobody recorded
-- who wrote them, and inventing a writer would be a claim nobody made.
--
-- ── every new CHECK decides NULL first ──
--
-- Each optional column is `col IS NULL OR …`, so a NULL is admitted on purpose
-- by its own total arm rather than by an UNKNOWN that a CHECK lets through.
-- The two `_nonnegative` checks are dropped and re-added with the new columns,
-- every leaf `col IS NULL OR col >= 0` as before.
--
-- ── where a POM's numbers came from ──
--
-- `specification_poms.value_source`: typed, sketch (two points placed on the
-- grid or a photo), preset (a body-type preset wrote it), projection (saved
-- from Live Body) or copied (from a character's or an actor's measurements).
-- `tolerance_source`: house, block, fabric, fitting or typed. NULL on both
-- means the row was written before 0131 and prints as "source not recorded" /
-- "source not stated" — nothing is backfilled, because nobody knows.
--
-- ── measurements that reach a workshop ──
--
-- `tailor_request_measurements` is a snapshot of one character's numbers as
-- they were when a request was sent, or when "Send the update" was pressed.
-- A workshop cuts from what it was sent, so a snapshot never changes:
-- `tailor_request_measurements_append_only` refuses every UPDATE except the
-- one the foreign key itself makes when the character is removed (ON DELETE
-- SET NULL). A correction is a new row whose `supersedes_id` names the old.
-- `character_id` is always set at capture, so NULL can only mean the
-- character was removed; `character_name` keeps what the card says.

ALTER TABLE "character_measurements"
	ADD COLUMN "build" text,
	ADD COLUMN "head_cm" numeric(5,1),
	ADD COLUMN "upper_bust_cm" numeric(5,1),
	ADD COLUMN "under_bust_cm" numeric(5,1),
	ADD COLUMN "bicep_cm" numeric(5,1),
	ADD COLUMN "wrist_cm" numeric(5,1),
	ADD COLUMN "knee_cm" numeric(5,1),
	ADD COLUMN "calf_cm" numeric(5,1),
	ADD COLUMN "ankle_cm" numeric(5,1),
	ADD COLUMN "back_length_cm" numeric(5,1),
	ADD COLUMN "outseam_cm" numeric(5,1),
	ADD COLUMN "shirt_size" text,
	ADD COLUMN "trouser_size" text,
	ADD COLUMN "measured_on" date,
	ADD COLUMN "measured_by" text,
	ADD COLUMN "updated_by" uuid;--> statement-breakpoint
ALTER TABLE "character_measurements" ADD CONSTRAINT "character_measurements_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
ALTER TABLE "character_measurements" DROP CONSTRAINT "character_measurements_nonnegative";--> statement-breakpoint
ALTER TABLE "character_measurements" ADD CONSTRAINT "character_measurements_nonnegative" CHECK (
	("height_cm" IS NULL OR "height_cm" >= 0)
	AND ("weight_kg" IS NULL OR "weight_kg" >= 0)
	AND ("chest_cm" IS NULL OR "chest_cm" >= 0)
	AND ("waist_cm" IS NULL OR "waist_cm" >= 0)
	AND ("hips_cm" IS NULL OR "hips_cm" >= 0)
	AND ("shoulder_width_cm" IS NULL OR "shoulder_width_cm" >= 0)
	AND ("sleeve_length_cm" IS NULL OR "sleeve_length_cm" >= 0)
	AND ("inseam_cm" IS NULL OR "inseam_cm" >= 0)
	AND ("neck_cm" IS NULL OR "neck_cm" >= 0)
	AND ("arm_length_cm" IS NULL OR "arm_length_cm" >= 0)
	AND ("thigh_cm" IS NULL OR "thigh_cm" >= 0)
	AND ("head_cm" IS NULL OR "head_cm" >= 0)
	AND ("upper_bust_cm" IS NULL OR "upper_bust_cm" >= 0)
	AND ("under_bust_cm" IS NULL OR "under_bust_cm" >= 0)
	AND ("bicep_cm" IS NULL OR "bicep_cm" >= 0)
	AND ("wrist_cm" IS NULL OR "wrist_cm" >= 0)
	AND ("knee_cm" IS NULL OR "knee_cm" >= 0)
	AND ("calf_cm" IS NULL OR "calf_cm" >= 0)
	AND ("ankle_cm" IS NULL OR "ankle_cm" >= 0)
	AND ("back_length_cm" IS NULL OR "back_length_cm" >= 0)
	AND ("outseam_cm" IS NULL OR "outseam_cm" >= 0)
);--> statement-breakpoint
ALTER TABLE "character_measurements" ADD CONSTRAINT "character_measurements_build_valid" CHECK ("build" IS NULL OR "build" IN ('man','woman','child'));--> statement-breakpoint
ALTER TABLE "character_measurements" ADD CONSTRAINT "character_measurements_shirt_size_usable" CHECK ("shirt_size" IS NULL OR (btrim("shirt_size") <> '' AND length("shirt_size") <= 40));--> statement-breakpoint
ALTER TABLE "character_measurements" ADD CONSTRAINT "character_measurements_trouser_size_usable" CHECK ("trouser_size" IS NULL OR (btrim("trouser_size") <> '' AND length("trouser_size") <= 40));--> statement-breakpoint
ALTER TABLE "character_measurements" ADD CONSTRAINT "character_measurements_measured_by_usable" CHECK ("measured_by" IS NULL OR (btrim("measured_by") <> '' AND length("measured_by") <= 120));--> statement-breakpoint

ALTER TABLE "performer_measurements"
	ADD COLUMN "build" text,
	ADD COLUMN "head_cm" numeric(5,1),
	ADD COLUMN "upper_bust_cm" numeric(5,1),
	ADD COLUMN "under_bust_cm" numeric(5,1),
	ADD COLUMN "bicep_cm" numeric(5,1),
	ADD COLUMN "wrist_cm" numeric(5,1),
	ADD COLUMN "knee_cm" numeric(5,1),
	ADD COLUMN "calf_cm" numeric(5,1),
	ADD COLUMN "ankle_cm" numeric(5,1),
	ADD COLUMN "back_length_cm" numeric(5,1),
	ADD COLUMN "outseam_cm" numeric(5,1),
	ADD COLUMN "shirt_size" text,
	ADD COLUMN "trouser_size" text,
	ADD COLUMN "measured_on" date,
	ADD COLUMN "measured_by" text;--> statement-breakpoint
ALTER TABLE "performer_measurements" DROP CONSTRAINT "performer_measurements_nonnegative";--> statement-breakpoint
ALTER TABLE "performer_measurements" ADD CONSTRAINT "performer_measurements_nonnegative" CHECK (
	("height_cm" IS NULL OR "height_cm" >= 0)
	AND ("weight_kg" IS NULL OR "weight_kg" >= 0)
	AND ("chest_cm" IS NULL OR "chest_cm" >= 0)
	AND ("waist_cm" IS NULL OR "waist_cm" >= 0)
	AND ("hips_cm" IS NULL OR "hips_cm" >= 0)
	AND ("shoulder_width_cm" IS NULL OR "shoulder_width_cm" >= 0)
	AND ("sleeve_length_cm" IS NULL OR "sleeve_length_cm" >= 0)
	AND ("inseam_cm" IS NULL OR "inseam_cm" >= 0)
	AND ("neck_cm" IS NULL OR "neck_cm" >= 0)
	AND ("arm_length_cm" IS NULL OR "arm_length_cm" >= 0)
	AND ("thigh_cm" IS NULL OR "thigh_cm" >= 0)
	AND ("head_cm" IS NULL OR "head_cm" >= 0)
	AND ("upper_bust_cm" IS NULL OR "upper_bust_cm" >= 0)
	AND ("under_bust_cm" IS NULL OR "under_bust_cm" >= 0)
	AND ("bicep_cm" IS NULL OR "bicep_cm" >= 0)
	AND ("wrist_cm" IS NULL OR "wrist_cm" >= 0)
	AND ("knee_cm" IS NULL OR "knee_cm" >= 0)
	AND ("calf_cm" IS NULL OR "calf_cm" >= 0)
	AND ("ankle_cm" IS NULL OR "ankle_cm" >= 0)
	AND ("back_length_cm" IS NULL OR "back_length_cm" >= 0)
	AND ("outseam_cm" IS NULL OR "outseam_cm" >= 0)
);--> statement-breakpoint
ALTER TABLE "performer_measurements" ADD CONSTRAINT "performer_measurements_build_valid" CHECK ("build" IS NULL OR "build" IN ('man','woman','child'));--> statement-breakpoint
ALTER TABLE "performer_measurements" ADD CONSTRAINT "performer_measurements_shirt_size_usable" CHECK ("shirt_size" IS NULL OR (btrim("shirt_size") <> '' AND length("shirt_size") <= 40));--> statement-breakpoint
ALTER TABLE "performer_measurements" ADD CONSTRAINT "performer_measurements_trouser_size_usable" CHECK ("trouser_size" IS NULL OR (btrim("trouser_size") <> '' AND length("trouser_size") <= 40));--> statement-breakpoint
ALTER TABLE "performer_measurements" ADD CONSTRAINT "performer_measurements_measured_by_usable" CHECK ("measured_by" IS NULL OR (btrim("measured_by") <> '' AND length("measured_by") <= 120));--> statement-breakpoint

ALTER TABLE "specification_poms"
	ADD COLUMN "value_source" text,
	ADD COLUMN "tolerance_source" text;--> statement-breakpoint
ALTER TABLE "specification_poms" ADD CONSTRAINT "specification_poms_value_source_valid" CHECK ("value_source" IS NULL OR "value_source" IN ('typed','sketch','preset','projection','copied'));--> statement-breakpoint
ALTER TABLE "specification_poms" ADD CONSTRAINT "specification_poms_tolerance_source_valid" CHECK ("tolerance_source" IS NULL OR "tolerance_source" IN ('house','block','fabric','fitting','typed'));--> statement-breakpoint

CREATE TABLE "tailor_request_measurements" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"request_id" uuid NOT NULL,
	"character_id" uuid,
	"character_name" text NOT NULL,
	"numbers" jsonb NOT NULL,
	"build" text,
	"measured_on" date,
	"measured_by" text,
	"supersedes_id" uuid,
	"captured_by" uuid NOT NULL,
	"captured_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "trm_numbers_object" CHECK ("numbers" IS NOT NULL AND jsonb_typeof("numbers") = 'object'),
	CONSTRAINT "trm_build_valid" CHECK ("build" IS NULL OR "build" IN ('man','woman','child')),
	CONSTRAINT "trm_name_usable" CHECK (btrim("character_name") <> '' AND length("character_name") <= 200),
	CONSTRAINT "trm_measured_by_usable" CHECK ("measured_by" IS NULL OR (btrim("measured_by") <> '' AND length("measured_by") <= 120))
);--> statement-breakpoint
ALTER TABLE "tailor_request_measurements" ADD CONSTRAINT "tailor_request_measurements_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "tailor_request_measurements" ADD CONSTRAINT "tailor_request_measurements_request_id_fk" FOREIGN KEY ("request_id") REFERENCES "tailor_requests"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "tailor_request_measurements" ADD CONSTRAINT "tailor_request_measurements_character_id_fk" FOREIGN KEY ("character_id") REFERENCES "characters"("id") ON DELETE set null;--> statement-breakpoint
ALTER TABLE "tailor_request_measurements" ADD CONSTRAINT "tailor_request_measurements_supersedes_id_fk" FOREIGN KEY ("supersedes_id") REFERENCES "tailor_request_measurements"("id");--> statement-breakpoint
ALTER TABLE "tailor_request_measurements" ADD CONSTRAINT "tailor_request_measurements_captured_by_users_id_fk" FOREIGN KEY ("captured_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
CREATE INDEX "tailor_request_measurements_request" ON "tailor_request_measurements" ("request_id","captured_at");--> statement-breakpoint
CREATE INDEX "tailor_request_measurements_org" ON "tailor_request_measurements" ("org_id");--> statement-breakpoint
ALTER TABLE "tailor_request_measurements" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "tailor_request_measurements" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "tailor_request_measurements_org_isolation" ON "tailor_request_measurements" FOR ALL USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint
-- The one UPDATE a snapshot accepts is the foreign key's own: the character was
-- removed, so `character_id` goes to NULL and nothing else moves. Compared as
-- whole rows less that one column, so no other column can ride along with it.
CREATE OR REPLACE FUNCTION app.tailor_request_measurements_append_only() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE'
     AND OLD.character_id IS NOT NULL AND NEW.character_id IS NULL
     AND (to_jsonb(NEW) - 'character_id') = (to_jsonb(OLD) - 'character_id') THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'tailor_request_measurements is append-only: % refused — a correction is a new row with supersedes_id', TG_OP
    USING ERRCODE = 'check_violation', CONSTRAINT = 'tailor_request_measurements_append_only';
END;
$$;--> statement-breakpoint
CREATE TRIGGER "tailor_request_measurements_append_only" BEFORE UPDATE ON "tailor_request_measurements"
  FOR EACH ROW EXECUTE FUNCTION app.tailor_request_measurements_append_only();
