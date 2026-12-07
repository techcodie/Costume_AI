-- ════════════════════════════════════════════════════════════════════════════
-- 0166 · SIR'S CMS, MESSAGING — the core every page of his that sends uses
-- (a person's drawer, a house, a lead, a consult request's next update, a
-- broadcast). His Messaging page shows Templates, Send a broadcast and History.
--
--   cms_message_templates  his eight templates, each with its channels.
--   cms_messages           every message sent from the panel, one row per
--                          channel per person: what was sent, to whom, and
--                          where it is. EMAIL goes through the mail outbox
--                          (mail_id), and its state is read from there:
--                          "Sent" only once the SMTP server accepted it.
--                          WHATSAPP and SMS have no provider connected yet,
--                          so they are recorded as Failed with that sentence,
--                          never as Queued — a queue nothing drains is a
--                          promise nobody keeps. Connecting a provider is a
--                          question kept for sir (docs/cms.md).
-- ════════════════════════════════════════════════════════════════════════════

CREATE TABLE "cms_message_templates" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"key" text NOT NULL,
	"name" text NOT NULL,
	"event" text NOT NULL,
	"body" text NOT NULL,
	"whatsapp" boolean DEFAULT true NOT NULL,
	"email" boolean DEFAULT true NOT NULL,
	"sms" boolean DEFAULT false NOT NULL,
	"updated_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "cms_message_templates_key_shape" CHECK ("key" ~ '^[a-z][a-z_]{1,40}$'),
	CONSTRAINT "cms_message_templates_name_usable" CHECK (btrim("name") <> '' AND length("name") <= 80),
	CONSTRAINT "cms_message_templates_event_usable" CHECK (btrim("event") <> '' AND length("event") <= 60),
	CONSTRAINT "cms_message_templates_body_usable" CHECK (btrim("body") <> '' AND length("body") <= 1000)
);--> statement-breakpoint
CREATE UNIQUE INDEX "cms_message_templates_key" ON "cms_message_templates" ("key");--> statement-breakpoint
ALTER TABLE "cms_message_templates" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "cms_message_templates" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
-- Functions only: a key is lowercase letters and underscores, never an organisation's id.
CREATE POLICY "cms_message_templates_functions_only" ON "cms_message_templates" FOR SELECT USING ("key" = app.current_org()::text);--> statement-breakpoint
-- His eight, word for word (DB.msgT). WhatsApp and email on, SMS off, until a provider is connected.
INSERT INTO "cms_message_templates" ("key", "name", "event", "body", "whatsapp", "email", "sms") VALUES
  ('welcome', 'Welcome', 'Account', 'Welcome to CostumeAI Studio, {name}. Your workspace is ready.', true, true, false),
  ('signup_approved', 'Sign-up approved', 'Account', 'Hi {name}, your {role} profile is approved.', true, true, false),
  ('brief_received', 'Brief received', 'Consult us', 'We received your brief for {project}. The admin team will reply within 24 hours.', true, true, false),
  ('call_confirmed', 'Call confirmed', 'Consult us', 'Your consulting call is confirmed for {date} at {time}.', true, true, false),
  ('step_moved', 'Update: step moved', 'Production', '{project}: {step} is done. Photos are on your dashboard.', true, true, false),
  ('gig_application', 'Gig application', 'Freelance gigs', '{name} applied to {gig}.', true, true, false),
  ('order_confirmed', 'Order confirmed', 'Shop', 'Order {id} is confirmed. Total {amount}.', true, true, false),
  ('low_storage', 'Low storage', 'System', 'You have used {pct}% of your storage.', true, true, false);--> statement-breakpoint

