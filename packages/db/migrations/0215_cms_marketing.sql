-- ════════════════════════════════════════════════════════════════════════════
-- 0215 · SIR'S MARKETING (Costume CMS, 14 December): Overview, Email marketing,
-- WhatsApp campaigns, Audiences and lists, Email designer, Email templates.
--
--   marketing_contacts   one row per EMAIL ADDRESS that marketing has written
--                        to, imported, or that chose a newsletter: its opt-in
--                        (subscribed_at), its opt-out (unsubscribed_at) and the
--                        token its unsubscribe link carries. The address is the
--                        identity: an unsubscribe is a fact about an address.
--                        A registered person's contact is made the first time
--                        marketing needs it; their name, phone and city stay on
--                        `users` and are read from there.
--   marketing_lists      imported CSV lists (his "Import a CSV list").
--   marketing_tags       his tags; a contact carries the names it is tagged with.
--   marketing_audiences  his saved audiences: the filter, never a frozen list.
--   marketing_templates  his Email templates: pasted HTML, or a design from his
--                        Email designer (its blocks, and the HTML they make).
--   marketing_campaigns  every email and WhatsApp campaign. An email goes out
--                        through the existing mail outbox, one cms_messages row
--                        per person (0166), which now names its campaign.
--
-- WELCOME EMAILS are automatic: one campaign per moment (a person joining, a
-- person subscribing to the newsletter, a studio's first paid membership) can
-- be switched On, and the API sends it at that moment. "Not subscribing" is
-- his fourth kind and has no moment: it is sent by hand, like a newsletter.
--
-- NEWSLETTERS AND OFFERS NEVER REACH AN ADDRESS THAT UNSUBSCRIBED. The people
-- function leaves those addresses out of every audience, and unsubscribing
-- cancels any campaign mail still waiting in the outbox for that address.
--
-- WHATSAPP has no provider. A WhatsApp campaign can be written and saved as a
-- draft; the CHECK below keeps it a draft until a provider exists.
--
-- Opens and clicks are not tracked: that needs a pixel and rewritten links in
-- every email, which this does not add. The pages say so.
--
-- Audit rows reuse 0164's target kinds ('message' for campaigns, contacts,
-- lists, tags and audiences; 'template' for email templates), so this
-- migration does not redefine admin_audit_target_kind_valid.
-- ════════════════════════════════════════════════════════════════════════════

CREATE TABLE "marketing_contacts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"email" text NOT NULL,
	"user_id" uuid,
	"name" text,
	"phone" text,
	"city" text,
	"source" text NOT NULL,
	"subscribed_at" timestamp with time zone,
	"unsubscribed_at" timestamp with time zone,
	"token" text NOT NULL,
	"tags" text[] DEFAULT '{}'::text[] NOT NULL,
	"lists" uuid[] DEFAULT '{}'::uuid[] NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "marketing_contacts_email_shape" CHECK ("email" = lower(btrim("email")) AND "email" ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' AND length("email") <= 254),
	CONSTRAINT "marketing_contacts_source_valid" CHECK ("source" IN ('user', 'import')),
	CONSTRAINT "marketing_contacts_token_shape" CHECK ("token" ~ '^[0-9a-f]{32}$'),
	-- Subscribed, unsubscribed, or neither; never both. IS NULL is total, so a NULL decides it.
	CONSTRAINT "marketing_contacts_one_state" CHECK ("subscribed_at" IS NULL OR "unsubscribed_at" IS NULL),
	CONSTRAINT "marketing_contacts_name_usable" CHECK ("name" IS NULL OR (btrim("name") <> '' AND length("name") <= 120)),
	CONSTRAINT "marketing_contacts_phone_usable" CHECK ("phone" IS NULL OR (btrim("phone") <> '' AND length("phone") <= 40)),
	CONSTRAINT "marketing_contacts_city_usable" CHECK ("city" IS NULL OR (btrim("city") <> '' AND length("city") <= 80))
);--> statement-breakpoint
ALTER TABLE "marketing_contacts" ADD CONSTRAINT "marketing_contacts_user_fk" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE set null;--> statement-breakpoint
CREATE UNIQUE INDEX "marketing_contacts_email" ON "marketing_contacts" ("email");--> statement-breakpoint
CREATE UNIQUE INDEX "marketing_contacts_token" ON "marketing_contacts" ("token");--> statement-breakpoint
CREATE INDEX "marketing_contacts_user" ON "marketing_contacts" ("user_id");--> statement-breakpoint
ALTER TABLE "marketing_contacts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "marketing_contacts" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
-- Functions only: an address (its CHECK wants an @) never equals an organisation's id.
CREATE POLICY "marketing_contacts_functions_only" ON "marketing_contacts" FOR SELECT USING ("email" = app.current_org()::text);--> statement-breakpoint

CREATE TABLE "marketing_lists" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"source" text NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "marketing_lists_name_usable" CHECK (btrim("name") <> '' AND length("name") <= 80),
	-- His dialog takes a CSV file or rows pasted into it.
	CONSTRAINT "marketing_lists_source_valid" CHECK ("source" IN ('csv', 'pasted'))
);--> statement-breakpoint
ALTER TABLE "marketing_lists" ADD CONSTRAINT "marketing_lists_created_by_fk" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE set null;--> statement-breakpoint
ALTER TABLE "marketing_lists" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "marketing_lists" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "marketing_lists_functions_only" ON "marketing_lists" FOR SELECT USING ("source" = app.current_org()::text);--> statement-breakpoint

CREATE TABLE "marketing_tags" (
	"name" text PRIMARY KEY NOT NULL,
	"applies_to" text DEFAULT 'contact' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "marketing_tags_name_usable" CHECK (btrim("name") = "name" AND "name" <> '' AND length("name") <= 40),
	-- What a tag is put on. Contacts are the only kind today.
	CONSTRAINT "marketing_tags_applies_to_valid" CHECK ("applies_to" IN ('contact'))
);--> statement-breakpoint
ALTER TABLE "marketing_tags" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "marketing_tags" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "marketing_tags_functions_only" ON "marketing_tags" FOR SELECT USING ("applies_to" = app.current_org()::text);--> statement-breakpoint

CREATE TABLE "marketing_audiences" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"kind" text DEFAULT 'filter' NOT NULL,
	"spec" jsonb NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "marketing_audiences_name_usable" CHECK (btrim("name") <> '' AND length("name") <= 80),
	-- A saved audience is the filter, read again each time it is used; never a frozen list of people.
	CONSTRAINT "marketing_audiences_kind_valid" CHECK ("kind" IN ('filter')),
	CONSTRAINT "marketing_audiences_spec_object" CHECK (jsonb_typeof("spec") = 'object')
);--> statement-breakpoint
ALTER TABLE "marketing_audiences" ADD CONSTRAINT "marketing_audiences_created_by_fk" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE set null;--> statement-breakpoint
ALTER TABLE "marketing_audiences" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "marketing_audiences" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "marketing_audiences_functions_only" ON "marketing_audiences" FOR SELECT USING ("kind" = app.current_org()::text);--> statement-breakpoint

CREATE TABLE "marketing_templates" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"kind" text NOT NULL,
	"html" text NOT NULL,
	"design" jsonb,
	"created_by" uuid,
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "marketing_templates_name_usable" CHECK (btrim("name") <> '' AND length("name") <= 80),
	CONSTRAINT "marketing_templates_kind_valid" CHECK ("kind" IN ('newsletter', 'promo', 'welcome')),
	CONSTRAINT "marketing_templates_html_usable" CHECK (btrim("html") <> '' AND length("html") <= 200000),
	-- A design is his designer's blocks: an object, or none (a template written as HTML).
	CONSTRAINT "marketing_templates_design_object" CHECK ("design" IS NULL OR jsonb_typeof("design") = 'object')
);--> statement-breakpoint
ALTER TABLE "marketing_templates" ADD CONSTRAINT "marketing_templates_created_by_fk" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE set null;--> statement-breakpoint
ALTER TABLE "marketing_templates" ADD CONSTRAINT "marketing_templates_updated_by_fk" FOREIGN KEY ("updated_by") REFERENCES "users"("id") ON DELETE set null;--> statement-breakpoint
ALTER TABLE "marketing_templates" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "marketing_templates" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "marketing_templates_functions_only" ON "marketing_templates" FOR SELECT USING ("kind" = app.current_org()::text);--> statement-breakpoint
-- His "Plain letter" is the one template of his eight seeded: it says nothing that may not be true. The
-- other seven announce a plan, a discount code, gigs and workshops that do not exist here.
INSERT INTO "marketing_templates" ("name", "kind", "html") VALUES ('Plain letter', 'newsletter',
  '<div style="font-family:Arial,sans-serif;max-width:560px;margin:0 auto;padding:24px;font-size:15px;line-height:1.6;color:#222"><p>Hi {name},</p><p>Write your message here.</p><p>Warm regards,<br>Team Costume AI Studio</p><p style="font-size:12px;color:#999"><a href="{unsubscribe}" style="color:#999">Unsubscribe</a></p></div>');--> statement-breakpoint

