-- ════════════════════════════════════════════════════════════════════════════
-- 0174 · SIR'S CMS, JOINING THE GROUPS: a CMS picture's permanent address.
--
-- A page's picture is stored in the page as an address. A storage link lasts
-- an hour, so a page that kept one would lose its pictures an hour after it
-- was saved. Instead a page keeps /api/cms-image/<sha256>, and that address
-- asks for a fresh link each time it is shown. Only a picture the CMS recorded
-- (0167's cms_images) has one, and the picture is not secret: the pages that
-- show it are public.
-- ════════════════════════════════════════════════════════════════════════════
CREATE OR REPLACE FUNCTION app.site_image(p_sha text) RETURNS text
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT content_type FROM public.cms_images WHERE sha256 = p_sha
$$;--> statement-breakpoint
REVOKE ALL ON FUNCTION app.site_image(text) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.site_image(text) TO costume_app;
