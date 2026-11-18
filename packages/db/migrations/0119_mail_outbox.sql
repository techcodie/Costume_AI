-- 0119 · Update 5, Prompt 2b — mail goes through an outbox and a worker.
--
-- A screen says "Sent" only when the SMTP server accepted the message. So a
-- request never sends mail itself: it inserts a row here in its own
-- transaction (the mail exists if and only if the thing it is about exists),
-- and the API's worker (`apps/api/src/mail/worker.ts`) sends it, retrying five
-- times with backoff before it marks the row failed and keeps the error.
--
-- ── org_id is NOT NULL — a deliberate departure from the pack ──
--
-- The pack drew a nullable org_id for platform mail. Every table here is FORCE
-- ROW LEVEL SECURITY with exactly one org policy (rls.test.ts), so a NULL-org
-- row would be readable by no connection at all. Every mail Prompts 2–5 send
-- belongs to an organisation; Prompt 6 decides how platform mail (verify,
-- reset) reaches an outbox.
--
-- ── how the worker finds the mail ──
--
-- The app role sees one organisation at a time, which is the point. The worker
-- asks `app.orgs_with_due_mail()` for the ORGANISATION IDS that have mail due —
-- nothing else crosses the boundary: no subject, no address, no body — and
-- then reads and updates each organisation's rows under that organisation's
-- own policy, exactly as a request would. The function is SECURITY DEFINER,
-- owned by the migration owner, with a fixed search_path; it reads past RLS
-- only because that owner does (the stack's superuser). If it ever runs as a
-- role that cannot, `app.current_org()` raises inside it and the worker logs
-- the failure: mail stays queued and visibly "Sending…", never silently lost.
--
-- ── the CHECKs ──
--
-- `mail_outbox_sent_iff` ties `sent_at` to `status = 'sent'` both ways, so a
-- row cannot claim to be sent without a time, or carry a time while queued.
-- `status` is NOT NULL (pinned in LOAD_BEARING), so the equality is total.
CREATE TABLE "mail_outbox" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"to_email" text NOT NULL,
	"reply_to" text,
	"subject" text NOT NULL,
	"text_body" text NOT NULL,
	"html_body" text,
	"attachments" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"kind" text NOT NULL,
	"status" text DEFAULT 'queued' NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"next_attempt_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_error" text,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"sent_at" timestamp with time zone,
	CONSTRAINT "mail_outbox_to_shape" CHECK ("to_email" ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' AND length("to_email") <= 200),
	CONSTRAINT "mail_outbox_reply_to_shape" CHECK ("reply_to" IS NULL OR ("reply_to" ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' AND length("reply_to") <= 200)),
	CONSTRAINT "mail_outbox_subject_usable" CHECK (btrim("subject") <> '' AND length("subject") <= 300),
	CONSTRAINT "mail_outbox_text_usable" CHECK (btrim("text_body") <> '' AND length("text_body") <= 100000),
	CONSTRAINT "mail_outbox_html_usable" CHECK ("html_body" IS NULL OR (btrim("html_body") <> '' AND length("html_body") <= 300000)),
	CONSTRAINT "mail_outbox_attachments_array" CHECK (jsonb_typeof("attachments") = 'array'),
	CONSTRAINT "mail_outbox_kind_valid" CHECK ("kind" IN ('verify','reset','invite','notify','care','receipt')),
	CONSTRAINT "mail_outbox_status_valid" CHECK ("status" IN ('queued','sending','sent','failed')),
	CONSTRAINT "mail_outbox_attempts_bounded" CHECK ("attempts" >= 0 AND "attempts" <= 5),
	CONSTRAINT "mail_outbox_error_usable" CHECK ("last_error" IS NULL OR length("last_error") <= 2000),
	CONSTRAINT "mail_outbox_sent_iff" CHECK (("sent_at" IS NOT NULL) = ("status" = 'sent'))
);--> statement-breakpoint
ALTER TABLE "mail_outbox" ADD CONSTRAINT "mail_outbox_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "mail_outbox" ADD CONSTRAINT "mail_outbox_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
CREATE INDEX "mail_outbox_due" ON "mail_outbox" ("next_attempt_at") WHERE "status" IN ('queued','sending');--> statement-breakpoint
ALTER TABLE "mail_outbox" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "mail_outbox" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "mail_outbox_org_isolation" ON "mail_outbox" FOR ALL USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.orgs_with_due_mail() RETURNS SETOF uuid
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT DISTINCT org_id FROM public.mail_outbox
  WHERE status IN ('queued','sending') AND next_attempt_at <= now()
$$;--> statement-breakpoint
REVOKE ALL ON FUNCTION app.orgs_with_due_mail() FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.orgs_with_due_mail() TO costume_app;
