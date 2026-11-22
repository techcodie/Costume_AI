/**
 * THE CHARACTER'S CONNECTED RAIL (Appendix H, row two, in its order).
 *
 * `$1` is the character's id. Scenes and co-stars are read from the newest
 * script of the character's production — the one Scene Studio opens — so a
 * second draft does not count every shared scene twice.
 *
 * The ledger is the money invoiced against this character's costume changes:
 * `wardrobe_spend.change_key` is `c:<CUE>:<scene key>` (apps/api/src/budget/
 * costumes.ts `changeKey`), so a row is this character's when its key opens
 * with the character's own normalised cue. Compared as an exact prefix, never
 * with LIKE, so a cue containing `_` or `%` cannot widen the match.
 *
 * MERCHANDISE IS NOT A SECTION HERE, and that is deliberate: no table links
 * merchandise to a character by identity — `merch_plan_items.for_whom` is free
 * text — and matching by a name would put one VESNA's merchandise on another's
 * rail. Recorded in Prompt 15's build log.
 */
import { REVIEW_STATE, SCENE_LABEL } from './production.js';
import { listSection, type SectionSpec } from './section.js';

const NEWEST_SCRIPT = `select s.id from scripts s where s.project_id = (select c.project_id from characters c where c.id = $1)
  order by s.created_at desc, s.id desc limit 1`;
const CUE_PREFIX = `(select 'c:' || c.normalized || ':' from characters c where c.id = $1)`;

export const CHARACTER_SECTIONS: readonly SectionSpec[] = [
  listSection('production', 'production', `
    select p.id::text as id, p.title as label, null::text as parent, null::text as detail, p.id as sort_id
    from projects p join characters c on c.project_id = p.id where c.id = $1`, 'sort_id'),
  listSection('scenes', 'scene', `
    select 'p:' || t.fingerprint as id, ${SCENE_LABEL} as label, t.script_id::text as parent,
      case when sc.speaking then null else 'not speaking' end as detail, t.scene_index as sort_index
    from scene_characters sc join scenes t on t.id = sc.scene_id
    where sc.character_id = $1 and t.script_id = (${NEWEST_SCRIPT})`, 'sort_index asc'),
  listSection('actor', 'performer', `
    select p.id::text as id, p.name as label, null::text as parent, p.agent as detail, cp.linked_at as sort_at, p.id as sort_id
    from character_performers cp join performers p on p.id = cp.performer_id where cp.character_id = $1`, 'sort_at desc, sort_id desc'),
  listSection('costumes', 'costume', `
    select t.id::text as id, t.name || coalesce(' · ' || t.variation_label, '') as label, t.character_id::text as parent,
      ${REVIEW_STATE} as detail, t.updated_at as sort_at, t.id as sort_id
    from costumes t
    left join lateral (select l.id from look_reviews l where l.costume_id = t.id order by l.created_at desc, l.id desc limit 1) lr on true
    where t.character_id = $1`, 'sort_at desc, sort_id desc'),
  listSection('specifications', 'specification', `
    select t.id::text as id, t.name as label, null::text as parent, t.status as detail, t.updated_at as sort_at, t.id as sort_id
    from measurement_specifications t where t.character_id = $1`, 'sort_at desc, sort_id desc'),
  listSection('moodboard', 'moodboard', `
    select t.id::text as id, t.name as label, null::text as parent, null::text as detail, t.updated_at as sort_at, t.id as sort_id
    from moodboards t where t.character_id = $1`, 'sort_at desc, sort_id desc'),
  {
    key: 'palettes',
    sql: `with matched as (select t.id, t.name, t.kind, t.updated_at from character_palettes t where t.character_id = $1)
      select (select count(*)::int from matched) as count,
        coalesce((select json_agg(json_build_object('key', x.id::text, 'kind', 'character', 'id', $1::text, 'label', x.name,
          'parent', null, 'view', 'palettes', 'detail', x.kind))
          from (select * from matched order by updated_at desc, id desc limit 6) x), '[]'::json) as items`,
  },
  {
    key: 'hair-makeup',
    sql: `with matched as (select t.id, t.title, t.hm_section, t.updated_at from library_items t
        where t.library = 'hair_makeup' and t.character_id = $1)
      select (select count(*)::int from matched) as count,
        coalesce((select json_agg(json_build_object('key', x.id::text, 'kind', 'character', 'id', $1::text, 'label', x.title,
          'parent', null, 'view', 'hair-makeup', 'detail', x.hm_section))
          from (select * from matched order by updated_at desc, id desc limit 6) x), '[]'::json) as items`,
  },
  listSection('tailor-requests', 'tailor-request', `
    select t.id::text as id, t.subject as label, null::text as parent, replace(t.status, '_', ' ') as detail,
      (t.status = 'done') as closed, t.updated_at as sort_at, t.id as sort_id
    from tailor_requests t
    where exists (select 1 from tailor_request_items i where i.request_id = t.id and i.character_id = $1)`,
  'closed asc, sort_at desc, sort_id desc'),
  {
    key: 'ledger',
    sql: `with matched as (
        select w.id, w.script_id, coalesce(w.reference, w.payee, 'Invoice') as label, w.amount_minor, w.currency, w.created_at
        from wardrobe_spend w join scripts s on s.id = w.script_id
        where s.project_id = (select c.project_id from characters c where c.id = $1)
          and w.superseded_by is null and w.voided_reason is null
          and left(w.change_key, length(${CUE_PREFIX})) = ${CUE_PREFIX})
      select (select count(*)::int from matched) as count,
        coalesce((select json_agg(json_build_object('key', x.id::text, 'kind', 'voucher', 'id', x.id::text, 'label', x.label,
          'parent', x.script_id::text, 'view', null, 'detail', x.currency))
          from (select * from matched order by created_at desc, id desc limit 6) x), '[]'::json) as items,
        coalesce((select json_agg(json_build_object('currency', g.currency, 'planned', null, 'actual', g.minor) order by g.currency)
          from (select currency, sum(amount_minor)::bigint as minor from matched group by currency) g), '[]'::json) as totals`,
  },
  listSection('look-reviews', 'costume', `
    select co.id::text as id, co.name || coalesce(' · ' || co.variation_label, '') as label, co.character_id::text as parent,
      ${REVIEW_STATE} as detail, lr.updated_at as sort_at, lr.id as sort_id
    from look_reviews lr join costumes co on co.id = lr.costume_id where co.character_id = $1`, 'sort_at desc, sort_id desc'),
  listSection('brand-deals', 'brand-deal', `
    select t.id::text as id, t.brand as label, t.project_id::text as parent, t.status as detail, t.updated_at as sort_at, t.id as sort_id
    from brand_deals t where t.character_id = $1`, 'sort_at desc, sort_id desc'),
  listSection('co-stars', 'character', `
    select c2.id::text as id, c2.canonical_name as label, null::text as parent,
      count(distinct t.id)::text || case when count(distinct t.id) = 1 then ' scene together' else ' scenes together' end as detail,
      count(distinct t.id) as shared, c2.id as sort_id
    from scene_characters a
    join scenes t on t.id = a.scene_id and t.script_id = (${NEWEST_SCRIPT})
    join scene_characters b on b.scene_id = a.scene_id and b.character_id <> a.character_id
    join characters c2 on c2.id = b.character_id
    where a.character_id = $1
    group by c2.id`, 'shared desc, sort_id asc'),
];
