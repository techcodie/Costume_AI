-- 0123 · Update 5, Prompt 6 — accounts for the eight roles.
--
-- People sign up as one of the eight roles, answer that role's questions and
-- sign in with their own email and password; cast, crew, directors and
-- producers join a production by invitation. This replaces the one configured
-- credential (D17, D32–D36, D39).
--
-- ── who may touch what ──
--
-- The API connects as `costume_app`, which RLS binds and which cannot write
-- `users` (0004). Signing in happens BEFORE there is an organisation, so the
-- authentication tables — credentials, sessions, email tokens, profile answers
-- — carry no org_id, and the app role reaches them only through the
-- SECURITY DEFINER functions below, each doing one narrow thing (look up one
-- credential, start one session, use one token). Their policy compares
-- `user_id` with the organisation context AND with the nil uuid: with no
-- context it raises, as every table here must (rls.test — the planner only
-- evaluates `app.current_org()` when it is compared with a column), and with
-- a context it matches nothing, since no organisation and no person has the
-- nil id. A route that queried one directly would read no row and write none. The functions read past RLS only because
-- their owner does (the stack's superuser), as `app.orgs_with_due_mail()`
-- does (0119).
--
-- Invitations and project members are an organisation's data, under the
-- standard policy; only reading an invitation by its token, and accepting it,
-- go through functions, since the person holding the link has no context yet.
--
-- ── secrets ──
--
-- A password is stored only as an argon2id hash. A session's refresh secret,
-- an email token and an invitation token are stored only as SHA-256 hashes of
-- 32 random bytes: the database never holds anything that signs somebody in.
ALTER TABLE "users" ADD COLUMN "persona" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "is_platform_admin" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "email_verified_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_persona_valid" CHECK ("persona" IS NULL OR "persona" IN ('production','designer','tailor','freelancer','cast','crew','director','student'));--> statement-breakpoint
ALTER TABLE "memberships" DROP CONSTRAINT "memberships_role_valid";--> statement-breakpoint
ALTER TABLE "memberships" ADD CONSTRAINT "memberships_role_valid" CHECK ("role" IS NOT NULL AND "role" IN ('owner','admin','designer','viewer','guest'));--> statement-breakpoint
CREATE TABLE "user_credentials" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"password_hash" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_credentials_password_hash_argon2id" CHECK ("password_hash" ~ '^\$argon2id\$')
);--> statement-breakpoint
ALTER TABLE "user_credentials" ADD CONSTRAINT "user_credentials_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE cascade;--> statement-breakpoint
CREATE TABLE "sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"org_id" uuid NOT NULL,
	"secret_hash" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"revoked_at" timestamp with time zone,
	"last_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	"user_agent" text,
	CONSTRAINT "sessions_expiry_after_start" CHECK ("expires_at" IS NOT NULL AND "expires_at" > "created_at"),
	CONSTRAINT "sessions_secret_hash_shape" CHECK ("secret_hash" ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "sessions_user_agent_bounded" CHECK ("user_agent" IS NULL OR length("user_agent") <= 300)
);--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_org_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
CREATE INDEX "sessions_user" ON "sessions" ("user_id");--> statement-breakpoint
CREATE TABLE "email_tokens" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"token_hash" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"used_at" timestamp with time zone,
	CONSTRAINT "email_tokens_kind_valid" CHECK ("kind" IN ('verify','reset')),
	CONSTRAINT "email_tokens_token_hash_shape" CHECK ("token_hash" ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "email_tokens_expiry_after_start" CHECK ("expires_at" > "created_at")
);--> statement-breakpoint
ALTER TABLE "email_tokens" ADD CONSTRAINT "email_tokens_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE cascade;--> statement-breakpoint
CREATE UNIQUE INDEX "email_tokens_token_hash_unique" ON "email_tokens" ("token_hash");--> statement-breakpoint
CREATE TABLE "user_profile_answers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"persona" text NOT NULL,
	"question_key" text NOT NULL,
	"answer" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_profile_answers_persona_valid" CHECK ("persona" IN ('production','designer','tailor','freelancer','cast','crew','director','student')),
	CONSTRAINT "user_profile_answers_question_key_shape" CHECK ("question_key" ~ '^[a-zA-Z][a-zA-Z0-9]{0,39}$'),
	CONSTRAINT "user_profile_answers_answer_shape" CHECK (jsonb_typeof("answer") IN ('string','array') AND length("answer"::text) <= 2000)
);--> statement-breakpoint
ALTER TABLE "user_profile_answers" ADD CONSTRAINT "user_profile_answers_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE cascade;--> statement-breakpoint
CREATE UNIQUE INDEX "user_profile_answers_once" ON "user_profile_answers" ("user_id","persona","question_key");--> statement-breakpoint
CREATE TABLE "invitations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"project_id" uuid,
	"email" text NOT NULL,
	"persona" text NOT NULL,
	"project_role" text NOT NULL,
	"character_id" uuid,
	"token_hash" text NOT NULL,
	"invited_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"accepted_at" timestamp with time zone,
	"accepted_by" uuid,
	CONSTRAINT "invitations_email_shape" CHECK ("email" ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' AND length("email") <= 200),
	CONSTRAINT "invitations_persona_valid" CHECK ("persona" IN ('production','designer','tailor','freelancer','cast','crew','director','student')),
	CONSTRAINT "invitations_project_role_valid" CHECK ("project_role" IN ('designer','assistant','director','producer','cast','crew','production_house')),
	CONSTRAINT "invitations_cast_has_character" CHECK (("project_role" = 'cast') = ("character_id" IS NOT NULL)),
	CONSTRAINT "invitations_token_hash_shape" CHECK ("token_hash" ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "invitations_expiry_after_start" CHECK ("expires_at" > "created_at"),
	CONSTRAINT "invitations_accepted_whole" CHECK (("accepted_at" IS NULL) = ("accepted_by" IS NULL))
);--> statement-breakpoint
ALTER TABLE "invitations" ADD CONSTRAINT "invitations_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "invitations" ADD CONSTRAINT "invitations_project_id_fk" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "invitations" ADD CONSTRAINT "invitations_character_id_fk" FOREIGN KEY ("character_id") REFERENCES "characters"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "invitations" ADD CONSTRAINT "invitations_invited_by_fk" FOREIGN KEY ("invited_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
ALTER TABLE "invitations" ADD CONSTRAINT "invitations_accepted_by_fk" FOREIGN KEY ("accepted_by") REFERENCES "users"("id") ON DELETE restrict;--> statement-breakpoint
CREATE UNIQUE INDEX "invitations_token_hash_unique" ON "invitations" ("token_hash");--> statement-breakpoint
CREATE TABLE "project_members" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"role" text NOT NULL,
	"character_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "project_members_role_valid" CHECK ("role" IN ('designer','assistant','director','producer','cast','crew','production_house')),
	CONSTRAINT "project_members_cast_has_character" CHECK (("role" = 'cast') = ("character_id" IS NOT NULL))
);--> statement-breakpoint
ALTER TABLE "project_members" ADD CONSTRAINT "project_members_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "orgs"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "project_members" ADD CONSTRAINT "project_members_project_id_fk" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "project_members" ADD CONSTRAINT "project_members_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "project_members" ADD CONSTRAINT "project_members_character_id_fk" FOREIGN KEY ("character_id") REFERENCES "characters"("id") ON DELETE cascade;--> statement-breakpoint
CREATE UNIQUE INDEX "project_members_once" ON "project_members" ("project_id","user_id","role", coalesce("character_id", '00000000-0000-0000-0000-000000000000'::uuid));--> statement-breakpoint
ALTER TABLE "invitations" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "invitations" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "invitations_org_isolation" ON "invitations" FOR ALL USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint
ALTER TABLE "project_members" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "project_members" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "project_members_org_isolation" ON "project_members" FOR ALL USING (org_id = app.current_org()) WITH CHECK (org_id = app.current_org());--> statement-breakpoint
ALTER TABLE "user_credentials" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "user_credentials" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "user_credentials_auth_only" ON "user_credentials" FOR ALL USING (user_id = app.current_org() AND user_id = '00000000-0000-0000-0000-000000000000'::uuid) WITH CHECK (user_id = app.current_org() AND user_id = '00000000-0000-0000-0000-000000000000'::uuid);--> statement-breakpoint
ALTER TABLE "sessions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "sessions" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "sessions_auth_only" ON "sessions" FOR ALL USING (user_id = app.current_org() AND user_id = '00000000-0000-0000-0000-000000000000'::uuid) WITH CHECK (user_id = app.current_org() AND user_id = '00000000-0000-0000-0000-000000000000'::uuid);--> statement-breakpoint
ALTER TABLE "email_tokens" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "email_tokens" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "email_tokens_auth_only" ON "email_tokens" FOR ALL USING (user_id = app.current_org() AND user_id = '00000000-0000-0000-0000-000000000000'::uuid) WITH CHECK (user_id = app.current_org() AND user_id = '00000000-0000-0000-0000-000000000000'::uuid);--> statement-breakpoint
ALTER TABLE "user_profile_answers" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "user_profile_answers" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "user_profile_answers_auth_only" ON "user_profile_answers" FOR ALL USING (user_id = app.current_org() AND user_id = '00000000-0000-0000-0000-000000000000'::uuid) WITH CHECK (user_id = app.current_org() AND user_id = '00000000-0000-0000-0000-000000000000'::uuid);--> statement-breakpoint
-- ── the functions: the only way the app role reaches the tables above ──
CREATE OR REPLACE FUNCTION app.auth_credential(p_email text) RETURNS TABLE (user_id uuid, password_hash text, persona text)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT u.id, c.password_hash, u.persona FROM public.users u JOIN public.user_credentials c ON c.user_id = u.id
  WHERE lower(u.email) = lower(btrim(p_email)) LIMIT 1
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.auth_user_by_email(p_email text) RETURNS uuid
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT id FROM public.users WHERE lower(email) = lower(btrim(p_email)) LIMIT 1
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.auth_any_credential() RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT EXISTS (SELECT 1 FROM public.user_credentials)
$$;--> statement-breakpoint
-- A new person, their credential and answers. Null when the email is taken: the caller says the same thing either way.
CREATE OR REPLACE FUNCTION app.auth_signup(p_email text, p_name text, p_persona text, p_hash text, p_answers jsonb) RETURNS uuid
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE uid uuid; k text; v jsonb;
BEGIN
  IF EXISTS (SELECT 1 FROM public.users WHERE lower(email) = lower(btrim(p_email))) THEN RETURN NULL; END IF;
  INSERT INTO public.users (email, display_name, persona) VALUES (lower(btrim(p_email)), nullif(btrim(p_name), ''), p_persona) RETURNING id INTO uid;
  INSERT INTO public.user_credentials (user_id, password_hash) VALUES (uid, p_hash);
  FOR k, v IN SELECT * FROM jsonb_each(coalesce(p_answers, '{}'::jsonb)) LOOP
    INSERT INTO public.user_profile_answers (user_id, persona, question_key, answer) VALUES (uid, p_persona, k, v);
  END LOOP;
  RETURN uid;
