CREATE TABLE "character_aliases" (
	"org_id" uuid NOT NULL,
	"character_id" uuid NOT NULL,
	"alias" text NOT NULL,
	"source" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "character_aliases_character_id_alias_pk" PRIMARY KEY("character_id","alias"),
	CONSTRAINT "character_aliases_source_valid" CHECK ("character_aliases"."source" in ('parser','llm','user'))
);
--> statement-breakpoint
CREATE TABLE "characters" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"normalized" text NOT NULL,
	"canonical_name" text NOT NULL,
	"is_from_cast_input" boolean DEFAULT false NOT NULL,
	"first_scene_id" uuid,
	"scene_count" integer DEFAULT 0 NOT NULL,
	"speaking_scene_count" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "jobs_audit" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"script_id" uuid,
	"queue" text NOT NULL,
	"job_id" text NOT NULL,
	"status" text NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"error" jsonb,
	"trace_id" text,
	"ts" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "memberships" (
	"org_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"role" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "memberships_org_id_user_id_pk" PRIMARY KEY("org_id","user_id"),
	CONSTRAINT "memberships_role_valid" CHECK ("memberships"."role" in ('owner', 'admin', 'designer', 'viewer'))
);
--> statement-breakpoint
CREATE TABLE "orgs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"name" text NOT NULL,
	"plan" text DEFAULT 'free' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "orgs_org_id_is_self" CHECK ("orgs"."org_id" = "orgs"."id")
);
--> statement-breakpoint
CREATE TABLE "projects" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"title" text NOT NULL,
	"production_house" text,
	"format" text,
	"genre" text[],
	"cast_input" text[],
	"songs_count" integer,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "scene_analyses" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"scene_id" uuid NOT NULL,
	"provider" text NOT NULL,
	"model" text NOT NULL,
	"prompt_version" text NOT NULL,
	"input_hash" text NOT NULL,
	"present_characters" text[] DEFAULT '{}'::text[] NOT NULL,
	"background_count" integer DEFAULT 0 NOT NULL,
	"setting_type" text,
	"weather" text,
	"continuity_notes" text[] DEFAULT '{}'::text[] NOT NULL,
	"costume_brief" text,
	"mood_tag" text,
	"mood_label" text,
	"mood_confidence" numeric(4, 3),
	"mood_applicable" boolean DEFAULT true NOT NULL,
	"tokens_in" integer,
	"tokens_out" integer,
	"cost_usd" numeric(12, 8),
	"latency_ms" integer,
	"is_current" boolean DEFAULT true NOT NULL,
	"status" text DEFAULT 'ok' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "scene_analyses_mood_tag_valid" CHECK ("scene_analyses"."mood_tag" is null or "scene_analyses"."mood_tag" in ('intense','action','romantic','tense','peaceful','melancholic','laughter')),
	CONSTRAINT "scene_analyses_mood_applicable" CHECK ("scene_analyses"."mood_applicable" or "scene_analyses"."mood_tag" is null),
	CONSTRAINT "scene_analyses_confidence_range" CHECK ("scene_analyses"."mood_confidence" is null or ("scene_analyses"."mood_confidence" >= 0 and "scene_analyses"."mood_confidence" <= 1)),
	CONSTRAINT "scene_analyses_status_valid" CHECK ("scene_analyses"."status" in ('ok','failed','budget_exceeded'))
);
--> statement-breakpoint
CREATE TABLE "scene_characters" (
	"org_id" uuid NOT NULL,
	"scene_id" uuid NOT NULL,
	"character_id" uuid NOT NULL,
	"cue" text NOT NULL,
	"speaking" boolean NOT NULL,
	"physically_present" boolean NOT NULL,
	"extensions" text[] DEFAULT '{}'::text[] NOT NULL,
	"line_count" integer DEFAULT 0 NOT NULL,
	"first_line_index" integer,
	"prominence" text,
	"source" text DEFAULT 'parser' NOT NULL,
	CONSTRAINT "scene_characters_scene_id_character_id_pk" PRIMARY KEY("scene_id","character_id"),
	CONSTRAINT "scene_characters_source_valid" CHECK ("scene_characters"."source" in ('parser','llm','user')),
	CONSTRAINT "scene_characters_prominence_valid" CHECK ("scene_characters"."prominence" is null or "scene_characters"."prominence" in ('lead','supporting','background'))
);
--> statement-breakpoint
CREATE TABLE "scenes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"script_id" uuid NOT NULL,
	"scene_index" integer NOT NULL,
	"order_key" numeric(30, 15) NOT NULL,
	"display_number" text,
	"fingerprint" text NOT NULL,
	"slug_fingerprint" text NOT NULL,
	"slug_occurrence" integer NOT NULL,
	"slug" text NOT NULL,
	"int_ext" text,
	"location_parts" text[] NOT NULL,
	"location" text GENERATED ALWAYS AS (location_parts[1]) STORED,
	"location_raw" text,
	"time_of_day" text,
	"time_of_day_raw" text,
	"time_of_day_inherited" boolean DEFAULT false NOT NULL,
	"intercut_with" text[] DEFAULT '{}'::text[] NOT NULL,
	"scene_kind" text DEFAULT 'standard' NOT NULL,
	"omitted" boolean DEFAULT false NOT NULL,
	"revision_marked" boolean DEFAULT false NOT NULL,
	"page_start" integer,
	"page_start_offset" numeric(6, 5),
	"page_end" integer,
	"page_end_offset" numeric(6, 5),
	"printed_page_start" text,
	"printed_page_end" text,
	"eighths" integer,
	"eighths_source" text,
	"body" text NOT NULL,
	"char_start" integer,
	"char_end" integer,
	"boundary_rule_id" text NOT NULL,
	"confidence" numeric(4, 3),
	"user_overrides" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"origin" text DEFAULT 'parsed' NOT NULL,
	"merged_from" uuid[],
	"status" text DEFAULT 'draft' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "scenes_int_ext_valid" CHECK ("scenes"."int_ext" is null or "scenes"."int_ext" in ('INT','EXT','INT/EXT','EST')),
	CONSTRAINT "scenes_kind_valid" CHECK ("scenes"."scene_kind" in ('standard','montage','series_of_shots','intercut')),
	CONSTRAINT "scenes_eighths_source_valid" CHECK ("scenes"."eighths_source" is null or "scenes"."eighths_source" in ('measured','estimated')),
	CONSTRAINT "scenes_eighths_min" CHECK ("scenes"."eighths" is null or "scenes"."eighths" >= 1),
	CONSTRAINT "scenes_origin_valid" CHECK ("scenes"."origin" in ('parsed','manual','merged')),
	CONSTRAINT "scenes_status_valid" CHECK ("scenes"."status" in ('draft','analyzed','approved','pending','failed')),
	CONSTRAINT "scenes_eighths_needs_source" CHECK (("scenes"."eighths" is null) = ("scenes"."eighths_source" is null))
);
--> statement-breakpoint
CREATE TABLE "scripts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"filename" text,
	"mime" text,
	"byte_size" integer,
	"sha256" text NOT NULL,
	"storage_key" text,
	"source_format" text NOT NULL,
	"parser_version" text NOT NULL,
	"normalized_text" text,
	"parse_profile" jsonb,
	"revision" jsonb,
	"parse_stats" jsonb,
	"page_count" integer,
	"scene_count" integer,
	"truncated" boolean DEFAULT false NOT NULL,
	"warnings" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"error" jsonb,
	"status" text DEFAULT 'uploaded' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "scripts_status_valid" CHECK ("scripts"."status" in ('uploaded','extracting','parsing','analyzing','ready','failed')),
	CONSTRAINT "scripts_source_format_valid" CHECK ("scripts"."source_format" in ('fdx','fountain','pdf','text'))
);
--> statement-breakpoint
CREATE TABLE "usage_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"tokens_in" integer,
	"tokens_out" integer,
	"cost_usd" numeric(12, 8),
	"ts" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"email" text NOT NULL,
	"display_name" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "character_aliases" ADD CONSTRAINT "character_aliases_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."orgs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "character_aliases" ADD CONSTRAINT "character_aliases_character_id_characters_id_fk" FOREIGN KEY ("character_id") REFERENCES "public"."characters"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "characters" ADD CONSTRAINT "characters_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."orgs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "characters" ADD CONSTRAINT "characters_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "characters" ADD CONSTRAINT "characters_first_scene_id_scenes_id_fk" FOREIGN KEY ("first_scene_id") REFERENCES "public"."scenes"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "jobs_audit" ADD CONSTRAINT "jobs_audit_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."orgs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "jobs_audit" ADD CONSTRAINT "jobs_audit_script_id_scripts_id_fk" FOREIGN KEY ("script_id") REFERENCES "public"."scripts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "memberships" ADD CONSTRAINT "memberships_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."orgs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "memberships" ADD CONSTRAINT "memberships_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "projects" ADD CONSTRAINT "projects_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."orgs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "projects" ADD CONSTRAINT "projects_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scene_analyses" ADD CONSTRAINT "scene_analyses_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."orgs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scene_analyses" ADD CONSTRAINT "scene_analyses_scene_id_scenes_id_fk" FOREIGN KEY ("scene_id") REFERENCES "public"."scenes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scene_characters" ADD CONSTRAINT "scene_characters_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."orgs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scene_characters" ADD CONSTRAINT "scene_characters_scene_id_scenes_id_fk" FOREIGN KEY ("scene_id") REFERENCES "public"."scenes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scene_characters" ADD CONSTRAINT "scene_characters_character_id_characters_id_fk" FOREIGN KEY ("character_id") REFERENCES "public"."characters"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scenes" ADD CONSTRAINT "scenes_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."orgs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scenes" ADD CONSTRAINT "scenes_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scenes" ADD CONSTRAINT "scenes_script_id_scripts_id_fk" FOREIGN KEY ("script_id") REFERENCES "public"."scripts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scripts" ADD CONSTRAINT "scripts_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."orgs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scripts" ADD CONSTRAINT "scripts_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "usage_events" ADD CONSTRAINT "usage_events_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."orgs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "character_aliases_org_idx" ON "character_aliases" USING btree ("org_id");--> statement-breakpoint