CREATE TABLE "marketing_campaigns" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"num" integer NOT NULL GENERATED ALWAYS AS IDENTITY (START WITH 1001),
	"channel" text NOT NULL,
	"type" text NOT NULL,
	"welcome_for" text,
	"name" text NOT NULL,
	"subject" text,
	"preview" text,
	"html" text,
	"design" jsonb,
	"template_id" uuid,
	"message" text,
	"picture_sha" text,
	"audience" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"send_at" timestamp with time zone,
	"recipients" integer,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "marketing_campaigns_channel_valid" CHECK ("channel" IN ('email', 'whatsapp')),
	CONSTRAINT "marketing_campaigns_type_valid" CHECK ("type" IN ('newsletter', 'promo', 'welcome', 'whatsapp')),
	-- WhatsApp campaigns are their own type, and only they are.
	CONSTRAINT "marketing_campaigns_type_of_channel" CHECK (("channel" = 'whatsapp') = ("type" = 'whatsapp')),
	-- A welcome email says which welcome; nothing else does. NULL is decided by the IS [NOT] NULL arms.
	CONSTRAINT "marketing_campaigns_welcome_for_valid" CHECK (("type" = 'welcome' AND "welcome_for" IS NOT NULL AND "welcome_for" IN ('joining', 'subscribing', 'paid', 'non'))
	  OR ("type" <> 'welcome' AND "welcome_for" IS NULL)),
	CONSTRAINT "marketing_campaigns_name_usable" CHECK (btrim("name") <> '' AND length("name") <= 120),
	CONSTRAINT "marketing_campaigns_subject_usable" CHECK ("subject" IS NULL OR (btrim("subject") <> '' AND length("subject") <= 200)),
	CONSTRAINT "marketing_campaigns_preview_usable" CHECK ("preview" IS NULL OR (btrim("preview") <> '' AND length("preview") <= 200)),
	CONSTRAINT "marketing_campaigns_html_usable" CHECK ("html" IS NULL OR (btrim("html") <> '' AND length("html") <= 200000)),
	CONSTRAINT "marketing_campaigns_design_object" CHECK ("design" IS NULL OR jsonb_typeof("design") = 'object'),
	CONSTRAINT "marketing_campaigns_message_usable" CHECK ("message" IS NULL OR (btrim("message") <> '' AND length("message") <= 1000)),
	CONSTRAINT "marketing_campaigns_picture_shape" CHECK ("picture_sha" IS NULL OR "picture_sha" ~ '^[0-9a-f]{64}$'),
	-- An email carries HTML and no WhatsApp message; a WhatsApp campaign the other way round.
	CONSTRAINT "marketing_campaigns_each_channel_body" CHECK (("channel" = 'email' AND "message" IS NULL AND "picture_sha" IS NULL)
	  OR ("channel" = 'whatsapp' AND "html" IS NULL AND "design" IS NULL AND "subject" IS NULL AND "preview" IS NULL)),
	CONSTRAINT "marketing_campaigns_audience_object" CHECK (jsonb_typeof("audience") = 'object'),
	CONSTRAINT "marketing_campaigns_status_valid" CHECK ("status" IN ('draft', 'scheduled', 'sent', 'on', 'off')),
	-- On and Off belong to the automatic welcomes (joining, subscribing, paid), and only to them.
	CONSTRAINT "marketing_campaigns_switch_is_welcome" CHECK ("status" NOT IN ('on', 'off')
	  OR ("type" = 'welcome' AND "welcome_for" IS NOT NULL AND "welcome_for" IN ('joining', 'subscribing', 'paid'))),
	-- An automatic welcome is never sent to a list by hand: it goes to each person at their moment.
	CONSTRAINT "marketing_campaigns_auto_never_sent" CHECK ("status" NOT IN ('scheduled', 'sent')
	  OR "welcome_for" IS NULL OR "welcome_for" = 'non'),
	-- No WhatsApp provider is connected: a WhatsApp campaign stays a draft.
	CONSTRAINT "marketing_campaigns_whatsapp_waits" CHECK ("channel" <> 'whatsapp' OR "status" = 'draft'),
	-- Sent and scheduled have their time and the number of people; nothing else has either.
	CONSTRAINT "marketing_campaigns_sent_whole" CHECK (("status" IN ('scheduled', 'sent') AND "send_at" IS NOT NULL AND "recipients" IS NOT NULL AND "recipients" > 0)
	  OR ("status" NOT IN ('scheduled', 'sent') AND "send_at" IS NULL AND "recipients" IS NULL)),
	-- What is sent or switched on has its subject and its email.
	CONSTRAINT "marketing_campaigns_ready_when_live" CHECK ("status" IN ('draft', 'off') OR "channel" <> 'email'
	  OR ("subject" IS NOT NULL AND "html" IS NOT NULL))
);--> statement-breakpoint
ALTER TABLE "marketing_campaigns" ADD CONSTRAINT "marketing_campaigns_template_fk" FOREIGN KEY ("template_id") REFERENCES "marketing_templates"("id") ON DELETE set null;--> statement-breakpoint
ALTER TABLE "marketing_campaigns" ADD CONSTRAINT "marketing_campaigns_created_by_fk" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE set null;--> statement-breakpoint
-- One welcome of each automatic kind is On at a time.
CREATE UNIQUE INDEX "marketing_campaigns_one_welcome_on" ON "marketing_campaigns" ("welcome_for") WHERE "status" = 'on';--> statement-breakpoint
ALTER TABLE "marketing_campaigns" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "marketing_campaigns" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "marketing_campaigns_functions_only" ON "marketing_campaigns" FOR SELECT USING ("channel" = app.current_org()::text);--> statement-breakpoint

-- Each message a campaign sent, in his Messaging History as every other, now says which campaign.
ALTER TABLE "cms_messages" ADD COLUMN "campaign_id" uuid;--> statement-breakpoint
ALTER TABLE "cms_messages" ADD CONSTRAINT "cms_messages_campaign_fk" FOREIGN KEY ("campaign_id") REFERENCES "marketing_campaigns"("id") ON DELETE set null;--> statement-breakpoint
CREATE INDEX "cms_messages_campaign" ON "cms_messages" ("campaign_id");--> statement-breakpoint

-- ── helpers (no grant: only the functions below call them) ──

-- A fresh unsubscribe token: 122 random bits as 32 hex characters.
CREATE OR REPLACE FUNCTION app.mk_token() RETURNS text
  LANGUAGE sql VOLATILE AS $$ SELECT replace(gen_random_uuid()::text, '-', '') $$;--> statement-breakpoint

-- The contact for an address, made when first needed. A registered person's address is linked to them.
CREATE OR REPLACE FUNCTION app.mk_contact(p_email text, p_user uuid) RETURNS uuid
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_email text := lower(btrim(coalesce(p_email, ''))); v_id uuid;
BEGIN
  SELECT id INTO v_id FROM marketing_contacts WHERE email = v_email;
  IF v_id IS NOT NULL THEN
    IF p_user IS NOT NULL THEN UPDATE marketing_contacts SET user_id = p_user WHERE id = v_id AND user_id IS NULL; END IF;
    RETURN v_id;
  END IF;
  INSERT INTO marketing_contacts (email, user_id, source, token) VALUES (v_email, p_user, CASE WHEN p_user IS NULL THEN 'import' ELSE 'user' END, app.mk_token())
  ON CONFLICT (email) DO NOTHING RETURNING id INTO v_id;
  IF v_id IS NULL THEN SELECT id INTO v_id FROM marketing_contacts WHERE email = v_email; END IF;
  RETURN v_id;
END;
$$;--> statement-breakpoint

-- Paid membership, as billing/state.ts isPaying says it, and Enterprise (a contract, set by an administrator).
CREATE OR REPLACE FUNCTION app.mk_paid(p_plan text, p_status text, p_razorpay text) RETURNS boolean
  LANGUAGE sql IMMUTABLE AS $$
  SELECT coalesce(p_status IN ('active', 'past_due') AND (
    (p_plan IN ('plus', 'gold', 'platinum') AND p_razorpay IS NOT NULL) OR p_plan = 'enterprise'), false)
$$;--> statement-breakpoint

-- A text array from a jsonb array of strings; anything else is none.
CREATE OR REPLACE FUNCTION app.mk_words(p jsonb) RETURNS text[]
  LANGUAGE sql IMMUTABLE AS $$
  SELECT coalesce(ARRAY(SELECT btrim(x) FROM jsonb_array_elements_text(CASE WHEN jsonb_typeof(p) = 'array' THEN p ELSE '[]'::jsonb END) x
    WHERE btrim(x) <> ''), '{}'::text[])
$$;--> statement-breakpoint

/*
 * HIS AUDIENCE, AS PEOPLE. `p_spec` is his filter (mkxA):
 *   groups   Users | Production houses | Tailor workshops | Freelancer profiles
 *   roles    his kinds of user (app.cms_role_of), when Users is chosen; none means every kind
 *   cities   none means every city
 *   joined   any | w1 | w2 | w3 | old       (7, 30, 90 days, older than 90)
 *   plan     any | paid | free | a plan's name (app.cms_plan_name)
 *   sub      any | sub | non                (subscribed to the newsletter or not)
 *   act      any | on | off                 (seen in the last 30 days, or not)
 *   kyc      any | Verified | Pending | Rejected | Not submitted
 *   skip     leave out suspended accounts and sign-ups still waiting for approval
 *   tags     only people with any of these tags
 *   lists    imported lists, added after the filter (his mkxFilter does the same)
 * One row per address. AN ADDRESS THAT UNSUBSCRIBED IS NEVER IN IT.
 * Brands and Instagram brands are not offered: no email address is stored for either.
 */
