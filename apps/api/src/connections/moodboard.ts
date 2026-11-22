/**
 * THE MOODBOARD'S CONNECTED RAIL — the open board on /moodboards (Appendix H,
 * row seven, in its order).
 *
 * `$1` is the board's id. Characters are the board's own subject. "Looks that
 * use its pins" are the design requests built on one of its images
 * (`design_requests.moodboard_image_id`). "Workshops it was sent to" are the
 * workshops of tailor requests carrying one of its images
 * (`tailor_request_items`, kind `moodboard_image`, by image id).
 */
import { listSection, type SectionSpec } from './section.js';

export const MOODBOARD_SECTIONS: readonly SectionSpec[] = [
  listSection('production', 'production', `
    select p.id::text as id, p.title as label, null::text as parent, null::text as detail, p.id as sort_id
    from projects p where p.id = (select b.project_id from moodboards b where b.id = $1)`, 'sort_id'),
  listSection('characters', 'character', `
    select c.id::text as id, c.canonical_name as label, null::text as parent, 'the board is for them' as detail, c.id as sort_id
    from characters c where c.id = (select b.character_id from moodboards b where b.id = $1)`, 'sort_id'),
  listSection('looks', 'design-request', `
    select d.id::text as id, 'Design request · ' || left(d.requested_changes, 60) as label, null::text as parent,
      d.target_kind as detail, d.updated_at as sort_at, d.id as sort_id
    from design_requests d join moodboard_images i on i.id = d.moodboard_image_id where i.moodboard_id = $1`, 'sort_at desc, sort_id desc'),
  listSection('workshops', 'vendor', `
    select v.id::text as id, v.name as label, null::text as parent, count(distinct r.id)::text || case when count(distinct r.id) = 1 then ' request' else ' requests' end as detail,
      max(r.updated_at) as sort_at, v.id as sort_id
    from tailor_request_items it
    join tailor_requests r on r.id = it.request_id
    join vendors v on v.id = r.vendor_id
    join moodboard_images i on i.id = it.ref_id
    where it.item_kind = 'moodboard_image' and i.moodboard_id = $1
    group by v.id`, 'sort_at desc, sort_id desc'),
];
