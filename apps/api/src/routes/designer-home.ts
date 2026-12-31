/**
 * DESIGNER HOME, PART 1 — the overview's figures, the activity feed, and the
 * simple libraries behind Research, Clients, Closet, Brands, E-Commerce and
 * Articles.
 *
 * ── EVERY FIGURE ON THE OVERVIEW IS A COUNT OR A SUM OF STORED ROWS ──
 *
 * The design's greeting says "3 tasks · $12,400 pending · 2 unread". Each of
 * those was invented. Here each is a query over rows somebody recorded, and the
 * screen links each to the list it counts. A zero says so plainly.
 *
 * ── THE ACTIVITY FEED IS WHAT HAPPENED, NOT A STORY ABOUT IT ──
 *
 * The newest thirty events across the operation log and the created_at of rows
 * in the newer tables: who did it, what kind of thing, and when — linking to
 * the record. Research notes appear only in their author's feed.
 */
import type { FastifyInstance } from 'fastify';

import type { OrgRouteWrapper } from '../app.js';
import { UUID, projectIdOf, registerLibrary, unknownFields, type LibrarySpec } from '../library.js';
import type { Storage } from '../storage.js';
import { leftBehind } from '../cast/in-script.js';

const PROJECT_REF = { kind: 'ref', table: 'projects', noun: 'production' } as const;

export const RESEARCH: LibrarySpec = {
  table: 'research_notes', noun: 'note', listPath: '/v1/research-notes', itemPath: '/v1/research-notes/:id',
  privateToAuthor: true, hasUpdatedAt: true, order: 't.updated_at desc, t.id desc',
  fields: [
    { key: 'title', column: 'title', kind: 'text', max: 200, required: true },
    { key: 'body', column: 'body', kind: 'text', max: 20000 },
    { key: 'sources', column: 'sources', kind: 'list', item: 'https', itemMax: 500, maxItems: 20 },
    { key: 'tags', column: 'tags', kind: 'list', item: 'text', itemMax: 40, maxItems: 20 },
    { key: 'projectId', column: 'project_id', ...PROJECT_REF },
  ],
};

export const PERSONAL_CLIENTS: LibrarySpec = {
  table: 'personal_clients', noun: 'client', listPath: '/v1/personal-clients', itemPath: '/v1/personal-clients/:id',
  hasUpdatedAt: true, order: 't.name asc, t.id asc',
  fields: [
    { key: 'name', column: 'name', kind: 'text', max: 120, required: true },
    { key: 'focus', column: 'focus', kind: 'text', max: 120 },
    { key: 'city', column: 'city', kind: 'text', max: 120 },
    { key: 'email', column: 'email', kind: 'email', max: 200 },
    { key: 'phone', column: 'phone', kind: 'text', max: 60 },
    { key: 'note', column: 'note', kind: 'text', max: 1000 },
    { key: 'performerId', column: 'performer_id', kind: 'ref', table: 'performers', noun: 'actor' },
  ],
};

/** 0256. Client Directory, Vendor Directory and My Contacts: one list, told apart by category; 'own' is private to who added it (0260). */
export const DIRECTORY: LibrarySpec = {
  table: 'directory_contacts', noun: 'contact', listPath: '/v1/directory', itemPath: '/v1/directory/:id',
  privateToAuthor: { column: 'category', value: 'own' }, hasUpdatedAt: true, order: 't.name asc, t.id asc',
  fields: [
    { key: 'category', column: 'category', kind: 'enum', options: ['client', 'vendor', 'own'], required: true },
    { key: 'name', column: 'name', kind: 'text', max: 120, required: true },
    { key: 'type', column: 'type', kind: 'text', max: 60 },
    { key: 'segment', column: 'segment', kind: 'text', max: 60 },
    { key: 'location', column: 'location', kind: 'text', max: 120 },
    { key: 'teamSize', column: 'team_size', kind: 'text', max: 40 },
    { key: 'description', column: 'description', kind: 'text', max: 1000 },
    { key: 'response', column: 'response', kind: 'text', max: 40 },
    { key: 'orderValue', column: 'order_value', kind: 'text', max: 40 },
    { key: 'phone', column: 'phone', kind: 'text', max: 60 },
    { key: 'company', column: 'company', kind: 'text', max: 120 },
    { key: 'linkedin', column: 'linkedin', kind: 'https', max: 500 },
    { key: 'instagram', column: 'instagram', kind: 'https', max: 500 },
    { key: 'facebook', column: 'facebook', kind: 'https', max: 500 },
    { key: 'youtube', column: 'youtube', kind: 'https', max: 500 },
    { key: 'indiamart', column: 'indiamart', kind: 'https', max: 500 },
    { key: 'email', column: 'email', kind: 'email', max: 200 },
    { key: 'tags', column: 'tags', kind: 'list', item: 'text', itemMax: 40, maxItems: 20 },
    { key: 'saved', column: 'saved', kind: 'bool' },
  ],
};

