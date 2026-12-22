-- ════════════════════════════════════════════════════════════════════════════
-- 0237 · A REFERENCE-ONLY PICTURE IS NEVER SERVED AT ITS PERMANENT ADDRESS.
--
-- 0227 keeps the register of pictures that may never be published (mood board
-- pictures and the pictures the studio's AI made from them), and its trigger
-- refuses one on cms_images INSERT and UPDATE OF sha256. That covers a picture
-- the register knew BEFORE it reached the CMS. It does not cover the other
-- order: a picture uploaded to the CMS first and registered later (the same
-- bytes put on a mood board afterwards). Its cms_images row was let in when
-- the register did not know it, and 0174's app.site_image read cms_images
-- alone, so /api/cms-image/<sha> went on serving it to anyone.
--
-- From here the address reads the register too. A registered picture answers
-- exactly as a picture the CMS never recorded (NULL, which the API turns into
-- 404): the public address neither serves it nor says why. The cms_images row
-- is left in place; the admin's own screens say why it is not shown.
--
-- Signature, STABLE SECURITY DEFINER, search_path and grants exactly as 0174.
-- ════════════════════════════════════════════════════════════════════════════
CREATE OR REPLACE FUNCTION app.site_image(p_sha text) RETURNS text
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT i.content_type FROM public.cms_images i
  WHERE i.sha256 = p_sha
    AND NOT EXISTS (SELECT 1 FROM public.reference_only_pictures r WHERE r.sha256 = p_sha)
$$;--> statement-breakpoint
REVOKE ALL ON FUNCTION app.site_image(text) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.site_image(text) TO costume_app;