EXCEPTION WHEN unique_violation THEN RETURN NULL;
END;
$$;--> statement-breakpoint
-- An organisation for a person who gets their own, with them as its owner.
CREATE OR REPLACE FUNCTION app.auth_create_org(p_user uuid, p_name text) RETURNS uuid
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE oid uuid := gen_random_uuid();
BEGIN
  INSERT INTO public.orgs (id, org_id, name) VALUES (oid, oid, left(coalesce(nullif(btrim(p_name), ''), 'My studio'), 120));
  INSERT INTO public.memberships (org_id, user_id, role) VALUES (oid, p_user, 'owner');
  RETURN oid;
END;
$$;--> statement-breakpoint
-- The organisation a person signs in to: the earliest membership, owner first.
CREATE OR REPLACE FUNCTION app.auth_home_org(p_user uuid) RETURNS TABLE (org_id uuid, role text)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT m.org_id, m.role FROM public.memberships m WHERE m.user_id = p_user
  ORDER BY (m.role = 'owner') DESC, m.created_at, m.org_id LIMIT 1
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.auth_membership(p_user uuid, p_org uuid) RETURNS text
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT role FROM public.memberships WHERE user_id = p_user AND org_id = p_org
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.auth_session_start(p_user uuid, p_org uuid, p_secret_hash text, p_user_agent text) RETURNS uuid
  LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  INSERT INTO public.sessions (user_id, org_id, secret_hash, expires_at, user_agent)
  VALUES (p_user, p_org, p_secret_hash, now() + interval '30 days', left(p_user_agent, 300)) RETURNING id