CREATE OR REPLACE FUNCTION app.mk_people(p_spec jsonb) RETURNS TABLE (
  user_id uuid, contact_id uuid, grp text, name text, email text, phone text, city text, subscribed boolean)
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
#variable_conflict use_column
DECLARE
  v_groups text[] := app.mk_words(p_spec -> 'groups');
  v_roles text[] := app.mk_words(p_spec -> 'roles');
  v_cities text[] := ARRAY(SELECT lower(x) FROM unnest(app.mk_words(p_spec -> 'cities')) x);
  v_joined text := coalesce(p_spec ->> 'joined', 'any');
  v_plan text := coalesce(p_spec ->> 'plan', 'any');
  v_sub text := coalesce(p_spec ->> 'sub', 'any');
  v_act text := coalesce(p_spec ->> 'act', 'any');
  v_kyc text := coalesce(p_spec ->> 'kyc', 'any');
  v_skip boolean := coalesce(p_spec ->> 'skip', 'true') <> 'false';
  v_tags text[] := app.mk_words(p_spec -> 'tags');
  v_lists uuid[] := ARRAY(SELECT x::uuid FROM unnest(app.mk_words(p_spec -> 'lists')) x
    WHERE x ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$');
BEGIN
  RETURN QUERY
  WITH base AS (
    SELECT u.id AS uid, 1 AS ord, 'Users'::text AS g, lower(u.email) AS em FROM users u
    WHERE 'Users' = ANY(v_groups) AND (cardinality(v_roles) = 0 OR app.cms_role_of(u.persona) = ANY(v_roles))
    UNION ALL
    SELECT h.owner_id, 2, 'Production houses', lower(u.email) FROM app.cms_house_orgs() h JOIN users u ON u.id = h.owner_id
    WHERE 'Production houses' = ANY(v_groups)
    UNION ALL
    SELECT m.user_id, 3, 'Tailor workshops', lower(u.email) FROM memberships m JOIN users u ON u.id = m.user_id
    WHERE 'Tailor workshops' = ANY(v_groups) AND m.role = 'owner' AND u.persona = 'tailor'
    UNION ALL
    SELECT f.user_id, 4, 'Freelancer profiles', lower(coalesce(nullif(btrim(f.email), ''), u.email)) FROM freelancer_portfolios f JOIN users u ON u.id = f.user_id
    WHERE 'Freelancer profiles' = ANY(v_groups) AND NOT f.is_sample
  ), one AS (
    SELECT DISTINCT ON (b.em) b.uid, b.g, b.em FROM base b WHERE b.em ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' ORDER BY b.em, b.ord
  ), facts AS (
    SELECT o.uid, o.g, o.em, coalesce(nullif(btrim(u.display_name), ''), u.email) AS nm, u.phone AS ph, u.city AS ct,
      u.created_at AS joined_at, u.kyc_status, u.approval, u.disabled_at,
      s.plan, s.status AS sub_status, s.razorpay_subscription_id,
      (SELECT max(se.last_seen_at) FROM sessions se WHERE se.user_id = u.id) AS seen,
      c.id AS cid, c.subscribed_at, c.unsubscribed_at, coalesce(c.tags, '{}'::text[]) AS tg
    FROM one o JOIN users u ON u.id = o.uid
    LEFT JOIN LATERAL (SELECT ho.org_id FROM app.auth_home_org(u.id) ho) h ON true
    LEFT JOIN subscriptions s ON s.org_id = h.org_id
    LEFT JOIN marketing_contacts c ON c.email = o.em
  ), chosen AS (
    SELECT f.* FROM facts f
    WHERE f.unsubscribed_at IS NULL
      AND (cardinality(v_cities) = 0 OR lower(btrim(coalesce(f.ct, ''))) = ANY(v_cities))
      AND (v_joined = 'any'
        OR (v_joined = 'w1' AND f.joined_at > now() - interval '7 days')
        OR (v_joined = 'w2' AND f.joined_at > now() - interval '30 days')
        OR (v_joined = 'w3' AND f.joined_at > now() - interval '90 days')
        OR (v_joined = 'old' AND f.joined_at <= now() - interval '90 days'))
      AND (v_plan = 'any'
        OR (v_plan = 'paid' AND app.mk_paid(f.plan, f.sub_status, f.razorpay_subscription_id))
        OR (v_plan = 'free' AND NOT app.mk_paid(f.plan, f.sub_status, f.razorpay_subscription_id))
        OR (f.plan IS NOT NULL AND app.cms_plan_name(f.plan) = v_plan))
      AND (v_sub = 'any' OR (v_sub = 'sub' AND f.subscribed_at IS NOT NULL) OR (v_sub = 'non' AND f.subscribed_at IS NULL))
      AND (v_act = 'any' OR (v_act = 'on' AND f.seen > now() - interval '30 days')
        OR (v_act = 'off' AND (f.seen IS NULL OR f.seen <= now() - interval '30 days')))
      AND (v_kyc = 'any' OR app.cms_kyc_name(f.kyc_status) = v_kyc)
      AND (NOT v_skip OR (f.disabled_at IS NULL AND f.approval = 'approved'))
      AND (cardinality(v_tags) = 0 OR f.tg && v_tags)
  ), imported AS (
    SELECT DISTINCT ON (c.email) c.user_id AS uid, c.id AS cid, 'Imported · ' || l.name AS g, coalesce(c.name, split_part(c.email, '@', 1)) AS nm,
      c.email AS em, c.phone AS ph, c.city AS ct, c.subscribed_at IS NOT NULL AS sub
    FROM marketing_contacts c JOIN marketing_lists l ON l.id = ANY(c.lists)
    WHERE l.id = ANY(v_lists) AND c.unsubscribed_at IS NULL AND NOT EXISTS (SELECT 1 FROM chosen ch WHERE ch.em = c.email)
    ORDER BY c.email, l.created_at, l.id
  ), everyone AS (
    SELECT ch.uid, ch.cid, ch.g, ch.nm, ch.em, ch.ph, ch.ct, ch.subscribed_at IS NOT NULL AS sub FROM chosen ch
    UNION ALL
    SELECT i.uid, i.cid, i.g, i.nm, i.em, i.ph, i.ct, i.sub FROM imported i
  )
  SELECT e.uid, e.cid, e.g, e.nm, e.em, e.ph, e.ct, e.sub FROM everyone e ORDER BY e.em;
END;
$$;--> statement-breakpoint

-- A spec as his composer may send it: the keys he has, of the right types; anything else is refused by name.
CREATE OR REPLACE FUNCTION app.mk_spec_check(p_spec jsonb) RETURNS jsonb
  LANGUAGE plpgsql IMMUTABLE AS $$
BEGIN
  IF p_spec IS NULL OR jsonb_typeof(p_spec) <> 'object' THEN RAISE EXCEPTION 'Say who the campaign is for.' USING ERRCODE = '22023'; END IF;
  IF coalesce(p_spec ->> 'joined', 'any') NOT IN ('any', 'w1', 'w2', 'w3', 'old') THEN RAISE EXCEPTION 'Joined is any time, the last 7, 30 or 90 days, or older.' USING ERRCODE = '22023'; END IF;
  IF coalesce(p_spec ->> 'sub', 'any') NOT IN ('any', 'sub', 'non') THEN RAISE EXCEPTION 'Subscription is everyone, subscribed or not subscribed.' USING ERRCODE = '22023'; END IF;
  IF coalesce(p_spec ->> 'act', 'any') NOT IN ('any', 'on', 'off') THEN RAISE EXCEPTION 'Activity is any, active or quiet.' USING ERRCODE = '22023'; END IF;
  IF coalesce(p_spec ->> 'kyc', 'any') NOT IN ('any', 'Verified', 'Pending', 'Rejected', 'Not submitted') THEN RAISE EXCEPTION 'KYC is any, Verified, Pending, Rejected or Not submitted.' USING ERRCODE = '22023'; END IF;
  IF EXISTS (SELECT 1 FROM unnest(app.mk_words(p_spec -> 'groups')) g WHERE g NOT IN ('Users', 'Production houses', 'Tailor workshops', 'Freelancer profiles')) THEN
    RAISE EXCEPTION 'Pick who to send to from the groups offered.' USING ERRCODE = '22023';
  END IF;
  RETURN p_spec;
END;
$$;--> statement-breakpoint

-- A campaign as his table and composer read it. Scheduled becomes Sent once its time has passed: the outbox
-- held each mail until then (next_attempt_at), so nothing has to flip it.
CREATE OR REPLACE FUNCTION app.mk_campaign_json(c marketing_campaigns) RETURNS jsonb
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT jsonb_build_object('id', c.id, 'ref', 'MC-' || c.num, 'ch', c.channel, 'type', c.type, 'wcat', c.welcome_for, 'name', c.name,
    'subject', c.subject, 'pre', c.preview, 'html', c.html, 'design', c.design, 'tpl', c.template_id, 'msg', c.message,
    'picture', CASE WHEN c.picture_sha IS NULL THEN NULL ELSE '/api/cms-image/' || c.picture_sha END,
    'audience', c.audience,
    'status', CASE c.status WHEN 'draft' THEN 'Draft' WHEN 'sent' THEN 'Sent' WHEN 'on' THEN 'On' WHEN 'off' THEN 'Off'
                 ELSE CASE WHEN c.send_at <= now() THEN 'Sent' ELSE 'Scheduled' END END,
    'at', coalesce(c.send_at, c.updated_at), 'count', coalesce(c.recipients, 0),
    'delivered', (SELECT count(*) FROM cms_messages m JOIN mail_outbox o ON o.id = m.mail_id WHERE m.campaign_id = c.id AND o.status = 'sent'),
    'failed', (SELECT count(*) FROM cms_messages m LEFT JOIN mail_outbox o ON o.id = m.mail_id WHERE m.campaign_id = c.id
      AND (m.status = 'Failed' OR o.status = 'failed')),
    'messages', (SELECT count(*) FROM cms_messages m WHERE m.campaign_id = c.id))
$$;--> statement-breakpoint

-- ── his pages (each starts with the Messaging module, as his Messaging page does) ──

CREATE OR REPLACE FUNCTION app.cms_mk_campaigns() RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  PERFORM app.require_cms('Messaging');
  RETURN coalesce((SELECT jsonb_agg(app.mk_campaign_json(c) - 'html' - 'design' - 'audience' ORDER BY coalesce(c.send_at, c.updated_at) DESC, c.id)
    FROM marketing_campaigns c), '[]'::jsonb);
END;
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.cms_mk_campaign(p_id uuid) RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  PERFORM app.require_cms('Messaging');
  RETURN (SELECT app.mk_campaign_json(c) FROM marketing_campaigns c WHERE c.id = p_id);
END;
$$;--> statement-breakpoint

-- Save a draft (new when p_id is NULL), or an automatic welcome's words while it is On or Off.
CREATE OR REPLACE FUNCTION app.cms_mk_campaign_save(p_id uuid, p jsonb) RETURNS uuid
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Messaging'); v_id uuid; v_before jsonb; v_status text;
  v_ch text := coalesce(p ->> 'ch', 'email');
  v_type text := CASE WHEN coalesce(p ->> 'ch', 'email') = 'whatsapp' THEN 'whatsapp' ELSE coalesce(p ->> 'type', 'newsletter') END;
  v_tpl uuid;
BEGIN
  IF v_ch NOT IN ('email', 'whatsapp') THEN RAISE EXCEPTION 'A campaign is an email or a WhatsApp message.' USING ERRCODE = '22023'; END IF;
  IF v_type NOT IN ('newsletter', 'promo', 'welcome', 'whatsapp') THEN RAISE EXCEPTION 'Pick Newsletter, Promotional offer or Welcome email.' USING ERRCODE = '22023'; END IF;
  PERFORM app.mk_spec_check(coalesce(p -> 'audience', '{}'::jsonb));
  IF nullif(p ->> 'tpl', '') ~ '^[0-9a-f-]{36}$' THEN SELECT id INTO v_tpl FROM marketing_templates WHERE id = (p ->> 'tpl')::uuid; END IF;
  IF p_id IS NOT NULL THEN
    SELECT app.mk_campaign_json(c), c.status INTO v_before, v_status FROM marketing_campaigns c WHERE c.id = p_id;
    IF v_before IS NULL THEN RAISE EXCEPTION 'There is no such campaign.' USING ERRCODE = 'P0002'; END IF;
    IF v_status IN ('sent', 'scheduled') THEN RAISE EXCEPTION 'A campaign that was sent or scheduled is kept as it went out. Copy it to change it.' USING ERRCODE = '22023'; END IF;
    IF v_status IN ('on', 'off') AND (v_type <> 'welcome' OR (p ->> 'wcat') IS DISTINCT FROM (v_before ->> 'wcat')) THEN
      RAISE EXCEPTION 'An automatic welcome stays the welcome it is.' USING ERRCODE = '22023';
    END IF;
    IF v_status = 'on' AND (nullif(btrim(p ->> 'subject'), '') IS NULL OR nullif(btrim(p ->> 'html'), '') IS NULL) THEN
      RAISE EXCEPTION 'A welcome email that is on keeps its subject and its email.' USING ERRCODE = '22023';
    END IF;
  END IF;
  IF p_id IS NULL THEN
    INSERT INTO marketing_campaigns (channel, type, welcome_for, name, subject, preview, html, design, template_id, message, picture_sha, audience, created_by)
    VALUES (v_ch, v_type, CASE WHEN v_type = 'welcome' THEN coalesce(nullif(p ->> 'wcat', ''), 'joining') END,
      coalesce(nullif(btrim(p ->> 'name'), ''), nullif(btrim(p ->> 'subject'), ''), left(nullif(btrim(p ->> 'msg'), ''), 40), 'Untitled'),
      CASE WHEN v_ch = 'email' THEN nullif(btrim(p ->> 'subject'), '') END, CASE WHEN v_ch = 'email' THEN nullif(btrim(p ->> 'pre'), '') END,
      CASE WHEN v_ch = 'email' THEN nullif(btrim(p ->> 'html'), '') END,
      CASE WHEN v_ch = 'email' AND jsonb_typeof(p -> 'design') = 'object' THEN p -> 'design' END, v_tpl,
      CASE WHEN v_ch = 'whatsapp' THEN nullif(btrim(p ->> 'msg'), '') END,
      CASE WHEN v_ch = 'whatsapp' THEN nullif(p ->> 'pictureSha', '') END,
      coalesce(p -> 'audience', '{}'::jsonb), v_admin)
    RETURNING id INTO v_id;
    PERFORM app.cms_audit(v_admin, 'campaign.draft', 'message', v_id::text, NULL, NULL, app.mk_campaign_json((SELECT c FROM marketing_campaigns c WHERE c.id = v_id)) - 'html' - 'design');
    RETURN v_id;
  END IF;
  UPDATE marketing_campaigns SET type = v_type, channel = v_ch,
    welcome_for = CASE WHEN v_type = 'welcome' THEN coalesce(nullif(p ->> 'wcat', ''), 'joining') END,
    name = coalesce(nullif(btrim(p ->> 'name'), ''), nullif(btrim(p ->> 'subject'), ''), left(nullif(btrim(p ->> 'msg'), ''), 40), 'Untitled'),
    subject = CASE WHEN v_ch = 'email' THEN nullif(btrim(p ->> 'subject'), '') END,
    preview = CASE WHEN v_ch = 'email' THEN nullif(btrim(p ->> 'pre'), '') END,
    html = CASE WHEN v_ch = 'email' THEN nullif(btrim(p ->> 'html'), '') END,
    design = CASE WHEN v_ch = 'email' AND jsonb_typeof(p -> 'design') = 'object' THEN p -> 'design' END,
    template_id = v_tpl,
    message = CASE WHEN v_ch = 'whatsapp' THEN nullif(btrim(p ->> 'msg'), '') END,
    picture_sha = CASE WHEN v_ch = 'whatsapp' THEN nullif(p ->> 'pictureSha', '') END,
    audience = coalesce(p -> 'audience', '{}'::jsonb), updated_at = now()
  WHERE id = p_id;
  PERFORM app.cms_audit(v_admin, 'campaign.edit', 'message', p_id::text, NULL, v_before - 'html' - 'design',
    app.mk_campaign_json((SELECT c FROM marketing_campaigns c WHERE c.id = p_id)) - 'html' - 'design');
  RETURN p_id;
END;
$$;--> statement-breakpoint

-- His Copy: a draft with everything but its sending.
CREATE OR REPLACE FUNCTION app.cms_mk_campaign_copy(p_id uuid) RETURNS uuid
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Messaging'); v_id uuid;
BEGIN
  INSERT INTO marketing_campaigns (channel, type, welcome_for, name, subject, preview, html, design, template_id, message, picture_sha, audience, created_by)
  SELECT channel, type, welcome_for, left(name, 113) || ' (copy)', subject, preview, html, design, template_id, message, picture_sha, audience, v_admin
  FROM marketing_campaigns WHERE id = p_id RETURNING id INTO v_id;
  IF v_id IS NULL THEN RAISE EXCEPTION 'There is no such campaign.' USING ERRCODE = 'P0002'; END IF;
  PERFORM app.cms_audit(v_admin, 'campaign.copy', 'message', v_id::text, NULL, jsonb_build_object('from', p_id), NULL);
  RETURN v_id;
END;
$$;--> statement-breakpoint

-- Delete: a draft or a switched-off welcome; a scheduled campaign before its time, which cancels each mail
-- still waiting in the outbox. A sent campaign is kept as it went out.
CREATE OR REPLACE FUNCTION app.cms_mk_campaign_delete(p_id uuid) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Messaging'); v_c marketing_campaigns;
BEGIN
  SELECT * INTO v_c FROM marketing_campaigns WHERE id = p_id;
  IF v_c.id IS NULL THEN RAISE EXCEPTION 'There is no such campaign.' USING ERRCODE = 'P0002'; END IF;
  IF v_c.status = 'sent' OR (v_c.status = 'scheduled' AND v_c.send_at <= now()) THEN
    RAISE EXCEPTION 'A sent campaign stays in the record.' USING ERRCODE = '22023';
  END IF;
  IF v_c.status = 'on' THEN RAISE EXCEPTION 'Switch the welcome email off first.' USING ERRCODE = '22023'; END IF;
  IF v_c.status = 'scheduled' THEN
    UPDATE mail_outbox o SET status = 'failed', last_error = 'The campaign was cancelled before it went out.'
    FROM cms_messages m WHERE m.campaign_id = p_id AND o.id = m.mail_id AND o.status = 'queued';
  END IF;
  DELETE FROM marketing_campaigns WHERE id = p_id;
  PERFORM app.cms_audit(v_admin, CASE WHEN v_c.status = 'scheduled' THEN 'campaign.cancel' ELSE 'campaign.delete' END, 'message', p_id::text, NULL,
    app.mk_campaign_json(v_c) - 'html' - 'design', NULL);
END;
$$;--> statement-breakpoint

/*
 * Who a campaign goes to, for the API to address each mail: the people its audience names now, each with the
 * token of their unsubscribe link (a contact is made for anyone who has none yet). Only a draft email that is
 * not an automatic welcome can be sent this way, and it must have its subject and its email.
 */
CREATE OR REPLACE FUNCTION app.cms_mk_send_list(p_id uuid) RETURNS jsonb
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_c marketing_campaigns; v_out jsonb;
BEGIN
  PERFORM app.require_cms('Messaging');
  SELECT * INTO v_c FROM marketing_campaigns WHERE id = p_id FOR UPDATE;
  IF v_c.id IS NULL THEN RAISE EXCEPTION 'There is no such campaign.' USING ERRCODE = 'P0002'; END IF;
  IF v_c.channel = 'whatsapp' THEN RAISE EXCEPTION 'WhatsApp is not connected yet, so a WhatsApp campaign cannot be sent.' USING ERRCODE = '22023'; END IF;
  IF v_c.status <> 'draft' THEN RAISE EXCEPTION 'This campaign was already sent or scheduled.' USING ERRCODE = '22023'; END IF;
  IF v_c.welcome_for IN ('joining', 'subscribing', 'paid') THEN
    RAISE EXCEPTION 'This welcome email goes to each person when it happens. Switch it on instead of sending it.' USING ERRCODE = '22023';
  END IF;
  IF v_c.subject IS NULL OR v_c.html IS NULL THEN RAISE EXCEPTION 'Add a subject and the email content.' USING ERRCODE = '22023'; END IF;
  SELECT coalesce(jsonb_agg(jsonb_build_object('userId', p.user_id, 'contactId', app.mk_contact(p.email, p.user_id), 'name', p.name,
      'email', p.email, 'city', p.city) ORDER BY p.email), '[]'::jsonb)
  INTO v_out FROM app.mk_people(v_c.audience) p;
  RETURN coalesce((SELECT jsonb_agg(r || jsonb_build_object('token', c.token)) FROM jsonb_array_elements(v_out) r
    JOIN marketing_contacts c ON c.id = (r ->> 'contactId')::uuid), '[]'::jsonb);
END;
$$;--> statement-breakpoint

-- One mail of a campaign: its line in his Messaging History, naming the campaign. The mail must be in the
-- outbox, addressed to this contact.
CREATE OR REPLACE FUNCTION app.cms_mk_delivery(p_campaign uuid, p_contact uuid, p_mail uuid) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Messaging'); v_c marketing_campaigns; v_k marketing_contacts; v_label text;
BEGIN
  SELECT * INTO v_c FROM marketing_campaigns WHERE id = p_campaign;
  SELECT * INTO v_k FROM marketing_contacts WHERE id = p_contact;
  IF v_c.id IS NULL OR v_k.id IS NULL THEN RAISE EXCEPTION 'There is no such campaign or person.' USING ERRCODE = 'P0002'; END IF;
  IF NOT EXISTS (SELECT 1 FROM mail_outbox WHERE id = p_mail AND lower(to_email) = v_k.email) THEN
    RAISE EXCEPTION 'That mail is not addressed to this person.' USING ERRCODE = '22023';
  END IF;
  SELECT coalesce(nullif(btrim(u.display_name), ''), v_k.name, v_k.email) INTO v_label FROM (SELECT 1) one LEFT JOIN users u ON u.id = v_k.user_id;
  INSERT INTO cms_messages (channel, template, to_user, to_label, to_address, subject, body, status, mail_id, created_by, campaign_id)
  VALUES ('Email', left(v_c.name, 80), v_k.user_id, left(v_label, 200), v_k.email, v_c.subject, left(coalesce(v_c.subject, v_c.name), 4000), 'Queued', p_mail, v_admin, v_c.id);
END;
$$;--> statement-breakpoint

-- After the mails are in the outbox: the campaign is Sent (now) or Scheduled (later), to this many people. One audit row.
CREATE OR REPLACE FUNCTION app.cms_mk_campaign_sent(p_id uuid, p_send_at timestamptz, p_people integer) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Messaging'); v_later boolean := p_send_at > now() + interval '1 minute';
BEGIN
  IF p_people IS NULL OR p_people < 1 THEN RAISE EXCEPTION 'Pick who to send to first.' USING ERRCODE = '22023'; END IF;
  UPDATE marketing_campaigns SET status = CASE WHEN v_later THEN 'scheduled' ELSE 'sent' END,
    send_at = CASE WHEN v_later THEN p_send_at ELSE now() END, recipients = p_people, updated_at = now()
  WHERE id = p_id AND status = 'draft';
  IF NOT FOUND THEN RAISE EXCEPTION 'This campaign was already sent or scheduled.' USING ERRCODE = '22023'; END IF;
  PERFORM app.cms_audit(v_admin, CASE WHEN v_later THEN 'campaign.schedule' ELSE 'campaign.send' END, 'message', p_id::text, NULL, NULL,
    jsonb_build_object('people', p_people, 'at', CASE WHEN v_later THEN p_send_at ELSE now() END));
END;
$$;--> statement-breakpoint

-- Switch an automatic welcome on (any other of the same moment goes off) or off. One audit row.
CREATE OR REPLACE FUNCTION app.cms_mk_welcome_switch(p_id uuid, p_on boolean) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Messaging'); v_c marketing_campaigns;
BEGIN
  SELECT * INTO v_c FROM marketing_campaigns WHERE id = p_id FOR UPDATE;
  IF v_c.id IS NULL THEN RAISE EXCEPTION 'There is no such campaign.' USING ERRCODE = 'P0002'; END IF;
  IF v_c.type <> 'welcome' OR v_c.welcome_for NOT IN ('joining', 'subscribing', 'paid') THEN
    RAISE EXCEPTION 'Only a welcome email for people joining, subscribing or paying is switched on.' USING ERRCODE = '22023';
  END IF;
  IF p_on IS NULL THEN RAISE EXCEPTION 'Say on or off.' USING ERRCODE = '22023'; END IF;
  IF p_on AND (v_c.subject IS NULL OR v_c.html IS NULL) THEN RAISE EXCEPTION 'Add a subject and the email content.' USING ERRCODE = '22023'; END IF;
  IF p_on THEN
    UPDATE marketing_campaigns SET status = 'off', updated_at = now() WHERE welcome_for = v_c.welcome_for AND status = 'on' AND id <> p_id;
  END IF;
  UPDATE marketing_campaigns SET status = CASE WHEN p_on THEN 'on' ELSE 'off' END, updated_at = now() WHERE id = p_id;
  PERFORM app.cms_audit(v_admin, CASE WHEN p_on THEN 'campaign.welcome.on' ELSE 'campaign.welcome.off' END, 'message', p_id::text, NULL,
    jsonb_build_object('status', v_c.status), jsonb_build_object('status', CASE WHEN p_on THEN 'on' ELSE 'off' END, 'for', v_c.welcome_for));
END;
$$;--> statement-breakpoint

-- His audience box: how many people, and the cities to offer (his fourteen most common).
CREATE OR REPLACE FUNCTION app.cms_mk_audience_count(p_spec jsonb) RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  PERFORM app.require_cms('Messaging');
  PERFORM app.mk_spec_check(p_spec);
  RETURN jsonb_build_object(
    'n', (SELECT count(*) FROM app.mk_people(p_spec)),
    'cities', coalesce((SELECT jsonb_agg(c ORDER BY n DESC, c) FROM (
      SELECT btrim(u.city) AS c, count(*) AS n FROM users u WHERE nullif(btrim(u.city), '') IS NOT NULL GROUP BY btrim(u.city) ORDER BY n DESC, c LIMIT 14) x), '[]'::jsonb),
    'unsubscribed', (SELECT count(*) FROM marketing_contacts WHERE unsubscribed_at IS NOT NULL));
END;
$$;--> statement-breakpoint
-- His "See who" (the first p_limit) and "Download this list" (all, when p_limit is NULL).
CREATE OR REPLACE FUNCTION app.cms_mk_audience_people(p_spec jsonb, p_limit integer) RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  PERFORM app.require_cms('Messaging');
  PERFORM app.mk_spec_check(p_spec);
  RETURN jsonb_build_object('n', (SELECT count(*) FROM app.mk_people(p_spec)),
    'people', coalesce((SELECT jsonb_agg(jsonb_build_object('name', p.name, 'email', p.email, 'phone', p.phone, 'city', p.city, 'grp', p.grp))
      FROM (SELECT * FROM app.mk_people(p_spec) LIMIT p_limit) p), '[]'::jsonb));
END;
$$;--> statement-breakpoint
-- His "Tag these people": every person the audience names gets the tag (made if new). Answers how many were newly tagged.
CREATE OR REPLACE FUNCTION app.cms_mk_tag_people(p_spec jsonb, p_tag text) RETURNS integer
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Messaging'); v_tag text := btrim(coalesce(p_tag, '')); v_n integer;
BEGIN
  PERFORM app.mk_spec_check(p_spec);
  IF v_tag = '' OR length(v_tag) > 40 THEN RAISE EXCEPTION 'Give the tag a name, 40 characters at most.' USING ERRCODE = '22023'; END IF;
  INSERT INTO marketing_tags (name) VALUES (v_tag) ON CONFLICT (name) DO NOTHING;
  WITH ids AS (SELECT app.mk_contact(p.email, p.user_id) AS id FROM app.mk_people(p_spec) p)
  UPDATE marketing_contacts c SET tags = array_append(c.tags, v_tag) FROM ids WHERE c.id = ids.id AND NOT (v_tag = ANY(c.tags));
  GET DIAGNOSTICS v_n = ROW_COUNT;
  PERFORM app.cms_audit(v_admin, 'tag.people', 'message', v_tag, NULL, NULL, jsonb_build_object('tagged', v_n));
  RETURN v_n;
END;
$$;--> statement-breakpoint

-- His Audiences and lists page, and the saved audiences, lists and tags the composer offers.
CREATE OR REPLACE FUNCTION app.cms_mk_audiences() RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  PERFORM app.require_cms('Messaging');
  RETURN jsonb_build_object(
    'segs', coalesce((SELECT jsonb_agg(jsonb_build_object('id', a.id, 'name', a.name, 'spec', a.spec,
        'n', (SELECT count(*) FROM app.mk_people(a.spec))) ORDER BY a.created_at, a.id) FROM marketing_audiences a), '[]'::jsonb),
    'lists', coalesce((SELECT jsonb_agg(jsonb_build_object('id', l.id, 'name', l.name, 'source', l.source, 'at', l.created_at,
        'n', (SELECT count(*) FROM marketing_contacts c WHERE l.id = ANY(c.lists)),
        'sample', (SELECT coalesce(jsonb_agg(e), '[]'::jsonb) FROM (SELECT c.email AS e FROM marketing_contacts c WHERE l.id = ANY(c.lists) ORDER BY c.email LIMIT 2) s))
      ORDER BY l.created_at, l.id) FROM marketing_lists l), '[]'::jsonb),
    'tags', coalesce((SELECT jsonb_agg(jsonb_build_object('name', t.name, 'n', (SELECT count(*) FROM marketing_contacts c WHERE t.name = ANY(c.tags)))
      ORDER BY t.created_at, t.name) FROM marketing_tags t), '[]'::jsonb),
    -- His three figures. Registered people with an address who are not subscribed, and every contact that is.
    'subscribed', (SELECT count(*) FROM marketing_contacts WHERE subscribed_at IS NOT NULL),
    'notSubscribed', (SELECT count(*) FROM users u WHERE NOT EXISTS (SELECT 1 FROM marketing_contacts c WHERE c.email = lower(u.email) AND c.subscribed_at IS NOT NULL)),
    'unsubscribed', (SELECT count(*) FROM marketing_contacts WHERE unsubscribed_at IS NOT NULL),
    'imported', (SELECT count(*) FROM marketing_contacts WHERE cardinality(lists) > 0));
END;
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.cms_mk_audience_save(p_name text, p_spec jsonb) RETURNS uuid
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Messaging'); v_id uuid;
BEGIN
  PERFORM app.mk_spec_check(p_spec);
  IF btrim(coalesce(p_name, '')) = '' OR length(p_name) > 80 THEN RAISE EXCEPTION 'Name the audience, 80 characters at most.' USING ERRCODE = '22023'; END IF;
  INSERT INTO marketing_audiences (name, spec, created_by) VALUES (btrim(p_name), p_spec, v_admin) RETURNING id INTO v_id;
  PERFORM app.cms_audit(v_admin, 'audience.save', 'message', v_id::text, NULL, NULL, jsonb_build_object('name', btrim(p_name), 'spec', p_spec));
  RETURN v_id;
END;
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.cms_mk_audience_delete(p_id uuid) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Messaging'); v_name text;
BEGIN
  DELETE FROM marketing_audiences WHERE id = p_id RETURNING name INTO v_name;
  IF v_name IS NULL THEN RAISE EXCEPTION 'There is no such audience.' USING ERRCODE = 'P0002'; END IF;
  PERFORM app.cms_audit(v_admin, 'audience.delete', 'message', p_id::text, NULL, jsonb_build_object('name', v_name), NULL);
END;
$$;--> statement-breakpoint

/*
 * His "Import a CSV list". The API reads the file or the pasted rows (its CSV reader); here each row is
 * checked again. Answers his summary: rows kept, bad addresses, repeats, and addresses already on the
 * platform. An address that unsubscribed stays unsubscribed: importing it again does not opt it back in.
 */
CREATE OR REPLACE FUNCTION app.cms_mk_list_import(p_name text, p_source text, p_rows jsonb) RETURNS jsonb
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Messaging'); v_list uuid; r jsonb; v_email text; v_seen text[] := '{}';
  v_kept integer := 0; v_bad integer := 0; v_dup integer := 0; v_exist integer := 0; v_cid uuid;
BEGIN
  IF btrim(coalesce(p_name, '')) = '' OR length(p_name) > 80 THEN RAISE EXCEPTION 'Name the list, 80 characters at most.' USING ERRCODE = '22023'; END IF;
  IF p_source NOT IN ('csv', 'pasted') THEN RAISE EXCEPTION 'A list comes from a CSV file or pasted rows.' USING ERRCODE = '22023'; END IF;
  IF jsonb_typeof(p_rows) <> 'array' OR jsonb_array_length(p_rows) = 0 THEN RAISE EXCEPTION 'Add a CSV file or paste some rows.' USING ERRCODE = '22023'; END IF;
  IF jsonb_array_length(p_rows) > 20000 THEN RAISE EXCEPTION 'A list is 20,000 rows at most.' USING ERRCODE = '22023'; END IF;
  INSERT INTO marketing_lists (name, source, created_by) VALUES (btrim(p_name), p_source, v_admin) RETURNING id INTO v_list;
  FOR r IN SELECT * FROM jsonb_array_elements(p_rows) LOOP
    v_email := lower(btrim(coalesce(r ->> 'email', '')));
    IF v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' OR length(v_email) > 254 THEN v_bad := v_bad + 1; CONTINUE; END IF;
    IF v_email = ANY(v_seen) THEN v_dup := v_dup + 1; CONTINUE; END IF;
    v_seen := v_seen || v_email;
    IF EXISTS (SELECT 1 FROM users WHERE lower(email) = v_email) THEN v_exist := v_exist + 1; END IF;
    v_cid := app.mk_contact(v_email, (SELECT id FROM users WHERE lower(email) = v_email LIMIT 1));
    UPDATE marketing_contacts SET lists = array_append(lists, v_list),
      name = coalesce(name, CASE WHEN user_id IS NULL THEN left(nullif(btrim(r ->> 'name'), ''), 120) END),
      phone = coalesce(phone, CASE WHEN user_id IS NULL THEN left(nullif(btrim(r ->> 'phone'), ''), 40) END),
      city = coalesce(city, CASE WHEN user_id IS NULL THEN left(nullif(btrim(r ->> 'city'), ''), 80) END)
    WHERE id = v_cid AND NOT (v_list = ANY(lists));
    v_kept := v_kept + 1;
  END LOOP;
  IF v_kept = 0 THEN RAISE EXCEPTION 'No row has a usable email address.' USING ERRCODE = '22023'; END IF;
  PERFORM app.cms_audit(v_admin, 'list.import', 'message', v_list::text, NULL, NULL,
    jsonb_build_object('name', btrim(p_name), 'rows', v_kept, 'bad', v_bad, 'repeated', v_dup, 'onPlatform', v_exist));
  RETURN jsonb_build_object('id', v_list, 'rows', v_kept, 'bad', v_bad, 'dup', v_dup, 'exist', v_exist);
END;
$$;--> statement-breakpoint
-- Delete a list. A contact it brought, in no other list, not a registered person, and never unsubscribed, goes with it:
-- an unsubscribe is kept, so the address stays out of everything that follows.
CREATE OR REPLACE FUNCTION app.cms_mk_list_delete(p_id uuid) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Messaging'); v_name text;
BEGIN
  DELETE FROM marketing_lists WHERE id = p_id RETURNING name INTO v_name;
  IF v_name IS NULL THEN RAISE EXCEPTION 'There is no such list.' USING ERRCODE = 'P0002'; END IF;
  UPDATE marketing_contacts SET lists = array_remove(lists, p_id) WHERE p_id = ANY(lists);
  DELETE FROM marketing_contacts c WHERE c.source = 'import' AND c.user_id IS NULL AND cardinality(c.lists) = 0 AND cardinality(c.tags) = 0
    AND c.unsubscribed_at IS NULL AND c.subscribed_at IS NULL
    AND NOT EXISTS (SELECT 1 FROM cms_messages m WHERE m.to_address = c.email AND m.campaign_id IS NOT NULL);
  PERFORM app.cms_audit(v_admin, 'list.delete', 'message', p_id::text, NULL, jsonb_build_object('name', v_name), NULL);
END;
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.cms_mk_tag_add(p_tag text) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Messaging'); v_tag text := btrim(coalesce(p_tag, ''));
BEGIN
  IF v_tag = '' OR length(v_tag) > 40 THEN RAISE EXCEPTION 'Give the tag a name, 40 characters at most.' USING ERRCODE = '22023'; END IF;
  INSERT INTO marketing_tags (name) VALUES (v_tag) ON CONFLICT (name) DO NOTHING;
  IF FOUND THEN PERFORM app.cms_audit(v_admin, 'tag.add', 'message', v_tag, NULL, NULL, NULL); END IF;
END;
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.cms_mk_tag_delete(p_tag text) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Messaging'); v_n integer;
BEGIN
  DELETE FROM marketing_tags WHERE name = p_tag;
  IF NOT FOUND THEN RAISE EXCEPTION 'There is no such tag.' USING ERRCODE = 'P0002'; END IF;
  UPDATE marketing_contacts SET tags = array_remove(tags, p_tag) WHERE p_tag = ANY(tags);
  GET DIAGNOSTICS v_n = ROW_COUNT;
  PERFORM app.cms_audit(v_admin, 'tag.delete', 'message', p_tag, NULL, jsonb_build_object('people', v_n), NULL);
END;
$$;--> statement-breakpoint

-- His Email templates.
CREATE OR REPLACE FUNCTION app.cms_mk_templates() RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  PERFORM app.require_cms('Messaging');
  RETURN coalesce((SELECT jsonb_agg(jsonb_build_object('id', t.id, 'name', t.name, 'kind', t.kind, 'html', t.html, 'design', t.design,
      'at', t.updated_at) ORDER BY t.created_at, t.id) FROM marketing_templates t), '[]'::jsonb);
END;
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.cms_mk_template_save(p_id uuid, p_name text, p_kind text, p_html text, p_design jsonb) RETURNS uuid
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Messaging'); v_id uuid; v_before jsonb;
BEGIN
  IF btrim(coalesce(p_name, '')) = '' OR length(p_name) > 80 THEN RAISE EXCEPTION 'Give it a name, 80 characters at most.' USING ERRCODE = '22023'; END IF;
  IF p_kind IS NULL OR p_kind NOT IN ('newsletter', 'promo', 'welcome') THEN RAISE EXCEPTION 'A template is for a newsletter, a promotion or a welcome.' USING ERRCODE = '22023'; END IF;
  IF btrim(coalesce(p_html, '')) = '' THEN RAISE EXCEPTION 'A template needs its email.' USING ERRCODE = '22023'; END IF;
  IF p_id IS NULL THEN
    INSERT INTO marketing_templates (name, kind, html, design, created_by, updated_by)
    VALUES (btrim(p_name), p_kind, p_html, CASE WHEN jsonb_typeof(p_design) = 'object' THEN p_design END, v_admin, v_admin) RETURNING id INTO v_id;
    PERFORM app.cms_audit(v_admin, 'email_template.add', 'template', v_id::text, NULL, NULL, jsonb_build_object('name', btrim(p_name), 'kind', p_kind, 'designed', p_design IS NOT NULL));
    RETURN v_id;
  END IF;
  SELECT jsonb_build_object('name', name, 'kind', kind, 'designed', design IS NOT NULL) INTO v_before FROM marketing_templates WHERE id = p_id;
  IF v_before IS NULL THEN RAISE EXCEPTION 'There is no such template.' USING ERRCODE = 'P0002'; END IF;
  UPDATE marketing_templates SET name = btrim(p_name), kind = p_kind, html = p_html, design = CASE WHEN jsonb_typeof(p_design) = 'object' THEN p_design END,
    updated_by = v_admin, updated_at = now() WHERE id = p_id;
  PERFORM app.cms_audit(v_admin, 'email_template.edit', 'template', p_id::text, NULL, v_before,
    jsonb_build_object('name', btrim(p_name), 'kind', p_kind, 'designed', p_design IS NOT NULL));
  RETURN p_id;
END;
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.cms_mk_template_delete(p_id uuid) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Messaging'); v_name text;
BEGIN
  DELETE FROM marketing_templates WHERE id = p_id RETURNING name INTO v_name;
  IF v_name IS NULL THEN RAISE EXCEPTION 'There is no such template.' USING ERRCODE = 'P0002'; END IF;
  PERFORM app.cms_audit(v_admin, 'email_template.delete', 'template', p_id::text, NULL, jsonb_build_object('name', v_name), NULL);
END;
$$;--> statement-breakpoint

-- His Marketing overview: subscribers, campaigns and results. Opens and clicks are not tracked, so not answered.
CREATE OR REPLACE FUNCTION app.cms_mk_overview() RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  PERFORM app.require_cms('Messaging');
  RETURN jsonb_build_object(
    'subscribed', (SELECT count(*) FROM marketing_contacts WHERE subscribed_at IS NOT NULL),
    'notSubscribed', (SELECT count(*) FROM users u WHERE NOT EXISTS (SELECT 1 FROM marketing_contacts c WHERE c.email = lower(u.email) AND c.subscribed_at IS NOT NULL)),
    'unsubscribed', (SELECT count(*) FROM marketing_contacts WHERE unsubscribed_at IS NOT NULL),
    'emailsSent', (SELECT count(*) FROM cms_messages m JOIN mail_outbox o ON o.id = m.mail_id WHERE m.campaign_id IS NOT NULL AND o.status = 'sent'),
    'emailsWaiting', (SELECT count(*) FROM cms_messages m JOIN mail_outbox o ON o.id = m.mail_id WHERE m.campaign_id IS NOT NULL AND o.status IN ('queued', 'sending')),
    'campaignsSent', (SELECT count(*) FROM marketing_campaigns WHERE status = 'sent' OR (status = 'scheduled' AND send_at <= now())),
    'welcomesOn', (SELECT count(*) FROM marketing_campaigns WHERE status = 'on'),
    'recent', coalesce((SELECT jsonb_agg(x ORDER BY (x ->> 'at') DESC) FROM (
      SELECT app.mk_campaign_json(c) - 'html' - 'design' - 'audience' AS x FROM marketing_campaigns c
      ORDER BY coalesce(c.send_at, c.updated_at) DESC, c.id LIMIT 7) r), '[]'::jsonb));
END;
$$;--> statement-breakpoint

-- His sidebar's figures for Marketing, and his top bar's search.
CREATE OR REPLACE FUNCTION app.cms_counts_marketing() RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  PERFORM app.require_cms(NULL);
  RETURN jsonb_build_object(
    'mkemail', (SELECT count(*) FROM marketing_campaigns WHERE channel = 'email'),
    'mkwa', (SELECT count(*) FROM marketing_campaigns WHERE channel = 'whatsapp'),
    'mkaud', (SELECT count(*) FROM marketing_lists) + (SELECT count(*) FROM marketing_audiences),
    'mktpl', (SELECT count(*) FROM marketing_templates));
END;
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.cms_search_marketing(p_query text) RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_q text := app.cms_like(p_query);
BEGIN
  PERFORM app.require_cms(NULL);
  RETURN coalesce((SELECT jsonb_agg(h) FROM (
    (SELECT jsonb_build_object('kind', 'Campaigns', 'page', CASE WHEN c.channel = 'whatsapp' THEN 'mkwa' ELSE 'mkemail' END, 'table', CASE WHEN c.channel = 'whatsapp' THEN 'mkw' ELSE 'mkc' END, 'id', c.id,
        'title', c.name, 'sub', coalesce(c.subject, c.message, '')) h
     FROM marketing_campaigns c WHERE c.name ILIKE v_q OR coalesce(c.subject, '') ILIKE v_q ORDER BY c.updated_at DESC LIMIT 3)
    UNION ALL
    (SELECT jsonb_build_object('kind', 'Email templates', 'page', 'mktpl', 'table', 'mkt', 'id', t.id, 'title', t.name, 'sub', t.kind)
     FROM marketing_templates t WHERE t.name ILIKE v_q ORDER BY t.updated_at DESC LIMIT 3)
  ) x), '[]'::jsonb);
END;
$$;--> statement-breakpoint

-- ── for everyone else: a person's own newsletter switch, an unsubscribe link, and the welcome emails ──

-- The signed-in person's newsletter state, for their Settings.
CREATE OR REPLACE FUNCTION app.mk_my_newsletter() RETURNS text
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT CASE WHEN c.subscribed_at IS NOT NULL THEN 'subscribed' WHEN c.unsubscribed_at IS NOT NULL THEN 'unsubscribed' ELSE 'not_subscribed' END
  FROM users u LEFT JOIN marketing_contacts c ON c.email = lower(u.email) WHERE u.id = app.actor()
$$;--> statement-breakpoint
-- They switch it on or off. Answers the contact when they have just subscribed (for the welcome email), else NULL.
CREATE OR REPLACE FUNCTION app.mk_set_my_newsletter(p_on boolean) RETURNS uuid
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_user uuid := app.actor(); v_email text; v_id uuid; v_was timestamptz;
BEGIN
  IF p_on IS NULL THEN RAISE EXCEPTION 'Say on or off.' USING ERRCODE = '22023'; END IF;
  SELECT lower(email) INTO v_email FROM users WHERE id = v_user;
  IF v_email IS NULL THEN RAISE EXCEPTION 'There is no such person.' USING ERRCODE = 'P0002'; END IF;
  v_id := app.mk_contact(v_email, v_user);
  SELECT subscribed_at INTO v_was FROM marketing_contacts WHERE id = v_id;
  IF p_on THEN
    UPDATE marketing_contacts SET subscribed_at = coalesce(subscribed_at, now()), unsubscribed_at = NULL WHERE id = v_id;
    RETURN CASE WHEN v_was IS NULL THEN v_id END;
  END IF;
  PERFORM app.mk_unsubscribe_contact(v_id);
  RETURN NULL;
END;
$$;--> statement-breakpoint
-- An address leaves every newsletter and offer: its campaign mail still waiting in the outbox is cancelled.
CREATE OR REPLACE FUNCTION app.mk_unsubscribe_contact(p_contact uuid) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_email text;
BEGIN
  UPDATE marketing_contacts SET subscribed_at = NULL, unsubscribed_at = coalesce(unsubscribed_at, now()) WHERE id = p_contact RETURNING email INTO v_email;
  UPDATE mail_outbox o SET status = 'failed', last_error = 'This address unsubscribed before the mail went out.'
  FROM cms_messages m JOIN marketing_campaigns c ON c.id = m.campaign_id
  WHERE o.id = m.mail_id AND lower(o.to_email) = v_email AND o.status = 'queued' AND c.type IN ('newsletter', 'promo', 'welcome') AND c.status IN ('sent', 'scheduled');
END;
$$;--> statement-breakpoint
-- The unsubscribe page: whose link it is (the address, partly hidden) and its state. NULL for a token nobody holds.
CREATE OR REPLACE FUNCTION app.mk_unsubscribe_view(p_token text) RETURNS jsonb
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT jsonb_build_object('email', left(split_part(c.email, '@', 1), 2) || '…@' || split_part(c.email, '@', 2),
    'state', CASE WHEN c.subscribed_at IS NOT NULL THEN 'subscribed' WHEN c.unsubscribed_at IS NOT NULL THEN 'unsubscribed' ELSE 'not_subscribed' END)
  FROM marketing_contacts c WHERE p_token ~ '^[0-9a-f]{32}$' AND c.token = p_token
$$;--> statement-breakpoint
-- Its two buttons. Answers the contact on a fresh subscription (for the welcome email), the word 'done' as text otherwise.
CREATE OR REPLACE FUNCTION app.mk_unsubscribe(p_token text, p_on boolean) RETURNS jsonb
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_c marketing_contacts;
BEGIN
  SELECT * INTO v_c FROM marketing_contacts WHERE p_token ~ '^[0-9a-f]{32}$' AND token = p_token;
  IF v_c.id IS NULL THEN RETURN NULL; END IF;
  IF p_on THEN
    UPDATE marketing_contacts SET subscribed_at = coalesce(subscribed_at, now()), unsubscribed_at = NULL WHERE id = v_c.id;
    RETURN jsonb_build_object('state', 'subscribed', 'fresh', v_c.subscribed_at IS NULL, 'contact', v_c.id, 'userId', v_c.user_id,
      'orgId', (SELECT h.org_id FROM app.auth_home_org(v_c.user_id) h WHERE v_c.user_id IS NOT NULL));
  END IF;
  PERFORM app.mk_unsubscribe_contact(v_c.id);
  RETURN jsonb_build_object('state', 'unsubscribed', 'fresh', false, 'contact', v_c.id, 'userId', NULL, 'orgId', NULL);
END;
$$;--> statement-breakpoint

-- The contact of a registered person, made if needed (the welcome emails need its token). Only for the
-- person acting: every welcome is sent inside that person's own context (sign-up, Settings, their payment).
CREATE OR REPLACE FUNCTION app.mk_contact_of_user(p_user uuid) RETURNS uuid
  LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT app.mk_contact(u.email, u.id) FROM users u WHERE u.id = p_user AND p_user = app.actor()
$$;--> statement-breakpoint
/*
 * The welcome email that is On for a moment (joining, subscribing, paid), ready to address to one contact:
 * NULL when none is On. The API puts the mail in the outbox, then records it with app.mk_welcome_record.
 */
CREATE OR REPLACE FUNCTION app.mk_welcome_for(p_kind text, p_contact uuid) RETURNS jsonb
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT jsonb_build_object('campaignId', c.id, 'subject', c.subject, 'html', c.html, 'email', k.email, 'token', k.token,
    'name', coalesce(nullif(btrim(u.display_name), ''), k.name, split_part(k.email, '@', 1)), 'city', coalesce(u.city, k.city))
  FROM marketing_campaigns c, marketing_contacts k LEFT JOIN users u ON u.id = k.user_id
  WHERE c.status = 'on' AND c.welcome_for = p_kind AND p_kind IN ('joining', 'subscribing', 'paid') AND k.id = p_contact
    AND k.user_id IS NOT NULL AND k.user_id = app.actor()
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.mk_welcome_record(p_campaign uuid, p_contact uuid, p_mail uuid) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_c marketing_campaigns; v_k marketing_contacts; v_label text;
BEGIN
  SELECT * INTO v_c FROM marketing_campaigns WHERE id = p_campaign AND status = 'on';
  SELECT * INTO v_k FROM marketing_contacts WHERE id = p_contact AND user_id IS NOT NULL AND user_id = app.actor();
  IF v_c.id IS NULL OR v_k.id IS NULL THEN RAISE EXCEPTION 'There is no such welcome email or person.' USING ERRCODE = 'P0002'; END IF;
  IF NOT EXISTS (SELECT 1 FROM mail_outbox WHERE id = p_mail AND lower(to_email) = v_k.email AND status = 'queued') THEN
    RAISE EXCEPTION 'That mail is not addressed to this person.' USING ERRCODE = '22023';
  END IF;
  SELECT coalesce(nullif(btrim(u.display_name), ''), v_k.name, v_k.email) INTO v_label FROM (SELECT 1) one LEFT JOIN users u ON u.id = v_k.user_id;
  INSERT INTO cms_messages (channel, template, to_user, to_label, to_address, subject, body, status, mail_id, created_by, campaign_id)
  VALUES ('Email', left(v_c.name, 80), v_k.user_id, left(v_label, 200), v_k.email, v_c.subject, left(v_c.subject, 4000), 'Queued', p_mail, NULL, v_c.id);
END;
$$;--> statement-breakpoint
-- Is this studio's subscription a paid membership now? (The API asks before and after Razorpay's word.)
CREATE OR REPLACE FUNCTION app.mk_org_paid(p_org uuid) RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT coalesce((SELECT app.mk_paid(s.plan, s.status, s.razorpay_subscription_id) FROM subscriptions s
    WHERE s.org_id = p_org AND p_org = app.current_org()), false)
