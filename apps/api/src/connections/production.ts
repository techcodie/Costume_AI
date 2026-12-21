/**
 * THE PRODUCTION'S CONNECTED RAIL (Appendix H, row one, in its order).
 *
 * `$1` is the production's id. Scenes are the newest script's — the one Scene
 * Studio opens by default (`order by created_at desc, id desc`, the order of
 * `GET /v1/projects/:id/scripts`) — linked by scene KEY, never a row id.
 *
 * Budget is per currency and never summed across currencies (A.7): planned is
 * the sum of the plan's lines (quantity × rate, before the plan's wastage,
 * contingency and tax), actual is what was invoiced and not voided or
 * superseded. Look reviews "waiting" are reviews with a picture whose latest
 * round is not an approval — the rule `statusOf` in routes/portals.ts applies.
 */
import { recordedSql } from '../body/measurement-columns.js';
import { listSection, type SectionSpec } from './section.js';
import { LEFT_BEHIND_SQL } from '../cast/in-script.js';

const NEWEST_SCRIPT = 'select s.id from scripts s where s.project_id = $1 order by s.created_at desc, s.id desc limit 1';

/** A look review's state, read from its latest round (routes/portals.ts `statusOf`). */
export const REVIEW_STATE = `case when lr.id is null then 'No look review'
  else coalesce((select case r.kind when 'approved' then 'Approved' else 'Notes to answer' end
    from look_review_rounds r where r.review_id = lr.id order by r.created_at desc, r.id desc limit 1), 'Waiting for review') end`;

/** A scene's label: the number the script prints, or `#N` — our count, marked (lib/entities.ts `sceneLabel`). */
export const SCENE_LABEL = "coalesce(t.display_number, '#' || (t.scene_index + 1)::text) || ' · ' || t.slug";