$$;--> statement-breakpoint
-- A live session by its id and secret: the person and organisation it is for, and it is marked seen.
CREATE OR REPLACE FUNCTION app.auth_session_refresh(p_session uuid, p_secret_hash text) RETURNS TABLE (user_id uuid, org_id uuid)
  LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  UPDATE public.sessions s SET last_seen_at = now()
  WHERE s.id = p_session AND s.secret_hash = p_secret_hash AND s.revoked_at IS NULL AND s.expires_at > now()
  RETURNING s.user_id, s.org_id
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.auth_session_alive(p_session uuid) RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT EXISTS (SELECT 1 FROM public.sessions WHERE id = p_session AND revoked_at IS NULL AND expires_at > now())
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.auth_session_revoke(p_session uuid, p_user uuid) RETURNS boolean
  LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  WITH r AS (UPDATE public.sessions SET revoked_at = now() WHERE id = p_session AND user_id = p_user AND revoked_at IS NULL RETURNING 1)
  SELECT EXISTS (SELECT 1 FROM r)
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.auth_sessions_of(p_user uuid) RETURNS TABLE (id uuid, org_id uuid, created_at timestamptz, last_seen_at timestamptz, expires_at timestamptz, user_agent text)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT id, org_id, created_at, last_seen_at, expires_at, user_agent FROM public.sessions
  WHERE user_id = p_user AND revoked_at IS NULL AND expires_at > now() ORDER BY last_seen_at DESC
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.auth_token_create(p_user uuid, p_kind text, p_token_hash text) RETURNS void
  LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  INSERT INTO public.email_tokens (user_id, kind, token_hash, expires_at)
  VALUES (p_user, p_kind, p_token_hash, now() + CASE WHEN p_kind = 'reset' THEN interval '1 hour' ELSE interval '7 days' END)
