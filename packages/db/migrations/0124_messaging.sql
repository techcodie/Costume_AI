-- 0124 · Update 5, Prompt 7 — messages, notifications, and every action that reaches a person.
--
-- What Update 4 drafted and labelled "not connected" now reaches the person it
-- is for: the Discussion room's groups, members, messages, picture decisions
-- and comments; in-app notifications and each person's email preference per
-- kind; messages to a freelancer; call requests and care messages to the care
-- address. Each of the last three names the `mail_outbox` row that carries it,
-- so a screen can say truthfully whether it was queued, sent or failed.
--
-- ── decisions are append-only ──
--
-- A picture's approve/reject/clear is a record of who decided what and when;
-- the newest row is the state (Update 4's rule). A trigger refuses UPDATE, and
-- refuses DELETE unless the message itself is gone (its cascade).
--
-- ── a member without an account ──
--
-- `discussion_members` holds a person by `user_id` (an account: in-app
-- messages and notifications) or by `email` (no account: mail only), never
-- neither.
--
-- ── a proposal is sent when its mail is ──
--
-- `proposals.send_mail_id` names the mail that carries a sent proposal; the
-- proposal stays a draft until that mail's status is `sent`.
CREATE TABLE "discussion_groups" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"client_id" text,
	"name" text NOT NULL,
	"kind" text DEFAULT 'custom' NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "discussion_groups_client_id_usable" CHECK ("client_id" IS NULL OR (btrim("client_id") <> '' AND length("client_id") <= 200)),
	CONSTRAINT "discussion_groups_name_usable" CHECK (btrim("name") <> '' AND length("name") <= 80),
	CONSTRAINT "discussion_groups_kind_valid" CHECK ("kind" IN ('costume','director','producer','cast','tailors','custom'))
);--> statement-breakpoint
ALTER TABLE "discussion_groups" ADD CONSTRAINT "discussion_groups_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "discussion_groups" ADD CONSTRAINT "discussion_groups_project_id_fk" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "discussion_groups" ADD CONSTRAINT "discussion_groups_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
CREATE UNIQUE INDEX "discussion_groups_client_id_unique" ON "discussion_groups" ("org_id","client_id");--> statement-breakpoint
CREATE TABLE "discussion_members" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"group_id" uuid NOT NULL,
	"user_id" uuid,
	"email" text,
	"display_name" text NOT NULL,
	"kind" text DEFAULT 'team' NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "discussion_members_reachable" CHECK ("user_id" IS NOT NULL OR "email" IS NOT NULL),
	CONSTRAINT "discussion_members_email_shape" CHECK ("email" IS NULL OR ("email" ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' AND length("email") <= 200)),
	CONSTRAINT "discussion_members_display_name_usable" CHECK (btrim("display_name") <> '' AND length("display_name") <= 120),
	CONSTRAINT "discussion_members_kind_valid" CHECK ("kind" IN ('you','costume','direction','production','team','cast','tailors'))
);--> statement-breakpoint
ALTER TABLE "discussion_members" ADD CONSTRAINT "discussion_members_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "discussion_members" ADD CONSTRAINT "discussion_members_group_id_fk" FOREIGN KEY ("group_id") REFERENCES "discussion_groups"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "discussion_members" ADD CONSTRAINT "discussion_members_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "discussion_members" ADD CONSTRAINT "discussion_members_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
CREATE UNIQUE INDEX "discussion_members_user_once" ON "discussion_members" ("group_id","user_id") WHERE "user_id" IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "discussion_members_email_once" ON "discussion_members" ("group_id", lower("email")) WHERE "email" IS NOT NULL;--> statement-breakpoint
CREATE TABLE "discussion_messages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"group_id" uuid NOT NULL,
	"client_id" text,
	"author_id" uuid NOT NULL,
	"body" text,
	"file_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"edited_at" timestamp with time zone,
	CONSTRAINT "discussion_messages_client_id_usable" CHECK ("client_id" IS NULL OR (btrim("client_id") <> '' AND length("client_id") <= 200)),
	CONSTRAINT "discussion_messages_body_usable" CHECK ("body" IS NULL OR (btrim("body") <> '' AND length("body") <= 4000)),
	CONSTRAINT "discussion_messages_has_content" CHECK ("body" IS NOT NULL OR "file_id" IS NOT NULL)
);--> statement-breakpoint
ALTER TABLE "discussion_messages" ADD CONSTRAINT "discussion_messages_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "discussion_messages" ADD CONSTRAINT "discussion_messages_group_id_fk" FOREIGN KEY ("group_id") REFERENCES "discussion_groups"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "discussion_messages" ADD CONSTRAINT "discussion_messages_author_id_fk" FOREIGN KEY ("author_id") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
ALTER TABLE "discussion_messages" ADD CONSTRAINT "discussion_messages_file_id_fk" FOREIGN KEY ("file_id") REFERENCES "org_files"("id") ON DELETE restrict;--> statement-breakpoint
CREATE UNIQUE INDEX "discussion_messages_client_id_unique" ON "discussion_messages" ("org_id","client_id");--> statement-breakpoint
CREATE INDEX "discussion_messages_page" ON "discussion_messages" ("group_id","created_at","id");--> statement-breakpoint
CREATE TABLE "discussion_decisions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"message_id" uuid NOT NULL,
	"state" text NOT NULL,
	"by_user" uuid NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "discussion_decisions_state_valid" CHECK ("state" IN ('approved','rejected','cleared'))
);--> statement-breakpoint
ALTER TABLE "discussion_decisions" ADD CONSTRAINT "discussion_decisions_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "discussion_decisions" ADD CONSTRAINT "discussion_decisions_message_id_fk" FOREIGN KEY ("message_id") REFERENCES "discussion_messages"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "discussion_decisions" ADD CONSTRAINT "discussion_decisions_by_user_fk" FOREIGN KEY ("by_user") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
CREATE INDEX "discussion_decisions_message" ON "discussion_decisions" ("message_id","at","id");--> statement-breakpoint
CREATE TABLE "discussion_comments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"message_id" uuid NOT NULL,
	"by_user" uuid NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	"body" text NOT NULL,
	CONSTRAINT "discussion_comments_body_usable" CHECK (btrim("body") <> '' AND length("body") <= 2000)
);--> statement-breakpoint
ALTER TABLE "discussion_comments" ADD CONSTRAINT "discussion_comments_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "discussion_comments" ADD CONSTRAINT "discussion_comments_message_id_fk" FOREIGN KEY ("message_id") REFERENCES "discussion_messages"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "discussion_comments" ADD CONSTRAINT "discussion_comments_by_user_fk" FOREIGN KEY ("by_user") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
CREATE TABLE "notifications" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"title" text NOT NULL,
	"body" text,
	"link" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"read_at" timestamp with time zone,
	CONSTRAINT "notifications_kind_shape" CHECK ("kind" ~ '^[a-z][a-z0-9-]{0,39}$'),
	CONSTRAINT "notifications_title_usable" CHECK (btrim("title") <> '' AND length("title") <= 200),
	CONSTRAINT "notifications_body_usable" CHECK ("body" IS NULL OR (btrim("body") <> '' AND length("body") <= 2000)),
	CONSTRAINT "notifications_link_in_app" CHECK ("link" IS NULL OR ("link" ~ '^/[^/]' AND length("link") <= 500))
);--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE cascade;--> statement-breakpoint
CREATE INDEX "notifications_inbox" ON "notifications" ("user_id","created_at","id");--> statement-breakpoint
CREATE TABLE "notification_prefs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"email" boolean NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "notification_prefs_kind_shape" CHECK ("kind" ~ '^[a-z][a-z0-9-]{0,39}$')
);--> statement-breakpoint
ALTER TABLE "notification_prefs" ADD CONSTRAINT "notification_prefs_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "notification_prefs" ADD CONSTRAINT "notification_prefs_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE cascade;--> statement-breakpoint
CREATE UNIQUE INDEX "notification_prefs_once" ON "notification_prefs" ("org_id","user_id","kind");--> statement-breakpoint
CREATE TABLE "talent_messages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"talent_id" uuid NOT NULL,
	"client_id" text,
	"author_id" uuid NOT NULL,
	"body" text NOT NULL,
	"mail_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "talent_messages_client_id_usable" CHECK ("client_id" IS NULL OR (btrim("client_id") <> '' AND length("client_id") <= 200)),
	CONSTRAINT "talent_messages_body_usable" CHECK (btrim("body") <> '' AND length("body") <= 4000)
);--> statement-breakpoint
ALTER TABLE "talent_messages" ADD CONSTRAINT "talent_messages_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "talent_messages" ADD CONSTRAINT "talent_messages_talent_id_fk" FOREIGN KEY ("talent_id") REFERENCES "talent_profiles"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "talent_messages" ADD CONSTRAINT "talent_messages_author_id_fk" FOREIGN KEY ("author_id") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
ALTER TABLE "talent_messages" ADD CONSTRAINT "talent_messages_mail_id_fk" FOREIGN KEY ("mail_id") REFERENCES "mail_outbox"("id") ON DELETE restrict;--> statement-breakpoint
CREATE UNIQUE INDEX "talent_messages_client_id_unique" ON "talent_messages" ("org_id","client_id");--> statement-breakpoint
CREATE TABLE "call_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"topic" text NOT NULL,
	"on_date" date NOT NULL,
	"at_time" text NOT NULL,
	"minutes" integer NOT NULL,
	"time_zone" text NOT NULL,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"page" text,
	"mail_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "call_requests_topic_valid" CHECK ("topic" IN ('Product demo','Pricing & plans','Customisation','Support')),
	CONSTRAINT "call_requests_at_time_shape" CHECK ("at_time" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
	CONSTRAINT "call_requests_minutes_valid" CHECK ("minutes" IN (30, 45, 60)),
	CONSTRAINT "call_requests_time_zone_usable" CHECK (btrim("time_zone") <> '' AND length("time_zone") <= 64),
	CONSTRAINT "call_requests_name_usable" CHECK (btrim("name") <> '' AND length("name") <= 120),
	CONSTRAINT "call_requests_email_shape" CHECK ("email" ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' AND length("email") <= 200),
	CONSTRAINT "call_requests_page_usable" CHECK ("page" IS NULL OR (btrim("page") <> '' AND length("page") <= 300))
);--> statement-breakpoint
ALTER TABLE "call_requests" ADD CONSTRAINT "call_requests_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "call_requests" ADD CONSTRAINT "call_requests_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "call_requests" ADD CONSTRAINT "call_requests_mail_id_fk" FOREIGN KEY ("mail_id") REFERENCES "mail_outbox"("id") ON DELETE restrict;--> statement-breakpoint
CREATE TABLE "care_messages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"subject" text NOT NULL,
	"body" text NOT NULL,
	"contact" text,
	"page" text,
	"mail_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "care_messages_subject_usable" CHECK (btrim("subject") <> '' AND length("subject") <= 200),
	CONSTRAINT "care_messages_body_usable" CHECK (btrim("body") <> '' AND length("body") <= 4000),
	CONSTRAINT "care_messages_contact_usable" CHECK ("contact" IS NULL OR (btrim("contact") <> '' AND length("contact") <= 200)),
	CONSTRAINT "care_messages_page_usable" CHECK ("page" IS NULL OR (btrim("page") <> '' AND length("page") <= 300))
);--> statement-breakpoint
ALTER TABLE "care_messages" ADD CONSTRAINT "care_messages_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "care_messages" ADD CONSTRAINT "care_messages_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "care_messages" ADD CONSTRAINT "care_messages_mail_id_fk" FOREIGN KEY ("mail_id") REFERENCES "mail_outbox"("id") ON DELETE restrict;--> statement-breakpoint
ALTER TABLE "proposals" ADD COLUMN "send_mail_id" uuid;--> statement-breakpoint
ALTER TABLE "proposals" ADD CONSTRAINT "proposals_send_mail_id_fk" FOREIGN KEY ("send_mail_id") REFERENCES "mail_outbox"("id") ON DELETE restrict;--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.discussion_decisions_append_only() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  -- Its message's cascade may take it; nothing else may change or remove a decision.
  IF TG_OP = 'DELETE' AND NOT EXISTS (SELECT 1 FROM discussion_messages WHERE id = OLD.message_id) THEN RETURN OLD; END IF;
  RAISE EXCEPTION 'a decision is a record: it is never edited or removed (add a new one)'
    USING ERRCODE = 'check_violation', CONSTRAINT = 'discussion_decisions_append_only';
END;
$$;--> statement-breakpoint
CREATE TRIGGER "discussion_decisions_append_only" BEFORE UPDATE OR DELETE ON "discussion_decisions"
  FOR EACH ROW EXECUTE FUNCTION app.discussion_decisions_append_only();--> statement-breakpoint
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['discussion_groups','discussion_members','discussion_messages','discussion_decisions','discussion_comments',
                           'notifications','notification_prefs','talent_messages','call_requests','care_messages'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY %I ON %I FOR ALL USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org())', t || '_org_isolation', t);
  END LOOP;
END;
$$;
