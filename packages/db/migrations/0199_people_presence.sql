-- 0199: Busy and Away, from a status a person sets.
--
-- His Designer directory filters people as Active now, Busy and Unavailable, and the app only knew "active
-- in the last 5 minutes" (docs/studio-7dec.md asked whether Busy and Away can come from a status a person
-- sets). Decided yes: a person sets their own status, and nobody else's. NULL is "available": the app then
-- says Active now only when a session was seen in the last five minutes, as before. Nothing sets this at
-- sign-up or org creation, so a fresh account is available until its person says otherwise.

ALTER TABLE "users" ADD COLUMN "presence" text;--> statement-breakpoint
-- NULL first, as its own arm: an available person, not an unknown status let through.
ALTER TABLE "users" ADD CONSTRAINT "users_presence_valid" CHECK ("presence" IS NULL OR "presence" IN ('busy','away'));--> statement-breakpoint

-- A person sets their own status: available (NULL), busy or away.
CREATE OR REPLACE FUNCTION app.set_my_presence(p_presence text) RETURNS text
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_user uuid := app.actor();
BEGIN
  IF v_user IS NULL THEN RAISE EXCEPTION 'Sign in to set your status.' USING ERRCODE = '42501'; END IF;
  IF p_presence IS NULL OR p_presence NOT IN ('available','busy','away') THEN
    RAISE EXCEPTION 'Choose Available, Busy or Away.' USING ERRCODE = '22023';
  END IF;
  UPDATE users SET presence = nullif(p_presence, 'available') WHERE id = v_user;
  RETURN p_presence;
END;
$$;--> statement-breakpoint

-- The status each person of this studio set, for the people who set one.
CREATE OR REPLACE FUNCTION app.people_presence() RETURNS TABLE (user_id uuid, presence text)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT u.id, u.presence FROM public.users u
  WHERE u.presence IS NOT NULL
    AND EXISTS (SELECT 1 FROM public.memberships m WHERE m.user_id = u.id AND m.org_id = app.current_org())
$$;--> statement-breakpoint

REVOKE ALL ON FUNCTION app.set_my_presence(text), app.people_presence() FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.set_my_presence(text), app.people_presence() TO costume_app;
