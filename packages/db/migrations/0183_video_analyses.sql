-- 0183 · sir's 7 December Video Analysis (Content Studio → Video Analysis).
--
-- His module takes a video, its transcript, and from them an analysis, the
-- people who speak, the garments in it and a new script. It is studio-level:
-- no production and no script of the production's. One row is one analysis,
-- saved for the team and opened again from the page.
--
--   title         his "Title (optional)"; NULL when nobody gave one
--   source_kind   none | file | youtube: no video yet, a file played in the
--                 browser, or a YouTube link shown as an embed
--   youtube_id    the video's eleven-character id, never a whole link
--   file_name     the uploaded file's NAME only. The video itself is never
--                 stored: his page plays it in the browser and uploads nothing,
--                 so neither does this one. No path is admitted
--   transcript    the text, as typed, pasted or imported; '' when there is none
--   analysis      the model's analysis, {"result": …, "by": …}: what it wrote,
--                 and which model wrote it, when, about which transcript (its
--                 sha256). Written only by the API, after the model answered
--   speakers      the model's estimate of who speaks, the same shape. The
--                 speakers COUNTED from the transcript's own labels are not
--                 stored: they are counted from the text each time it is read
--   garments      the garments a model saw on screen, the same shape. NULL
--                 until the app's models can read pictures: packages/llm has no
--                 image input on 9 December 2026, so nothing writes it yet. The
--                 garments MENTIONED are counted from the transcript each time
--   script        the script, written by a model or by a person, and editable
--   script_by     who wrote the script: NULL for a person, or the model, when,
--                 in which format, and whether a person has edited it since
--   format        his nine output formats
--   remarks       his "Your remarks": what to make of the video
--
-- Every CHECK decides its NULL first (CLAUDE.md: a CHECK passes on UNKNOWN).
-- The jsonb columns are judged through CASE on jsonb_typeof, so a non-object
-- is FALSE rather than an error, and each key is compared with IS NOT DISTINCT
-- FROM, which is total.

CREATE TABLE "video_analyses" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"title" text,
	"source_kind" text DEFAULT 'none' NOT NULL,
	"youtube_id" text,
	"file_name" text,
	"transcript" text DEFAULT '' NOT NULL,
	"analysis" jsonb,
	"speakers" jsonb,
	"garments" jsonb,
	"script" text,
	"script_by" jsonb,
	"format" text DEFAULT 'Web series episode' NOT NULL,
	"remarks" text,
	"created_by" uuid NOT NULL,
	"updated_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "video_analyses_title_usable" CHECK ("title" IS NULL OR (btrim("title") <> '' AND length("title") <= 200)),
	CONSTRAINT "video_analyses_source_kind_known" CHECK ("source_kind" IS NOT NULL AND "source_kind" IN ('none', 'file', 'youtube')),
	CONSTRAINT "video_analyses_youtube_id_shape" CHECK ("youtube_id" IS NULL OR "youtube_id" ~ '^[A-Za-z0-9_-]{11}$'),
	CONSTRAINT "video_analyses_file_name_usable" CHECK ("file_name" IS NULL OR (btrim("file_name") <> '' AND length("file_name") <= 255 AND "file_name" !~ '[/\\]')),
	CONSTRAINT "video_analyses_source_whole" CHECK (
		"source_kind" IS NOT NULL
		AND ("source_kind" = 'youtube') = ("youtube_id" IS NOT NULL)
		AND ("source_kind" = 'file') = ("file_name" IS NOT NULL)),
	CONSTRAINT "video_analyses_transcript_size" CHECK ("transcript" IS NOT NULL AND length("transcript") <= 200000),
	CONSTRAINT "video_analyses_analysis_shape" CHECK ("analysis" IS NULL OR CASE
		WHEN jsonb_typeof("analysis") = 'object' THEN
			jsonb_typeof("analysis" -> 'result') IS NOT DISTINCT FROM 'object'
			AND jsonb_typeof("analysis" -> 'by') IS NOT DISTINCT FROM 'object'
			AND octet_length("analysis"::text) <= 200000
		ELSE false END),
	CONSTRAINT "video_analyses_speakers_shape" CHECK ("speakers" IS NULL OR CASE
		WHEN jsonb_typeof("speakers") = 'object' THEN
			jsonb_typeof("speakers" -> 'result') IS NOT DISTINCT FROM 'object'
			AND jsonb_typeof("speakers" -> 'by') IS NOT DISTINCT FROM 'object'
			AND octet_length("speakers"::text) <= 200000
		ELSE false END),
	CONSTRAINT "video_analyses_garments_shape" CHECK ("garments" IS NULL OR CASE
		WHEN jsonb_typeof("garments") = 'object' THEN
			jsonb_typeof("garments" -> 'result') IS NOT DISTINCT FROM 'object'
			AND jsonb_typeof("garments" -> 'by') IS NOT DISTINCT FROM 'object'
			AND octet_length("garments"::text) <= 200000
		ELSE false END),
	CONSTRAINT "video_analyses_script_usable" CHECK ("script" IS NULL OR (btrim("script") <> '' AND length("script") <= 100000)),
	CONSTRAINT "video_analyses_script_by_shape" CHECK ("script_by" IS NULL OR CASE
		WHEN jsonb_typeof("script_by") = 'object' THEN
			jsonb_typeof("script_by" -> 'model') IS NOT DISTINCT FROM 'string'
			AND jsonb_typeof("script_by" -> 'at') IS NOT DISTINCT FROM 'string'
			AND jsonb_typeof("script_by" -> 'edited') IS NOT DISTINCT FROM 'boolean'
		ELSE false END),
	CONSTRAINT "video_analyses_script_by_needs_script" CHECK ("script" IS NOT NULL OR "script_by" IS NULL),
	CONSTRAINT "video_analyses_format_known" CHECK ("format" IS NOT NULL AND "format" IN (
		'Web series episode', 'Song', 'Short film', 'Ad film', 'Podcast episode', 'Reel / short', 'Stage play',
		'Documentary narration', 'Custom')),
	CONSTRAINT "video_analyses_remarks_usable" CHECK ("remarks" IS NULL OR (btrim("remarks") <> '' AND length("remarks") <= 4000))
);--> statement-breakpoint
ALTER TABLE "video_analyses" ADD CONSTRAINT "video_analyses_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "video_analyses" ADD CONSTRAINT "video_analyses_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
ALTER TABLE "video_analyses" ADD CONSTRAINT "video_analyses_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
CREATE INDEX "video_analyses_org_idx" ON "video_analyses" ("org_id", "updated_at");--> statement-breakpoint
ALTER TABLE "video_analyses" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "video_analyses" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "video_analyses_org_isolation" ON "video_analyses" FOR ALL USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());
