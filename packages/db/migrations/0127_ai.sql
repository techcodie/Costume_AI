-- 0127 · Update 5, Prompt 10 — the AI features, for real.
--
-- Four features, each labelled with the model that did the work, and none of
-- them touching the breakdown: research answers written from the team's own
-- library, the floating helper, image generation from a brief, and automatic
-- transcription of uploaded videos.
--
-- ── what it costs is read from the ledger, not kept twice ──
--
-- The pack drew `org_ai_budgets.spent_usd`. Every charge already lands in
-- `usage_events`, written on its own connection so it survives the rollback
-- of the work it paid for. A running total kept here would be written inside
-- the request's transaction and roll back with a failed write — the receipt
-- and the total would disagree in exactly the case the receipt exists for. So
-- this table holds the CAP, by month, and the month's spend is read from
-- `usage_events`. No row means the default cap (in code, `ai-budget.ts`).
-- Platform administrators set a cap through `app.set_org_ai_budget`.
--
-- ── a generation is a receipt and a picture ──
--
-- `image_generations` counts against the plan's monthly limit (Prompt 11), so
-- its row outlives its brief (`brief_id` SET NULL: "the brief was removed;
-- the picture is kept", as a transcript outlives its video in 0122). Its
-- picture is an `org_files` row with RESTRICT: the generic delete answers
-- "still used by a record". `cost_usd` is numeric(12,8), not the pack's
-- (10,4): `usage_events` keeps eight places and the spend page compares the
-- two, so four places would report rounding as money spent on nothing.
--
-- ── a stock picture carries where it came from ──
--
-- `stock_licences` describes one `org_files` row and goes with it (CASCADE):
-- a brief that owns a stock reference deletes its file when it is removed,
-- and the licence has no meaning without the picture.
--
-- ── a transcription is a job ──
--
-- Not in the pack, which drew three tables. A transcription runs for minutes
-- outside the request that starts it, so it needs somewhere to keep its
-- progress (real chunk counts, never a timer), its cost (the spend page's
-- comparison row for `transcription`), why it failed, and the date the sheet
-- prints ("Transcribed by OpenAI whisper-1 on <date>"). One job at a time per
-- transcript. `heartbeat_at` moves with every chunk, so a job whose server
-- stopped is recognised as stopped rather than shown as running forever.
CREATE TABLE "image_generations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"brief_id" uuid,
	"file_id" uuid NOT NULL,
	"model" text NOT NULL,
	"size" text NOT NULL,
	"prompt" text NOT NULL,
	"input_tokens" integer,
	"output_tokens" integer,
	"cost_usd" numeric(12,8),
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "image_generations_model_usable" CHECK (btrim("model") <> '' AND length("model") <= 100),
	CONSTRAINT "image_generations_size_valid" CHECK ("size" IN ('512','1024','2048')),
	CONSTRAINT "image_generations_prompt_usable" CHECK (btrim("prompt") <> '' AND length("prompt") <= 8000),
	CONSTRAINT "image_generations_tokens_non_negative" CHECK (("input_tokens" IS NULL OR "input_tokens" >= 0) AND ("output_tokens" IS NULL OR "output_tokens" >= 0)),
	CONSTRAINT "image_generations_cost_non_negative" CHECK ("cost_usd" IS NULL OR "cost_usd" >= 0)
);--> statement-breakpoint
ALTER TABLE "image_generations" ADD CONSTRAINT "image_generations_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "image_generations" ADD CONSTRAINT "image_generations_brief_id_fk" FOREIGN KEY ("brief_id") REFERENCES "image_briefs"("id") ON DELETE set null;--> statement-breakpoint
ALTER TABLE "image_generations" ADD CONSTRAINT "image_generations_file_id_fk" FOREIGN KEY ("file_id") REFERENCES "org_files"("id") ON DELETE restrict;--> statement-breakpoint
ALTER TABLE "image_generations" ADD CONSTRAINT "image_generations_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
CREATE INDEX "image_generations_org_created" ON "image_generations" ("org_id","created_at");--> statement-breakpoint
CREATE INDEX "image_generations_brief" ON "image_generations" ("brief_id");--> statement-breakpoint
ALTER TABLE "image_generations" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "image_generations" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "image_generations_org_isolation" ON "image_generations" FOR ALL USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint
CREATE TABLE "org_ai_budgets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"month" date NOT NULL,
	"text_cap_usd" numeric(10,2) NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "org_ai_budgets_month_first_day" CHECK (extract(day from "month") = 1),
	CONSTRAINT "org_ai_budgets_cap_range" CHECK ("text_cap_usd" >= 0 AND "text_cap_usd" <= 100000)
);--> statement-breakpoint
ALTER TABLE "org_ai_budgets" ADD CONSTRAINT "org_ai_budgets_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "org_ai_budgets" ADD CONSTRAINT "org_ai_budgets_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
CREATE UNIQUE INDEX "org_ai_budgets_month_once" ON "org_ai_budgets" ("org_id","month");--> statement-breakpoint
ALTER TABLE "org_ai_budgets" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "org_ai_budgets" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "org_ai_budgets_org_isolation" ON "org_ai_budgets" FOR ALL USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint
CREATE TABLE "stock_licences" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"file_id" uuid NOT NULL,
	"source" text NOT NULL,
	"source_id" text NOT NULL,
	"page_url" text NOT NULL,
	"licence_name" text NOT NULL,
	"licence_url" text,
	"author" text,
	"author_url" text,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "stock_licences_source_valid" CHECK ("source" IN ('pexels','freepik')),
	CONSTRAINT "stock_licences_source_id_usable" CHECK (btrim("source_id") <> '' AND length("source_id") <= 100),
	CONSTRAINT "stock_licences_page_url_https" CHECK ("page_url" ~ '^https://\S+$' AND length("page_url") <= 1000),
	CONSTRAINT "stock_licences_licence_name_usable" CHECK (btrim("licence_name") <> '' AND length("licence_name") <= 200),
	CONSTRAINT "stock_licences_licence_url_https" CHECK ("licence_url" IS NULL OR ("licence_url" ~ '^https://\S+$' AND length("licence_url") <= 1000)),
	CONSTRAINT "stock_licences_author_usable" CHECK ("author" IS NULL OR (btrim("author") <> '' AND length("author") <= 200)),
	CONSTRAINT "stock_licences_author_url_https" CHECK ("author_url" IS NULL OR ("author_url" ~ '^https://\S+$' AND length("author_url") <= 1000))
);--> statement-breakpoint
ALTER TABLE "stock_licences" ADD CONSTRAINT "stock_licences_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "stock_licences" ADD CONSTRAINT "stock_licences_file_id_fk" FOREIGN KEY ("file_id") REFERENCES "org_files"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "stock_licences" ADD CONSTRAINT "stock_licences_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
CREATE UNIQUE INDEX "stock_licences_file_once" ON "stock_licences" ("file_id");--> statement-breakpoint
ALTER TABLE "stock_licences" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "stock_licences" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "stock_licences_org_isolation" ON "stock_licences" FOR ALL USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint
CREATE TABLE "transcription_jobs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"transcript_id" uuid NOT NULL,
	"provider" text NOT NULL,
	"model" text NOT NULL,
	"status" text DEFAULT 'queued' NOT NULL,
	"chunks_total" integer,
	"chunks_done" integer DEFAULT 0 NOT NULL,
	"audio_seconds" numeric(10,2),
	"lines_written" integer,
	"segments_skipped" integer,
	"cost_usd" numeric(12,8),
	"error" text,
	"started_at" timestamp with time zone,
	"finished_at" timestamp with time zone,
	"heartbeat_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "transcription_jobs_provider_valid" CHECK ("provider" IN ('openai','fake')),
	CONSTRAINT "transcription_jobs_model_usable" CHECK (btrim("model") <> '' AND length("model") <= 100),
	CONSTRAINT "transcription_jobs_status_valid" CHECK ("status" IN ('queued','running','done','failed')),
	CONSTRAINT "transcription_jobs_chunks_valid" CHECK ("chunks_done" >= 0 AND ("chunks_total" IS NULL OR ("chunks_total" > 0 AND "chunks_done" <= "chunks_total"))),
	CONSTRAINT "transcription_jobs_counts_non_negative" CHECK (("audio_seconds" IS NULL OR "audio_seconds" >= 0) AND ("lines_written" IS NULL OR "lines_written" >= 0) AND ("segments_skipped" IS NULL OR "segments_skipped" >= 0)),
	CONSTRAINT "transcription_jobs_cost_non_negative" CHECK ("cost_usd" IS NULL OR "cost_usd" >= 0),
	CONSTRAINT "transcription_jobs_error_usable" CHECK ("error" IS NULL OR (btrim("error") <> '' AND length("error") <= 2000)),
	CONSTRAINT "transcription_jobs_finished_iff" CHECK (("status" IN ('done','failed')) = ("finished_at" IS NOT NULL)),
	CONSTRAINT "transcription_jobs_failure_says_why" CHECK ("status" <> 'failed' OR "error" IS NOT NULL),
	CONSTRAINT "transcription_jobs_done_is_whole" CHECK ("status" <> 'done' OR ("chunks_total" IS NOT NULL AND "chunks_done" = "chunks_total" AND "lines_written" IS NOT NULL AND "segments_skipped" IS NOT NULL))
);--> statement-breakpoint
ALTER TABLE "transcription_jobs" ADD CONSTRAINT "transcription_jobs_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "transcription_jobs" ADD CONSTRAINT "transcription_jobs_transcript_id_fk" FOREIGN KEY ("transcript_id") REFERENCES "transcripts"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "transcription_jobs" ADD CONSTRAINT "transcription_jobs_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
CREATE UNIQUE INDEX "transcription_jobs_one_active" ON "transcription_jobs" ("transcript_id") WHERE "status" IN ('queued','running');--> statement-breakpoint
CREATE INDEX "transcription_jobs_transcript_created" ON "transcription_jobs" ("transcript_id","created_at");--> statement-breakpoint
ALTER TABLE "transcription_jobs" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "transcription_jobs" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "transcription_jobs_org_isolation" ON "transcription_jobs" FOR ALL USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint

-- ── research search (10a) ──
--
-- One document function for every searched table, so an index and the query
-- that should use it are the same expression. 'simple' keeps every word as it
-- is written: the matching is the question's own words, with no language's
-- stemming deciding what a fabric's name "really" is. Declared IMMUTABLE:
-- `array_to_string` is only STABLE in general, and over text[] it is
-- deterministic, which is what an index needs.
CREATE OR REPLACE FUNCTION app.research_doc(a text, b text, c text, d text[]) RETURNS tsvector
  LANGUAGE sql IMMUTABLE PARALLEL SAFE AS
$$ SELECT to_tsvector('simple'::regconfig, coalesce(a, '') || ' ' || coalesce(b, '') || ' ' || coalesce(c, '') || ' ' || coalesce(array_to_string(d, ' '), '')) $$;--> statement-breakpoint
CREATE INDEX "kb_articles_research" ON "kb_articles" USING gin (app.research_doc("title", "body", NULL::text, "tags"));--> statement-breakpoint
CREATE INDEX "glossary_terms_research" ON "glossary_terms" USING gin (app.research_doc("term", "definition", "on_set", NULL::text[]));--> statement-breakpoint
CREATE INDEX "saved_articles_research" ON "saved_articles" USING gin (app.research_doc("title", "note", "publisher", "tags"));--> statement-breakpoint
CREATE INDEX "research_notes_research" ON "research_notes" USING gin (app.research_doc("title", "body", NULL::text, "tags"));--> statement-breakpoint
CREATE INDEX "inspiration_items_research" ON "inspiration_items" USING gin (app.research_doc("caption", "category", NULL::text, NULL::text[]));--> statement-breakpoint
CREATE INDEX "project_terms_research" ON "project_terms" USING gin (app.research_doc("word", "meaning", NULL::text, NULL::text[]));--> statement-breakpoint