CREATE INDEX "characters_org_idx" ON "characters" USING btree ("org_id");--> statement-breakpoint
CREATE UNIQUE INDEX "characters_project_normalized_key" ON "characters" USING btree ("project_id","normalized");--> statement-breakpoint
CREATE INDEX "jobs_audit_org_idx" ON "jobs_audit" USING btree ("org_id");--> statement-breakpoint
CREATE INDEX "jobs_audit_script_idx" ON "jobs_audit" USING btree ("script_id");--> statement-breakpoint
CREATE INDEX "memberships_user_idx" ON "memberships" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "projects_org_idx" ON "projects" USING btree ("org_id");--> statement-breakpoint
CREATE INDEX "scene_analyses_org_idx" ON "scene_analyses" USING btree ("org_id");--> statement-breakpoint
CREATE INDEX "scene_analyses_scene_idx" ON "scene_analyses" USING btree ("scene_id");--> statement-breakpoint
CREATE UNIQUE INDEX "scene_analyses_one_current" ON "scene_analyses" USING btree ("scene_id") WHERE "scene_analyses"."is_current";--> statement-breakpoint
CREATE INDEX "scene_characters_org_idx" ON "scene_characters" USING btree ("org_id");--> statement-breakpoint
CREATE INDEX "scene_characters_character_idx" ON "scene_characters" USING btree ("character_id");--> statement-breakpoint
CREATE INDEX "scenes_org_idx" ON "scenes" USING btree ("org_id");--> statement-breakpoint
CREATE INDEX "scenes_script_order_idx" ON "scenes" USING btree ("script_id","order_key");--> statement-breakpoint
CREATE INDEX "scenes_fingerprint_idx" ON "scenes" USING btree ("script_id","fingerprint");--> statement-breakpoint
CREATE INDEX "scenes_slug_match_idx" ON "scenes" USING btree ("script_id","slug_fingerprint","slug_occurrence");--> statement-breakpoint
CREATE INDEX "scripts_org_idx" ON "scripts" USING btree ("org_id");--> statement-breakpoint
CREATE INDEX "scripts_project_idx" ON "scripts" USING btree ("project_id");--> statement-breakpoint
CREATE INDEX "usage_events_org_ts_idx" ON "usage_events" USING btree ("org_id","ts");--> statement-breakpoint
CREATE UNIQUE INDEX "users_email_key" ON "users" USING btree ("email");