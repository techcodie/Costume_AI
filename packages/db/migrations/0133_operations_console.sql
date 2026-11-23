-- 0133 · Update 5, Prompt 16 — the studio's control room, the platform console, and health (D57, D58, D59).
--
-- Two kinds of people run CostumeAI: an organisation's owner runs their
-- studio, and the platform team runs the service. Both act on purpose, and
-- every platform action is recorded with its reason.
--
-- ── platform data has no organisation ──
--
-- `admin_audit`, `health_checks`, `health_incidents` and `backup_runs` belong
-- to the platform, not to a studio. The application role reaches them only
-- through the SECURITY DEFINER functions below, as it reaches 0123's
-- authentication tables: their one policy compares a column with the
-- organisation context AND with the nil uuid (or the empty string), so a read
-- with no context raises as every table's does (rls.test) and a read with one
-- matches nothing. INSERT, UPDATE and DELETE are revoked from the role.
--
-- `org_exports`, `org_closures` and `ownership_transfers` are a studio's own
-- data, under the standard policy (A.7).
--
-- ── every platform action carries a reason ──
--
-- The administrators' functions of 0126, 0127, 0128 and 0129 keep their
-- bodies. Each gains an overload with one more argument, the reason, which
-- reads the target before and after, calls the original and writes ONE
-- `admin_audit` row in the same transaction. EXECUTE on the reasonless forms
-- is revoked from the application role, so no route can act without a reason
-- — the friendly 400 is the API's; the CHECK below is the floor.
--
-- ── archived productions are read-only, at the database ──
--
-- `projects.archived_at` set means read-only. Every table with a
-- `project_id` (54 when this ran) gets a trigger refusing an insert, update or
-- delete of a row of an archived production, with ONE sentence the API turns
-- into 409. The production's own row refuses edits while archived; archiving
-- and restoring are the only changes it takes. `activity_events` (Prompt 15's
-- log, which records the archive itself) and `deletion_audit` (a log) are
-- left out on purpose. A table added later is held to this by
-- `packages/db/test/rls.test.ts`.
--
-- ── closing a studio ──
--
-- `app.closure_complete` deletes every row of the organisation — in every
-- table with an `org_id` or a `*_org_id` column, in as many passes as the
-- foreign keys need — and keeps three things until the owner's mail has gone:
-- the `orgs` row (renamed), the closure's record, and that mail.
-- `app.closure_purge` then deletes the `orgs` row; `org_closures` has no
-- foreign key to it, because it is the record that the studio was closed.
-- During both, `app.closing_org` names the organisation, which is the one
-- thing the append-only and archived-production triggers let through.

-- ── 1. people who can no longer sign in ──
ALTER TABLE "users" ADD COLUMN "disabled_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "disabled_reason" text;--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_disabled_whole" CHECK (("disabled_at" IS NULL AND "disabled_reason" IS NULL)
  OR ("disabled_at" IS NOT NULL AND "disabled_reason" IS NOT NULL AND btrim("disabled_reason") <> '' AND length("disabled_reason") <= 1000));--> statement-breakpoint
-- 0123's functions, each with one more condition: a disabled person has no
-- credential to find (the login then answers exactly as a wrong password
-- does, after the same work), no session that refreshes and none alive.
CREATE OR REPLACE FUNCTION app.auth_credential(p_email text) RETURNS TABLE (user_id uuid, password_hash text, persona text)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT u.id, c.password_hash, u.persona FROM public.users u JOIN public.user_credentials c ON c.user_id = u.id
  WHERE lower(u.email) = lower(btrim(p_email)) AND u.disabled_at IS NULL LIMIT 1
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.auth_session_refresh(p_session uuid, p_secret_hash text) RETURNS TABLE (user_id uuid, org_id uuid)
  LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  UPDATE public.sessions s SET last_seen_at = now()
  WHERE s.id = p_session AND s.secret_hash = p_secret_hash AND s.revoked_at IS NULL AND s.expires_at > now()
    AND NOT EXISTS (SELECT 1 FROM public.users u WHERE u.id = s.user_id AND u.disabled_at IS NOT NULL)
  RETURNING s.user_id, s.org_id
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.auth_session_alive(p_session uuid) RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT EXISTS (SELECT 1 FROM public.sessions s WHERE s.id = p_session AND s.revoked_at IS NULL AND s.expires_at > now()
                 AND NOT EXISTS (SELECT 1 FROM public.users u WHERE u.id = s.user_id AND u.disabled_at IS NOT NULL))
$$;--> statement-breakpoint

-- ── 2. archived productions ──
ALTER TABLE "projects" ADD COLUMN "archived_at" timestamp with time zone;--> statement-breakpoint
CREATE INDEX "projects_active_by_created" ON "projects" ("org_id", "created_at", "id") WHERE "archived_at" IS NULL;--> statement-breakpoint
-- True only inside a closure's own transaction, for that organisation.
CREATE OR REPLACE FUNCTION app.closing(p_org uuid) RETURNS boolean
  LANGUAGE sql STABLE AS $$
  SELECT coalesce(current_setting('app.closing_org', true), '') = coalesce(p_org::text, '-')
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.archived_production_refuses() RETURNS trigger
  LANGUAGE plpgsql AS $$
DECLARE v_project uuid; v_org uuid; v_moved_from uuid;
BEGIN
  IF TG_OP = 'DELETE' THEN
    v_project := OLD.project_id; v_org := OLD.org_id;
  ELSE
    v_project := NEW.project_id; v_org := NEW.org_id;
    IF TG_OP = 'UPDATE' AND OLD.project_id IS DISTINCT FROM NEW.project_id THEN v_moved_from := OLD.project_id; END IF;
  END IF;
  IF NOT app.closing(v_org)
     AND ((v_project IS NOT NULL AND EXISTS (SELECT 1 FROM public.projects p WHERE p.id = v_project AND p.archived_at IS NOT NULL))
       OR (v_moved_from IS NOT NULL AND EXISTS (SELECT 1 FROM public.projects p WHERE p.id = v_moved_from AND p.archived_at IS NOT NULL))) THEN
    RAISE EXCEPTION 'This production is archived — restore it to change it.'
      USING ERRCODE = 'object_not_in_prerequisite_state', CONSTRAINT = 'production_archived';
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;--> statement-breakpoint
-- The production's own row: archiving (NULL to a time) and restoring (a time
-- to NULL) are the only changes an archived one takes.
CREATE OR REPLACE FUNCTION app.archived_project_refuses() RETURNS trigger
  LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.archived_at IS NOT NULL AND NOT app.closing(OLD.org_id) AND (TG_OP = 'DELETE' OR NEW.archived_at IS NOT NULL) THEN
    RAISE EXCEPTION 'This production is archived — restore it to change it.'
      USING ERRCODE = 'object_not_in_prerequisite_state', CONSTRAINT = 'production_archived';
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;--> statement-breakpoint
CREATE TRIGGER "projects_archived_refuses" BEFORE UPDATE OR DELETE ON "projects"
  FOR EACH ROW EXECUTE FUNCTION app.archived_project_refuses();--> statement-breakpoint
DO $$
DECLARE t text;
BEGIN
  FOR t IN
    SELECT c.table_name FROM information_schema.columns c
    JOIN information_schema.tables tb ON tb.table_schema = c.table_schema AND tb.table_name = c.table_name
    WHERE c.table_schema = 'public' AND tb.table_type = 'BASE TABLE' AND c.column_name = 'project_id'
      AND c.table_name NOT IN ('activity_events', 'deletion_audit')
    ORDER BY c.table_name
  LOOP
    EXECUTE format('CREATE TRIGGER %I BEFORE INSERT OR UPDATE OR DELETE ON public.%I FOR EACH ROW EXECUTE FUNCTION app.archived_production_refuses()',
                   t || '_archived_refuses', t);
  END LOOP;
END;
$$;--> statement-breakpoint
-- 0002's append-only audit log may also go with a closing studio.
CREATE OR REPLACE FUNCTION app.audit_events_append_only() RETURNS trigger
  LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' AND (NOT EXISTS (SELECT 1 FROM orgs WHERE id = OLD.org_id) OR app.closing(OLD.org_id)) THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'audit_events is append-only: % refused', TG_OP
    USING ERRCODE = 'check_violation', CONSTRAINT = 'audit_events_append_only';
END;
$$;--> statement-breakpoint

-- 0132's activity log (Prompt 15) is append-only too, and lets a delete
-- through only inside a cascade from the organisation. A closing studio's
-- rows go by a direct delete (app.closure_complete), so they are let through
-- here as well — for that studio, during its closure, and for nothing else.
CREATE OR REPLACE FUNCTION app.activity_events_append_only() RETURNS trigger
  LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' AND (pg_trigger_depth() > 1 OR app.closing(OLD.org_id)) THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'activity_events is append-only: % refused — what happened stays written', TG_OP
    USING ERRCODE = 'check_violation', CONSTRAINT = 'activity_events_append_only';
END;
$$;--> statement-breakpoint

-- ── 3. read-only imposed by the platform team; the studio's printed name and logo ──
ALTER TABLE "subscriptions" ADD COLUMN "read_only_imposed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "orgs" ADD COLUMN "printed_name" text;--> statement-breakpoint
ALTER TABLE "orgs" ADD COLUMN "logo_file_id" uuid;--> statement-breakpoint
ALTER TABLE "orgs" ADD CONSTRAINT "orgs_logo_file_id_fk" FOREIGN KEY ("logo_file_id") REFERENCES "org_files"("id") ON DELETE set null;--> statement-breakpoint
ALTER TABLE "orgs" ADD CONSTRAINT "orgs_printed_name_usable" CHECK ("printed_name" IS NULL OR (btrim("printed_name") <> '' AND length("printed_name") <= 120));--> statement-breakpoint

