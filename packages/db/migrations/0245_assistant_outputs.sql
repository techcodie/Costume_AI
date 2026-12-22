-- ════════════════════════════════════════════════════════════════════════════
-- 0245 · A WEBSITE'S ANSWERS: WRITTEN FROM ITS SOURCES, AND LONG ONES ON ITS LETTERHEAD (sir's assistant v2, tab 07
-- "Output and letterhead", 22 December 2026).
--
--   assistant_outputs   one row per website, made the first time an admin saves its Letterhead card or its first
--                       answer is written: whether answers are written from the sources by the AI model ("Write
--                       answers with AI"), how a long answer is delivered (ask / chat / PDF) and from how many pages a
--                       source counts as long, the letterhead a PDF is printed on, and the month's AI spend against the
--                       website's monthly cap.
--
-- NO ROW IS NOT A STATE TO GUESS ABOUT: app.assistant_outputs answers the defaults below for a website with no row, and
-- app.assistant_outputs_row writes the same defaults when it makes one. One list, in one function, so a website read
-- before and after its first save says the same thing. Nothing on the letterhead is prefilled: every line an admin
-- has not typed is '' and is not printed. The footer is sir's line, "Prepared by {bot} from your library."
--
-- THE SPEND is counted here, not in usage_events: usage_events belongs to an organisation and is read under its row
-- security, and a website's visitor has neither. The cap is checked before a call and the cost added after it, as
-- ai-budget.ts does for an organisation, so a month can end one call over. A call with no price on file is counted
-- in `ai_unpriced` and adds nothing to the dollars: UNKNOWN, never zero.
--
-- Functions only, as every assistant table: the chat routes call app.assistant_outputs and app.assistant_ai_spent
-- with no session; the admin reads and saves through app.cms_assistant_outputs and app.cms_assistant_outputs_save,
-- which start with app.require_cms('Content') and leave one admin_audit row.
-- ════════════════════════════════════════════════════════════════════════════

CREATE TABLE "assistant_outputs" (
	"website_id" uuid PRIMARY KEY NOT NULL,
	-- "Write answers with AI": answers are written from the sources by the model; off, the exact passages are quoted.
	"ai_answers" boolean NOT NULL,
	-- "Long answers as": ask the visitor (Keep in chat / Get PDF), always in the chat, or always offered as a PDF.
	"long_as" text NOT NULL,
	-- A source counts as long from this many pages.
	"long_pages" integer NOT NULL,
	-- The letterhead. '' is "not set", and is not printed.
	"company" text NOT NULL,
	"tagline" text NOT NULL,
	"address" text NOT NULL,
	"web" text NOT NULL,
	-- '' or a six-digit hex colour, lower case.
	"accent" text NOT NULL,
	"paper" text NOT NULL,
	"page_numbers" boolean NOT NULL,
	"sources_table" boolean NOT NULL,
	"footer" text NOT NULL,
	"sign_off" text NOT NULL,
	"confidential" text NOT NULL,
	-- The website's AI spend: its cap a month in US dollars, and the month counted (UTC).
	"ai_cap_usd" numeric(10, 2) NOT NULL,
	"ai_month" date,
	"ai_spent_usd" numeric(14, 6) NOT NULL,
	"ai_calls" integer NOT NULL,
	"ai_unpriced" integer NOT NULL,
	"updated_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	-- Every column below is NOT NULL, so each CHECK is total, except `ai_counted`, which decides `ai_month IS NULL` first.
	CONSTRAINT "assistant_outputs_long_as_valid" CHECK ("long_as" IN ('ask', 'chat', 'pdf')),
	CONSTRAINT "assistant_outputs_long_pages_range" CHECK ("long_pages" BETWEEN 1 AND 5000),
	CONSTRAINT "assistant_outputs_lines_short" CHECK (length("company") <= 120 AND length("tagline") <= 160 AND length("address") <= 300
		AND length("web") <= 200 AND length("footer") <= 300 AND length("sign_off") <= 1000 AND length("confidential") <= 300),
	CONSTRAINT "assistant_outputs_accent_hex" CHECK ("accent" = '' OR "accent" ~ '^#[0-9a-f]{6}$'),
	CONSTRAINT "assistant_outputs_paper_valid" CHECK ("paper" IN ('A4', 'Letter')),
	CONSTRAINT "assistant_outputs_cap_range" CHECK ("ai_cap_usd" BETWEEN 0 AND 100000),
	-- No month counted yet, nothing counted; a month counted, counts from 0, and no more unpriced calls than calls.
	CONSTRAINT "assistant_outputs_ai_counted" CHECK (CASE WHEN "ai_month" IS NULL THEN "ai_spent_usd" = 0 AND "ai_calls" = 0 AND "ai_unpriced" = 0
		ELSE "ai_spent_usd" >= 0 AND "ai_calls" >= 0 AND "ai_unpriced" BETWEEN 0 AND "ai_calls" END)
);--> statement-breakpoint
ALTER TABLE "assistant_outputs" ADD CONSTRAINT "assistant_outputs_website_id_fk" FOREIGN KEY ("website_id") REFERENCES "assistant_websites"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "assistant_outputs" ADD CONSTRAINT "assistant_outputs_updated_by_fk" FOREIGN KEY ("updated_by") REFERENCES "users"("id") ON DELETE set null;--> statement-breakpoint
ALTER TABLE "assistant_outputs" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "assistant_outputs" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
-- `long_as` is one of three words (its CHECK), so it is never an organisation's id: the app role reads no row directly.
CREATE POLICY "assistant_outputs_functions_only" ON "assistant_outputs" FOR SELECT USING ("long_as" = app.current_org()::text);--> statement-breakpoint

-- ── the defaults, once ──
-- The row a website has until an admin saves its card: answers written with AI, long ones asked about from 20 pages,
-- A4 with page numbers and a sources table, sir's footer, a US$10 cap (ai-budget.ts DEFAULT_TEXT_CAP_USD), and no
-- line of the letterhead filled.
CREATE OR REPLACE FUNCTION app.assistant_outputs_row(p_website uuid) RETURNS assistant_outputs
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE r assistant_outputs;
BEGIN
  INSERT INTO assistant_outputs ("website_id", "ai_answers", "long_as", "long_pages", "company", "tagline", "address", "web", "accent", "paper",
    "page_numbers", "sources_table", "footer", "sign_off", "confidential", "ai_cap_usd", "ai_month", "ai_spent_usd", "ai_calls", "ai_unpriced")
  VALUES (p_website, true, 'ask', 20, '', '', '', '', '', 'A4', true, true, 'Prepared by {bot} from your library.', '', '', 10, NULL, 0, 0, 0)
  ON CONFLICT ("website_id") DO NOTHING;
  SELECT * INTO r FROM assistant_outputs WHERE website_id = p_website;
  RETURN r;
END;
$$;--> statement-breakpoint

-- What the chat reads, for anyone: the switch, the long-answer choice, the letterhead, and whether this month's cap is
-- reached. A website with no row reads the defaults without one being written (a read writes nothing).
CREATE OR REPLACE FUNCTION app.assistant_outputs(p_website uuid) RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_website uuid := app.assistant_website_of(p_website); r assistant_outputs; v_month date := date_trunc('month', now() AT TIME ZONE 'UTC')::date;
  v_spent numeric;
BEGIN
  SELECT * INTO r FROM assistant_outputs WHERE website_id = v_website;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('websiteId', v_website, 'aiAnswers', true, 'longAs', 'ask', 'longPages', 20,
      'letterhead', jsonb_build_object('company', '', 'tagline', '', 'address', '', 'web', '', 'accent', '', 'paper', 'A4', 'pageNumbers', true,
        'sourcesTable', true, 'footer', 'Prepared by {bot} from your library.', 'signOff', '', 'confidential', ''),
      'capReached', false);
  END IF;
  v_spent := CASE WHEN r.ai_month IS NOT DISTINCT FROM v_month THEN r.ai_spent_usd ELSE 0 END;
  RETURN jsonb_build_object('websiteId', v_website, 'aiAnswers', r.ai_answers, 'longAs', r.long_as, 'longPages', r.long_pages,
    'letterhead', jsonb_build_object('company', r.company, 'tagline', r.tagline, 'address', r.address, 'web', r.web, 'accent', r.accent,
      'paper', r.paper, 'pageNumbers', r.page_numbers, 'sourcesTable', r.sources_table, 'footer', r.footer, 'signOff', r.sign_off,
      'confidential', r.confidential),
    'capReached', v_spent >= r.ai_cap_usd);
END;
$$;--> statement-breakpoint

-- One written answer's cost, after the call: added to this month (a new month starts the count again). NULL is a cost
-- with no price on file: counted as a call and as unpriced, never as zero dollars. One UPDATE, so two at once both count.
CREATE OR REPLACE FUNCTION app.assistant_ai_spent(p_website uuid, p_cost numeric) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_website uuid := app.assistant_website_of(p_website); v_month date := date_trunc('month', now() AT TIME ZONE 'UTC')::date;
BEGIN
  IF p_cost IS NOT NULL AND p_cost < 0 THEN RAISE EXCEPTION 'A cost is never below zero.' USING ERRCODE = '22023'; END IF;
  PERFORM app.assistant_outputs_row(v_website);
  UPDATE assistant_outputs SET
    ai_spent_usd = CASE WHEN ai_month IS NOT DISTINCT FROM v_month THEN ai_spent_usd ELSE 0 END + coalesce(p_cost, 0),
    ai_calls = CASE WHEN ai_month IS NOT DISTINCT FROM v_month THEN ai_calls ELSE 0 END + 1,
    ai_unpriced = CASE WHEN ai_month IS NOT DISTINCT FROM v_month THEN ai_unpriced ELSE 0 END + CASE WHEN p_cost IS NULL THEN 1 ELSE 0 END,
    ai_month = v_month
  WHERE website_id = v_website;
END;
$$;--> statement-breakpoint

-- The admin's card: every setting, and this month's spend.
CREATE OR REPLACE FUNCTION app.cms_assistant_outputs(p_website uuid) RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_website uuid; r assistant_outputs; v_month date := date_trunc('month', now() AT TIME ZONE 'UTC')::date; v_found boolean; v_same boolean;
BEGIN
  PERFORM app.require_cms('Content');
  v_website := app.assistant_website_of(p_website);
  SELECT * INTO r FROM assistant_outputs WHERE website_id = v_website;
  v_found := FOUND;
  -- `ai_month` is NULL until a first answer is counted: IS NOT DISTINCT FROM is total, so the NULL month is "not this one".
  v_same := v_found AND r.ai_month IS NOT DISTINCT FROM v_month;
  RETURN app.assistant_outputs(v_website) || jsonb_build_object(
    'capUsd', CASE WHEN v_found THEN r.ai_cap_usd ELSE 10 END,
    'month', jsonb_build_object('from', v_month, 'spentUsd', CASE WHEN v_same THEN r.ai_spent_usd ELSE 0 END,
      'calls', CASE WHEN v_same THEN r.ai_calls ELSE 0 END, 'unpriced', CASE WHEN v_same THEN r.ai_unpriced ELSE 0 END));
END;
$$;--> statement-breakpoint

-- His card's Save: every setting at once, each refused in words before a CHECK has to. Returns the card as read.
CREATE OR REPLACE FUNCTION app.cms_assistant_outputs_save(p_website uuid, p jsonb) RETURNS jsonb
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Content'); v_website uuid := app.assistant_website_of(p_website); v_before jsonb; r assistant_outputs;
  v_lh jsonb := coalesce(p -> 'letterhead', '{}'::jsonb);
  v_text text; k text; v_accent text;
BEGIN
  IF jsonb_typeof(p) IS DISTINCT FROM 'object' OR jsonb_typeof(v_lh) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'Send the card''s settings.' USING ERRCODE = '22023';
  END IF;
  IF jsonb_typeof(p -> 'aiAnswers') IS DISTINCT FROM 'boolean' THEN RAISE EXCEPTION 'Say whether answers are written with AI.' USING ERRCODE = '22023'; END IF;
  IF coalesce(p ->> 'longAs', '') NOT IN ('ask', 'chat', 'pdf') THEN RAISE EXCEPTION 'Long answers are asked about, kept in the chat, or offered as a PDF.' USING ERRCODE = '22023'; END IF;
  IF jsonb_typeof(p -> 'longPages') IS DISTINCT FROM 'number' OR (p ->> 'longPages') !~ '^[0-9]+$' OR (p ->> 'longPages')::numeric NOT BETWEEN 1 AND 5000 THEN
    RAISE EXCEPTION 'A source counts as long from a whole number of pages, 1 to 5,000.' USING ERRCODE = '22023';
  END IF;
  IF jsonb_typeof(p -> 'capUsd') IS DISTINCT FROM 'number' OR (p ->> 'capUsd')::numeric NOT BETWEEN 0 AND 100000
    OR round((p ->> 'capUsd')::numeric, 2) <> (p ->> 'capUsd')::numeric THEN
    RAISE EXCEPTION 'The monthly AI cap is US dollars from 0 to 100,000, to the cent.' USING ERRCODE = '22023';
  END IF;
  FOREACH k IN ARRAY ARRAY['company', 'tagline', 'address', 'web', 'accent', 'paper', 'footer', 'signOff', 'confidential'] LOOP
    IF jsonb_typeof(v_lh -> k) IS DISTINCT FROM 'string' THEN RAISE EXCEPTION 'Send every line of the letterhead, empty or not.' USING ERRCODE = '22023'; END IF;
  END LOOP;
  FOREACH k IN ARRAY ARRAY['pageNumbers', 'sourcesTable'] LOOP
    IF jsonb_typeof(v_lh -> k) IS DISTINCT FROM 'boolean' THEN RAISE EXCEPTION 'Say whether pages are numbered and sources are listed.' USING ERRCODE = '22023'; END IF;
  END LOOP;
  v_accent := lower(btrim(v_lh ->> 'accent'));
  IF v_accent <> '' AND v_accent !~ '^#[0-9a-f]{6}$' THEN RAISE EXCEPTION 'The accent colour is six hex digits after #, such as #1b3a5c, or nothing.' USING ERRCODE = '22023'; END IF;
  IF (v_lh ->> 'paper') NOT IN ('A4', 'Letter') THEN RAISE EXCEPTION 'The paper is A4 or Letter.' USING ERRCODE = '22023'; END IF;
  IF length(btrim(v_lh ->> 'company')) > 120 OR length(btrim(v_lh ->> 'tagline')) > 160 OR length(btrim(v_lh ->> 'address')) > 300
    OR length(btrim(v_lh ->> 'web')) > 200 OR length(btrim(v_lh ->> 'footer')) > 300 OR length(btrim(v_lh ->> 'signOff')) > 1000
    OR length(btrim(v_lh ->> 'confidential')) > 300 THEN
    RAISE EXCEPTION 'A line of the letterhead is too long: company 120 characters, tagline 160, address 300, website 200, footer 300, sign-off 1,000, confidential line 300.' USING ERRCODE = '22023';
  END IF;
  r := app.assistant_outputs_row(v_website);
  v_before := to_jsonb(r) - 'ai_month' - 'ai_spent_usd' - 'ai_calls' - 'ai_unpriced' - 'updated_at' - 'updated_by';
  UPDATE assistant_outputs SET ai_answers = (p ->> 'aiAnswers')::boolean, long_as = p ->> 'longAs', long_pages = (p ->> 'longPages')::integer,
    company = btrim(v_lh ->> 'company'), tagline = btrim(v_lh ->> 'tagline'), address = btrim(v_lh ->> 'address'), web = btrim(v_lh ->> 'web'),
    accent = v_accent, paper = v_lh ->> 'paper', page_numbers = (v_lh ->> 'pageNumbers')::boolean, sources_table = (v_lh ->> 'sourcesTable')::boolean,
    footer = btrim(v_lh ->> 'footer'), sign_off = btrim(v_lh ->> 'signOff'), confidential = btrim(v_lh ->> 'confidential'),
    ai_cap_usd = (p ->> 'capUsd')::numeric, updated_by = v_admin, updated_at = now()
  WHERE website_id = v_website RETURNING * INTO r;
  PERFORM app.cms_audit(v_admin, 'assistant.outputs_save', 'assistant_website', v_website::text, NULL, v_before,
    to_jsonb(r) - 'ai_month' - 'ai_spent_usd' - 'ai_calls' - 'ai_unpriced' - 'updated_at' - 'updated_by');
  RETURN app.cms_assistant_outputs(v_website);
END;
$$;--> statement-breakpoint

-- ── grants ──
DO $$
DECLARE f text;
BEGIN
  EXECUTE 'REVOKE ALL ON FUNCTION app.assistant_outputs_row(uuid) FROM PUBLIC';
  FOREACH f IN ARRAY ARRAY['app.assistant_outputs(uuid)', 'app.assistant_ai_spent(uuid, numeric)', 'app.cms_assistant_outputs(uuid)',
    'app.cms_assistant_outputs_save(uuid, jsonb)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO costume_app', f);
  END LOOP;
END;
$$;