$$;--> statement-breakpoint

-- ── grants ──
REVOKE ALL ON FUNCTION app.mk_token(), app.mk_contact(text, uuid), app.mk_people(jsonb), app.mk_campaign_json(marketing_campaigns),
  app.mk_unsubscribe_contact(uuid) FROM PUBLIC;--> statement-breakpoint
DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY[
    'app.cms_mk_campaigns()', 'app.cms_mk_campaign(uuid)', 'app.cms_mk_campaign_save(uuid, jsonb)', 'app.cms_mk_campaign_copy(uuid)',
    'app.cms_mk_campaign_delete(uuid)', 'app.cms_mk_send_list(uuid)', 'app.cms_mk_delivery(uuid, uuid, uuid)',
    'app.cms_mk_campaign_sent(uuid, timestamptz, integer)', 'app.cms_mk_welcome_switch(uuid, boolean)',
    'app.cms_mk_audience_count(jsonb)', 'app.cms_mk_audience_people(jsonb, integer)', 'app.cms_mk_tag_people(jsonb, text)',
    'app.cms_mk_audiences()', 'app.cms_mk_audience_save(text, jsonb)', 'app.cms_mk_audience_delete(uuid)',
    'app.cms_mk_list_import(text, text, jsonb)', 'app.cms_mk_list_delete(uuid)', 'app.cms_mk_tag_add(text)', 'app.cms_mk_tag_delete(text)',
    'app.cms_mk_templates()', 'app.cms_mk_template_save(uuid, text, text, text, jsonb)', 'app.cms_mk_template_delete(uuid)',
    'app.cms_mk_overview()', 'app.cms_counts_marketing()', 'app.cms_search_marketing(text)',
    'app.mk_my_newsletter()', 'app.mk_set_my_newsletter(boolean)', 'app.mk_unsubscribe_view(text)', 'app.mk_unsubscribe(text, boolean)',
    'app.mk_contact_of_user(uuid)', 'app.mk_welcome_for(text, uuid)', 'app.mk_welcome_record(uuid, uuid, uuid)', 'app.mk_org_paid(uuid)',
    'app.mk_paid(text, text, text)', 'app.mk_words(jsonb)', 'app.mk_spec_check(jsonb)'
  ] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO costume_app', f);
  END LOOP;
END;
$$;
