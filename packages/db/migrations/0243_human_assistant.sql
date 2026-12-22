-- 0243: The human assistant — the calm voice at the bottom of the chat corner (the client's "CostumeAI assistant v2",
-- tab 08 "Human assistant", 22 December 2026: "a human voice-type interface ... by default, without fail").
--
-- She answers from the same library as the chat (nothing here changes what is said, only how it is said), and takes
-- spoken commands: say that again, slower, faster, stop, put it in a PDF, read the summary, what did I ask, take me to
-- a menu, talk to your team, book a demo, switch to chat. Her settings are tab 08's fields, his defaults:
--
--   name, greeting, quiet line   who she is; `{name}` in a line becomes her name where the corner says it
--   lang                         English (India), (UK) or (US): how she listens and which voices she prefers
--   voice                        '' for "Automatic (a clear, calm voice)", else the name of a browser voice
--   rate, pitch, pause_ms        how she sounds: speed 0.6 to 1.2, pitch 0.8 to 1.2, the pause between sentences
--   patience_seconds             the silence she waits before saying the quiet line, once
--   may_open, may_report,        what she may do: open a menu when asked, make the chat a PDF, open the contact page
--   may_team, show_text          for the team or a demo, and show everything she says as text in the chat
--
-- ONE ROW PER WEBSITE, as assistant_settings is since 0242: the website is the key, and removing a website removes
-- her row with it. Every website there is gets his tab 08 below, and every website added later gets it as it is made
-- (the trigger at the end), so a website never lacks her. Every other column is NOT NULL and has a default, so each
-- CHECK reads only NOT NULL columns and is total (the house rule: a CHECK is satisfied by UNKNOWN; there is no NULL
-- here for it to be).
--
-- HER SETTINGS ARE LIVE, NOT PUBLISHED. A website's chatbot is frozen as version N when it is published (0242); her
-- row is not in that version, as the library is not: what an admin saves here is what that website's visitors hear
-- next. The public API (GET /v1/sites/<id>/settings) carries her row beside the published version.
--
-- Functions only, as every assistant table: the corner reads app.human_assistant(website) as anyone may (a visitor
-- talks to her too; NULL is this app's own website), and the admin reads and saves through app.cms_human_assistant*,
-- under the Content module like the assistant's other tabs.
CREATE TABLE "human_assistant" (
	"website_id" uuid PRIMARY KEY NOT NULL,
	"name" text DEFAULT 'Meera' NOT NULL,
	"greeting" text DEFAULT 'Hello, I am {name}. Take your time. Ask me anything, or tell me what you would like to do.' NOT NULL,
	"quiet_line" text DEFAULT 'Take your time. I am still here. I can say that again, make a PDF report, or connect you with our team.' NOT NULL,
	"lang" text DEFAULT 'en-IN' NOT NULL,
	"voice" text DEFAULT '' NOT NULL,
	"rate" numeric(3, 2) DEFAULT 0.9 NOT NULL,
	"pitch" numeric(3, 2) DEFAULT 1 NOT NULL,
	"pause_ms" integer DEFAULT 600 NOT NULL,
	"patience_seconds" integer DEFAULT 12 NOT NULL,
	"may_open" boolean DEFAULT true NOT NULL,
	"may_report" boolean DEFAULT true NOT NULL,
	"may_team" boolean DEFAULT true NOT NULL,
	"show_text" boolean DEFAULT true NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	-- Every column a CHECK here reads is NOT NULL, so each is total.
	CONSTRAINT "human_assistant_name_usable" CHECK (length(btrim("name")) BETWEEN 1 AND 40),
	CONSTRAINT "human_assistant_greeting_usable" CHECK (length(btrim("greeting")) BETWEEN 1 AND 500),
	CONSTRAINT "human_assistant_quiet_usable" CHECK (length(btrim("quiet_line")) BETWEEN 1 AND 500),
	CONSTRAINT "human_assistant_lang_valid" CHECK ("lang" IN ('en-IN', 'en-GB', 'en-US')),
	-- A voice's name as a browser lists it ("Samantha", "Microsoft Neerja Online (Natural) - English (India)"), or ''.
	CONSTRAINT "human_assistant_voice_shape" CHECK (length("voice") <= 200 AND "voice" = btrim("voice") AND "voice" !~ '[[:cntrl:]]'),
	CONSTRAINT "human_assistant_rate_range" CHECK ("rate" BETWEEN 0.6 AND 1.2),
	CONSTRAINT "human_assistant_pitch_range" CHECK ("pitch" BETWEEN 0.8 AND 1.2),
	CONSTRAINT "human_assistant_pause_range" CHECK ("pause_ms" BETWEEN 0 AND 3000),
	CONSTRAINT "human_assistant_patience_range" CHECK ("patience_seconds" BETWEEN 3 AND 120)
);--> statement-breakpoint
ALTER TABLE "human_assistant" ADD CONSTRAINT "human_assistant_website_id_fk" FOREIGN KEY ("website_id") REFERENCES "assistant_websites"("id") ON DELETE cascade;--> statement-breakpoint

-- Functions only: the policy compares `lang` ('en-IN', 'en-GB' or 'en-US', its CHECK), which can never be an
-- organisation's id, so the application role sees no row.
ALTER TABLE "human_assistant" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "human_assistant" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "human_assistant_functions_only" ON "human_assistant" FOR SELECT USING ("lang" = app.current_org()::text);--> statement-breakpoint

-- His tab 08, every field at its default, for every website there is: the home website "Costume AI" (0242) and any
-- an admin has added since.
INSERT INTO "human_assistant" ("website_id") SELECT w."id" FROM "assistant_websites" w;--> statement-breakpoint

-- And for every website added from now on, as it is made: the website and her row arrive together.
CREATE OR REPLACE FUNCTION app.human_assistant_for_website() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  INSERT INTO human_assistant (website_id) VALUES (NEW.id) ON CONFLICT (website_id) DO NOTHING;
  RETURN NULL;
END;
$$;--> statement-breakpoint
CREATE TRIGGER "assistant_websites_human_assistant" AFTER INSERT ON "assistant_websites"
  FOR EACH ROW EXECUTE FUNCTION app.human_assistant_for_website();--> statement-breakpoint

-- ── what the row reads as ──
CREATE OR REPLACE FUNCTION app.human_assistant_json(h human_assistant) RETURNS jsonb
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT jsonb_build_object('name', h.name, 'greeting', h.greeting, 'quietLine', h.quiet_line, 'lang', h.lang, 'voice', h.voice,
    'rate', h.rate, 'pitch', h.pitch, 'pauseMs', h.pause_ms, 'patienceSeconds', h.patience_seconds,
    'mayOpen', h.may_open, 'mayReport', h.may_report, 'mayTeam', h.may_team, 'showText', h.show_text)
$$;--> statement-breakpoint

-- One website's row (NULL: this app's own). A website that is not there is 0242's 404; one that is always has a row.
CREATE OR REPLACE FUNCTION app.human_assistant_row(p_website uuid) RETURNS human_assistant
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_website uuid := app.assistant_website_of(p_website); h human_assistant;
BEGIN
  SELECT * INTO h FROM human_assistant x WHERE x.website_id = v_website;
  IF NOT FOUND THEN RAISE EXCEPTION 'impossible: website % has no human assistant row (0243 makes one with every website)', v_website; END IF;
  RETURN h;
