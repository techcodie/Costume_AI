-- 0204: a page's Content set from Settings no longer leaves stale formatting behind.
--
-- A page section's long text may carry its formatting beside it (`bodyRich` beside `body`,
-- apps/api/src/cms/rich.ts), and the site draws the formatting when it is there. His page form's
-- Content (Menus and pages → Settings, New page) sets the first Text section's `body` directly, as
-- plain words. Left as it was, that would change `body` and keep the old `bodyRich`: the form would
-- say "Saved" and the site would go on showing the old words.
--
-- So: when the Content is the words already there (Settings sends back what it read), the section is
-- untouched and keeps its formatting. When the words change, the formatting no longer describes them
-- and goes with the old words; the new words are plain.
CREATE OR REPLACE FUNCTION app.cms_blocks_content(p_blocks jsonb, p_content text) RETURNS jsonb
  LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE v_at integer;
BEGIN
  IF p_content IS NULL THEN RETURN p_blocks; END IF;
  SELECT e.n - 1 INTO v_at FROM jsonb_array_elements(p_blocks) WITH ORDINALITY e(b, n) WHERE e.b ->> 't' = 'text' ORDER BY e.n LIMIT 1;
  IF v_at IS NULL THEN
    IF btrim(p_content) = '' THEN RETURN p_blocks; END IF;
    RETURN p_blocks || jsonb_build_array(jsonb_build_object('t', 'text', 'h', '', 'body', p_content));
  END IF;
  IF (p_blocks -> v_at ->> 'body') IS NOT DISTINCT FROM p_content THEN RETURN p_blocks; END IF;
  RETURN jsonb_set(p_blocks, ARRAY[v_at::text], ((p_blocks -> v_at) - 'bodyRich') || jsonb_build_object('body', p_content));
END;
$$;