-- ── 4. care messages and call requests, handled ──
ALTER TABLE "care_messages" ADD COLUMN "handled_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "care_messages" ADD COLUMN "handled_by" uuid;--> statement-breakpoint
ALTER TABLE "care_messages" ADD CONSTRAINT "care_messages_handled_by_fk" FOREIGN KEY ("handled_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
ALTER TABLE "care_messages" ADD CONSTRAINT "care_messages_handled_whole" CHECK (("handled_at" IS NULL) = ("handled_by" IS NULL));--> statement-breakpoint
ALTER TABLE "call_requests" ADD COLUMN "handled_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "call_requests" ADD COLUMN "handled_by" uuid;--> statement-breakpoint
ALTER TABLE "call_requests" ADD CONSTRAINT "call_requests_handled_by_fk" FOREIGN KEY ("handled_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
ALTER TABLE "call_requests" ADD CONSTRAINT "call_requests_handled_whole" CHECK (("handled_at" IS NULL) = ("handled_by" IS NULL));--> statement-breakpoint

-- ── 5. the audit log: append-only, every platform action, with its reason ──
CREATE TABLE "admin_audit" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"actor_user_id" uuid NOT NULL,
	"action" text NOT NULL,
	"target_kind" text NOT NULL,
	"target_id" text NOT NULL,
	"reason" text NOT NULL,
	"before" jsonb,
	"after" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "admin_audit_action_shape" CHECK ("action" ~ '^[a-z][a-z_]*(\.[a-z][a-z_]*)+$' AND length("action") <= 60),
	CONSTRAINT "admin_audit_target_kind_valid" CHECK ("target_kind" IN ('org','user','session','setting','feature','announcement','report','published','training_video','ai_budget','closure','care_message','call_request')),
	CONSTRAINT "admin_audit_target_id_usable" CHECK (btrim("target_id") <> '' AND length("target_id") <= 200),
	-- The reason is required and real: three characters at least, after trimming.
	CONSTRAINT "admin_audit_reason_given" CHECK (length(btrim("reason")) >= 3 AND length("reason") <= 1000),
	CONSTRAINT "admin_audit_snapshots_bounded" CHECK (("before" IS NULL OR length("before"::text) <= 20000) AND ("after" IS NULL OR length("after"::text) <= 20000))
);--> statement-breakpoint
ALTER TABLE "admin_audit" ADD CONSTRAINT "admin_audit_actor_user_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
CREATE INDEX "admin_audit_created" ON "admin_audit" ("created_at", "id");--> statement-breakpoint
CREATE INDEX "admin_audit_target" ON "admin_audit" ("target_kind", "target_id");--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.admin_audit_append_only() RETURNS trigger
  LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'admin_audit is append-only: % refused', TG_OP
    USING ERRCODE = 'check_violation', CONSTRAINT = 'admin_audit_append_only';
END;
$$;--> statement-breakpoint
CREATE TRIGGER "admin_audit_append_only" BEFORE UPDATE OR DELETE ON "admin_audit"
  FOR EACH ROW EXECUTE FUNCTION app.admin_audit_append_only();--> statement-breakpoint
CREATE TRIGGER "admin_audit_no_truncate" BEFORE TRUNCATE ON "admin_audit"
  FOR EACH STATEMENT EXECUTE FUNCTION app.admin_audit_append_only();--> statement-breakpoint

-- ── 6. health: one row per check per run, incidents, backups ──
CREATE TABLE "health_checks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"check_key" text NOT NULL,
	-- The pack's `ok`, kept, beside the third state it cannot say: not set up.
	"ok" boolean NOT NULL,
	"state" text NOT NULL,
	"latency_ms" integer,
	"detail" text,
	"checked_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "health_checks_key_valid" CHECK ("check_key" IN ('database','redis','storage','smtp','anthropic','openai','razorpay','mail_outbox','jobs','backups')),
	CONSTRAINT "health_checks_state_valid" CHECK ("state" IN ('ok','failing','not_set_up')),
	CONSTRAINT "health_checks_ok_is_state" CHECK ("ok" = ("state" = 'ok')),
	CONSTRAINT "health_checks_latency_range" CHECK ("latency_ms" IS NULL OR ("latency_ms" >= 0 AND "latency_ms" <= 600000)),
	CONSTRAINT "health_checks_detail_usable" CHECK ("detail" IS NULL OR (btrim("detail") <> '' AND length("detail") <= 500))
);--> statement-breakpoint
CREATE INDEX "health_checks_latest" ON "health_checks" ("check_key", "checked_at");--> statement-breakpoint
CREATE TABLE "health_incidents" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"check_key" text NOT NULL,
	"opened_at" timestamp with time zone NOT NULL,
	"closed_at" timestamp with time zone,
	"last_detail" text,
	-- When the platform admins were told. NULL: not told — a check that
	-- flaps mails at most once in 30 minutes.
	"opened_mailed_at" timestamp with time zone,
	"closed_mailed_at" timestamp with time zone,
	CONSTRAINT "health_incidents_key_valid" CHECK ("check_key" IN ('database','redis','storage','smtp','anthropic','openai','razorpay','mail_outbox','jobs','backups')),
	CONSTRAINT "health_incidents_closed_after_opened" CHECK ("closed_at" IS NULL OR "closed_at" >= "opened_at"),
	CONSTRAINT "health_incidents_closed_mail_needs_close" CHECK ("closed_mailed_at" IS NULL OR "closed_at" IS NOT NULL),
	CONSTRAINT "health_incidents_detail_usable" CHECK ("last_detail" IS NULL OR (btrim("last_detail") <> '' AND length("last_detail") <= 500))
);--> statement-breakpoint
CREATE UNIQUE INDEX "health_incidents_one_open" ON "health_incidents" ("check_key") WHERE "closed_at" IS NULL;--> statement-breakpoint
CREATE TABLE "backup_runs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"started_at" timestamp with time zone NOT NULL,
	"finished_at" timestamp with time zone,
	"ok" boolean,
	"byte_size" bigint,
	"storage_key" text,
	"detail" text,
	-- Running: neither. Finished: both, and not before it started.
	CONSTRAINT "backup_runs_finished_whole" CHECK (("finished_at" IS NULL AND "ok" IS NULL)
	  OR ("finished_at" IS NOT NULL AND "ok" IS NOT NULL AND "finished_at" >= "started_at")),
	CONSTRAINT "backup_runs_ok_has_file" CHECK ("ok" IS NULL OR "ok" = false OR ("byte_size" IS NOT NULL AND "storage_key" IS NOT NULL)),
	CONSTRAINT "backup_runs_failure_says_why" CHECK ("ok" IS NULL OR "ok" = true OR "detail" IS NOT NULL),
	CONSTRAINT "backup_runs_byte_size_non_negative" CHECK ("byte_size" IS NULL OR "byte_size" >= 0),
	CONSTRAINT "backup_runs_storage_key_usable" CHECK ("storage_key" IS NULL OR (btrim("storage_key") <> '' AND length("storage_key") <= 500)),
	CONSTRAINT "backup_runs_detail_usable" CHECK ("detail" IS NULL OR (btrim("detail") <> '' AND length("detail") <= 500))
);--> statement-breakpoint
CREATE INDEX "backup_runs_started" ON "backup_runs" ("started_at");--> statement-breakpoint
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['admin_audit','health_checks','health_incidents','backup_runs'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    -- Impossible on purpose, and naming app.current_org() in a column
    -- comparison the planner cannot fold (see 0123): no context raises,
    -- a context matches nothing.
    EXECUTE format('CREATE POLICY %I ON %I FOR ALL USING (id = app.current_org() AND id = ''00000000-0000-0000-0000-000000000000''::uuid) '
                   'WITH CHECK (id = app.current_org() AND id = ''00000000-0000-0000-0000-000000000000''::uuid)', t || '_platform_only', t);
    EXECUTE format('REVOKE INSERT, UPDATE, DELETE ON %I FROM costume_app', t);
  END LOOP;
END;
$$;--> statement-breakpoint

-- ── 7. a studio's exports, its closure, and handing it to a new owner ──
CREATE TABLE "org_exports" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"requested_by" uuid NOT NULL,
	"status" text DEFAULT 'queued' NOT NULL,
	"storage_key" text,
	"byte_size" bigint,
	"expires_at" timestamp with time zone,
	"error" text,
	-- What the zip holds: tables, rows, files and bytes (its manifest's counts).
	"manifest" jsonb,
	"mail_id" uuid,
	"started_at" timestamp with time zone,
	"finished_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "org_exports_status_valid" CHECK ("status" IN ('queued','building','ready','failed','expired')),
	-- Ready means a stored zip, its size and when its link ends; a file only while ready.
	CONSTRAINT "org_exports_ready_has_file" CHECK ("status" <> 'ready' OR ("storage_key" IS NOT NULL AND "byte_size" IS NOT NULL AND "expires_at" IS NOT NULL AND "manifest" IS NOT NULL)),
	CONSTRAINT "org_exports_file_only_when_ready" CHECK ("storage_key" IS NULL OR "status" = 'ready'),
	CONSTRAINT "org_exports_failed_iff_error" CHECK (("status" = 'failed') = ("error" IS NOT NULL)),
	CONSTRAINT "org_exports_expired_has_end" CHECK ("status" <> 'expired' OR "expires_at" IS NOT NULL),
	CONSTRAINT "org_exports_started_unless_queued" CHECK ("status" = 'queued' OR "started_at" IS NOT NULL),
	CONSTRAINT "org_exports_error_usable" CHECK ("error" IS NULL OR (btrim("error") <> '' AND length("error") <= 2000)),
	CONSTRAINT "org_exports_byte_size_non_negative" CHECK ("byte_size" IS NULL OR "byte_size" >= 0),
	CONSTRAINT "org_exports_storage_key_shape" CHECK ("storage_key" IS NULL OR "storage_key" ~ '^orgs/[0-9a-f-]{36}/exports/[0-9a-f-]{36}\.zip$')
);--> statement-breakpoint
ALTER TABLE "org_exports" ADD CONSTRAINT "org_exports_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "org_exports" ADD CONSTRAINT "org_exports_requested_by_fk" FOREIGN KEY ("requested_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
ALTER TABLE "org_exports" ADD CONSTRAINT "org_exports_mail_id_fk" FOREIGN KEY ("mail_id") REFERENCES "mail_outbox"("id") ON DELETE set null;--> statement-breakpoint
CREATE INDEX "org_exports_org_created" ON "org_exports" ("org_id", "created_at");--> statement-breakpoint
-- One closure per organisation, kept after the organisation is gone: it is
-- the record that the studio was closed, so it has no foreign key to `orgs`.
CREATE TABLE "org_closures" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"org_name" text NOT NULL,
	"requested_by" uuid NOT NULL,
	"reason" text NOT NULL,
	"requested_at" timestamp with time zone DEFAULT now() NOT NULL,
	"scheduled_for" timestamp with time zone NOT NULL,
	"cancelled_at" timestamp with time zone,
	"cancelled_by" uuid,
	"completed_at" timestamp with time zone,
	-- What was removed, table by table, with the files and their bytes.
	"removed" jsonb,
	"completion_mail_id" uuid,
	"purged_at" timestamp with time zone,
	CONSTRAINT "org_closures_org_name_usable" CHECK (btrim("org_name") <> '' AND length("org_name") <= 200),
	CONSTRAINT "org_closures_reason_given" CHECK (length(btrim("reason")) >= 3 AND length("reason") <= 1000),
	-- The request plus fourteen days, exactly (16d).
	CONSTRAINT "org_closures_fourteen_days" CHECK ("scheduled_for" = "requested_at" + interval '14 days'),
	CONSTRAINT "org_closures_cancelled_whole" CHECK (("cancelled_at" IS NULL) = ("cancelled_by" IS NULL)),
	CONSTRAINT "org_closures_cancelled_or_completed" CHECK ("cancelled_at" IS NULL OR "completed_at" IS NULL),
	CONSTRAINT "org_closures_completed_says_what" CHECK ("completed_at" IS NULL OR "removed" IS NOT NULL),
	CONSTRAINT "org_closures_purged_after_completed" CHECK ("purged_at" IS NULL OR "completed_at" IS NOT NULL)
);--> statement-breakpoint
ALTER TABLE "org_closures" ADD CONSTRAINT "org_closures_requested_by_fk" FOREIGN KEY ("requested_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
ALTER TABLE "org_closures" ADD CONSTRAINT "org_closures_cancelled_by_fk" FOREIGN KEY ("cancelled_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
CREATE UNIQUE INDEX "org_closures_org_once" ON "org_closures" ("org_id");--> statement-breakpoint
-- An owner hands the studio to a member, who accepts from the mail it sends.
CREATE TABLE "ownership_transfers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"from_user_id" uuid NOT NULL,
	"to_user_id" uuid NOT NULL,
	"token_hash" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"accepted_at" timestamp with time zone,
	"cancelled_at" timestamp with time zone,
	CONSTRAINT "ownership_transfers_token_hash_shape" CHECK ("token_hash" ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "ownership_transfers_expiry_after_start" CHECK ("expires_at" > "created_at"),
	CONSTRAINT "ownership_transfers_not_to_self" CHECK ("to_user_id" <> "from_user_id"),
	CONSTRAINT "ownership_transfers_settled_once" CHECK ("accepted_at" IS NULL OR "cancelled_at" IS NULL)
);--> statement-breakpoint
ALTER TABLE "ownership_transfers" ADD CONSTRAINT "ownership_transfers_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "ownership_transfers" ADD CONSTRAINT "ownership_transfers_from_fk" FOREIGN KEY ("from_user_id") REFERENCES "users"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "ownership_transfers" ADD CONSTRAINT "ownership_transfers_to_fk" FOREIGN KEY ("to_user_id") REFERENCES "users"("id") ON DELETE cascade;--> statement-breakpoint
CREATE UNIQUE INDEX "ownership_transfers_token_once" ON "ownership_transfers" ("token_hash");--> statement-breakpoint
-- One open hand-over per studio at a time.
CREATE UNIQUE INDEX "ownership_transfers_one_open" ON "ownership_transfers" ("org_id") WHERE "accepted_at" IS NULL AND "cancelled_at" IS NULL;--> statement-breakpoint
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['org_exports','org_closures','ownership_transfers'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY %I ON %I FOR ALL USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org())', t || '_org_isolation', t);
  END LOOP;
END;
$$;--> statement-breakpoint

-- ── 8. feature switches and the announcement, in platform_settings ──
-- 0128's key shape (`^[a-z]+\.[A-Za-z]+$`) has no underscore, so the pack's
-- `feature.ai_text` is stored as `feature.aiText`, as `company.legalName` is.
-- All on (16e). The announcement is one object or nothing.
CREATE OR REPLACE FUNCTION app.announcement_valid(p jsonb) RETURNS boolean
  LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE d_from date; d_until date;
BEGIN
  IF p IS NULL OR jsonb_typeof(p) <> 'object' THEN RETURN false; END IF;
  IF (SELECT count(*) FROM jsonb_object_keys(p)) <> 5 THEN RETURN false; END IF;
  IF NOT (p ? 'id' AND p ? 'text' AND p ? 'level' AND p ? 'from' AND p ? 'until') THEN RETURN false; END IF;
  IF jsonb_typeof(p -> 'id') <> 'string' OR (p ->> 'id') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN RETURN false; END IF;
  IF jsonb_typeof(p -> 'text') <> 'string' OR btrim(p ->> 'text') = '' OR btrim(p ->> 'text') <> (p ->> 'text') OR length(p ->> 'text') > 200 THEN RETURN false; END IF;
  IF jsonb_typeof(p -> 'level') <> 'string' OR (p ->> 'level') NOT IN ('info', 'warning') THEN RETURN false; END IF;
  IF jsonb_typeof(p -> 'from') <> 'string' OR jsonb_typeof(p -> 'until') <> 'string'
     OR (p ->> 'from') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' OR (p ->> 'until') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' THEN RETURN false; END IF;
  BEGIN
    d_from := (p ->> 'from')::date; d_until := (p ->> 'until')::date;
  EXCEPTION WHEN others THEN RETURN false;
  END;
  RETURN d_from <= d_until;
END;
$$;--> statement-breakpoint
INSERT INTO "platform_settings" ("key", "value") VALUES
  ('feature.aiText', 'true'), ('feature.aiImages', 'true'), ('feature.transcription', 'true'), ('feature.publicBoards', 'true'),
  ('feature.payments', 'true'), ('feature.signUps', 'true'), ('feature.emailSending', 'true'), ('announcement.banner', NULL);--> statement-breakpoint
ALTER TABLE "platform_settings" ADD CONSTRAINT "platform_settings_feature_switch" CHECK ("key" NOT LIKE 'feature.%'
  OR ("value" IS NOT NULL AND jsonb_typeof("value") = 'boolean'));--> statement-breakpoint
ALTER TABLE "platform_settings" ADD CONSTRAINT "platform_settings_announcement" CHECK ("key" <> 'announcement.banner'
  OR "value" IS NULL OR app.announcement_valid("value"));--> statement-breakpoint

-- ── 9. the platform's administrators: the check, and the audit row ──
CREATE OR REPLACE FUNCTION app.require_console_admin() RETURNS uuid
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v uuid := app.actor();
BEGIN
  IF NOT EXISTS (SELECT 1 FROM users WHERE id = v AND is_platform_admin AND disabled_at IS NULL) THEN
    RAISE EXCEPTION 'The platform console is for the platform''s administrators.' USING ERRCODE = '42501';
  END IF;
  RETURN v;
END;
$$;--> statement-breakpoint
-- Written by the functions below and by nothing else (no grant).
CREATE OR REPLACE FUNCTION app.admin_audit_write(p_admin uuid, p_action text, p_kind text, p_target text, p_reason text, p_before jsonb, p_after jsonb) RETURNS uuid
  LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  INSERT INTO public.admin_audit (actor_user_id, action, target_kind, target_id, reason, before, after)
  VALUES (p_admin, p_action, p_kind, p_target, p_reason, p_before, p_after) RETURNING id
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.subscription_snapshot(p_org uuid) RETURNS jsonb
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT jsonb_build_object('plan', s.plan, 'status', s.status, 'trialEndsAt', s.trial_ends_at, 'customLimits', s.custom_limits,
                            'readOnlyImposedAt', s.read_only_imposed_at)
  FROM public.subscriptions s WHERE s.org_id = p_org
$$;--> statement-breakpoint
-- 0128: a plan, a trial and Enterprise limits, each with its reason.
CREATE OR REPLACE FUNCTION app.admin_set_plan(p_org uuid, p_plan text, p_limits jsonb, p_reason text) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_plans_admin(); v_before jsonb := app.subscription_snapshot(p_org);
BEGIN
  PERFORM app.admin_set_plan(p_org, p_plan, p_limits);
  PERFORM app.admin_audit_write(v_admin, 'org.plan.set', 'org', p_org::text, p_reason, v_before, app.subscription_snapshot(p_org));
END;
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.admin_extend_trial(p_org uuid, p_days integer, p_reason text) RETURNS timestamptz
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_plans_admin(); v_before jsonb := app.subscription_snapshot(p_org); v_end timestamptz;
BEGIN
  IF v_before IS NULL THEN RAISE EXCEPTION 'There is no such organisation.' USING ERRCODE = 'P0002'; END IF;
  v_end := app.admin_extend_trial(p_org, p_days);
  PERFORM app.admin_audit_write(v_admin, 'org.trial.extend', 'org', p_org::text, p_reason, v_before, app.subscription_snapshot(p_org));
  RETURN v_end;
END;
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.admin_set_custom_limits(p_org uuid, p_limits jsonb, p_reason text) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_plans_admin(); v_before jsonb := app.subscription_snapshot(p_org);
BEGIN
  PERFORM app.admin_set_custom_limits(p_org, p_limits);
  PERFORM app.admin_audit_write(v_admin, 'org.limits.set', 'org', p_org::text, p_reason, v_before, app.subscription_snapshot(p_org));
END;
$$;--> statement-breakpoint
-- One setting, its reason, and what it held. A policy's text can be 100,000
-- characters, so the log keeps its length, not its words.
CREATE OR REPLACE FUNCTION app.setting_snapshot(p_key text, p_value jsonb) RETURNS jsonb
  LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE WHEN p_key LIKE 'legal.%' AND p_value IS NOT NULL THEN jsonb_build_object('chars', length(p_value #>> '{}'))
              ELSE jsonb_build_object('value', p_value) END
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.set_platform_setting(p_key text, p_value jsonb, p_reason text) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_plans_admin(); v_old jsonb; v_action text; v_kind text;
BEGIN
  SELECT value INTO v_old FROM platform_settings WHERE key = p_key;
  PERFORM app.set_platform_setting(p_key, p_value);
  v_kind := CASE WHEN p_key LIKE 'feature.%' THEN 'feature' WHEN p_key = 'announcement.banner' THEN 'announcement' ELSE 'setting' END;
  v_action := CASE WHEN v_kind = 'feature' THEN 'feature.set'
                   WHEN v_kind = 'announcement' AND p_value IS NULL THEN 'announcement.clear'
                   WHEN v_kind = 'announcement' THEN 'announcement.set'
                   ELSE 'setting.set' END;
  PERFORM app.admin_audit_write(v_admin, v_action, v_kind, p_key, p_reason, app.setting_snapshot(p_key, v_old), app.setting_snapshot(p_key, p_value));
END;
$$;--> statement-breakpoint
-- 0126: moderation, with its reason.
CREATE OR REPLACE FUNCTION app.hide_public_item(p_kind text, p_id uuid, p_reason text) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_platform_admin();
BEGIN
  PERFORM app.hide_public_item(p_kind, p_id);
  PERFORM app.admin_audit_write(v_admin, p_kind || '.hide', 'published', p_id::text, p_reason,
    jsonb_build_object('hidden', false), jsonb_build_object('hidden', true, 'kind', p_kind));
END;
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.dismiss_report(p_report uuid, p_reason text) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_platform_admin();
BEGIN
  PERFORM app.dismiss_report(p_report);
  PERFORM app.admin_audit_write(v_admin, 'report.dismiss', 'report', p_report::text, p_reason,
    jsonb_build_object('status', 'open'), jsonb_build_object('status', 'dismissed'));
END;
$$;--> statement-breakpoint
-- 0127: a studio's AI cap, with its reason.
CREATE OR REPLACE FUNCTION app.set_org_ai_budget(p_org uuid, p_cap numeric, p_reason text) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_ai_budget_admin(); v_before numeric;
BEGIN
  SELECT b.text_cap_usd INTO v_before FROM org_ai_budgets b WHERE b.org_id = p_org AND b.month <= date_trunc('month', now() AT TIME ZONE 'UTC')::date
  ORDER BY b.month DESC LIMIT 1;
  PERFORM app.set_org_ai_budget(p_org, p_cap);
  PERFORM app.admin_audit_write(v_admin, 'org.ai_budget.set', 'ai_budget', p_org::text, p_reason,
    jsonb_build_object('capUsd', v_before), jsonb_build_object('capUsd', p_cap));
END;
$$;--> statement-breakpoint
-- 0129: training videos, each change with its reason.
CREATE OR REPLACE FUNCTION app.admin_add_training_video(p_file uuid, p_title text, p_description text, p_duration numeric, p_reason text) RETURNS uuid
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_care_admin(); v_id uuid;
BEGIN
  v_id := app.admin_add_training_video(p_file, p_title, p_description, p_duration);
  PERFORM app.admin_audit_write(v_admin, 'training.add', 'training_video', v_id::text, p_reason, NULL,
    jsonb_build_object('title', p_title, 'published', false));
  RETURN v_id;
END;
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.admin_update_training_video(p_id uuid, p_title text, p_description text, p_published boolean, p_reason text) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_care_admin(); v_before jsonb;
BEGIN
  SELECT jsonb_build_object('title', t.title, 'description', t.description, 'published', t.published) INTO v_before
  FROM public.training_videos t WHERE t.id = p_id;
  PERFORM app.admin_update_training_video(p_id, p_title, p_description, p_published);
  PERFORM app.admin_audit_write(v_admin, 'training.update', 'training_video', p_id::text, p_reason, v_before,
    jsonb_build_object('title', p_title, 'description', p_description, 'published', p_published));
END;
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.admin_order_training_videos(p_ids uuid[], p_reason text) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_care_admin(); v_before jsonb;
BEGIN
  SELECT coalesce(jsonb_agg(t.id ORDER BY t.position_key, t.created_at, t.id), '[]'::jsonb) INTO v_before FROM public.training_videos t;
  PERFORM app.admin_order_training_videos(p_ids);
  PERFORM app.admin_audit_write(v_admin, 'training.order', 'training_video', 'all', p_reason,
    jsonb_build_object('order', v_before), jsonb_build_object('order', to_jsonb(p_ids)));
END;
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.admin_remove_training_video(p_id uuid, p_reason text)
  RETURNS TABLE (storage_key text, file_removed boolean, still_named bigint)
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
#variable_conflict use_column
DECLARE v_admin uuid := app.require_care_admin(); v_before jsonb;
BEGIN
  SELECT jsonb_build_object('title', t.title, 'published', t.published) INTO v_before FROM public.training_videos t WHERE t.id = p_id;
  RETURN QUERY SELECT r.storage_key, r.file_removed, r.still_named FROM app.admin_remove_training_video(p_id) r;
  PERFORM app.admin_audit_write(v_admin, 'training.remove', 'training_video', p_id::text, p_reason, v_before, NULL);
END;
$$;--> statement-breakpoint

-- ── 10. new platform actions (16b), each with its reason ──
-- Lift or impose read-only. Imposed read-only is separate from a plan's: it
-- holds whatever the plan says, and lifting it leaves the plan's own state.
CREATE OR REPLACE FUNCTION app.admin_set_read_only(p_org uuid, p_on boolean, p_reason text) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_console_admin(); v_before jsonb := app.subscription_snapshot(p_org);
BEGIN
  IF v_before IS NULL THEN RAISE EXCEPTION 'There is no such organisation.' USING ERRCODE = 'P0002'; END IF;
  IF p_on IS NULL THEN RAISE EXCEPTION 'Say whether to impose or lift read-only.' USING ERRCODE = '22023'; END IF;
  IF p_on = ((v_before ->> 'readOnlyImposedAt') IS NOT NULL) THEN
    RAISE EXCEPTION '%', CASE WHEN p_on THEN 'The platform team has already made this studio read-only.'
                              ELSE 'The platform team has not made this studio read-only.' END USING ERRCODE = '22023';
  END IF;
  UPDATE subscriptions SET read_only_imposed_at = CASE WHEN p_on THEN now() ELSE NULL END, updated_at = now() WHERE org_id = p_org;
  PERFORM app.admin_audit_write(v_admin, CASE WHEN p_on THEN 'org.read_only.impose' ELSE 'org.read_only.lift' END, 'org', p_org::text,
    p_reason, v_before, app.subscription_snapshot(p_org));
END;
$$;--> statement-breakpoint
-- Disable a person: they cannot sign in, and every session of theirs ends.
CREATE OR REPLACE FUNCTION app.admin_disable_user(p_user uuid, p_reason text) RETURNS integer
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_console_admin(); v_ended integer;
BEGIN
  IF p_user = v_admin THEN RAISE EXCEPTION 'You cannot disable your own account.' USING ERRCODE = '22023'; END IF;
  IF NOT EXISTS (SELECT 1 FROM users WHERE id = p_user) THEN RAISE EXCEPTION 'There is no such person.' USING ERRCODE = 'P0002'; END IF;
  IF EXISTS (SELECT 1 FROM users WHERE id = p_user AND disabled_at IS NOT NULL) THEN
    RAISE EXCEPTION 'This person is already disabled.' USING ERRCODE = '22023';
  END IF;
  UPDATE users SET disabled_at = now(), disabled_reason = btrim(p_reason) WHERE id = p_user;
  UPDATE sessions SET revoked_at = now() WHERE user_id = p_user AND revoked_at IS NULL;
  GET DIAGNOSTICS v_ended = ROW_COUNT;
  PERFORM app.admin_audit_write(v_admin, 'user.disable', 'user', p_user::text, p_reason,
    jsonb_build_object('disabled', false), jsonb_build_object('disabled', true, 'sessionsEnded', v_ended));
  RETURN v_ended;
END;
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.admin_enable_user(p_user uuid, p_reason text) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_console_admin(); v_was text;
BEGIN
  SELECT disabled_reason INTO v_was FROM users WHERE id = p_user;
  IF NOT FOUND THEN RAISE EXCEPTION 'There is no such person.' USING ERRCODE = 'P0002'; END IF;
  IF v_was IS NULL THEN RAISE EXCEPTION 'This person is not disabled.' USING ERRCODE = '22023'; END IF;
  UPDATE users SET disabled_at = NULL, disabled_reason = NULL WHERE id = p_user;
  PERFORM app.admin_audit_write(v_admin, 'user.enable', 'user', p_user::text, p_reason,
    jsonb_build_object('disabled', true, 'reason', v_was), jsonb_build_object('disabled', false));
END;
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.admin_revoke_session(p_session uuid, p_reason text) RETURNS uuid
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_console_admin(); v_user uuid;
BEGIN
  UPDATE sessions SET revoked_at = now() WHERE id = p_session AND revoked_at IS NULL AND expires_at > now() RETURNING user_id INTO v_user;
  IF v_user IS NULL THEN RAISE EXCEPTION 'That session has already ended.' USING ERRCODE = 'P0002'; END IF;
  PERFORM app.admin_audit_write(v_admin, 'user.session.revoke', 'session', p_session::text, p_reason,
    jsonb_build_object('user', v_user, 'revoked', false), jsonb_build_object('user', v_user, 'revoked', true));
  RETURN v_user;
END;
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.admin_mark_care_handled(p_kind text, p_id uuid, p_reason text) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_console_admin();
BEGIN
  IF p_kind = 'care_message' THEN
    UPDATE care_messages SET handled_at = now(), handled_by = v_admin WHERE id = p_id AND handled_at IS NULL;
  ELSIF p_kind = 'call_request' THEN
    UPDATE call_requests SET handled_at = now(), handled_by = v_admin WHERE id = p_id AND handled_at IS NULL;
  ELSE
    RAISE EXCEPTION 'That is not a care message or a call request.' USING ERRCODE = '22023';
  END IF;
  IF NOT FOUND THEN RAISE EXCEPTION 'There is no such open message.' USING ERRCODE = 'P0002'; END IF;
  PERFORM app.admin_audit_write(v_admin, 'care.handled', p_kind, p_id::text, p_reason,
    jsonb_build_object('handled', false), jsonb_build_object('handled', true));
END;
$$;--> statement-breakpoint
-- A platform administrator may cancel a scheduled closure; never schedule one (16d).
CREATE OR REPLACE FUNCTION app.admin_cancel_closure(p_org uuid, p_reason text) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_admin uuid := app.require_console_admin(); v_id uuid;
BEGIN
  UPDATE org_closures SET cancelled_at = now(), cancelled_by = v_admin
  WHERE org_id = p_org AND cancelled_at IS NULL AND completed_at IS NULL RETURNING id INTO v_id;
  IF v_id IS NULL THEN RAISE EXCEPTION 'That studio has no closure waiting.' USING ERRCODE = 'P0002'; END IF;
  PERFORM app.admin_audit_write(v_admin, 'org.closure.cancel', 'closure', p_org::text, p_reason,
    jsonb_build_object('scheduled', true), jsonb_build_object('scheduled', false));
END;
$$;--> statement-breakpoint

-- ── 11. what the console reads: counts and names, never a studio's work ──
CREATE OR REPLACE FUNCTION app.org_state(s public.subscriptions, p_closing boolean) RETURNS text
  LANGUAGE sql STABLE AS $$
  SELECT CASE
    WHEN p_closing THEN 'closing'
    WHEN s.read_only_imposed_at IS NOT NULL THEN 'read_only'
    WHEN s.status = 'trialing' AND s.trial_ends_at <= now() THEN 'read_only'
    WHEN s.status = 'cancelled' AND (s.current_period_end IS NULL OR s.current_period_end <= now()) THEN 'read_only'
    WHEN s.status = 'active' AND s.cancel_at_period_end AND s.current_period_end <= now() THEN 'read_only'
    ELSE s.status END
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.admin_overview() RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v jsonb;
BEGIN
  PERFORM app.require_console_admin();
  SELECT jsonb_build_object(
    'orgs', coalesce((SELECT jsonb_agg(jsonb_build_object('plan', x.plan, 'state', x.state, 'count', x.n) ORDER BY x.plan, x.state)
                      FROM (SELECT s.plan, app.org_state(s, EXISTS (SELECT 1 FROM org_closures c WHERE c.org_id = s.org_id AND c.cancelled_at IS NULL AND c.completed_at IS NULL)) AS state, count(*) AS n
                            FROM subscriptions s JOIN orgs o ON o.id = s.org_id GROUP BY 1, 2) x), '[]'::jsonb),
    'people', jsonb_build_object(
      'total', (SELECT count(*) FROM users),
      'verified', (SELECT count(*) FROM users WHERE email_verified_at IS NOT NULL),
      'disabled', (SELECT count(*) FROM users WHERE disabled_at IS NOT NULL),
      'activeLast7Days', (SELECT count(DISTINCT user_id) FROM sessions WHERE last_seen_at >= now() - interval '7 days'),
      'signUpsLast7Days', (SELECT count(*) FROM users WHERE created_at >= now() - interval '7 days')),
    'paying', coalesce((SELECT jsonb_agg(jsonb_build_object('plan', p.plan, 'count', p.n) ORDER BY p.plan)
                        FROM (SELECT plan, count(*) AS n FROM subscriptions
                              WHERE razorpay_subscription_id IS NOT NULL AND status IN ('active', 'past_due') GROUP BY plan) p), '[]'::jsonb),
    'open', jsonb_build_object(
      'careMessages', (SELECT count(*) FROM care_messages WHERE handled_at IS NULL),
      'callRequests', (SELECT count(*) FROM call_requests WHERE handled_at IS NULL),
      'moderationReports', (SELECT count(*) FROM moderation_reports WHERE status = 'open'),
      'healthIncidents', (SELECT count(*) FROM health_incidents WHERE closed_at IS NULL),
      'closuresScheduled', (SELECT count(*) FROM org_closures WHERE cancelled_at IS NULL AND completed_at IS NULL)))
  INTO v;
  RETURN v;
END;
$$;--> statement-breakpoint
-- One organisation: its plan, trial, use, members (names and roles only),
-- productions, exports and closure. Nothing it made is read here.
CREATE OR REPLACE FUNCTION app.admin_org_detail(p_org uuid) RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v jsonb;
BEGIN
  PERFORM app.require_console_admin();
  SELECT jsonb_build_object(
    'orgId', o.id, 'name', o.name, 'createdAt', o.created_at, 'sample', o.source = 'demo',
    'plan', s.plan, 'status', s.status,
    'state', app.org_state(s, EXISTS (SELECT 1 FROM org_closures c WHERE c.org_id = o.id AND c.cancelled_at IS NULL AND c.completed_at IS NULL)),
    'trialEndsAt', s.trial_ends_at, 'currentPeriodEnd', s.current_period_end, 'paying', s.razorpay_subscription_id IS NOT NULL,
    'customLimits', s.custom_limits, 'readOnlyImposedAt', s.read_only_imposed_at,
    'usage', (SELECT jsonb_build_object('storageBytes', u.storage_bytes, 'scripts', u.scripts, 'productions', u.productions, 'generations', u.generations)
              FROM org_usage u WHERE u.org_id = o.id),
    'members', coalesce((SELECT jsonb_agg(jsonb_build_object('name', coalesce(us.display_name, 'Name not given'), 'role', m.role) ORDER BY m.role, us.display_name, m.user_id)
                         FROM memberships m JOIN users us ON us.id = m.user_id WHERE m.org_id = o.id), '[]'::jsonb),
    'productions', jsonb_build_object('active', (SELECT count(*) FROM projects p WHERE p.org_id = o.id AND p.archived_at IS NULL),
                                      'archived', (SELECT count(*) FROM projects p WHERE p.org_id = o.id AND p.archived_at IS NOT NULL)),
    'exports', coalesce((SELECT jsonb_agg(jsonb_build_object('status', e.status, 'createdAt', e.created_at, 'byteSize', e.byte_size) ORDER BY e.created_at DESC)
                         FROM (SELECT * FROM org_exports e WHERE e.org_id = o.id ORDER BY e.created_at DESC LIMIT 10) e), '[]'::jsonb),
    'closure', (SELECT jsonb_build_object('requestedAt', c.requested_at, 'scheduledFor', c.scheduled_for, 'cancelledAt', c.cancelled_at, 'completedAt', c.completed_at)
                FROM org_closures c WHERE c.org_id = o.id))
  INTO v
  FROM orgs o JOIN subscriptions s ON s.org_id = o.id WHERE o.id = p_org;
  IF v IS NULL THEN RAISE EXCEPTION 'There is no such organisation.' USING ERRCODE = 'P0002'; END IF;
  RETURN v;
END;
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.admin_people(p_query text) RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_q text := '%' || replace(replace(replace(coalesce(btrim(p_query), ''), '\', '\\'), '%', '\%'), '_', '\_') || '%';
BEGIN
  PERFORM app.require_console_admin();
  RETURN coalesce((
    SELECT jsonb_agg(x.j ORDER BY x.created_at DESC, x.id)
    FROM (SELECT u.id, u.created_at, jsonb_build_object(
            'userId', u.id, 'email', u.email, 'name', u.display_name, 'verified', u.email_verified_at IS NOT NULL,
            'disabledAt', u.disabled_at, 'platformAdmin', u.is_platform_admin, 'createdAt', u.created_at,
            'orgs', (SELECT count(*) FROM memberships m WHERE m.user_id = u.id),
            'lastSeenAt', (SELECT max(se.last_seen_at) FROM sessions se WHERE se.user_id = u.id)) AS j
          FROM users u
          WHERE u.email ILIKE v_q OR coalesce(u.display_name, '') ILIKE v_q
          ORDER BY u.created_at DESC, u.id LIMIT 50) x), '[]'::jsonb);
END;
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.admin_person(p_user uuid) RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v jsonb;
BEGIN
  PERFORM app.require_console_admin();
  SELECT jsonb_build_object(
    'userId', u.id, 'email', u.email, 'name', u.display_name, 'persona', u.persona, 'verified', u.email_verified_at IS NOT NULL,
    'verifiedAt', u.email_verified_at, 'platformAdmin', u.is_platform_admin, 'createdAt', u.created_at,
    'disabledAt', u.disabled_at, 'disabledReason', u.disabled_reason,
    'sessions', coalesce((SELECT jsonb_agg(jsonb_build_object('sessionId', se.id, 'org', o.name, 'createdAt', se.created_at, 'lastSeenAt', se.last_seen_at,
                                                              'expiresAt', se.expires_at, 'userAgent', se.user_agent) ORDER BY se.last_seen_at DESC, se.id)
                          FROM sessions se LEFT JOIN orgs o ON o.id = se.org_id
                          WHERE se.user_id = u.id AND se.revoked_at IS NULL AND se.expires_at > now()), '[]'::jsonb),
    'orgs', coalesce((SELECT jsonb_agg(jsonb_build_object('orgId', o.id, 'name', o.name, 'role', m.role) ORDER BY o.name, o.id)
                      FROM memberships m JOIN orgs o ON o.id = m.org_id WHERE m.user_id = u.id), '[]'::jsonb))
  INTO v FROM users u WHERE u.id = p_user;
  IF v IS NULL THEN RAISE EXCEPTION 'There is no such person.' USING ERRCODE = 'P0002'; END IF;
  RETURN v;
END;
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.admin_audit_log(p_action text, p_target_kind text, p_target_id text, p_limit integer) RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  PERFORM app.require_console_admin();
  RETURN coalesce((
    SELECT jsonb_agg(x.j ORDER BY x.created_at DESC, x.id DESC)
    FROM (SELECT a.id, a.created_at, jsonb_build_object(
            'id', a.id, 'at', a.created_at, 'action', a.action, 'targetKind', a.target_kind, 'targetId', a.target_id,
            'reason', a.reason, 'before', a.before, 'after', a.after,
            'actor', coalesce(u.display_name, u.email), 'actorId', a.actor_user_id) AS j
          FROM admin_audit a JOIN users u ON u.id = a.actor_user_id
          WHERE (p_action IS NULL OR a.action = p_action OR a.action LIKE p_action || '.%')
            AND (p_target_kind IS NULL OR a.target_kind = p_target_kind)
            AND (p_target_id IS NULL OR a.target_id = p_target_id)
          ORDER BY a.created_at DESC, a.id DESC
          LIMIT greatest(1, least(coalesce(p_limit, 200), 500))) x), '[]'::jsonb);
END;
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.admin_backups() RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  PERFORM app.require_console_admin();
  RETURN coalesce((SELECT jsonb_agg(jsonb_build_object('id', b.id, 'startedAt', b.started_at, 'finishedAt', b.finished_at, 'ok', b.ok,
                                                        'byteSize', b.byte_size, 'detail', b.detail) ORDER BY b.started_at DESC, b.id)
                   FROM (SELECT * FROM backup_runs ORDER BY started_at DESC, id LIMIT 14) b), '[]'::jsonb);
END;
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.admin_closures() RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  PERFORM app.require_console_admin();
  RETURN coalesce((SELECT jsonb_agg(jsonb_build_object('orgId', c.org_id, 'name', c.org_name, 'requestedAt', c.requested_at,
                                                        'scheduledFor', c.scheduled_for, 'cancelledAt', c.cancelled_at, 'completedAt', c.completed_at,
                                                        'reason', c.reason)
                                     ORDER BY (c.cancelled_at IS NULL AND c.completed_at IS NULL) DESC, c.scheduled_for, c.id)
                   FROM org_closures c), '[]'::jsonb);
END;
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.admin_care_queue() RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  PERFORM app.require_console_admin();
  RETURN jsonb_build_object(
    'messages', coalesce((SELECT jsonb_agg(jsonb_build_object('id', m.id, 'subject', m.subject, 'body', m.body, 'contact', m.contact, 'page', m.page,
                                                              'org', o.name, 'from', coalesce(u.display_name, u.email), 'createdAt', m.created_at,
                                                              'handledAt', m.handled_at) ORDER BY (m.handled_at IS NULL) DESC, m.created_at DESC, m.id)
                          FROM (SELECT * FROM care_messages ORDER BY created_at DESC LIMIT 200) m
                          JOIN orgs o ON o.id = m.org_id JOIN users u ON u.id = m.user_id), '[]'::jsonb),
    'calls', coalesce((SELECT jsonb_agg(jsonb_build_object('id', c.id, 'topic', c.topic, 'name', c.name, 'email', c.email, 'onDate', c.on_date,
                                                           'atTime', c.at_time, 'timeZone', c.time_zone, 'minutes', c.minutes, 'org', o.name,
                                                           'createdAt', c.created_at, 'handledAt', c.handled_at)
                                        ORDER BY (c.handled_at IS NULL) DESC, c.created_at DESC, c.id)
                       FROM (SELECT * FROM call_requests ORDER BY created_at DESC LIMIT 200) c
                       JOIN orgs o ON o.id = c.org_id), '[]'::jsonb));
END;
$$;--> statement-breakpoint

-- ── 12. health (16f) ──
-- Record one result. Two consecutive failures open an incident; one success
-- closes it; a check that is not set up opens nothing and closes what is
-- open. Opening and closing each mail every platform admin once, through
-- the outbox of the studio they sign in to — at most once per check in 30
-- minutes. Rows older than 14 days go. Returns what happened.
CREATE OR REPLACE FUNCTION app.health_record(p_key text, p_state text, p_latency integer, p_detail text, p_at timestamptz)
  RETURNS TABLE (incident text, mailed integer)
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
#variable_conflict use_column
DECLARE
  v_prev text; v_open public.health_incidents%ROWTYPE; v_event text := NULL; v_mailed integer := 0;
  v_last_mail timestamptz; v_subject text; v_text text; r record; v_detail text := nullif(left(btrim(coalesce(p_detail, '')), 500), '');
BEGIN
  SELECT h.state INTO v_prev FROM public.health_checks h WHERE h.check_key = p_key AND h.checked_at <= p_at ORDER BY h.checked_at DESC, h.id DESC LIMIT 1;
  INSERT INTO public.health_checks (check_key, ok, state, latency_ms, detail, checked_at)
  VALUES (p_key, p_state = 'ok', p_state, p_latency, v_detail, p_at);
  SELECT * INTO v_open FROM public.health_incidents i WHERE i.check_key = p_key AND i.closed_at IS NULL FOR UPDATE;
  IF p_state = 'failing' THEN
    IF v_open.id IS NOT NULL THEN
      UPDATE public.health_incidents i SET last_detail = coalesce(v_detail, i.last_detail) WHERE i.id = v_open.id;
    ELSIF v_prev = 'failing' THEN
      INSERT INTO public.health_incidents (check_key, opened_at, last_detail) VALUES (p_key, p_at, v_detail) RETURNING * INTO v_open;
      v_event := 'opened';
    END IF;
  ELSIF v_open.id IS NOT NULL THEN
    UPDATE public.health_incidents i SET closed_at = p_at,
           last_detail = CASE WHEN p_state = 'not_set_up' THEN 'No longer set up.' ELSE i.last_detail END
    WHERE i.id = v_open.id;
    v_event := 'closed';
  END IF;
  IF v_event IS NOT NULL THEN
    SELECT max(greatest(coalesce(i.opened_mailed_at, '-infinity'), coalesce(i.closed_mailed_at, '-infinity'))) INTO v_last_mail
    FROM public.health_incidents i WHERE i.check_key = p_key;
    IF v_last_mail IS NULL OR v_last_mail = '-infinity' OR v_last_mail <= p_at - interval '30 minutes' THEN
      v_subject := CASE WHEN v_event = 'opened' THEN 'CostumeAI health: ' || p_key || ' is failing'
                        ELSE 'CostumeAI health: ' || p_key || ' has recovered' END;
      v_text := CASE WHEN v_event = 'opened'
        THEN 'The ' || p_key || ' check has failed twice in a row, so an incident is open.' || E'\n\n' || 'Last detail: ' || coalesce(v_detail, 'none given') || E'\n\n' || 'See /admin/health.'
        ELSE 'The ' || p_key || ' check ' || CASE WHEN p_state = 'ok' THEN 'passed' ELSE 'is no longer set up' END || ', so its incident is closed.' || E'\n\n' || 'See /admin/health.' END;
      FOR r IN
        SELECT u.id AS user_id, u.email, home.org_id
        FROM public.users u
        CROSS JOIN LATERAL (SELECT m.org_id FROM public.memberships m WHERE m.user_id = u.id
                            ORDER BY (m.role = 'owner') DESC, m.created_at, m.org_id LIMIT 1) home
        WHERE u.is_platform_admin AND u.disabled_at IS NULL
      LOOP
        INSERT INTO public.mail_outbox (org_id, to_email, subject, text_body, kind, created_by)
        VALUES (r.org_id, r.email, v_subject, v_text, 'notify', r.user_id);
        v_mailed := v_mailed + 1;
      END LOOP;
      IF v_event = 'opened' THEN
        UPDATE public.health_incidents i SET opened_mailed_at = p_at WHERE i.id = v_open.id;
      ELSE
        UPDATE public.health_incidents i SET closed_mailed_at = p_at WHERE i.id = v_open.id;
      END IF;
    END IF;
  END IF;
  DELETE FROM public.health_checks h WHERE h.check_key = p_key AND h.checked_at < p_at - interval '14 days';
  incident := v_event; mailed := v_mailed; RETURN NEXT;
END;
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.health_mail_outbox(p_at timestamptz) RETURNS TABLE (queued_stale bigint, failed_recent bigint)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT (SELECT count(*) FROM public.mail_outbox WHERE status IN ('queued', 'sending') AND created_at < p_at - interval '10 minutes'),
         (SELECT count(*) FROM public.mail_outbox WHERE status = 'failed' AND created_at >= p_at - interval '24 hours')
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.health_jobs(p_at timestamptz) RETURNS bigint
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT count(*) FROM public.transcription_jobs WHERE status = 'running' AND coalesce(started_at, created_at) < p_at - interval '1 hour'
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.health_latest_backup() RETURNS TABLE (started_at timestamptz, finished_at timestamptz, ok boolean, detail text, running bigint)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT b.started_at, b.finished_at, b.ok, b.detail, (SELECT count(*) FROM public.backup_runs r WHERE r.finished_at IS NULL)
  FROM (SELECT * FROM public.backup_runs WHERE finished_at IS NOT NULL ORDER BY started_at DESC, id LIMIT 1) b
  UNION ALL
  SELECT NULL, NULL, NULL, NULL, (SELECT count(*) FROM public.backup_runs r WHERE r.finished_at IS NULL)
  WHERE NOT EXISTS (SELECT 1 FROM public.backup_runs WHERE finished_at IS NOT NULL)
$$;--> statement-breakpoint
-- The latest result per check, for /healthz (no session): states and times only.
CREATE OR REPLACE FUNCTION app.health_latest() RETURNS TABLE (check_key text, state text, checked_at timestamptz)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT DISTINCT ON (h.check_key) h.check_key, h.state, h.checked_at FROM public.health_checks h ORDER BY h.check_key, h.checked_at DESC, h.id DESC
$$;--> statement-breakpoint
-- The health page: each check's latest row, its seven days by day, and the incidents.
CREATE OR REPLACE FUNCTION app.admin_health() RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  PERFORM app.require_console_admin();
  RETURN jsonb_build_object(
    'latest', coalesce((SELECT jsonb_agg(jsonb_build_object('check', l.check_key, 'state', l.state, 'latencyMs', l.latency_ms, 'detail', l.detail,
                                                            'checkedAt', l.checked_at) ORDER BY l.check_key)
                        FROM (SELECT DISTINCT ON (h.check_key) * FROM health_checks h ORDER BY h.check_key, h.checked_at DESC, h.id DESC) l), '[]'::jsonb),
    'days', coalesce((SELECT jsonb_agg(jsonb_build_object('check', d.check_key, 'day', d.day, 'ok', d.ok, 'failing', d.failing, 'notSetUp', d.not_set_up)
                                      ORDER BY d.check_key, d.day)
                      FROM (SELECT h.check_key, (h.checked_at AT TIME ZONE 'UTC')::date AS day,
                                   count(*) FILTER (WHERE h.state = 'ok') AS ok, count(*) FILTER (WHERE h.state = 'failing') AS failing,
                                   count(*) FILTER (WHERE h.state = 'not_set_up') AS not_set_up
                            FROM health_checks h WHERE h.checked_at >= (now() AT TIME ZONE 'UTC')::date - 6
                            GROUP BY 1, 2) d), '[]'::jsonb),
    'incidents', coalesce((SELECT jsonb_agg(jsonb_build_object('id', i.id, 'check', i.check_key, 'openedAt', i.opened_at, 'closedAt', i.closed_at,
                                                               'detail', i.last_detail, 'openedMailed', i.opened_mailed_at IS NOT NULL,
                                                               'closedMailed', i.closed_mailed_at IS NOT NULL)
                                            ORDER BY (i.closed_at IS NULL) DESC, i.opened_at DESC, i.id)
                           FROM (SELECT * FROM health_incidents ORDER BY (closed_at IS NULL) DESC, opened_at DESC LIMIT 50) i), '[]'::jsonb));
END;
$$;--> statement-breakpoint

-- ── 13. exports and closures: the workers' reads, across studios, ids only ──
CREATE OR REPLACE FUNCTION app.orgs_with_queued_exports() RETURNS SETOF uuid
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT DISTINCT org_id FROM public.org_exports WHERE status = 'queued'
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.orgs_with_expired_exports(p_at timestamptz) RETURNS SETOF uuid
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT DISTINCT org_id FROM public.org_exports WHERE status = 'ready' AND expires_at <= p_at
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.closures_due(p_at timestamptz) RETURNS SETOF uuid
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT org_id FROM public.org_closures WHERE cancelled_at IS NULL AND completed_at IS NULL AND scheduled_for <= p_at ORDER BY scheduled_for, org_id
$$;--> statement-breakpoint
-- Every table an organisation's rows live in, and the column that says so:
-- `org_id`, or a party's `*_org_id` on the tables shared across studios.
-- The platform's own tables are not a studio's (billing_events is the
-- platform's record of Razorpay's deliveries).
CREATE OR REPLACE FUNCTION app.org_owned_columns() RETURNS TABLE (table_name text, column_name text)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT c.table_name::text, c.column_name::text FROM information_schema.columns c
  JOIN information_schema.tables t ON t.table_schema = c.table_schema AND t.table_name = c.table_name
  WHERE c.table_schema = 'public' AND t.table_type = 'BASE TABLE'
    AND (c.column_name = 'org_id' OR c.column_name LIKE '%\_org\_id')
    AND c.table_name NOT IN ('orgs', 'org_closures', 'billing_events')
  ORDER BY 1, 2
$$;--> statement-breakpoint
-- Every stored object an organisation's rows name: each `storage_key` or
-- `*_storage_key` column of a table with an `org_id`.
CREATE OR REPLACE FUNCTION app.org_storage_keys(p_org uuid) RETURNS SETOF text
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT c.table_name, c.column_name FROM information_schema.columns c
    JOIN information_schema.tables t ON t.table_schema = c.table_schema AND t.table_name = c.table_name
    WHERE c.table_schema = 'public' AND t.table_type = 'BASE TABLE'
      AND (c.column_name = 'storage_key' OR c.column_name LIKE '%\_storage\_key')
      AND EXISTS (SELECT 1 FROM information_schema.columns o WHERE o.table_schema = 'public' AND o.table_name = c.table_name AND o.column_name = 'org_id')
    ORDER BY 1, 2
  LOOP
    RETURN QUERY EXECUTE format('SELECT DISTINCT %I::text FROM public.%I WHERE org_id = $1 AND %I IS NOT NULL', r.column_name, r.table_name, r.column_name) USING p_org;
  END LOOP;
END;
$$;--> statement-breakpoint
-- The day: delete every row of the organisation, keep its `orgs` row
-- (renamed), its closure record and the mail telling the owner what went.
-- Called only by the closure job, after it has deleted the files.
CREATE OR REPLACE FUNCTION app.closure_complete(p_org uuid, p_files bigint, p_bytes bigint) RETURNS jsonb
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE
  c public.org_closures%ROWTYPE; r record; n bigint; v_counts jsonb := '{}'::jsonb; v_total bigint := 0;
  v_pass integer; v_left integer; v_last text; v_owner uuid; v_owner_email text; v_mail uuid; v_text text; v_removed jsonb;
BEGIN
  SELECT * INTO c FROM public.org_closures WHERE org_id = p_org AND cancelled_at IS NULL AND completed_at IS NULL AND scheduled_for <= now() FOR UPDATE;
  IF c.id IS NULL THEN RAISE EXCEPTION 'No closure of that studio is due.' USING ERRCODE = 'P0002'; END IF;
  PERFORM set_config('app.closing_org', p_org::text, true);
  -- The owner who asked hears what went (they may own nothing else, so this is read first).
  SELECT u.id, u.email INTO v_owner, v_owner_email FROM public.users u WHERE u.id = c.requested_by;
  -- Count first, table by table: the mail and the record say exactly this.
  FOR r IN SELECT * FROM app.org_owned_columns() LOOP
    EXECUTE format('SELECT count(*) FROM public.%I WHERE %I = $1', r.table_name, r.column_name) INTO n USING p_org;
    IF n > 0 THEN
      v_counts := v_counts || jsonb_build_object(r.table_name, coalesce((v_counts ->> r.table_name)::bigint, 0) + n);
      v_total := v_total + n;
    END IF;
  END LOOP;
  -- Then delete, in as many passes as the foreign keys and the append-only
  -- triggers need (a decision goes with its message, a row with its parent).
  FOR v_pass IN 1..40 LOOP
    v_left := 0;
    FOR r IN SELECT * FROM app.org_owned_columns() LOOP
      BEGIN
        EXECUTE format('DELETE FROM public.%I WHERE %I = $1', r.table_name, r.column_name) USING p_org;
      EXCEPTION WHEN foreign_key_violation OR check_violation THEN
        v_left := v_left + 1; v_last := r.table_name || ': ' || SQLERRM;
      END;
    END LOOP;
    EXIT WHEN v_left = 0;
  END LOOP;
  IF v_left > 0 THEN
    RAISE EXCEPTION 'The studio could not be emptied: %', v_last USING ERRCODE = '55000';
  END IF;
  -- Razorpay's deliveries for it would otherwise refuse the purge (0128's unmatched_iff_no_org).
  DELETE FROM public.billing_events WHERE matched_org_id = p_org;
  UPDATE public.orgs SET name = 'Closed studio', printed_name = NULL, logo_file_id = NULL WHERE id = p_org;
  v_removed := jsonb_build_object('tables', v_counts, 'rows', v_total, 'files', p_files, 'bytes', p_bytes);
  v_text := 'Your studio "' || c.org_name || '" has been closed, as you asked on '
    || to_char(c.requested_at AT TIME ZONE 'Asia/Kolkata', 'DD Mon YYYY') || '.' || E'\n\n'
    || 'Removed: ' || v_total || ' records across ' || (SELECT count(*) FROM jsonb_object_keys(v_counts)) || ' kinds of record, including '
    || coalesce((v_counts ->> 'projects')::bigint, 0) || ' productions, ' || coalesce((v_counts ->> 'scripts')::bigint, 0) || ' scripts, '
    || coalesce((v_counts ->> 'characters')::bigint, 0) || ' characters and ' || coalesce((v_counts ->> 'costumes')::bigint, 0) || ' costumes; and '
    || p_files || ' stored files (' || p_bytes || ' bytes).' || E'\n\n'
    || 'Nothing of the studio remains in CostumeAI apart from the record that it was closed.';
  IF v_owner_email IS NOT NULL THEN
    INSERT INTO public.mail_outbox (org_id, to_email, subject, text_body, kind, created_by)
    VALUES (p_org, v_owner_email, 'Your studio has been closed', v_text, 'notify', v_owner) RETURNING id INTO v_mail;
  END IF;
  UPDATE public.org_closures SET completed_at = now(), removed = v_removed, completion_mail_id = v_mail WHERE id = c.id;
  RETURN v_removed;
END;
$$;--> statement-breakpoint
-- Once the owner's mail has gone (sent or given up), or after seven days,
-- the last row goes: the organisation itself, and its outbox with it.
CREATE OR REPLACE FUNCTION app.closures_purgeable(p_at timestamptz) RETURNS SETOF uuid
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT c.org_id FROM public.org_closures c
  WHERE c.completed_at IS NOT NULL AND c.purged_at IS NULL
    AND (c.completion_mail_id IS NULL OR c.completed_at <= p_at - interval '7 days'
         OR EXISTS (SELECT 1 FROM public.mail_outbox m WHERE m.id = c.completion_mail_id AND m.status IN ('sent', 'failed')))
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.closure_purge(p_org uuid) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.org_closures WHERE org_id = p_org AND completed_at IS NOT NULL AND purged_at IS NULL) THEN
    RAISE EXCEPTION 'That studio is not closed.' USING ERRCODE = 'P0002';
  END IF;
  PERFORM set_config('app.closing_org', p_org::text, true);
  DELETE FROM public.orgs WHERE id = p_org;
  UPDATE public.org_closures SET purged_at = now(), completion_mail_id = NULL WHERE org_id = p_org;
END;
$$;--> statement-breakpoint
-- Whether a switch is on: for the API's hook, on routes with no session too.
CREATE OR REPLACE FUNCTION app.feature_on(p_key text) RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT coalesce((SELECT (s.value)::text = 'true' FROM public.platform_settings s WHERE s.key = 'feature.' || p_key), true)
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.features() RETURNS TABLE (key text, value boolean)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT substring(s.key FROM 9), (s.value)::text = 'true' FROM public.platform_settings s WHERE s.key LIKE 'feature.%' ORDER BY s.key
$$;--> statement-breakpoint

-- ── 13b. the control room (16a): ending a removed member's sessions ──
-- Sessions are an authentication table the application role cannot write
-- (0123). Removing a member ends their sessions in THIS organisation at
-- once; only an owner or admin of it may, and only for a person who is no
-- longer its member. Returns the sessions ended, so the API stops
-- honouring them in this process too.
CREATE OR REPLACE FUNCTION app.org_end_member_sessions(p_user uuid) RETURNS SETOF uuid
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_org uuid := app.current_org(); v_actor uuid := app.actor();
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.memberships m WHERE m.org_id = v_org AND m.user_id = v_actor AND m.role IN ('owner', 'admin')) THEN
    RAISE EXCEPTION 'Only the studio''s owners and admins remove people.' USING ERRCODE = '42501';
  END IF;
  IF EXISTS (SELECT 1 FROM public.memberships m WHERE m.org_id = v_org AND m.user_id = p_user) THEN
    RAISE EXCEPTION 'Remove the person from the studio first.' USING ERRCODE = '22023';
  END IF;
  RETURN QUERY UPDATE public.sessions s SET revoked_at = now()
    WHERE s.user_id = p_user AND s.org_id = v_org AND s.revoked_at IS NULL RETURNING s.id;
END;
$$;--> statement-breakpoint

-- Whether a person is disabled (16b), for reads that name people of other
-- studios (Needs you leaves out a disabled applicant or requester), whom the
-- users policy does not show. One boolean, nothing else about them.
CREATE OR REPLACE FUNCTION app.user_disabled(p_user uuid) RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT coalesce((SELECT u.disabled_at IS NOT NULL FROM public.users u WHERE u.id = p_user), false)
$$;--> statement-breakpoint

-- ── 14. grants ──
-- The reasonless forms are the reasoned forms' to call, and nobody else's.
REVOKE EXECUTE ON FUNCTION app.admin_set_plan(uuid, text, jsonb), app.admin_extend_trial(uuid, integer), app.admin_set_custom_limits(uuid, jsonb),
  app.set_platform_setting(text, jsonb), app.hide_public_item(text, uuid), app.dismiss_report(uuid), app.set_org_ai_budget(uuid, numeric),
  app.admin_add_training_video(uuid, text, text, numeric), app.admin_update_training_video(uuid, text, text, boolean),
  app.admin_order_training_videos(uuid[]), app.admin_remove_training_video(uuid) FROM costume_app;--> statement-breakpoint
REVOKE ALL ON FUNCTION app.admin_audit_write(uuid, text, text, text, text, jsonb, jsonb), app.subscription_snapshot(uuid),
  app.closure_complete(uuid, bigint, bigint), app.closure_purge(uuid) FROM PUBLIC;--> statement-breakpoint
DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY[
    'app.require_console_admin()',
    'app.admin_set_plan(uuid, text, jsonb, text)', 'app.admin_extend_trial(uuid, integer, text)', 'app.admin_set_custom_limits(uuid, jsonb, text)',
    'app.set_platform_setting(text, jsonb, text)', 'app.hide_public_item(text, uuid, text)', 'app.dismiss_report(uuid, text)',
    'app.set_org_ai_budget(uuid, numeric, text)', 'app.admin_add_training_video(uuid, text, text, numeric, text)',
    'app.admin_update_training_video(uuid, text, text, boolean, text)', 'app.admin_order_training_videos(uuid[], text)',
    'app.admin_remove_training_video(uuid, text)',
    'app.admin_set_read_only(uuid, boolean, text)', 'app.admin_disable_user(uuid, text)', 'app.admin_enable_user(uuid, text)',
    'app.admin_revoke_session(uuid, text)', 'app.admin_mark_care_handled(text, uuid, text)', 'app.admin_cancel_closure(uuid, text)',
    'app.admin_overview()', 'app.admin_org_detail(uuid)', 'app.admin_people(text)', 'app.admin_person(uuid)',
    'app.admin_audit_log(text, text, text, integer)', 'app.admin_backups()', 'app.admin_closures()', 'app.admin_care_queue()', 'app.admin_health()',
    'app.health_record(text, text, integer, text, timestamptz)', 'app.health_mail_outbox(timestamptz)', 'app.health_jobs(timestamptz)',
    'app.health_latest_backup()', 'app.health_latest()',
    'app.orgs_with_queued_exports()', 'app.orgs_with_expired_exports(timestamptz)', 'app.closures_due(timestamptz)', 'app.closures_purgeable(timestamptz)',
    'app.org_storage_keys(uuid)', 'app.org_owned_columns()', 'app.feature_on(text)', 'app.features()',
    'app.org_end_member_sessions(uuid)', 'app.user_disabled(uuid)'
  ] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO costume_app', f);
  END LOOP;
END;
$$;--> statement-breakpoint
-- The closure job's two steps run on the application role's pool, so it holds them too.
GRANT EXECUTE ON FUNCTION app.closure_complete(uuid, bigint, bigint), app.closure_purge(uuid) TO costume_app;