CREATE TABLE "cms_messages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"channel" text NOT NULL,
	"template" text NOT NULL,
	"to_user" uuid,
	"to_label" text NOT NULL,
	"to_address" text,
	"subject" text,
	"body" text NOT NULL,
	"status" text NOT NULL,
	"error" text,
	"mail_id" uuid,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "cms_messages_channel_valid" CHECK ("channel" IN ('WhatsApp', 'Email', 'SMS')),
	CONSTRAINT "cms_messages_template_usable" CHECK (btrim("template") <> '' AND length("template") <= 80),
	CONSTRAINT "cms_messages_to_label_usable" CHECK (btrim("to_label") <> '' AND length("to_label") <= 200),
	CONSTRAINT "cms_messages_body_usable" CHECK (btrim("body") <> '' AND length("body") <= 4000),
	-- Queued while an email waits in the outbox, Sent once SMTP took it, Failed with the reason.
	CONSTRAINT "cms_messages_status_valid" CHECK ("status" IN ('Queued', 'Sent', 'Failed')),
	CONSTRAINT "cms_messages_failed_says_why" CHECK (("status" = 'Failed') = ("error" IS NOT NULL)),
	-- An email has its outbox row; WhatsApp and SMS never do.
	CONSTRAINT "cms_messages_mail_is_email" CHECK ("mail_id" IS NULL OR "channel" = 'Email')
);--> statement-breakpoint
ALTER TABLE "cms_messages" ADD CONSTRAINT "cms_messages_to_user_fk" FOREIGN KEY ("to_user") REFERENCES "users"("id") ON DELETE set null;--> statement-breakpoint
CREATE INDEX "cms_messages_created" ON "cms_messages" ("created_at");--> statement-breakpoint
ALTER TABLE "cms_messages" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "cms_messages" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
-- Functions only: a channel is one of three words, never an organisation's id.
CREATE POLICY "cms_messages_functions_only" ON "cms_messages" FOR SELECT USING ("channel" = app.current_org()::text);--> statement-breakpoint

-- One message on one channel. Email: the caller has put it in the outbox and passes the outbox id.
-- WhatsApp and SMS: recorded as Failed, with the sentence that says why.
CREATE OR REPLACE FUNCTION app.cms_message_record(p_channel text, p_template text, p_to_user uuid, p_to_label text, p_to_address text,
  p_subject text, p_body text, p_mail_id uuid) RETURNS uuid
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms(NULL); v_id uuid; v_status text; v_error text;
BEGIN
  IF p_channel = 'Email' THEN
    IF p_mail_id IS NULL THEN v_status := 'Failed'; v_error := 'This person has no email address.';
    ELSE v_status := 'Queued'; END IF;
  ELSIF p_channel IN ('WhatsApp', 'SMS') THEN
    v_status := 'Failed';
    v_error := CASE WHEN p_to_address IS NULL THEN 'This person has no phone number.'
      ELSE p_channel || ' is not connected yet. Connect a provider in Settings, Integrations.' END;
  ELSE RAISE EXCEPTION 'Pick WhatsApp, Email or SMS.' USING ERRCODE = '22023';
  END IF;
  INSERT INTO cms_messages (channel, template, to_user, to_label, to_address, subject, body, status, error, mail_id, created_by)
  VALUES (p_channel, p_template, p_to_user, p_to_label, p_to_address, nullif(btrim(coalesce(p_subject, '')), ''), p_body, v_status, v_error, p_mail_id, v_admin)
  RETURNING id INTO v_id;
  RETURN v_id;
END;
$$;--> statement-breakpoint

-- Who a message goes to: name, email and phone, for the API to address it.
CREATE OR REPLACE FUNCTION app.cms_recipients(p_users uuid[]) RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  PERFORM app.require_cms('Messaging');
  RETURN coalesce((SELECT jsonb_agg(jsonb_build_object('id', u.id, 'name', coalesce(nullif(btrim(u.display_name), ''), u.email),
      'email', u.email, 'phone', u.phone, 'role', app.cms_role_of(u.persona)) ORDER BY u.created_at, u.id)
    FROM users u WHERE u.id = ANY(p_users) AND u.disabled_at IS NULL), '[]'::jsonb);
END;
$$;--> statement-breakpoint
-- A broadcast's audience by his words: All users, a role, or a plan.
CREATE OR REPLACE FUNCTION app.cms_audience(p_audience text) RETURNS uuid[]
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  PERFORM app.require_cms('Messaging');
  RETURN coalesce((SELECT array_agg(u.id ORDER BY u.created_at, u.id) FROM users u
    LEFT JOIN LATERAL (SELECT org_id FROM app.auth_home_org(u.id)) h ON true
    LEFT JOIN subscriptions s ON s.org_id = h.org_id
    WHERE u.disabled_at IS NULL AND u.approval = 'approved' AND (
      p_audience = 'All users' OR app.cms_role_of(u.persona) = p_audience OR app.cms_plan_name(s.plan) || ' plan' = p_audience)), '{}'::uuid[]);
END;
$$;--> statement-breakpoint