END;
$$;--> statement-breakpoint

-- The chat corner's reading, for anyone: a visitor talks to her as a member does. Nothing here is private. NULL is
-- this app's own corner; the public API names the website it answers for.
CREATE OR REPLACE FUNCTION app.human_assistant(p_website uuid) RETURNS jsonb
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT app.human_assistant_json(app.human_assistant_row(p_website))
$$;--> statement-breakpoint

-- The admin's tab, for the website picked above the tabs: the same fields, and when they last changed.
CREATE OR REPLACE FUNCTION app.cms_human_assistant(p_website uuid) RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE h human_assistant;
BEGIN
  PERFORM app.require_cms('Content');
  h := app.human_assistant_row(p_website);
  RETURN app.human_assistant_json(h) || jsonb_build_object('updatedAt', h.updated_at);
END;
$$;--> statement-breakpoint

-- Tab 08 for one website, saved whole. Every field is sent; each is checked here with a sentence for the admin,
-- before the CHECKs.
CREATE OR REPLACE FUNCTION app.cms_human_assistant_save(p_website uuid, p jsonb) RETURNS jsonb
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Content'); v_website uuid := app.assistant_website_of(p_website); v_before jsonb; k text;
  h human_assistant;
  v_keys text[] := ARRAY['name', 'greeting', 'quietLine', 'lang', 'voice', 'rate', 'pitch', 'pauseMs', 'patienceSeconds',
    'mayOpen', 'mayReport', 'mayTeam', 'showText'];
  v_name text; v_greeting text; v_quiet text; v_voice text; v_rate numeric; v_pitch numeric; v_pause numeric; v_patience numeric;
