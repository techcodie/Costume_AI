/**
 * THE COSTUME'S CONNECTED RAIL — its sheet (Appendix H, row four, in order).
 *
 * `$1` is the costume's id (`costumes`, a look a designer builds for a
 * character). A costume is anchored to the breakdown by its character and, when
 * it has one, its scene key: the breakdown's costume change that begins at that
 * scene is `c:<CUE>:<scene key>` (apps/api/src/budget/costumes.ts
 * `changeKey`). Tailor requests and the ledger are matched on exactly that key.
 * A costume with no scene key has no change key, so nothing is matched to it —
 * which is true, not empty by failure.
 *
 * Garments are the costume's own component slots (its `config`), facts on the
 * sheet rather than records, so they are listed without links. The moodboard
 * pins and the palette are the character's: `moodboards.costume_key` names a
 * breakdown span, not a `costumes` row, so there is no identity between a
 * board and this look to read.
 */
import { REVIEW_STATE, SCENE_LABEL } from './production.js';
import { listSection, type SectionSpec } from './section.js';

const COSTUME = 'select co.* from costumes co where co.id = $1';
const CHANGE_KEY = `(select 'c:' || ch.normalized || ':' || co.scene_key from costumes co join characters ch on ch.id = co.character_id
  where co.id = $1 and co.scene_key is not null)`;

export const COSTUME_SECTIONS: readonly SectionSpec[] = [
  listSection('character', 'character', `
    select ch.id::text as id, ch.canonical_name as label, null::text as parent, null::text as detail, ch.id as sort_id
    from characters ch where ch.id = (select co.character_id from costumes co where co.id = $1)`, 'sort_id'),
  listSection('production', 'production', `
    select p.id::text as id, p.title as label, null::text as parent, null::text as detail, p.id as sort_id
    from projects p where p.id = (select co.project_id from costumes co where co.id = $1)`, 'sort_id'),
  listSection('scenes', 'scene', `
    select 'p:' || t.fingerprint as id, ${SCENE_LABEL} as label, t.script_id::text as parent, null::text as detail, t.scene_index as sort_index
    from scenes t join (${COSTUME}) co on 'p:' || t.fingerprint = co.scene_key
    where t.script_id = (select s.id from scripts s where s.project_id = co.project_id order by s.created_at desc, s.id desc limit 1)`,
  'sort_index asc'),
  {
    key: 'garments',
    sql: `with slots as (
        select s.k, s.v from costumes co, jsonb_each(coalesce(co.config->'components', '{}'::jsonb)) as s(k, v)
        where co.id = $1 and s.v is not null and s.v <> 'null'::jsonb)
      select (select count(*)::int from slots) as count,
        coalesce((select json_agg(json_build_object('key', x.k, 'kind', null, 'id', null,
          'label', coalesce(x.v->>'name', x.v->>'label', x.v #>> '{}', x.k), 'parent', null, 'view', null, 'detail', x.k) order by x.k)
          from slots x), '[]'::json) as items`,
  },
  listSection('specifications', 'specification', `
    select t.id::text as id, t.name as label, null::text as parent, t.status as detail, t.updated_at as sort_at, t.id as sort_id
    from measurement_specifications t where t.character_id = (select co.character_id from costumes co where co.id = $1)`,
  'sort_at desc, sort_id desc'),
  listSection('tailor-requests', 'tailor-request', `
    select t.id::text as id, t.subject as label, null::text as parent, replace(t.status, '_', ' ') as detail,
      (t.status = 'done') as closed, t.updated_at as sort_at, t.id as sort_id
    from tailor_requests t
    where exists (select 1 from tailor_request_items i where i.request_id = t.id and i.item_kind = 'costume' and i.change_key = ${CHANGE_KEY})`,
  'closed asc, sort_at desc, sort_id desc'),
  listSection('look-review', 'costume', `
    select co.id::text as id, 'Look review' as label, co.character_id::text as parent, ${REVIEW_STATE} as detail,
      lr.updated_at as sort_at, lr.id as sort_id
    from look_reviews lr join costumes co on co.id = lr.costume_id where lr.costume_id = $1`, 'sort_at desc, sort_id desc'),
  {
    key: 'ledger',
    sql: `with matched as (
        select w.id, w.script_id, coalesce(w.reference, w.payee, 'Invoice') as label, w.amount_minor, w.currency, w.created_at
        from wardrobe_spend w where w.change_key = ${CHANGE_KEY} and w.superseded_by is null and w.voided_reason is null)
      select (select count(*)::int from matched) as count,
        coalesce((select json_agg(json_build_object('key', x.id::text, 'kind', 'voucher', 'id', x.id::text, 'label', x.label,
          'parent', x.script_id::text, 'view', null, 'detail', x.currency))
          from (select * from matched order by created_at desc, id desc limit 6) x), '[]'::json) as items,
        coalesce((select json_agg(json_build_object('currency', g.currency, 'planned', null, 'actual', g.minor) order by g.currency)
          from (select currency, sum(amount_minor)::bigint as minor from matched group by currency) g), '[]'::json) as totals`,
  },
  listSection('moodboard-pins', 'moodboard', `
    select t.id::text as id, t.name as label, null::text as parent,
      (select count(*)::text from moodboard_images i where i.moodboard_id = t.id) || ' pins' as detail, t.updated_at as sort_at, t.id as sort_id
    from moodboards t where t.character_id = (select co.character_id from costumes co where co.id = $1)`, 'sort_at desc, sort_id desc'),
  {
    key: 'palette',
    sql: `with matched as (select t.id, t.name, t.kind, t.updated_at, t.character_id from character_palettes t
        where t.character_id = (select co.character_id from costumes co where co.id = $1))
      select (select count(*)::int from matched) as count,
        coalesce((select json_agg(json_build_object('key', x.id::text, 'kind', 'character', 'id', x.character_id::text, 'label', x.name,
          'parent', null, 'view', 'palettes', 'detail', x.kind))
          from (select * from matched order by updated_at desc, id desc limit 6) x), '[]'::json) as items`,
  },
];