export const CLOSET: LibrarySpec = {
  table: 'library_items', noun: 'piece', listPath: '/v1/closet', itemPath: '/v1/closet/:id',
  fixed: { column: 'library', value: 'closet' }, image: true, hasUpdatedAt: true, order: 't.created_at desc, t.id desc',
  fields: [
    { key: 'title', column: 'title', kind: 'text', max: 120, required: true },
    { key: 'brand', column: 'brand', kind: 'text', max: 120 },
    { key: 'year', column: 'year', kind: 'int', min: 1800, max: 2100 },
    { key: 'category', column: 'category', kind: 'enum', options: ['outerwear', 'top', 'bottom', 'dress', 'footwear', 'accessory', 'other'] },
    { key: 'note', column: 'note', kind: 'text', max: 1000 },
    { key: 'group', column: 'closet_group', kind: 'enum', options: ['Fashion Casuals', 'Fashion Couture', 'Fashion Ethnic', 'Fashion Basics', 'Accessories', 'Footwear & headwear', 'Jewellery'] },
    { key: 'type', column: 'closet_type', kind: 'text', max: 40 },
    { key: 'colour', column: 'closet_colour', kind: 'hex' },
    { key: 'occasions', column: 'closet_occasions', kind: 'list', item: 'text', itemMax: 40, maxItems: 8 },
  ],
};

export const BRANDS: LibrarySpec = {
  table: 'brands', noun: 'brand', listPath: '/v1/brands', itemPath: '/v1/brands/:id',
  image: true, hasUpdatedAt: true, order: 't.favourite desc, t.name asc, t.id asc',
  fields: [
    { key: 'name', column: 'name', kind: 'text', max: 120, required: true },
    { key: 'city', column: 'city', kind: 'text', max: 120 },
    { key: 'sinceYear', column: 'since_year', kind: 'int', min: 1800, max: new Date().getUTCFullYear() },
    { key: 'description', column: 'description', kind: 'text', max: 1000 },
    { key: 'categories', column: 'categories', kind: 'list', item: 'text', itemMax: 40, maxItems: 12 },
    { key: 'favourite', column: 'favourite', kind: 'bool' },
  ],
};

export const SHOPS: LibrarySpec = {
  table: 'shop_bookmarks', noun: 'bookmark', listPath: '/v1/shop-bookmarks', itemPath: '/v1/shop-bookmarks/:id',
  hasUpdatedAt: true, order: 't.name asc, t.id asc',
  fields: [
    { key: 'name', column: 'name', kind: 'text', max: 120, required: true },
    { key: 'url', column: 'url', kind: 'https', max: 500, required: true },
    { key: 'description', column: 'description', kind: 'text', max: 500 },
    { key: 'tags', column: 'tags', kind: 'list', item: 'text', itemMax: 40, maxItems: 12 },
  ],
};

export const ARTICLES: LibrarySpec = {
  table: 'saved_articles', noun: 'article', listPath: '/v1/saved-articles', itemPath: '/v1/saved-articles/:id',
  hasUpdatedAt: true, order: 't.created_at desc, t.id desc',
  fields: [
    { key: 'title', column: 'title', kind: 'text', max: 300, required: true },
    { key: 'url', column: 'url', kind: 'https', max: 500, required: true },
    { key: 'publisher', column: 'publisher', kind: 'text', max: 120 },
    { key: 'readMinutes', column: 'read_minutes', kind: 'int', min: 1, max: 600 },
    { key: 'note', column: 'note', kind: 'text', max: 2000 },
    { key: 'tags', column: 'tags', kind: 'list', item: 'text', itemMax: 40, maxItems: 12 },
    { key: 'projectId', column: 'project_id', ...PROJECT_REF },
  ],
};