$$;--> statement-breakpoint
-- Use a token once. Verifying marks the email; nothing else is done here.
CREATE OR REPLACE FUNCTION app.auth_token_use(p_kind text, p_token_hash text) RETURNS uuid
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE uid uuid;
BEGIN
  UPDATE public.email_tokens SET used_at = now()
  WHERE kind = p_kind AND token_hash = p_token_hash AND used_at IS NULL AND expires_at > now() RETURNING user_id INTO uid;
  IF uid IS NOT NULL AND p_kind = 'verify' THEN
    UPDATE public.users SET email_verified_at = coalesce(email_verified_at, now()) WHERE id = uid;
  END IF;
  RETURN uid;
END;
$$;--> statement-breakpoint
-- A new password: every session of that person ends with it.
CREATE OR REPLACE FUNCTION app.auth_set_password(p_user uuid, p_hash text) RETURNS void
  LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  INSERT INTO public.user_credentials (user_id, password_hash) VALUES (p_user, p_hash)
    ON CONFLICT (user_id) DO UPDATE SET password_hash = excluded.password_hash, updated_at = now();
  UPDATE public.sessions SET revoked_at = now() WHERE user_id = p_user AND revoked_at IS NULL;
$$;--> statement-breakpoint
-- The configured owner, the first time anyone signs in (Prompt 6's bootstrap): their credential from the configured hash.
CREATE OR REPLACE FUNCTION app.auth_bootstrap(p_user uuid, p_email text, p_hash text) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.user_credentials) THEN RETURN; END IF;
  INSERT INTO public.users (id, email) VALUES (p_user, lower(btrim(p_email))) ON CONFLICT (id) DO NOTHING;
  UPDATE public.users SET is_platform_admin = true, persona = coalesce(persona, 'designer'), email_verified_at = coalesce(email_verified_at, now()) WHERE id = p_user;
  INSERT INTO public.user_credentials (user_id, password_hash) VALUES (p_user, p_hash);
END;
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.auth_me(p_user uuid) RETURNS TABLE (email text, display_name text, persona text, verified boolean, is_platform_admin boolean, answers jsonb)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT u.email, u.display_name, u.persona, u.email_verified_at IS NOT NULL, u.is_platform_admin,
    coalesce((SELECT jsonb_object_agg(a.question_key, a.answer) FROM public.user_profile_answers a WHERE a.user_id = u.id AND a.persona = u.persona), '{}'::jsonb)
  FROM public.users u WHERE u.id = p_user
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.auth_save_answers(p_user uuid, p_answers jsonb) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE p text; k text; v jsonb;
BEGIN
  SELECT persona INTO p FROM public.users WHERE id = p_user;
  IF p IS NULL THEN RETURN; END IF;
  FOR k, v IN SELECT * FROM jsonb_each(coalesce(p_answers, '{}'::jsonb)) LOOP
    INSERT INTO public.user_profile_answers (user_id, persona, question_key, answer) VALUES (p_user, p, k, v)
      ON CONFLICT (user_id, persona, question_key) DO UPDATE SET answer = excluded.answer, updated_at = now();
  END LOOP;
