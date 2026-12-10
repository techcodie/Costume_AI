-- 0188 · sir's 10 December Video Analysis: name the characters, mark the
-- scenes, keep frames of the video with the garments a person tags in them,
-- and sort them into scene boards, a mood board and a wish list.
--
-- His page is "sample data only": a made-up film whose analysis and garment
-- tags are simulated. Nothing here is simulated. Every row is something a
-- person did on the page, and every column says so:
--
--   video_analysis_names    the name a person gave a speaker. `label` is the
--                           speaker's label exactly as the transcript writes it
--                           ("SPEAKER 01: …") — the speaker's identity on the
--                           page — and `name` is shown in its place in every
--                           tab. The transcript itself is never rewritten.
--                           Clearing a name deletes the row.
--   video_analysis_scenes   a scene a person marked: where it starts in the
--                           video, in milliseconds, and its title. A scene runs
--                           to the next one's start. The app does not split a
--                           video into scenes by itself; nothing writes a row
--                           here but a person's "Mark a scene here".
--                 board_at  when a costume board was made for the scene; NULL
--                           until somebody made one
--   video_analysis_frames   a frame of the video captured IN THE BROWSER (a
--                           video element drawn onto a canvas) and uploaded as
--                           one of the studio's pictures (`org_files`, kind
--                           picture). The video itself is still never stored.
--                 at_ms     where in the video it was captured
--                 speaker_label  who is in it: a transcript label, set by a
--                           person (the page offers the speaker of the line at
--                           that moment). NULL until somebody says
--                 look      the character's look number, 1 to 12, set by a
--                           person. NULL until somebody says
--                 garments  the garments a PERSON tagged, each {category,
--                           type?, colour?, pattern?, fabric?}: his five
--                           categories, the rest words of up to 40 characters.
--                           No model reads the picture (packages/llm sends no
--                           images), so there is no confidence column: a
--                           confidence nobody measured is not written down
--                 era, remark   a person's words; NULL when none
--                 pushed_at when it was pushed to the mood board; NULL when it
--                           is not on it
--   video_analysis_wish_folders / _items   his wish list: folders of scenes
--                           and frames, one place each per analysis. A folder
--                           is named once per analysis, whatever its case.
--
-- WHY NOT THE APP'S MOOD BOARDS OR WISH LIST: `moodboards` (0073) belong to a
-- production — a character's or a costume's — and a video analysis belongs to
-- no production. The Wish list (0186) is a list of things to buy, read from
-- the studio's saved products with their prices. A frame of a video is
-- neither, and making it one would change what those pages mean.
--
-- Every reference inside one analysis is a composite key on (id, analysis_id),
-- so a wish item cannot name another analysis's scene or frame, whatever the
-- API does. Every CHECK decides its NULL first (CLAUDE.md: a CHECK passes on
-- UNKNOWN).

