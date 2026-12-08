-- 0181 · Settings, sir's 7 December page.
--
-- His General › Profile asks "What should we call you?" beside the full name:
-- a person's own short name, used where the studio greets them (the side
-- menu's "<name>'s workspace" and the home page's "Good morning, <name>").
-- NULL is "not set", and the full name is used instead; a blank one is never
-- stored, because it would greet nobody.
--
-- His Account › Password row says when the password was last changed. That is
-- user_credentials.updated_at (0123 sets it on every change), which only the
-- person themselves reads, through app.me_profile().

ALTER TABLE "users" ADD COLUMN "call_name" text;--> statement-breakpoint
-- NULL decided first: IS NULL is total, so an unset name is admitted on purpose and a blank or long one is refused.
ALTER TABLE "users" ADD CONSTRAINT "users_call_name_usable" CHECK ("call_name" IS NULL OR (btrim("call_name") <> '' AND length("call_name") <= 60));--> statement-breakpoint

-- 0165's function with two fields added: the short name, and when the password was last set (NULL: no password, as a demo account).
CREATE OR REPLACE FUNCTION app.me_profile() RETURNS jsonb
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT jsonb_build_object('phone', u.phone, 'country', u.country, 'state', u.state, 'city', u.city, 'callName', u.call_name,
    'passwordSetAt', (SELECT c.updated_at FROM public.user_credentials c WHERE c.user_id = u.id))
  FROM public.users u WHERE u.id = app.actor()
$$;--> statement-breakpoint

-- The signed-in person's own short name; blank clears it.
CREATE OR REPLACE FUNCTION app.me_set_call_name(p_name text) RETURNS void
  LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  UPDATE public.users SET call_name = nullif(btrim(coalesce(p_name, '')), '') WHERE id = app.actor()
$$;--> statement-breakpoint
REVOKE ALL ON FUNCTION app.me_set_call_name(text) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.me_set_call_name(text) TO costume_app;
