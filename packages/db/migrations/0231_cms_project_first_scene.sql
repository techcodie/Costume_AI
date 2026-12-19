-- ════════════════════════════════════════════════════════════════════════════
-- 0231 · SIR'S PROJECTS AND CHARACTERS: A PRODUCTION'S DETAIL OPENS AGAIN.
--
-- 0172 gave app.cms_project each character's first scene by reading
-- characters.first_scene_id, a column 0033 had already dropped. A plpgsql body
-- is not checked against the tables until it runs, so the migration went in and
-- every call failed: "column c.first_scene_id does not exist". In /admin,
-- Projects and characters listed the productions and none of them opened.
--
-- A character's first scene is derived, as 0033 says it must be: the earliest
-- scene of the production's current script that the character is in
-- (scene_characters), by the parser's scene order. The current script is the
-- one 'locations' already counts, the newest. A character in no scene of it
-- has no first scene, and the page shows '-'.
-- ════════════════════════════════════════════════════════════════════════════

CREATE OR REPLACE FUNCTION app.cms_project(p_project uuid) RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_script uuid := (SELECT s.id FROM scripts s WHERE s.project_id = p_project ORDER BY s.created_at DESC LIMIT 1);
BEGIN
  PERFORM app.require_cms('Users');
  RETURN jsonb_build_object(
    'locations', (SELECT count(DISTINCT sc.location) FROM scenes sc WHERE sc.project_id = p_project AND sc.script_id = v_script),
    'shootStart', (SELECT shoot_start FROM project_details WHERE project_id = p_project),
    'shootEnd', (SELECT shoot_end FROM project_details WHERE project_id = p_project),
    'characters', coalesce((SELECT jsonb_agg(jsonb_build_object('id', c.id, 'n', c.canonical_name, 'scenes', c.scene_count,
        'first', f.display_number,
        'firstIndex', f.scene_index,
        'looks', (SELECT count(*) FROM costume_looks cl JOIN scripts s ON s.id = cl.script_id WHERE s.project_id = p_project AND cl.is_current AND cl.character = c.canonical_name))
        ORDER BY c.scene_count DESC, c.canonical_name)
      FROM characters c
      LEFT JOIN LATERAL (
        SELECT sc.display_number, sc.scene_index FROM scene_characters x JOIN scenes sc ON sc.id = x.scene_id
        WHERE x.character_id = c.id AND sc.script_id = v_script
        ORDER BY sc.scene_index LIMIT 1
      ) f ON true
      WHERE c.project_id = p_project), '[]'::jsonb));
END;
$$;