CREATE OR REPLACE FUNCTION app.video_frame_garments_valid(g jsonb) RETURNS boolean
LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE WHEN jsonb_typeof(g) IS DISTINCT FROM 'array' THEN false
    ELSE jsonb_array_length(g) <= 12 AND NOT EXISTS (
      SELECT 1 FROM jsonb_array_elements(g) AS e(v)
      -- CASE, so jsonb_object_keys never sees a non-object (OR does not promise an order).
      WHERE CASE WHEN jsonb_typeof(e.v) IS DISTINCT FROM 'object' THEN true
        ELSE EXISTS (SELECT 1 FROM jsonb_object_keys(e.v) AS k(name) WHERE k.name NOT IN ('category', 'type', 'colour', 'pattern', 'fabric'))
          OR (e.v ->> 'category' IN ('Top', 'Bottom', 'Outerwear', 'Footwear', 'Accessory')) IS DISTINCT FROM true
          OR EXISTS (
            SELECT 1 FROM jsonb_each(e.v) AS f(name, value)
            WHERE f.name <> 'category'
              AND (jsonb_typeof(f.value) = 'string' AND length(btrim(f.value #>> '{}')) BETWEEN 1 AND 40) IS DISTINCT FROM true) END)
  END
$$;--> statement-breakpoint

CREATE TABLE "video_analysis_names" (
	"analysis_id" uuid NOT NULL,
	"org_id" uuid NOT NULL,
	"label" text NOT NULL,
	"name" text NOT NULL,
	"updated_by" uuid NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "video_analysis_names_pk" PRIMARY KEY ("analysis_id", "label"),
	CONSTRAINT "video_analysis_names_label_usable" CHECK ("label" IS NOT NULL AND btrim("label") <> '' AND length("label") <= 40),
	CONSTRAINT "video_analysis_names_name_usable" CHECK ("name" IS NOT NULL AND btrim("name") <> '' AND length("name") <= 80)
);--> statement-breakpoint

CREATE TABLE "video_analysis_scenes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"analysis_id" uuid NOT NULL,
	"start_ms" integer NOT NULL,
	"title" text NOT NULL,
	"board_at" timestamp with time zone,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "video_analysis_scenes_start_range" CHECK ("start_ms" IS NOT NULL AND "start_ms" >= 0 AND "start_ms" <= 86400000),
	CONSTRAINT "video_analysis_scenes_title_usable" CHECK ("title" IS NOT NULL AND btrim("title") <> '' AND length("title") <= 120)
);--> statement-breakpoint

CREATE TABLE "video_analysis_frames" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"analysis_id" uuid NOT NULL,
	"file_id" uuid NOT NULL,
	"at_ms" integer NOT NULL,
	"speaker_label" text,
	"look" smallint,
	"garments" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"era" text,
	"remark" text,
	"pushed_at" timestamp with time zone,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "video_analysis_frames_at_range" CHECK ("at_ms" IS NOT NULL AND "at_ms" >= 0 AND "at_ms" <= 86400000),
	CONSTRAINT "video_analysis_frames_speaker_usable" CHECK ("speaker_label" IS NULL OR (btrim("speaker_label") <> '' AND length("speaker_label") <= 40)),
	CONSTRAINT "video_analysis_frames_look_range" CHECK ("look" IS NULL OR "look" BETWEEN 1 AND 12),
	CONSTRAINT "video_analysis_frames_garments_valid" CHECK ("garments" IS NOT NULL AND app.video_frame_garments_valid("garments")),
	CONSTRAINT "video_analysis_frames_era_usable" CHECK ("era" IS NULL OR (btrim("era") <> '' AND length("era") <= 40)),
	CONSTRAINT "video_analysis_frames_remark_usable" CHECK ("remark" IS NULL OR (btrim("remark") <> '' AND length("remark") <= 1000))
);--> statement-breakpoint

CREATE TABLE "video_analysis_wish_folders" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"analysis_id" uuid NOT NULL,
	"name" text NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "video_analysis_wish_folders_name_usable" CHECK ("name" IS NOT NULL AND btrim("name") <> '' AND length("name") <= 60)
);--> statement-breakpoint

CREATE TABLE "video_analysis_wish_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"analysis_id" uuid NOT NULL,
	"folder_id" uuid NOT NULL,
	"scene_id" uuid,
	"frame_id" uuid,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	-- A scene or a frame, never both and never neither. IS NULL is total, so the comparison is too.
	CONSTRAINT "video_analysis_wish_items_one_thing" CHECK (("scene_id" IS NULL) <> ("frame_id" IS NULL))
);--> statement-breakpoint

-- The composite keys every reference inside one analysis goes through.
CREATE UNIQUE INDEX "video_analysis_scenes_id_analysis" ON "video_analysis_scenes" ("id", "analysis_id");--> statement-breakpoint
CREATE UNIQUE INDEX "video_analysis_frames_id_analysis" ON "video_analysis_frames" ("id", "analysis_id");--> statement-breakpoint
CREATE UNIQUE INDEX "video_analysis_wish_folders_id_analysis" ON "video_analysis_wish_folders" ("id", "analysis_id");--> statement-breakpoint
-- One scene starts at one place; one folder name per analysis, whatever its case; one place in the wish list per thing.
CREATE UNIQUE INDEX "video_analysis_scenes_one_start" ON "video_analysis_scenes" ("analysis_id", "start_ms");--> statement-breakpoint
CREATE UNIQUE INDEX "video_analysis_wish_folders_one_name" ON "video_analysis_wish_folders" ("analysis_id", lower(btrim("name")));--> statement-breakpoint
CREATE UNIQUE INDEX "video_analysis_wish_items_one_scene" ON "video_analysis_wish_items" ("analysis_id", "scene_id") WHERE "scene_id" IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "video_analysis_wish_items_one_frame" ON "video_analysis_wish_items" ("analysis_id", "frame_id") WHERE "frame_id" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "video_analysis_frames_analysis_idx" ON "video_analysis_frames" ("analysis_id", "at_ms");--> statement-breakpoint
CREATE INDEX "video_analysis_frames_file_idx" ON "video_analysis_frames" ("file_id");--> statement-breakpoint

ALTER TABLE "video_analysis_names" ADD CONSTRAINT "video_analysis_names_analysis_fk" FOREIGN KEY ("analysis_id") REFERENCES "video_analyses"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "video_analysis_names" ADD CONSTRAINT "video_analysis_names_org_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "video_analysis_names" ADD CONSTRAINT "video_analysis_names_updated_by_fk" FOREIGN KEY ("updated_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint

ALTER TABLE "video_analysis_scenes" ADD CONSTRAINT "video_analysis_scenes_analysis_fk" FOREIGN KEY ("analysis_id") REFERENCES "video_analyses"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "video_analysis_scenes" ADD CONSTRAINT "video_analysis_scenes_org_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "video_analysis_scenes" ADD CONSTRAINT "video_analysis_scenes_created_by_fk" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint

ALTER TABLE "video_analysis_frames" ADD CONSTRAINT "video_analysis_frames_analysis_fk" FOREIGN KEY ("analysis_id") REFERENCES "video_analyses"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "video_analysis_frames" ADD CONSTRAINT "video_analysis_frames_org_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
-- A picture still used by a frame is not deleted from under it: the files route answers 409.
ALTER TABLE "video_analysis_frames" ADD CONSTRAINT "video_analysis_frames_file_fk" FOREIGN KEY ("file_id") REFERENCES "org_files"("id") ON DELETE restrict;--> statement-breakpoint
ALTER TABLE "video_analysis_frames" ADD CONSTRAINT "video_analysis_frames_created_by_fk" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint

ALTER TABLE "video_analysis_wish_folders" ADD CONSTRAINT "video_analysis_wish_folders_analysis_fk" FOREIGN KEY ("analysis_id") REFERENCES "video_analyses"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "video_analysis_wish_folders" ADD CONSTRAINT "video_analysis_wish_folders_org_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "video_analysis_wish_folders" ADD CONSTRAINT "video_analysis_wish_folders_created_by_fk" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint

ALTER TABLE "video_analysis_wish_items" ADD CONSTRAINT "video_analysis_wish_items_analysis_fk" FOREIGN KEY ("analysis_id") REFERENCES "video_analyses"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "video_analysis_wish_items" ADD CONSTRAINT "video_analysis_wish_items_org_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "video_analysis_wish_items" ADD CONSTRAINT "video_analysis_wish_items_folder_fk" FOREIGN KEY ("folder_id", "analysis_id") REFERENCES "video_analysis_wish_folders"("id", "analysis_id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "video_analysis_wish_items" ADD CONSTRAINT "video_analysis_wish_items_scene_fk" FOREIGN KEY ("scene_id", "analysis_id") REFERENCES "video_analysis_scenes"("id", "analysis_id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "video_analysis_wish_items" ADD CONSTRAINT "video_analysis_wish_items_frame_fk" FOREIGN KEY ("frame_id", "analysis_id") REFERENCES "video_analysis_frames"("id", "analysis_id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "video_analysis_wish_items" ADD CONSTRAINT "video_analysis_wish_items_created_by_fk" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint

ALTER TABLE "video_analysis_names" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "video_analysis_names" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "video_analysis_names_org_isolation" ON "video_analysis_names" FOR ALL USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint
ALTER TABLE "video_analysis_scenes" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "video_analysis_scenes" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "video_analysis_scenes_org_isolation" ON "video_analysis_scenes" FOR ALL USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint
ALTER TABLE "video_analysis_frames" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "video_analysis_frames" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "video_analysis_frames_org_isolation" ON "video_analysis_frames" FOR ALL USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint
ALTER TABLE "video_analysis_wish_folders" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "video_analysis_wish_folders" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "video_analysis_wish_folders_org_isolation" ON "video_analysis_wish_folders" FOR ALL USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint
ALTER TABLE "video_analysis_wish_items" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "video_analysis_wish_items" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "video_analysis_wish_items_org_isolation" ON "video_analysis_wish_items" FOR ALL USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());
