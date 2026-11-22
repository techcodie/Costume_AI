/**
 * THE SPECIFICATION'S CONNECTED RAIL (Appendix H, row eight, in its order).
 *
 * `$1` is the specification's id. "Costumes that use its garments" are the
 * costumes of the character the specification is tagged to — a costume row
 * names no specification garment, so the character is the identity the two
 * share. Scenes are the specification's own scene key. "Workshops it was sent
 * to" are those whose requests carry a fit card (a measurement snapshot,
 * Prompt 14f) of this specification's character. Its print sheet is one link.
 */
import { SCENE_LABEL } from './production.js';
import { listSection, type SectionSpec } from './section.js';

const SPEC = 'select m.* from measurement_specifications m where m.id = $1';

export const SPECIFICATION_SECTIONS: readonly SectionSpec[] = [
  listSection('character', 'character', `
    select c.id::text as id, c.canonical_name as label, null::text as parent, null::text as detail, c.id as sort_id
    from characters c where c.id = (select m.character_id from measurement_specifications m where m.id = $1)`, 'sort_id'),
  listSection('production', 'production', `
    select p.id::text as id, p.title as label, null::text as parent, null::text as detail, p.id as sort_id
    from projects p where p.id = (select m.project_id from measurement_specifications m where m.id = $1)`, 'sort_id'),
  listSection('costumes', 'costume', `
    select co.id::text as id, co.name || coalesce(' · ' || co.variation_label, '') as label, co.character_id::text as parent,
      null::text as detail, co.updated_at as sort_at, co.id as sort_id
    from costumes co where co.character_id = (select m.character_id from measurement_specifications m where m.id = $1)`,
  'sort_at desc, sort_id desc'),
  listSection('scenes', 'scene', `
    select 'p:' || t.fingerprint as id, ${SCENE_LABEL} as label, t.script_id::text as parent, null::text as detail, t.scene_index as sort_index
    from scenes t join (${SPEC}) m on 'p:' || t.fingerprint = m.scene_key
    where t.script_id = (select s.id from scripts s where s.project_id = m.project_id order by s.created_at desc, s.id desc limit 1)`,
  'sort_index asc'),
  listSection('workshops', 'vendor', `
    select v.id::text as id, v.name as label, null::text as parent,
      'fit card sent ' || to_char(max(s.captured_at), 'DD Mon YYYY') as detail, max(s.captured_at) as sort_at, v.id as sort_id
    from tailor_request_measurements s
    join tailor_requests r on r.id = s.request_id
    join vendors v on v.id = r.vendor_id
    where s.character_id = (select m.character_id from measurement_specifications m where m.id = $1)
    group by v.id`, 'sort_at desc, sort_id desc'),
  listSection('print', 'specification', `
    select m.id::text as id, 'Production sheet' as label, null::text as parent, 'print' as detail, m.id as sort_id
    from measurement_specifications m where m.id = $1`, 'sort_id', 'print'),
];
