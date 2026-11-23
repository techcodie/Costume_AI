/**
 * THE ACTOR'S CONNECTED RAIL (Appendix H, row three; the actor page is new).
 *
 * `$1` is the performer's id. Characters played span every production of the
 * organisation — that is the point of an actor's own page. "Body" is their
 * saved sizes (`performer_measurements`, one row or none); the Body view itself
 * is drawn on the page.
 *
 * Gallery: a performer row has no account of its own. An actor "has an
 * account" when a member of one of their productions plays one of their
 * characters (`project_members.character_id`, Prompt 6's invitation); their
 * gallery is that person's `cast_gallery_items`. With no such member the
 * section counts zero, and the page says why.
 *
 * Contact is shown only inside the organisation, which every read here is.
 */
import { listSection, type SectionSpec } from './section.js';

export const PERFORMER_SECTIONS: readonly SectionSpec[] = [
  listSection('characters', 'character', `
    select c.id::text as id, c.canonical_name as label, null::text as parent, p.title as detail, cp.linked_at as sort_at, c.id as sort_id
    from character_performers cp join characters c on c.id = cp.character_id join projects p on p.id = c.project_id
    where cp.performer_id = $1 and p.archived_at is null`, 'sort_at desc, sort_id desc'),
  {
    key: 'body',
    sql: `with matched as (select m.performer_id, m.updated_at, m.measured_on from performer_measurements m where m.performer_id = $1)
      select (select count(*)::int from matched) as count,
        coalesce((select json_agg(json_build_object('key', x.performer_id::text, 'kind', 'performer', 'id', x.performer_id::text,
          'label', 'Saved sizes', 'parent', null, 'view', null,
          'detail', case when x.measured_on is null then null else 'measured ' || to_char(x.measured_on, 'DD Mon YYYY') end))
          from matched x), '[]'::json) as items`,
  },
  listSection('families', 'family', `
    select g.id::text as id, g.name as label, null::text as parent, null::text as detail, m.added_at as sort_at, g.id as sort_id
    from performer_group_members m join performer_groups g on g.id = m.group_id where m.performer_id = $1`, 'sort_at desc, sort_id desc'),
  {
    key: 'gallery',
    sql: `with players as (
        select distinct pm.user_id from character_performers cp
        join project_members pm on pm.character_id = cp.character_id where cp.performer_id = $1),
      matched as (select g.id, g.kind, g.role, g.created_at from cast_gallery_items g join players p on p.user_id = g.user_id)
      select (select count(*)::int from matched) as count,
        coalesce((select json_agg(json_build_object('key', x.id::text, 'kind', null, 'id', null,
          'label', coalesce(x.role, x.kind), 'parent', null, 'view', null, 'detail', x.kind))
          from (select * from matched order by created_at desc, id desc limit 6) x), '[]'::json) as items`,
  },
  {
    key: 'contact',
    sql: `with p as (select name, phone, email, agent from performers where id = $1),
      lines as (
        select 1 as n, 'Phone' as k, phone as v from p where phone is not null
        union all select 2, 'Email', email from p where email is not null
        union all select 3, 'Agent', agent from p where agent is not null)
      select (select count(*)::int from lines) as count,
        coalesce((select json_agg(json_build_object('key', l.k, 'kind', null, 'id', null, 'label', l.v,
          'parent', null, 'view', null, 'detail', l.k) order by l.n) from lines l), '[]'::json) as items`,
  },
];