BEGIN
  IF p IS NULL OR jsonb_typeof(p) <> 'object' THEN RAISE EXCEPTION 'Send every field of the human assistant.' USING ERRCODE = '22023'; END IF;
  FOR k IN SELECT jsonb_object_keys(p) LOOP
    IF NOT (k = ANY (v_keys)) THEN RAISE EXCEPTION 'There is no field called %.', k USING ERRCODE = '22023'; END IF;
  END LOOP;
  FOREACH k IN ARRAY v_keys LOOP
    IF p -> k IS NULL OR jsonb_typeof(p -> k) = 'null' THEN RAISE EXCEPTION 'Send every field of the human assistant: % is missing.', k USING ERRCODE = '22023'; END IF;
  END LOOP;
  IF jsonb_typeof(p -> 'name') <> 'string' OR length(btrim(p ->> 'name')) NOT BETWEEN 1 AND 40 THEN
    RAISE EXCEPTION 'Give her a name, 40 characters at most.' USING ERRCODE = '22023';
  END IF;
  IF jsonb_typeof(p -> 'greeting') <> 'string' OR length(btrim(p ->> 'greeting')) NOT BETWEEN 1 AND 500 THEN
    RAISE EXCEPTION 'The greeting needs words, 500 characters at most.' USING ERRCODE = '22023';
  END IF;
  IF jsonb_typeof(p -> 'quietLine') <> 'string' OR length(btrim(p ->> 'quietLine')) NOT BETWEEN 1 AND 500 THEN
    RAISE EXCEPTION 'The line for when the customer goes quiet needs words, 500 characters at most.' USING ERRCODE = '22023';
  END IF;
  IF jsonb_typeof(p -> 'lang') <> 'string' OR NOT ((p ->> 'lang') IN ('en-IN', 'en-GB', 'en-US')) THEN
    RAISE EXCEPTION 'She speaks English (India), English (UK) or English (US).' USING ERRCODE = '22023';
  END IF;
  IF jsonb_typeof(p -> 'voice') <> 'string' OR length(btrim(p ->> 'voice')) > 200 OR (p ->> 'voice') ~ '[[:cntrl:]]' THEN
    RAISE EXCEPTION 'Choose Automatic or one voice by its name.' USING ERRCODE = '22023';
  END IF;
  -- Each number's type first, then its value: a cast is never asked of a string.
  FOREACH k IN ARRAY ARRAY['rate', 'pitch', 'pauseMs', 'patienceSeconds'] LOOP
    IF jsonb_typeof(p -> k) <> 'number' THEN RAISE EXCEPTION 'Send % as a number.', k USING ERRCODE = '22023'; END IF;
  END LOOP;
  v_rate := (p ->> 'rate')::numeric; v_pitch := (p ->> 'pitch')::numeric;
  v_pause := (p ->> 'pauseMs')::numeric; v_patience := (p ->> 'patienceSeconds')::numeric;
  IF v_rate NOT BETWEEN 0.6 AND 1.2 THEN RAISE EXCEPTION 'Speed is from 0.6 (slow) to 1.2 (quick).' USING ERRCODE = '22023'; END IF;
  IF v_pitch NOT BETWEEN 0.8 AND 1.2 THEN RAISE EXCEPTION 'Pitch is from 0.8 to 1.2.' USING ERRCODE = '22023'; END IF;
  IF v_pause NOT BETWEEN 0 AND 3000 OR v_pause % 1 <> 0 THEN
    RAISE EXCEPTION 'The pause between sentences is a whole number of milliseconds from 0 to 3,000.' USING ERRCODE = '22023';
  END IF;
  IF v_patience NOT BETWEEN 3 AND 120 OR v_patience % 1 <> 0 THEN
    RAISE EXCEPTION 'The seconds she waits in silence are a whole number from 3 to 120.' USING ERRCODE = '22023';
  END IF;
  FOREACH k IN ARRAY ARRAY['mayOpen', 'mayReport', 'mayTeam', 'showText'] LOOP
    IF jsonb_typeof(p -> k) <> 'boolean' THEN RAISE EXCEPTION 'Each of what she may do is on or off: % is neither.', k USING ERRCODE = '22023'; END IF;
  END LOOP;
  v_name := btrim(p ->> 'name'); v_greeting := btrim(p ->> 'greeting'); v_quiet := btrim(p ->> 'quietLine'); v_voice := btrim(p ->> 'voice');
  v_rate := round(v_rate, 2); v_pitch := round(v_pitch, 2);
  SELECT app.human_assistant_json(x) INTO v_before FROM human_assistant x WHERE x.website_id = v_website FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'impossible: website % has no human assistant row (0243 makes one with every website)', v_website; END IF;
  UPDATE human_assistant SET name = v_name, greeting = v_greeting, quiet_line = v_quiet, lang = p ->> 'lang', voice = v_voice,
    rate = v_rate, pitch = v_pitch, pause_ms = v_pause::integer, patience_seconds = v_patience::integer,
    may_open = (p ->> 'mayOpen')::boolean, may_report = (p ->> 'mayReport')::boolean, may_team = (p ->> 'mayTeam')::boolean,
    show_text = (p ->> 'showText')::boolean, updated_at = now()
  WHERE website_id = v_website
  RETURNING * INTO h;
  -- Audited as 0242 audits a website's settings: under 'assistant', with the website in both sides.
  PERFORM app.cms_audit(v_admin, 'assistant.human_save', 'assistant', 'human', NULL, v_before || jsonb_build_object('websiteId', v_website),
    app.human_assistant_json(h) || jsonb_build_object('websiteId', v_website));
  RETURN app.human_assistant_json(h) || jsonb_build_object('updatedAt', h.updated_at);
END;
$$;--> statement-breakpoint

-- ── a team member reaches them through the sections that show them ──
-- Her tab is under the Assistant section's routes already (cms/assistant/human). The voice in use and its Test voice
-- button sit beside the natural-voice switch in Platform settings, so they are that section's.
INSERT INTO "cms_section_routes" ("section", "route") VALUES ('settings', 'cms/voice');--> statement-breakpoint

-- ── grants ──
REVOKE ALL ON FUNCTION app.human_assistant_json(human_assistant), app.human_assistant_row(uuid), app.human_assistant_for_website() FROM PUBLIC;--> statement-breakpoint
REVOKE ALL ON FUNCTION app.human_assistant(uuid), app.cms_human_assistant(uuid), app.cms_human_assistant_save(uuid, jsonb) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.human_assistant(uuid), app.cms_human_assistant(uuid), app.cms_human_assistant_save(uuid, jsonb) TO costume_app;