export function registerDesignerHome(app: FastifyInstance, orgRoute: OrgRouteWrapper, storage: Storage): void {
  for (const spec of [RESEARCH, PERSONAL_CLIENTS, DIRECTORY, CLOSET, BRANDS, SHOPS, ARTICLES]) registerLibrary(app, orgRoute, storage, spec);

  /* ── which productions a brand worked with ── */

  app.get('/v1/brand-productions', orgRoute(async ({ tx }) => {
    const rows = await tx<{ brand_id: string; project_id: string; title: string }[]>`
      select bp.brand_id, bp.project_id, p.title from brand_productions bp join projects p on p.id = bp.project_id
      order by p.title asc`;
    return { links: rows.map((r) => ({ brandId: r.brand_id, projectId: r.project_id, title: r.title })) };
  }));

  app.post('/v1/brands/:id/productions', orgRoute(async ({ tx, membership, request, reply }) => {
    const id = (request.params as { id: string }).id;
    const body = (request.body ?? {}) as Record<string, unknown>;
    const extra = unknownFields(body, ['projectId']);
    if (extra.length > 0) return reply.code(400).send({ error: `unknown field(s): ${extra.join(', ')}` });
    const projectId = body['projectId'];
    if (!UUID.test(id) || typeof projectId !== 'string' || !UUID.test(projectId)) {
      return reply.code(400).send({ error: 'brand id and projectId must be uuids' });
    }
    const [b] = await tx<{ id: string }[]>`select id from brands where id = ${id}::uuid`;
    const [p] = await tx<{ id: string }[]>`select id from projects where id = ${projectId}::uuid`;
    if (b === undefined) return reply.code(404).send({ error: 'brand not found' });
    if (p === undefined) return reply.code(404).send({ error: 'production not found' });
    await tx`insert into brand_productions (org_id, brand_id, project_id, created_by)
             values (${membership.orgId}::uuid, ${id}::uuid, ${projectId}::uuid, ${membership.userId}::uuid)
             on conflict (brand_id, project_id) do nothing`;
    return reply.code(201).send({ ok: true });
  }));

  app.delete('/v1/brands/:id/productions/:projectId', orgRoute(async ({ tx, request, reply }) => {
    const { id, projectId } = request.params as { id: string; projectId: string };
    if (!UUID.test(id) || !UUID.test(projectId)) return reply.code(400).send({ error: 'ids must be uuids' });
    const rows = await tx<{ id: string }[]>`
      delete from brand_productions where brand_id = ${id}::uuid and project_id = ${projectId}::uuid returning id`;
    if (rows.length === 0) return reply.code(404).send({ error: 'link not found' });
    return reply.code(204).send(undefined);
  }));

  /* ── the overview ── */

  app.get('/v1/designer/overview', orgRoute(async ({ tx, request, reply }) => {
    const projectId = projectIdOf(request.query);
    if (projectId === null) return reply.code(400).send({ error: 'projectId query parameter is required' });
    const [p] = await tx<{ id: string }[]>`select id from projects where id = ${projectId}::uuid`;
    if (p === undefined) return reply.code(404).send({ error: 'project not found' });
    const [c] = await tx<Record<string, string>[]>`
      select
        (select count(*) from purchase_orders where status in ('sent','accepted','in_progress','ready')
           and due_on between current_date and current_date + 7)::text as orders_due_this_week,
        (select count(*) from material_requests where status = 'open')::text as open_requests,
        (select count(*) from shipments where status = 'in_transit')::text as shipments_in_transit,
        (select count(*) from projects where archived_at is null)::text as productions,
        (select count(*) from characters c where not ${leftBehind(tx)})::text as characters,
        (select count(*) from purchase_orders where status in ('sent','accepted','in_progress','ready'))::text as open_orders,
        (select count(*) from purchase_orders where status in ('sent','accepted','in_progress','ready')
           and due_on < current_date)::text as overdue_orders`;
    // Spend this month from recorded invoices that are current (not corrected, not withdrawn), per currency.
    const spend = await tx<{ currency: string; total: string; n: string }[]>`
      select currency, sum(amount_minor)::text as total, count(*)::text as n from wardrobe_spend
      where superseded_by is null and voided_reason is null
        and date_trunc('month', incurred_on) = date_trunc('month', current_date)
      group by currency order by currency`;
    const n = (k: string): number => Number(c?.[k] ?? 0);
    return {
      today: {
        ordersDueThisWeek: n('orders_due_this_week'),
        openRequests: n('open_requests'),
        shipmentsInTransit: n('shipments_in_transit'),
      },
      tiles: {
        productions: n('productions'),
        characters: n('characters'),
        openOrders: n('open_orders'),
        overdueOrders: n('overdue_orders'),
        spendThisMonth: spend.map((s) => ({ currency: s.currency, totalMinor: Number(s.total), invoices: Number(s.n) })),
      },
    };
  }));

  /* ── the activity feed ──
   *
   * Each event carries `id`, its source row's id: with `kind` it is the
   * event's identity. Without it a page had only kind, time and label to key
   * on, and rows written in the same second with the same label (two reviews
   * of one workshop, a seeded batch) collided — React then drops or repeats
   * one of them. The id is also the tiebreak for rows of the same time, so the
   * thirty shown are the same thirty on every read. */

  app.get('/v1/activity', orgRoute(async ({ tx, membership }) => {
    const rows = await tx<{ kind: string; id: string; label: string; detail: string | null; href: string | null; at: Date | string; who: string | null; email: string | null }[]>`
      select e.kind, e.id, e.label, e.detail, e.href, e.at, u.display_name as who, u.email
      from (
        select 'breakdown' as kind, o.kind as label, null::text as detail, '/history' as href, o.created_at as at, o.created_by as by, o.id::text as id
          from breakdown_operations o
        union all select 'order', po.title, coalesce(v.name, po.party_name),
            case when po.vendor_id is null then '/designer/billing/orders' else '/vendors/' || po.vendor_id || '#orders' end,
            po.created_at, po.created_by, po.id::text
          -- An order issued outside the network (0134) has no workshop: it is still activity, named by its party.
          from purchase_orders po left join vendors v on v.id = po.vendor_id
        union all select 'request', r.title, v.name, '/vendors/' || r.vendor_id || '/requests', r.created_at, r.created_by, r.id::text
          from material_requests r join vendors v on v.id = r.vendor_id
        union all select 'pattern', p.name, p.garment, case when p.vendor_id is null then '/vendors' else '/vendors/' || p.vendor_id || '/patterns' end, p.created_at, p.created_by, p.id::text
          from patterns p
        union all select 'message', left(m.body, 80), v.name, '/vendors/' || t.vendor_id || '/requests#thread', m.created_at, m.created_by, m.id::text
          from messages m join message_threads t on t.id = m.thread_id join vendors v on v.id = t.vendor_id where t.kind = 'vendor'
        union all select 'shipment', s.title, s.to_label, '/vendors', s.created_at, s.created_by, s.id::text from shipments s
        union all select 'review', v.name, r.rating::text || ' of 5', '/vendors/' || r.vendor_id, r.created_at, r.created_by, r.id::text
          from reviews r join vendors v on v.id = r.vendor_id
        union all select 'vendor', v.name, v.kind, '/vendors/' || v.id, v.created_at, v.created_by, v.id::text from vendors v
        union all select 'inventory', i.name, i.category, '/designer/inventory', i.created_at, i.created_by, i.id::text from inventory_items i
        union all select 'quote', q.title, null, '/vendors/' || q.vendor_id || '/budgeting', q.created_at, q.created_by, q.id::text from style_quotes q
        union all select 'client', c.name, c.focus, '/designer/clients', c.created_at, c.created_by, c.id::text from personal_clients c
        union all select 'brand', b.name, b.city, '/designer/brands', b.created_at, b.created_by, b.id::text from brands b
        union all select 'article', a.title, a.publisher, '/designer/articles', a.created_at, a.created_by, a.id::text from saved_articles a
        union all select 'closet', li.title, li.brand, '/designer/closet', li.created_at, li.created_by, li.id::text from library_items li where li.library = 'closet'
        union all select 'note', n.title, null, '/designer/research', n.created_at, n.created_by, n.id::text from research_notes n
          where n.created_by = ${membership.userId}::uuid
      ) e left join users u on u.id = e.by
      order by e.at desc, e.kind, e.id limit 30`;
    return {
      events: rows.map((r) => ({
        kind: r.kind, id: r.id, label: r.label, detail: r.detail, href: r.href,
        at: r.at instanceof Date ? r.at.toISOString() : String(r.at), who: r.who ?? r.email,
      })),
    };
  }));
}