-- His History: an email's state is the outbox's, read now.
CREATE OR REPLACE FUNCTION app.cms_messages_list() RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  PERFORM app.require_cms('Messaging');
  RETURN coalesce((SELECT jsonb_agg(jsonb_build_object('id', m.id, 'ts', m.created_at, 'ch', m.channel, 'tpl', m.template, 'to', m.to_label,
      'status', CASE WHEN m.mail_id IS NULL THEN m.status
                     WHEN o.status = 'sent' THEN 'Sent' WHEN o.status = 'failed' THEN 'Failed' ELSE 'Queued' END,
      'error', CASE WHEN o.status = 'failed' THEN coalesce(o.last_error, 'The mail could not be sent.') ELSE m.error END,
      'subject', m.subject, 'body', m.body) ORDER BY m.created_at DESC, m.id)
    FROM cms_messages m LEFT JOIN mail_outbox o ON o.id = m.mail_id), '[]'::jsonb);
END;
$$;--> statement-breakpoint

CREATE OR REPLACE FUNCTION app.cms_templates() RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  PERFORM app.require_cms('Messaging');
  RETURN coalesce((SELECT jsonb_agg(jsonb_build_object('id', t.id, 'key', t.key, 'name', t.name, 'ev', t.event, 'text', t.body,
      'wa', t.whatsapp, 'em', t.email, 'sms', t.sms) ORDER BY t.key) FROM cms_message_templates t), '[]'::jsonb);
END;
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.cms_template_set(p_id uuid, p_body text, p_whatsapp boolean, p_email boolean, p_sms boolean) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Messaging'); v_before jsonb;
BEGIN
  SELECT jsonb_build_object('text', body, 'wa', whatsapp, 'em', email, 'sms', sms) INTO v_before FROM cms_message_templates WHERE id = p_id;
  IF v_before IS NULL THEN RAISE EXCEPTION 'There is no such template.' USING ERRCODE = 'P0002'; END IF;
  UPDATE cms_message_templates SET body = coalesce(p_body, body), whatsapp = coalesce(p_whatsapp, whatsapp), email = coalesce(p_email, email),
    sms = coalesce(p_sms, sms), updated_by = v_admin, updated_at = now() WHERE id = p_id;
  PERFORM app.cms_audit(v_admin, 'template.edit', 'template', p_id::text, NULL, v_before,
    (SELECT jsonb_build_object('text', body, 'wa', whatsapp, 'em', email, 'sms', sms) FROM cms_message_templates WHERE id = p_id));
END;
$$;--> statement-breakpoint

-- One audit row per send, whatever it reached: the template, the audience, the channels, how many people.
CREATE OR REPLACE FUNCTION app.cms_audit_send(p_admin uuid, p_template text, p_audience text, p_channels text, p_people integer) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_cms('Messaging');
BEGIN
  IF p_admin IS DISTINCT FROM v_admin THEN RAISE EXCEPTION 'A send is audited as the admin who made it.' USING ERRCODE = '42501'; END IF;
  PERFORM app.cms_audit(v_admin, CASE WHEN p_template = 'Broadcast' THEN 'message.broadcast' ELSE 'message.send' END, 'message', left(p_audience, 200), NULL,
    NULL, jsonb_build_object('template', p_template, 'channels', p_channels, 'people', p_people));
END;
$$;--> statement-breakpoint
-- A failed message, to send again as it was.
CREATE OR REPLACE FUNCTION app.cms_message_for_retry(p_id uuid) RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  PERFORM app.require_cms('Messaging');
  RETURN (SELECT jsonb_build_object('channel', m.channel, 'template', m.template, 'toUser', m.to_user, 'toLabel', m.to_label, 'subject', m.subject, 'body', m.body)
    FROM cms_messages m LEFT JOIN mail_outbox o ON o.id = m.mail_id
    WHERE m.id = p_id AND (m.status = 'Failed' OR o.status = 'failed'));
END;
$$;--> statement-breakpoint

DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY[
    'app.cms_message_record(text, text, uuid, text, text, text, text, uuid)', 'app.cms_recipients(uuid[])', 'app.cms_audience(text)',
    'app.cms_messages_list()', 'app.cms_templates()', 'app.cms_template_set(uuid, text, boolean, boolean, boolean)',
    'app.cms_audit_send(uuid, text, text, text, integer)', 'app.cms_message_for_retry(uuid)'
  ] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO costume_app', f);
  END LOOP;
END;
$$;