-- ── the monthly AI budget (10a) ──
--
-- Set by a platform administrator for one organisation, from the current
-- month on (UTC months). The acting user is `app.current_user`, as in 0126.
CREATE OR REPLACE FUNCTION app.require_ai_budget_admin() RETURNS uuid
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v uuid := app.actor();
BEGIN
  IF NOT EXISTS (SELECT 1 FROM users WHERE id = v AND is_platform_admin) THEN
    RAISE EXCEPTION 'AI budgets are set by the platform''s administrators.' USING ERRCODE = '42501';
  END IF;
  RETURN v;
END;
$$;--> statement-breakpoint

CREATE OR REPLACE FUNCTION app.set_org_ai_budget(p_org uuid, p_cap numeric) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_ai_budget_admin();
BEGIN
  IF NOT EXISTS (SELECT 1 FROM orgs WHERE id = p_org) THEN
    RAISE EXCEPTION 'There is no such organisation.' USING ERRCODE = 'P0002';
  END IF;
  INSERT INTO org_ai_budgets (org_id, month, text_cap_usd, created_by)
  VALUES (p_org, date_trunc('month', now() AT TIME ZONE 'UTC')::date, p_cap, v_admin)
  ON CONFLICT (org_id, month) DO UPDATE SET text_cap_usd = excluded.text_cap_usd, updated_at = now();
END;
$$;--> statement-breakpoint

-- Every organisation with this month's cap (NULL: no cap was set, so the
-- default applies — the default lives in code, once) and this month's spend
-- on the kinds the budget covers, which the caller names.
CREATE OR REPLACE FUNCTION app.ai_budgets_overview(p_kinds text[])
  RETURNS TABLE (org_id uuid, org_name text, cap_usd numeric, spent_usd numeric, unpriced bigint)
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_month date := date_trunc('month', now() AT TIME ZONE 'UTC')::date;
BEGIN
  PERFORM app.require_ai_budget_admin();
  RETURN QUERY
  SELECT o.id, o.name,
    (SELECT b.text_cap_usd FROM org_ai_budgets b WHERE b.org_id = o.id AND b.month <= v_month ORDER BY b.month DESC LIMIT 1),
    coalesce((SELECT sum(u.cost_usd) FROM usage_events u WHERE u.org_id = o.id AND u.kind = ANY (p_kinds) AND u.ts >= (v_month::timestamp AT TIME ZONE 'UTC')), 0),
    (SELECT count(*) FROM usage_events u WHERE u.org_id = o.id AND u.kind = ANY (p_kinds) AND u.cost_usd IS NULL AND u.ts >= (v_month::timestamp AT TIME ZONE 'UTC'))
  FROM orgs o
  ORDER BY o.name, o.id;
END;
$$;--> statement-breakpoint

REVOKE ALL ON FUNCTION app.require_ai_budget_admin(), app.set_org_ai_budget(uuid, numeric), app.ai_budgets_overview(text[]) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.require_ai_budget_admin(), app.set_org_ai_budget(uuid, numeric), app.ai_budgets_overview(text[]) TO costume_app;
