-- 0144 — THE MEASUREMENT LIBRARY'S FOLDER CARD (the teacher's design, 29 November 2026).
--
-- The person's page becomes a folder with four tabs — Profile, Front & back,
-- Tops and Bottoms — each measuring tab drawn on a photograph with every
-- measurement marked on it. Five of those measurements were not held:
--
--   high point shoulder to ankle, high waist round, low waist round, neck
--   depth and half crotch length,
--
-- on both measurement tables, in centimetres like the rest. As with 0131's and
-- 0142's, the API writes them only when a request names them
-- (body/measurement-columns.ts `mentions`), so a screen that does not know
-- them never clears them. The nonnegative CHECK is replaced by one naming them
-- too, under its old name, so its tests and AUDITED entry hold; every arm says
-- `IS NULL OR` first.
ALTER TABLE "character_measurements"
	ADD COLUMN "shoulder_to_ankle_cm" numeric(5,1),
	ADD COLUMN "high_waist_cm" numeric(5,1),
	ADD COLUMN "low_waist_cm" numeric(5,1),
	ADD COLUMN "neck_depth_cm" numeric(5,1),
	ADD COLUMN "half_crotch_cm" numeric(5,1);--> statement-breakpoint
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
	AND ("body_length_cm" IS NULL OR "body_length_cm" >= 0)
	AND ("nape_to_waist_cm" IS NULL OR "nape_to_waist_cm" >= 0)
	AND ("front_waist_length_cm" IS NULL OR "front_waist_length_cm" >= 0)
	AND ("armhole_cm" IS NULL OR "armhole_cm" >= 0)
	AND ("elbow_cm" IS NULL OR "elbow_cm" >= 0)
	AND ("lower_thigh_cm" IS NULL OR "lower_thigh_cm" >= 0)
	AND ("crotch_depth_cm" IS NULL OR "crotch_depth_cm" >= 0)
	AND ("trouser_length_cm" IS NULL OR "trouser_length_cm" >= 0)
	AND ("shoulder_to_ankle_cm" IS NULL OR "shoulder_to_ankle_cm" >= 0)
	AND ("high_waist_cm" IS NULL OR "high_waist_cm" >= 0)
	AND ("low_waist_cm" IS NULL OR "low_waist_cm" >= 0)
	AND ("neck_depth_cm" IS NULL OR "neck_depth_cm" >= 0)
	AND ("half_crotch_cm" IS NULL OR "half_crotch_cm" >= 0)
);--> statement-breakpoint
ALTER TABLE "performer_measurements"
	ADD COLUMN "shoulder_to_ankle_cm" numeric(5,1),
	ADD COLUMN "high_waist_cm" numeric(5,1),
	ADD COLUMN "low_waist_cm" numeric(5,1),
	ADD COLUMN "neck_depth_cm" numeric(5,1),
	ADD COLUMN "half_crotch_cm" numeric(5,1);--> statement-breakpoint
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
	AND ("body_length_cm" IS NULL OR "body_length_cm" >= 0)
	AND ("nape_to_waist_cm" IS NULL OR "nape_to_waist_cm" >= 0)
	AND ("front_waist_length_cm" IS NULL OR "front_waist_length_cm" >= 0)
	AND ("armhole_cm" IS NULL OR "armhole_cm" >= 0)
	AND ("elbow_cm" IS NULL OR "elbow_cm" >= 0)
	AND ("lower_thigh_cm" IS NULL OR "lower_thigh_cm" >= 0)
	AND ("crotch_depth_cm" IS NULL OR "crotch_depth_cm" >= 0)
	AND ("trouser_length_cm" IS NULL OR "trouser_length_cm" >= 0)
	AND ("shoulder_to_ankle_cm" IS NULL OR "shoulder_to_ankle_cm" >= 0)
	AND ("high_waist_cm" IS NULL OR "high_waist_cm" >= 0)
	AND ("low_waist_cm" IS NULL OR "low_waist_cm" >= 0)
	AND ("neck_depth_cm" IS NULL OR "neck_depth_cm" >= 0)
	AND ("half_crotch_cm" IS NULL OR "half_crotch_cm" >= 0)
);