export const PRODUCTION_SECTIONS: readonly SectionSpec[] = [
  listSection('scripts', 'script', `
    select t.id::text as id, coalesce(t.filename, 'Untitled script') as label, null::text as parent,
      t.status as detail, t.updated_at as sort_at, t.id as sort_id
    from scripts t where t.project_id = $1`, 'sort_at desc, sort_id desc'),
  listSection('scenes', 'scene', `
    select 'p:' || t.fingerprint as id, ${SCENE_LABEL} as label, t.script_id::text as parent, null::text as detail,
      t.scene_index as sort_index
    from scenes t where t.script_id = (${NEWEST_SCRIPT})`, 'sort_index asc'),
  // The production's people: a name only an earlier reading printed is not one, and its scene count is that
  // reading's (cast/in-script.ts) — so it is neither counted nor listed here, as Sizes & Measurements counts.
  listSection('characters', 'character', `
    select c.id::text as id, c.canonical_name as label, null::text as parent,
      c.scene_count::text || case when c.scene_count = 1 then ' scene' else ' scenes' end as detail,
      c.created_at as sort_at, c.id as sort_id
    from characters c where c.project_id = $1 and not ${LEFT_BEHIND_SQL}`, 'sort_at desc, sort_id desc'),
  listSection('actors', 'performer', `
    select p.id::text as id, p.name as label, null::text as parent,
      'as ' || string_agg(c.canonical_name, ', ' order by c.canonical_name) as detail,
      p.updated_at as sort_at, p.id as sort_id
    from performers p
    join character_performers cp on cp.performer_id = p.id
    join characters c on c.id = cp.character_id
    where c.project_id = $1
    group by p.id`, 'sort_at desc, sort_id desc'),
  listSection('costumes', 'costume', `
    select t.id::text as id, t.name || coalesce(' · ' || t.variation_label, '') as label, t.character_id::text as parent,
      ${REVIEW_STATE} as detail, t.updated_at as sort_at, t.id as sort_id
    from costumes t
    left join lateral (select l.id from look_reviews l where l.costume_id = t.id order by l.created_at desc, l.id desc limit 1) lr on true
    where t.project_id = $1`, 'sort_at desc, sort_id desc'),
  {
    key: 'measured',
    // The production's people, as Sizes & Measurements counts them: not a name only an earlier reading printed.
    sql: `with measured as (
        select c.id, c.canonical_name, m.updated_at from characters c
        join character_measurements m on m.character_id = c.id where c.project_id = $1 and ${recordedSql('m')} and not ${LEFT_BEHIND_SQL})
      select (select count(*)::int from measured) as count,
        (select count(*)::int from characters c where c.project_id = $1 and not ${LEFT_BEHIND_SQL}) as of,
        coalesce((select json_agg(json_build_object('key', x.id::text, 'kind', 'character', 'id', x.id::text, 'label', x.canonical_name,
          'parent', null, 'view', 'measurements', 'detail', null))
          from (select * from measured order by updated_at desc, id desc limit 6) x), '[]'::json) as items`,
  },
  listSection('specifications', 'specification', `
    select t.id::text as id, t.name as label, null::text as parent, t.status as detail, t.updated_at as sort_at, t.id as sort_id
    from measurement_specifications t where t.project_id = $1`, 'sort_at desc, sort_id desc'),
  listSection('moodboards', 'moodboard', `
    select t.id::text as id, t.name as label, null::text as parent, null::text as detail, t.updated_at as sort_at, t.id as sort_id
    from moodboards t where t.project_id = $1`, 'sort_at desc, sort_id desc'),
  listSection('tailor-requests', 'tailor-request', `
    select t.id::text as id, t.subject as label, null::text as parent, replace(t.status, '_', ' ') as detail,
      (t.status = 'done') as closed, t.updated_at as sort_at, t.id as sort_id
    from tailor_requests t where t.project_id = $1`, 'closed asc, sort_at desc, sort_id desc'),
  {
    key: 'budget',
    sql: `with planned as (
        select l.currency, round(sum(l.quantity * l.unit_rate_minor))::bigint as minor, count(*)::int as n
        from budget_lines l join scripts s on s.id = l.script_id where s.project_id = $1 group by l.currency),
      actual as (
        select w.currency, sum(w.amount_minor)::bigint as minor, count(*)::int as n
        from wardrobe_spend w join scripts s on s.id = w.script_id
        where s.project_id = $1 and w.superseded_by is null and w.voided_reason is null group by w.currency),
      currencies as (select currency from planned union select currency from actual)
      select coalesce((select sum(n)::int from planned), 0) + coalesce((select sum(n)::int from actual), 0) as count,
        '[]'::json as items,
        coalesce((select json_agg(json_build_object('currency', c.currency, 'planned', p.minor, 'actual', a.minor) order by c.currency)
          from currencies c left join planned p on p.currency = c.currency left join actual a on a.currency = c.currency), '[]'::json) as totals`,
  },
  listSection('team', 'team-member', `
    select t.id::text as id, t.name as label, t.project_id::text as parent, t.role as detail, t.updated_at as sort_at, t.id as sort_id
    from project_team_members t where t.project_id = $1`, 'sort_at desc, sort_id desc'),
  listSection('locations', 'location', `
    select t.id::text as id, t.name as label, t.project_id::text as parent, t.int_ext as detail, t.updated_at as sort_at, t.id as sort_id
    from project_locations t where t.project_id = $1`, 'sort_at desc, sort_id desc'),
  listSection('songs', 'song', `
    select t.id::text as id, t.title as label, t.project_id::text as parent, t.singer as detail, t.updated_at as sort_at, t.id as sort_id
    from project_songs t where t.project_id = $1`, 'sort_at desc, sort_id desc'),
  listSection('merchandise', 'merch-collection', `
    select t.id::text as id, t.name as label, null::text as parent, null::text as detail, t.updated_at as sort_at, t.id as sort_id
    from merchandise_collections t where t.project_id = $1`, 'sort_at desc, sort_id desc'),
  listSection('brand-deals', 'brand-deal', `
    select t.id::text as id, t.brand as label, t.project_id::text as parent, t.status as detail, t.updated_at as sort_at, t.id as sort_id
    from brand_deals t where t.project_id = $1`, 'sort_at desc, sort_id desc'),
  listSection('proposal', 'production', `
    select t.project_id::text as id, 'Proposal' as label, null::text as parent, t.status as detail, t.updated_at as sort_at, t.id as sort_id
    from proposals t where t.project_id = $1`, 'sort_at desc, sort_id desc', 'proposal'),
  listSection('look-reviews', 'costume', `
    select co.id::text as id, co.name || coalesce(' · ' || co.variation_label, '') as label, co.character_id::text as parent,
      ${REVIEW_STATE} as detail, lr.updated_at as sort_at, lr.id as sort_id
    from look_reviews lr join costumes co on co.id = lr.costume_id
    where co.project_id = $1 and lr.picture_file_id is not null
      and coalesce((select r.kind from look_review_rounds r where r.review_id = lr.id order by r.created_at desc, r.id desc limit 1), 'waiting') <> 'approved'`,
  'sort_at desc, sort_id desc'),
  listSection('discussion', 'discussion-group', `
    select t.id::text as id, t.name as label, null::text as parent, t.kind as detail, t.updated_at as sort_at, t.id as sort_id
    from discussion_groups t where t.project_id = $1`, 'sort_at desc, sort_id desc'),
  listSection('research', 'kb-article', `
    select a.id::text as id, a.title as label, null::text as parent, null::text as detail, a.updated_at as sort_at, a.id as sort_id
    from research_tags rt join kb_articles a on a.id = rt.article_id
    where rt.tag_kind = 'project' and rt.project_id = $1`, 'sort_at desc, sort_id desc'),
];