END;
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.auth_set_name(p_user uuid, p_name text) RETURNS void
  LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  UPDATE public.users SET display_name = nullif(btrim(p_name), '') WHERE id = p_user
$$;--> statement-breakpoint
-- An invitation by its link, for the person holding it: what it is for, and only that.
CREATE OR REPLACE FUNCTION app.invitation_by_token(p_token_hash text) RETURNS TABLE (
  id uuid, org_id uuid, project_id uuid, email text, persona text, project_role text, character_id uuid,
  inviter text, org_name text, project_title text, expired boolean, accepted boolean)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT i.id, i.org_id, i.project_id, i.email, i.persona, i.project_role, i.character_id,
    coalesce(u.display_name, u.email), o.name, p.title, i.expires_at <= now(), i.accepted_at IS NOT NULL
  FROM public.invitations i JOIN public.users u ON u.id = i.invited_by JOIN public.orgs o ON o.id = i.org_id
  LEFT JOIN public.projects p ON p.id = i.project_id
  WHERE i.token_hash = p_token_hash
$$;--> statement-breakpoint
-- Accept an invitation as the signed-in person whose email it names: a guest membership unless already a member, and the production role.
CREATE OR REPLACE FUNCTION app.invitation_accept(p_token_hash text, p_user uuid) RETURNS TABLE (org_id uuid, project_id uuid)
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE inv public.invitations%ROWTYPE; who text;
BEGIN
  SELECT * INTO inv FROM public.invitations WHERE token_hash = p_token_hash FOR UPDATE;
  IF NOT FOUND OR inv.accepted_at IS NOT NULL OR inv.expires_at <= now() THEN RETURN; END IF;
  SELECT email INTO who FROM public.users WHERE id = p_user;
  IF who IS NULL OR lower(who) <> lower(inv.email) THEN RETURN; END IF;
  INSERT INTO public.memberships (org_id, user_id, role) VALUES (inv.org_id, p_user, 'guest') ON CONFLICT DO NOTHING;
  IF inv.project_id IS NOT NULL THEN
    INSERT INTO public.project_members (org_id, project_id, user_id, role, character_id)
    VALUES (inv.org_id, inv.project_id, p_user, inv.project_role, inv.character_id) ON CONFLICT DO NOTHING;
  END IF;
  UPDATE public.invitations SET accepted_at = now(), accepted_by = p_user WHERE id = inv.id;
  UPDATE public.users SET email_verified_at = coalesce(email_verified_at, now()) WHERE id = p_user;
  org_id := inv.org_id; project_id := inv.project_id; RETURN NEXT;
END;
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.auth_project_roles(p_user uuid, p_org uuid) RETURNS TABLE (project_id uuid, role text, character_id uuid)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT project_id, role, character_id FROM public.project_members WHERE user_id = p_user AND org_id = p_org ORDER BY created_at
$$;--> statement-breakpoint
DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY[
    'app.auth_credential(text)', 'app.auth_user_by_email(text)', 'app.auth_any_credential()',
    'app.auth_signup(text, text, text, text, jsonb)', 'app.auth_create_org(uuid, text)', 'app.auth_home_org(uuid)',
    'app.auth_membership(uuid, uuid)', 'app.auth_session_start(uuid, uuid, text, text)', 'app.auth_session_refresh(uuid, text)',
    'app.auth_session_alive(uuid)', 'app.auth_session_revoke(uuid, uuid)', 'app.auth_sessions_of(uuid)',
    'app.auth_token_create(uuid, text, text)', 'app.auth_token_use(text, text)', 'app.auth_set_password(uuid, text)',
    'app.auth_bootstrap(uuid, text, text)', 'app.auth_me(uuid)', 'app.auth_save_answers(uuid, jsonb)', 'app.auth_set_name(uuid, text)',
    'app.invitation_by_token(text)', 'app.invitation_accept(text, uuid)', 'app.auth_project_roles(uuid, uuid)'
  ] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO costume_app', f);
  END LOOP;
END;
$$;
