/**
 * THE TAILOR REQUEST'S CONNECTED RAIL (Appendix H, row six, in its order).
 *
 * `$1` is the request's id. Characters are the ones its items name, each linked
 * to their fit card (Prompt 14f). Costumes are the breakdown's costume changes
 * the request carries (`item_kind = 'costume'`, by change key): they have no
 * record page of their own, so they are listed by the caption the request was
 * sent with, without a link. Scenes are the scene keys its items name, opened
 * in Scene Studio through the newest script. The specification is the one
 * tagged to a character the request names. The budget line is the request's
 * own (`tailor_budget_lines.request_id`), per currency.
 */
import { SCENE_LABEL } from './production.js';
import { listSection, type SectionSpec } from './section.js';

export const TAILOR_REQUEST_SECTIONS: readonly SectionSpec[] = [
  listSection('production', 'production', `
    select p.id::text as id, p.title as label, null::text as parent, null::text as detail, p.id as sort_id
    from projects p where p.id = (select r.project_id from tailor_requests r where r.id = $1)`, 'sort_id'),
  listSection('workshop', 'vendor', `
    select v.id::text as id, v.name as label, null::text as parent, v.city as detail, v.id as sort_id
    from vendors v where v.id = (select r.vendor_id from tailor_requests r where r.id = $1)`, 'sort_id'),
  listSection('characters', 'character', `
    select c.id::text as id, c.canonical_name as label, null::text as parent, 'fit card' as detail, min(i.sort_order) as sort_order, c.id as sort_id
    from tailor_request_items i join characters c on c.id = i.character_id where i.request_id = $1
    group by c.id`, 'sort_order asc, sort_id asc', 'fit-card'),
  {
    key: 'costumes',
    sql: `with matched as (select i.id, coalesce(i.caption, 'A costume change') as label, i.sort_order from tailor_request_items i
        where i.request_id = $1 and i.item_kind = 'costume')
      select (select count(*)::int from matched) as count,
        coalesce((select json_agg(json_build_object('key', x.id::text, 'kind', null, 'id', null, 'label', x.label,
          'parent', null, 'view', null, 'detail', null))
          from (select * from matched order by sort_order asc, id asc limit 6) x), '[]'::json) as items`,
  },
  listSection('scenes', 'scene', `
    select 'p:' || t.fingerprint as id, ${SCENE_LABEL} as label, t.script_id::text as parent, null::text as detail, t.scene_index as sort_index
    from scenes t
    where t.script_id = (select s.id from scripts s where s.project_id = (select r.project_id from tailor_requests r where r.id = $1)
        order by s.created_at desc, s.id desc limit 1)
      and 'p:' || t.fingerprint in (select i.scene_key from tailor_request_items i where i.request_id = $1 and i.scene_key is not null)`,
  'sort_index asc'),
  listSection('specification', 'specification', `
    select t.id::text as id, t.name as label, null::text as parent, t.status as detail, t.updated_at as sort_at, t.id as sort_id
    from measurement_specifications t
    where t.character_id in (select i.character_id from tailor_request_items i where i.request_id = $1 and i.character_id is not null)`,
  'sort_at desc, sort_id desc'),
  {
    key: 'budget-line',
    sql: `with matched as (
        select b.id, b.garments, b.per_garment_minor, b.currency, b.updated_at,
          (select c.canonical_name from characters c where c.id = b.character_id) as who
        from tailor_budget_lines b where b.request_id = $1)
      select (select count(*)::int from matched) as count,
        coalesce((select json_agg(json_build_object('key', x.id::text, 'kind', null, 'id', null,
          'label', coalesce(x.who, 'Budget line') || ' · ' || x.garments::text || case when x.garments = 1 then ' garment' else ' garments' end,
          'parent', null, 'view', null, 'detail', x.currency))
          from (select * from matched order by updated_at desc, id desc limit 6) x), '[]'::json) as items,
        coalesce((select json_agg(json_build_object('currency', g.currency, 'planned', g.minor, 'actual', null) order by g.currency)
          from (select currency, sum(garments * per_garment_minor)::bigint as minor from matched group by currency) g), '[]'::json) as totals`,
  },
  {
    key: 'messages',
    sql: `with matched as (select m.id, left(m.body, 80) as label, m.created_at,
        case when m.author_vendor_id is not null then 'from the workshop' else 'from your team' end as who
        from tailor_request_messages m where m.request_id = $1)
      select (select count(*)::int from matched) as count,
        coalesce((select json_agg(json_build_object('key', x.id::text, 'kind', null, 'id', null, 'label', x.label,
          'parent', null, 'view', null, 'detail', x.who))
          from (select * from matched order by created_at desc, id desc limit 6) x), '[]'::json) as items`,
  },
];
