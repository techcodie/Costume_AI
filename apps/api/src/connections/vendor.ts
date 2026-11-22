/**
 * THE WORKSHOP'S CONNECTED RAIL (Appendix H, row five, in its order).
 *
 * `$1` is the workshop's id (`vendors`). "Productions worked on" are those
 * with a request, an order, a quote or a shipment to this workshop. "What was
 * paid to it" is invoiced money naming this workshop (`wardrobe_spend.vendor_id`),
 * per currency, never summed across currencies. The catalogue is the
 * workshop's own work (`library_items`, library `vendor_work`), on its
 * Catalogue tab.
 */
import { listSection, type SectionSpec } from './section.js';

export const VENDOR_SECTIONS: readonly SectionSpec[] = [
  listSection('productions', 'production', `
    select p.id::text as id, p.title as label, null::text as parent, null::text as detail, p.updated_at as sort_at, p.id as sort_id
    from projects p where p.archived_at is null and p.id in (
      select project_id from tailor_requests where vendor_id = $1
      union select project_id from purchase_orders where vendor_id = $1
      union select project_id from style_quotes where vendor_id = $1
      union select project_id from shipments where vendor_id = $1)`, 'sort_at desc, sort_id desc'),
  listSection('tailor-requests', 'tailor-request', `
    select t.id::text as id, t.subject as label, null::text as parent, replace(t.status, '_', ' ') as detail,
      (t.status = 'done') as closed, t.updated_at as sort_at, t.id as sort_id
    from tailor_requests t where t.vendor_id = $1`, 'closed asc, sort_at desc, sort_id desc'),
  listSection('purchase-orders', 'purchase-order', `
    select t.id::text as id, t.title as label, null::text as parent, replace(t.status, '_', ' ') as detail, t.updated_at as sort_at, t.id as sort_id
    from purchase_orders t where t.vendor_id = $1`, 'sort_at desc, sort_id desc'),
  {
    key: 'quotes',
    sql: `with matched as (select t.id, t.title, t.status, t.updated_at from style_quotes t where t.vendor_id = $1)
      select (select count(*)::int from matched) as count,
        coalesce((select json_agg(json_build_object('key', x.id::text, 'kind', 'vendor', 'id', $1::text, 'label', x.title,
          'parent', null, 'view', 'budgeting', 'detail', replace(x.status, '_', ' ')))
          from (select * from matched order by updated_at desc, id desc limit 6) x), '[]'::json) as items`,
  },
  listSection('shipments', 'shipment', `
    select t.id::text as id, t.title as label, t.vendor_id::text as parent, replace(t.status, '_', ' ') as detail, t.updated_at as sort_at, t.id as sort_id
    from shipments t where t.vendor_id = $1`, 'sort_at desc, sort_id desc'),
  {
    key: 'paid',
    sql: `with matched as (
        select w.id, w.script_id, coalesce(w.reference, 'Invoice') as label, w.amount_minor, w.currency, w.created_at
        from wardrobe_spend w where w.vendor_id = $1 and w.superseded_by is null and w.voided_reason is null)
      select (select count(*)::int from matched) as count,
        coalesce((select json_agg(json_build_object('key', x.id::text, 'kind', 'voucher', 'id', x.id::text, 'label', x.label,
          'parent', x.script_id::text, 'view', null, 'detail', x.currency))
          from (select * from matched order by created_at desc, id desc limit 6) x), '[]'::json) as items,
        coalesce((select json_agg(json_build_object('currency', g.currency, 'planned', null, 'actual', g.minor) order by g.currency)
          from (select currency, sum(amount_minor)::bigint as minor from matched group by currency) g), '[]'::json) as totals`,
  },
  {
    key: 'catalogue',
    sql: `with matched as (select t.id, t.title, t.category, t.updated_at from library_items t where t.library = 'vendor_work' and t.vendor_id = $1)
      select (select count(*)::int from matched) as count,
        coalesce((select json_agg(json_build_object('key', x.id::text, 'kind', 'vendor', 'id', $1::text, 'label', x.title,
          'parent', null, 'view', null, 'detail', x.category))
          from (select * from matched order by updated_at desc, id desc limit 6) x), '[]'::json) as items`,
  },
  listSection('patterns', 'pattern', `
    select t.id::text as id, t.name as label, t.vendor_id::text as parent, t.garment as detail, t.updated_at as sort_at, t.id as sort_id
    from patterns t where t.vendor_id = $1`, 'sort_at desc, sort_id desc'),
];
