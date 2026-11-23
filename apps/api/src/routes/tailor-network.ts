/**
 * THE TAILOR NETWORK, PART 1 — everything behind a tailor's profile that is
 * not the directory row itself (that stays in `routes/vendors.ts`).
 *
 *   - the profile read: one vendor with its branches, tags, cover and video
 *   - the cover image (the moodboard upload sequence, derived key)
 *   - branches, tags, other clients, catalogue and capabilities (`library.ts`)
 *   - your team's reviews: one per member, edited rather than repeated
 *   - purchase orders with lines, production-scoped
 *   - study materials: a link or an uploaded PDF, served only as an attachment
 *   - clientele from this production: derived, never typed
 *
 * ── EVERY NUMBER IS A COUNT OR A SUM OF STORED ROWS ──
 *
 * Order totals are computed from their lines on every read and never stored, so
 * they cannot disagree. "Due in N days" / "Overdue N days" are computed here, in
 * the database's own date arithmetic, so every screen says the same thing.
 */
import type { FastifyInstance } from 'fastify';

import type { OrgRouteWrapper } from '../app.js';
import {
  UUID, attachImage, listItems, projectIdOf, readFields, registerLibrary, toItem, unknownFields,
  type Field, type LibrarySpec,
} from '../library.js';
import type { OrgTx } from '../org-context.js';
import { storageKeyFor, type Storage } from '../storage.js';

const SHA256 = /^[0-9a-f]{64}$/;
const CHANGE_KEY = /^c:[^:]+:(p|m|a):[0-9a-z]+$/;
const CURRENCY = /^[A-Z]{3}$/;
const PO_STATUSES = ['draft', 'sent', 'accepted', 'in_progress', 'ready', 'delivered', 'cancelled'] as const;
const PO_UNITS = ['m', 'pc', 'set', 'pair', 'lot', 'kg', 'hr'] as const;
const MAX_PDF_BYTES = 20 * 1024 * 1024;

/* ── the simple lists, declared once ─────────────────────────────────────── */

const VENDOR = { table: 'vendors', column: 'vendor_id', noun: 'vendor' } as const;

export const BRANCHES: LibrarySpec = {
  table: 'vendor_branches', noun: 'branch', owner: VENDOR,
  listPath: '/v1/vendors/:id/branches', itemPath: '/v1/vendor-branches/:id',
  fields: [
    { key: 'label', column: 'label', kind: 'text', max: 80, required: true },
    { key: 'address', column: 'address', kind: 'text', max: 300 },
  ],
  order: 't.created_at asc, t.id asc',
};

/**
 * A tag is a CATEGORY (what the workshop makes) or a SERVICE (what it does),
 * the two lists preview25's catalogue prints. The kind is required: the column
 * has no default (0112), so a caller that forgets it is told, not filed.
 */
export const TAGS: LibrarySpec = {
  table: 'vendor_tags', noun: 'tag', owner: VENDOR,
  listPath: '/v1/vendors/:id/tags', itemPath: '/v1/vendor-tags/:id',
  fields: [
    { key: 'kind', column: 'kind', kind: 'enum', options: ['category', 'service'], required: true },
    { key: 'tag', column: 'tag', kind: 'text', max: 40, required: true },
  ],
  order: 't.kind asc, lower(t.tag) asc',
  duplicate: 'this workshop already has that tag in that list',
};

export const CLIENTS: LibrarySpec = {
  table: 'vendor_clients', noun: 'client', owner: VENDOR,
  listPath: '/v1/vendors/:id/clients', itemPath: '/v1/vendor-clients/:id',
  fields: [
    { key: 'name', column: 'name', kind: 'text', max: 120, required: true },
    { key: 'kind', column: 'kind', kind: 'enum', options: ['production', 'personal', 'other'] },
    { key: 'note', column: 'note', kind: 'text', max: 1000 },
  ],
  order: 't.name asc, t.id asc',
  hasUpdatedAt: true,
};

const LIBRARY_FIELDS: readonly Field[] = [
  { key: 'title', column: 'title', kind: 'text', max: 120, required: true },
  { key: 'category', column: 'category', kind: 'text', max: 60 },
  { key: 'year', column: 'year', kind: 'int', min: 1800, max: 2100 },
  { key: 'note', column: 'note', kind: 'text', max: 1000 },
];

/**
 * A CATALOGUE PIECE'S FIVE FACTS (0112; preview25's product card): what it was
 * made for and its name, its consumption, its cost price and what it was
 * charged. Money is minor units with its currency, both or neither.
 */
const CATALOGUE_FIELDS: readonly Field[] = [
  ...LIBRARY_FIELDS,
  { key: 'madeFor', column: 'made_for', kind: 'text', max: 40 },
  { key: 'madeForName', column: 'made_for_name', kind: 'text', max: 120 },
  { key: 'consumption', column: 'consumption', kind: 'text', max: 120 },
  { key: 'costMinor', column: 'cost_minor', kind: 'int', min: 0, max: 1_000_000_000_000 },
  { key: 'priceMinor', column: 'price_minor', kind: 'int', min: 0, max: 1_000_000_000_000 },
  { key: 'currency', column: 'currency', kind: 'text', max: 3 },
];

const CATALOGUE_MONEY = 'a cost or a charge needs its currency (a three-letter code such as INR), and a currency needs an amount';

export const WORK: LibrarySpec = {
  table: 'library_items', noun: 'catalogue piece', owner: VENDOR,
  listPath: '/v1/vendors/:id/work', itemPath: '/v1/library-items/:id',
  fields: CATALOGUE_FIELDS, fixed: { column: 'library', value: 'vendor_work' },
  order: 't.created_at desc, t.id desc', image: true, hasUpdatedAt: true,
  check: (values) => {
    const amount = values.get('cost_minor') ?? values.get('price_minor') ?? null;
    const currency = values.get('currency') ?? null;
    if ((amount === null) !== (currency === null)) return CATALOGUE_MONEY;
    if (typeof currency === 'string' && !CURRENCY.test(currency)) return CATALOGUE_MONEY;
    return null;
  },
  refusals: {
    library_items_catalogue_money: CATALOGUE_MONEY,
    library_items_catalogue_only_on_work: 'only a workshop\'s own work carries catalogue facts — made for, consumption, cost and charge',
  },
};

/**
 * A catalogue piece as JSON, saying who added it. `library_items_one_author`
 * (0117) makes a NULL `created_by` mean exactly "the workshop added it on its
 * desk", so `byWorkshop` reads that column — it is not guessed from an absent
 * name — and `createdBy` is then null, never a member's name.
 */
export function cataloguePiece(row: Parameters<typeof toItem>[1], storage: Storage): Record<string, unknown> {
  return { ...toItem(WORK, row, storage), byWorkshop: row['created_by'] === null };
}

/** Same table and item routes as WORK; only the collection differs, and a reference carries no catalogue facts. */
export const CAPABILITIES: LibrarySpec = {
  ...WORK, noun: 'reference', listPath: '/v1/vendors/:id/capabilities', fields: LIBRARY_FIELDS, check: undefined,
  fixed: { column: 'library', value: 'vendor_capability' },
};

/* ── purchase orders ─────────────────────────────────────────────────────── */

interface PoRow {
  id: string; project_id: string; project_title: string;
  /* Null on an order issued to somebody outside the network (0134): party_name says who, issued_to what kind. */
  vendor_id: string | null; vendor_name: string | null;
  issued_to: string | null; issued_category: string | null; party_name: string | null; scene_key: string | null;
  title: string; change_key: string | null; character_id: string | null; character_name: string | null;
  status: string; ordered_on: string; due_on: string | null; delivered_on: string | null;
  currency: string; note: string | null; total_minor: string; line_count: string;
  due_in_days: number | null; created_at: Date | string; created_by_name: string | null; created_by_email: string;
}
interface LineRow {
  id: string; purchase_order_id: string; description: string; quantity: string; unit: string;
  rate_minor: string; amount_minor: string; sort: number;
}

/** "PO-1A2B3C4D": derived from the id, the way vouchers are, so it cannot collide or be edited. */
export function poReference(id: string): string {
  return `PO-${id.replace(/-/g, '').slice(0, 8).toUpperCase()}`;
}

const PO_SELECT = `
  select po.id, po.project_id, p.title as project_title, po.vendor_id, v.name as vendor_name,
         po.issued_to, po.issued_category, po.party_name, po.scene_key,
         po.title, po.change_key, po.character_id, c.canonical_name as character_name,
         po.status, po.ordered_on::text, po.due_on::text, po.delivered_on::text, po.currency, po.note,
         coalesce((select round(sum(l.quantity * l.rate_minor)) from purchase_order_lines l
                   where l.purchase_order_id = po.id), 0)::text as total_minor,
         (select count(*) from purchase_order_lines l where l.purchase_order_id = po.id)::text as line_count,
         case when po.due_on is null or po.status in ('delivered', 'cancelled') then null
              else (po.due_on - current_date) end as due_in_days,
         po.created_at, u.display_name as created_by_name, u.email as created_by_email
  from purchase_orders po
  join projects p on p.id = po.project_id
  left join vendors v on v.id = po.vendor_id
  left join characters c on c.id = po.character_id
  left join users u on u.id = po.created_by`;

async function readLines(tx: OrgTx, poIds: string[]): Promise<Map<string, LineRow[]>> {
  const out = new Map<string, LineRow[]>();
  if (poIds.length === 0) return out;
  const rows = await tx<LineRow[]>`
    select id, purchase_order_id, description, quantity::text, unit, rate_minor::text,
           round(quantity * rate_minor)::text as amount_minor, sort
    from purchase_order_lines where purchase_order_id = any(${poIds}::uuid[])
    order by sort asc, created_at asc, id asc`;
  for (const r of rows) {
    const list = out.get(r.purchase_order_id) ?? [];
    list.push(r);
    out.set(r.purchase_order_id, list);
  }
  return out;
}

function toPo(r: PoRow, lines: LineRow[]): Record<string, unknown> {
  return {
    id: r.id,
    reference: poReference(r.id),
    projectId: r.project_id,
    projectTitle: r.project_title,
    vendorId: r.vendor_id,
    vendorName: r.vendor_name,
    /** Who an order outside the network is for, and what kind of party (0134). Null on an order to a workshop. */
    issuedTo: r.issued_to,
    issuedCategory: r.issued_category,
    partyName: r.party_name,
    sceneKey: r.scene_key,
    title: r.title,
    changeKey: r.change_key,
    characterId: r.character_id,
    characterName: r.character_name,
    status: r.status,
    orderedOn: r.ordered_on,
    dueOn: r.due_on,
    deliveredOn: r.delivered_on,
    /** Days until due (negative: overdue), from the database's date. Null when not open or no due date. */
    dueInDays: r.due_in_days,
    currency: r.currency,
    note: r.note,
    totalMinor: Number(r.total_minor),
    lines: lines.map((l) => ({
      id: l.id, description: l.description, quantity: Number(l.quantity), unit: l.unit,
      rateMinor: Number(l.rate_minor), amountMinor: Number(l.amount_minor),
    })),
    createdAt: r.created_at instanceof Date ? r.created_at.toISOString() : String(r.created_at),
    createdBy: r.created_by_name ?? r.created_by_email,
  };
}

export async function readPos(tx: OrgTx, where: string, params: unknown[]): Promise<Record<string, unknown>[]> {
  const rows = await tx.unsafe<PoRow[]>(`${PO_SELECT} where ${where} order by po.ordered_on desc, po.created_at desc`,
    params as never[]);
  const lines = await readLines(tx, rows.map((r) => r.id));
  return rows.map((r) => toPo(r, lines.get(r.id) ?? []));
}

/** One order line from a request, or a sentence saying what is wrong with it. Billing's own order form reads lines through this too. */
export function readLine(raw: unknown, index: number): { description: string; quantity: number; unit: string; rateMinor: number } | string {
  if (raw === null || typeof raw !== 'object') return `line ${index + 1} must be an object`;
  const l = raw as Record<string, unknown>;
  const extra = unknownFields(l, ['description', 'quantity', 'unit', 'rateMinor']);
  if (extra.length > 0) return `line ${index + 1}: unknown field(s) ${extra.join(', ')}`;
  const description = typeof l['description'] === 'string' ? l['description'].trim() : '';
  if (description === '' || description.length > 200) return `line ${index + 1}: description is required, up to 200 characters`;
  const quantity = l['quantity'];
  if (typeof quantity !== 'number' || !(quantity > 0) || quantity > 1e9) return `line ${index + 1}: quantity must be a number above 0`;
  const unit = l['unit'];
  if (typeof unit !== 'string' || !(PO_UNITS as readonly string[]).includes(unit)) {
    return `line ${index + 1}: unit must be one of ${PO_UNITS.join(', ')}`;
  }
  const rate = l['rateMinor'];
  if (typeof rate !== 'number' || !Number.isInteger(rate) || rate < 0) return `line ${index + 1}: rateMinor must be a whole number of minor units, 0 or more`;
  return { description, quantity, unit, rateMinor: rate };
}

/* ── the vendor profile ──────────────────────────────────────────────────── */

async function readProfile(tx: OrgTx, storage: Storage, id: string): Promise<Record<string, unknown> | null> {
  const [v] = await tx<{
    id: string; cover_storage_key: string | null; video_url: string | null;
    video_set_at: Date | string | null; video_set_by_name: string | null; video_set_by_email: string | null;
  }[]>`
    select v.id, v.cover_storage_key, v.video_url, v.video_set_at,
           u.display_name as video_set_by_name, u.email as video_set_by_email
    from vendors v left join users u on u.id = v.video_set_by
    where v.id = ${id}::uuid`;
  if (v === undefined) return null;
  return {
    coverUrl: v.cover_storage_key === null ? null : storage.presignDownload(v.cover_storage_key).url,
    videoUrl: v.video_url,
    videoSetBy: v.video_url === null ? null : (v.video_set_by_name ?? v.video_set_by_email),
    videoSetAt: v.video_set_at instanceof Date ? v.video_set_at.toISOString() : v.video_set_at,
  };
}

export function registerTailorNetwork(app: FastifyInstance, orgRoute: OrgRouteWrapper, storage: Storage): void {
  for (const spec of [BRANCHES, TAGS, CLIENTS]) registerLibrary(app, orgRoute, storage, spec);
  // The catalogue and capabilities (and, in part 2, request photos) share one
  // item path, /v1/library-items/:id, registered ONCE without a fixed library
  // so it reaches an item in any of them; each list registers its collection.
  registerLibrary(app, orgRoute, storage, { ...WORK, itemPath: undefined });
  registerLibrary(app, orgRoute, storage, { ...CAPABILITIES, itemPath: undefined });
  registerLibrary(app, orgRoute, storage, { ...WORK, noun: 'library item', fixed: undefined, itemsOnly: true });

  /**
   * THE CATALOGUE TAB (preview25 `tpCatalogue`): the workshop's own work with
   * its five facts, its categories with how many pieces each holds, and its
   * services. Every count is of rows on this response.
   */
  app.get('/v1/vendors/:id/catalogue', orgRoute(async ({ tx, membership, request, reply }) => {
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) return reply.code(400).send({ error: 'vendor id must be a uuid' });
    const [v] = await tx<{ name: string; city: string | null; address: string | null; phone: string | null; email: string | null }[]>`
      select name, city, address, phone, email from vendors where id = ${id}::uuid`;
    if (v === undefined) return reply.code(404).send({ error: 'vendor not found' });
    const products = (await listItems(tx, WORK, id, membership.userId)).map((r) => cataloguePiece(r, storage));
    const tags = await tx<{ kind: string; tag: string }[]>`
      select kind, tag from vendor_tags where vendor_id = ${id}::uuid order by lower(tag) asc, id asc`;
    const categories = tags.filter((t) => t.kind === 'category').map((t) => ({
      tag: t.tag,
      count: products.filter((p) => typeof p['category'] === 'string' && (p['category'] as string).toLowerCase() === t.tag.toLowerCase()).length,
    }));
    return {
      vendor: { id, name: v.name, city: v.city, address: v.address, phone: v.phone, email: v.email },
      products, productCount: products.length, categories,
      services: tags.filter((t) => t.kind === 'service').map((t) => t.tag),
    };
  }));

  /** The cover image and the video link, as the hero reads them. The rest of the
   *  row comes from GET /v1/vendors, which already carries every field. */
  app.get('/v1/vendors/:id/profile', orgRoute(async ({ tx, request, reply }) => {
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) return reply.code(400).send({ error: 'vendor id must be a uuid' });
    const profile = await readProfile(tx, storage, id);
    if (profile === null) return reply.code(404).send({ error: 'vendor not found' });
    return profile;
  }));

  app.put('/v1/vendors/:id/cover', orgRoute(async ({ tx, membership, request, reply }) => {
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) return reply.code(400).send({ error: 'vendor id must be a uuid' });
    const body = (request.body ?? {}) as Record<string, unknown>;
    const extra = unknownFields(body, ['sha256', 'mediaType']);
    if (extra.length > 0) return reply.code(400).send({ error: `unknown field(s): ${extra.join(', ')}` });
    const [v] = await tx<{ id: string }[]>`select id from vendors where id = ${id}::uuid`;
    if (v === undefined) return reply.code(404).send({ error: 'vendor not found' });
    const attached = await attachImage(tx, storage, membership.orgId, projectIdOf(request.query), body);
    if ('error' in attached) return reply.code(attached.status).send({ error: attached.error });
    await tx`
      update vendors set cover_storage_key = ${attached.image.storageKey},
        cover_sha256 = ${attached.image.sha256}, cover_media_type = ${attached.image.mediaType},
        updated_at = now()
      where id = ${id}::uuid`;
    return readProfile(tx, storage, id);
  }));

  app.delete('/v1/vendors/:id/cover', orgRoute(async ({ tx, request, reply }) => {
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) return reply.code(400).send({ error: 'vendor id must be a uuid' });
    const rows = await tx<{ id: string }[]>`
      update vendors set cover_storage_key = null, cover_sha256 = null, cover_media_type = null, updated_at = now()
      where id = ${id}::uuid returning id`;
    if (rows.length === 0) return reply.code(404).send({ error: 'vendor not found' });
    return reply.code(204).send(undefined);
  }));

  /* ── reviews ── */

  app.get('/v1/vendors/:id/reviews', orgRoute(async ({ tx, membership, request, reply }) => {
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) return reply.code(400).send({ error: 'vendor id must be a uuid' });
    const [v] = await tx<{ id: string }[]>`select id from vendors where id = ${id}::uuid`;
    if (v === undefined) return reply.code(404).send({ error: 'vendor not found' });
    const rows = await tx<{
      id: string; rating: number; comment: string | null; created_by: string;
      updated_at: Date | string; name: string | null; email: string;
    }[]>`
      select r.id, r.rating, r.comment, r.created_by, r.updated_at, u.display_name as name, u.email
      from reviews r left join users u on u.id = r.created_by
      where r.vendor_id = ${id}::uuid order by r.updated_at desc, r.id desc`;
    return {
      reviews: rows.map((r) => ({
        id: r.id, rating: r.rating, comment: r.comment,
        author: r.name ?? r.email, mine: r.created_by === membership.userId,
        updatedAt: r.updated_at instanceof Date ? r.updated_at.toISOString() : String(r.updated_at),
      })),
      count: rows.length,
    };
  }));

  /** One review per member: this writes the caller's, creating or replacing it. */
  app.put('/v1/vendors/:id/reviews/mine', orgRoute(async ({ tx, membership, request, reply }) => {
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) return reply.code(400).send({ error: 'vendor id must be a uuid' });
    const body = (request.body ?? {}) as Record<string, unknown>;
    const extra = unknownFields(body, ['rating', 'comment']);
    if (extra.length > 0) return reply.code(400).send({ error: `unknown field(s): ${extra.join(', ')}` });
    const read = readFields([
      { key: 'rating', column: 'rating', kind: 'int', min: 1, max: 5, required: true },
      { key: 'comment', column: 'comment', kind: 'text', max: 1000 },
    ], body, 'create');
    if ('error' in read) return reply.code(400).send({ error: read.error });
    const [v] = await tx<{ id: string }[]>`select id from vendors where id = ${id}::uuid`;
    if (v === undefined) return reply.code(404).send({ error: 'vendor not found' });
    const rating = read.values.get('rating') as number;
    const comment = (read.values.get('comment') ?? null) as string | null;
    await tx`
      insert into reviews (org_id, vendor_id, rating, comment, created_by)
      values (${membership.orgId}::uuid, ${id}::uuid, ${rating}, ${comment}, ${membership.userId}::uuid)
      on conflict (created_by, vendor_id) where vendor_id is not null
      do update set rating = excluded.rating, comment = excluded.comment, updated_at = now()`;
    return { ok: true };
  }));

  app.delete('/v1/vendors/:id/reviews/mine', orgRoute(async ({ tx, membership, request, reply }) => {
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) return reply.code(400).send({ error: 'vendor id must be a uuid' });
    const rows = await tx<{ id: string }[]>`
      delete from reviews where vendor_id = ${id}::uuid and created_by = ${membership.userId}::uuid returning id`;
    if (rows.length === 0) return reply.code(404).send({ error: 'you have not reviewed this vendor' });
    return reply.code(204).send(undefined);
  }));

  /* ── purchase orders ── */

  app.post('/v1/projects/:id/purchase-orders', orgRoute(async ({ tx, membership, request, reply }) => {
    const projectId = (request.params as { id: string }).id;
    if (!UUID.test(projectId)) return reply.code(400).send({ error: 'project id must be a uuid' });
    const body = (request.body ?? {}) as Record<string, unknown>;
    const extra = unknownFields(body, ['vendorId', 'title', 'changeKey', 'characterId', 'status',
      'orderedOn', 'dueOn', 'currency', 'note', 'lines']);
    if (extra.length > 0) return reply.code(400).send({ error: `unknown field(s): ${extra.join(', ')}` });
    const read = readFields([
      { key: 'title', column: 'title', kind: 'text', max: 200, required: true },
      { key: 'orderedOn', column: 'ordered_on', kind: 'date', required: true },
      { key: 'dueOn', column: 'due_on', kind: 'date' },
      { key: 'note', column: 'note', kind: 'text', max: 1000 },
      { key: 'status', column: 'status', kind: 'enum', options: ['draft', 'sent'] },
    ], body, 'create');
    if ('error' in read) return reply.code(400).send({ error: read.error });
    const vendorId = body['vendorId'];
    if (typeof vendorId !== 'string' || !UUID.test(vendorId)) return reply.code(400).send({ error: 'vendorId must be a uuid' });
    const currency = body['currency'];
    if (typeof currency !== 'string' || !CURRENCY.test(currency)) {
      return reply.code(400).send({ error: 'currency must be a three-letter code, e.g. INR' });
    }
    const changeKey = body['changeKey'] ?? null;
    if (changeKey !== null && (typeof changeKey !== 'string' || !CHANGE_KEY.test(changeKey))) {
      return reply.code(400).send({ error: 'changeKey must be a derived costume key, c:CHARACTER:<scene key>' });
    }
    const characterId = body['characterId'] ?? null;
    if (characterId !== null && (typeof characterId !== 'string' || !UUID.test(characterId))) {
      return reply.code(400).send({ error: 'characterId must be a uuid' });
    }
    const due = read.values.get('due_on') ?? null;
    const ordered = read.values.get('ordered_on') as string;
    if (due !== null && String(due) < ordered) return reply.code(400).send({ error: 'dueOn cannot be before orderedOn' });
    const rawLines = body['lines'] ?? [];
    if (!Array.isArray(rawLines) || rawLines.length > 100) return reply.code(400).send({ error: 'lines must be a list of up to 100' });
    const lines = [];
    for (const [i, raw] of rawLines.entries()) {
      const line = readLine(raw, i);
      if (typeof line === 'string') return reply.code(400).send({ error: line });
      lines.push(line);
    }

    const [project] = await tx<{ id: string }[]>`select id from projects where id = ${projectId}::uuid`;
    if (project === undefined) return reply.code(404).send({ error: 'project not found' });
    const [vendor] = await tx<{ id: string }[]>`select id from vendors where id = ${vendorId}::uuid`;
    if (vendor === undefined) return reply.code(404).send({ error: 'vendor not found' });
    if (characterId !== null) {
      const [c] = await tx<{ id: string }[]>`
        select id from characters where id = ${characterId}::uuid and project_id = ${projectId}::uuid`;
      if (c === undefined) return reply.code(404).send({ error: 'character not found in this production' });
    }
    const [po] = await tx<{ id: string }[]>`
      insert into purchase_orders (org_id, project_id, vendor_id, title, change_key, character_id, status,
        ordered_on, due_on, currency, note, created_by)
      values (${membership.orgId}::uuid, ${projectId}::uuid, ${vendorId}::uuid, ${read.values.get('title') as string},
        ${changeKey as string | null}, ${characterId as string | null},
        ${(read.values.get('status') as string | undefined) ?? 'draft'},
        ${ordered}, ${due as string | null}, ${currency},
        ${(read.values.get('note') ?? null) as string | null}, ${membership.userId}::uuid)
      returning id`;
    if (po === undefined) throw new Error('impossible: the order insert returned no row');
    for (const [i, l] of lines.entries()) {
      await tx`
        insert into purchase_order_lines (org_id, purchase_order_id, description, quantity, unit, rate_minor, sort, created_by)
        values (${membership.orgId}::uuid, ${po.id}::uuid, ${l.description}, ${l.quantity}, ${l.unit},
          ${l.rateMinor}, ${i}, ${membership.userId}::uuid)`;
    }
    const [created] = await readPos(tx, 'po.id = $1::uuid', [po.id]);
    return reply.code(201).send({ order: created });
  }));

  app.get('/v1/projects/:id/purchase-orders', orgRoute(async ({ tx, request, reply }) => {
    const projectId = (request.params as { id: string }).id;
    if (!UUID.test(projectId)) return reply.code(400).send({ error: 'project id must be a uuid' });
    const [project] = await tx<{ id: string }[]>`select id from projects where id = ${projectId}::uuid`;
    if (project === undefined) return reply.code(404).send({ error: 'project not found' });
    const vendorId = (request.query as { vendorId?: string }).vendorId;
    if (vendorId !== undefined && !UUID.test(vendorId)) return reply.code(400).send({ error: 'vendorId must be a uuid' });
    const orders = vendorId === undefined
      ? await readPos(tx, 'po.project_id = $1::uuid', [projectId])
      : await readPos(tx, 'po.project_id = $1::uuid and po.vendor_id = $2::uuid', [projectId, vendorId]);
    return { orders, count: orders.length };
  }));

  /** Every order to one vendor, across this org's productions — the profile's Orders panel. */
  app.get('/v1/vendors/:id/purchase-orders', orgRoute(async ({ tx, request, reply }) => {
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) return reply.code(400).send({ error: 'vendor id must be a uuid' });
    const [v] = await tx<{ id: string }[]>`select id from vendors where id = ${id}::uuid`;
    if (v === undefined) return reply.code(404).send({ error: 'vendor not found' });
    const orders = await readPos(tx, 'po.vendor_id = $1::uuid', [id]);
    return { orders, count: orders.length };
  }));

  app.patch('/v1/purchase-orders/:id', orgRoute(async ({ tx, request, reply }) => {
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) return reply.code(400).send({ error: 'order id must be a uuid' });
    const projectId = projectIdOf(request.query);
    if (projectId === null) return reply.code(400).send({ error: 'projectId query parameter is required' });
    const body = (request.body ?? {}) as Record<string, unknown>;
    const extra = unknownFields(body, ['title', 'status', 'dueOn', 'deliveredOn', 'note']);
    if (extra.length > 0) return reply.code(400).send({ error: `unknown field(s): ${extra.join(', ')}` });
    const read = readFields([
      { key: 'title', column: 'title', kind: 'text', max: 200, required: true },
      { key: 'status', column: 'status', kind: 'enum', options: PO_STATUSES, required: true },
      { key: 'dueOn', column: 'due_on', kind: 'date' },
      { key: 'deliveredOn', column: 'delivered_on', kind: 'date' },
      { key: 'note', column: 'note', kind: 'text', max: 1000 },
    ], body, 'update');
    if ('error' in read) return reply.code(400).send({ error: read.error });
    const [po] = await tx<{ id: string; ordered_on: string; status: string }[]>`
      select id, ordered_on::text, status from purchase_orders
      where id = ${id}::uuid and project_id = ${projectId}::uuid`;
    if (po === undefined) return reply.code(404).send({ error: 'order not found' });

    const status = (read.values.get('status') as string | undefined) ?? po.status;
    // Delivery is a fact with a date. Marking delivered without one records
    // today; moving away from delivered clears it, so the stats never count a
    // delivery that was taken back.
    if (status === 'delivered' && !read.values.has('delivered_on')) {
      const [today] = await tx<{ d: string }[]>`select current_date::text as d`;
      if (po.status !== 'delivered') read.values.set('delivered_on', today?.d ?? null);
    }
    if (status !== 'delivered') read.values.set('delivered_on', null);
    for (const column of ['due_on', 'delivered_on'] as const) {
      const v = read.values.get(column);
      if (typeof v === 'string' && v < po.ordered_on) {
        return reply.code(400).send({ error: `${column === 'due_on' ? 'dueOn' : 'deliveredOn'} cannot be before the order date` });
      }
    }
    const sets: string[] = [];
    const values: unknown[] = [];
    for (const [column, value] of read.values) { values.push(value); sets.push(`"${column}" = $${values.length}`); }
    if (sets.length === 0) return reply.code(400).send({ error: 'nothing to change' });
    values.push(id);
    await tx.unsafe(`update purchase_orders set ${sets.join(', ')}, updated_at = now() where id = $${values.length}::uuid`,
      values as never[]);
    const [updated] = await readPos(tx, 'po.id = $1::uuid', [id]);
    return { order: updated };
  }));

  /** Only a draft may be deleted. Anything sent is a record that something was asked for. */
  app.delete('/v1/purchase-orders/:id', orgRoute(async ({ tx, request, reply }) => {
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) return reply.code(400).send({ error: 'order id must be a uuid' });
    const projectId = projectIdOf(request.query);
    if (projectId === null) return reply.code(400).send({ error: 'projectId query parameter is required' });
    const [po] = await tx<{ status: string }[]>`
      select status from purchase_orders where id = ${id}::uuid and project_id = ${projectId}::uuid`;
    if (po === undefined) return reply.code(404).send({ error: 'order not found' });
    if (po.status !== 'draft') {
      return reply.code(409).send({
        error: 'only a draft can be deleted',
        detail: 'This order has been sent. Cancel it instead; the record of what was asked for stays.',
      });
    }
    await tx`delete from purchase_orders where id = ${id}::uuid`;
    return reply.code(204).send(undefined);
  }));

  app.post('/v1/purchase-orders/:id/lines', orgRoute(async ({ tx, membership, request, reply }) => {
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) return reply.code(400).send({ error: 'order id must be a uuid' });
    const projectId = projectIdOf(request.query);
    if (projectId === null) return reply.code(400).send({ error: 'projectId query parameter is required' });
    const line = readLine(request.body, 0);
    if (typeof line === 'string') return reply.code(400).send({ error: line.replace(/^line 1: /, '') });
    const [po] = await tx<{ id: string }[]>`
      select id from purchase_orders where id = ${id}::uuid and project_id = ${projectId}::uuid`;
    if (po === undefined) return reply.code(404).send({ error: 'order not found' });
    await tx`
      insert into purchase_order_lines (org_id, purchase_order_id, description, quantity, unit, rate_minor, sort, created_by)
      values (${membership.orgId}::uuid, ${id}::uuid, ${line.description}, ${line.quantity}, ${line.unit},
        ${line.rateMinor},
        (select coalesce(max(sort) + 1, 0) from purchase_order_lines where purchase_order_id = ${id}::uuid),
        ${membership.userId}::uuid)`;
    await tx`update purchase_orders set updated_at = now() where id = ${id}::uuid`;
    const [updated] = await readPos(tx, 'po.id = $1::uuid', [id]);
    return reply.code(201).send({ order: updated });
  }));

  app.delete('/v1/purchase-orders/:id/lines/:lineId', orgRoute(async ({ tx, request, reply }) => {
    const { id, lineId } = request.params as { id: string; lineId: string };
    if (!UUID.test(id) || !UUID.test(lineId)) return reply.code(400).send({ error: 'ids must be uuids' });
    const projectId = projectIdOf(request.query);
    if (projectId === null) return reply.code(400).send({ error: 'projectId query parameter is required' });
    const rows = await tx<{ id: string }[]>`
      delete from purchase_order_lines l using purchase_orders po
      where l.id = ${lineId}::uuid and l.purchase_order_id = ${id}::uuid
        and po.id = l.purchase_order_id and po.project_id = ${projectId}::uuid
      returning l.id`;
    if (rows.length === 0) return reply.code(404).send({ error: 'line not found' });
    await tx`update purchase_orders set updated_at = now() where id = ${id}::uuid`;
    const [updated] = await readPos(tx, 'po.id = $1::uuid', [id]);
    return { order: updated };
  }));

  /* ── study materials ── */

  app.get('/v1/vendors/:id/documents', orgRoute(async ({ tx, request, reply }) => {
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) return reply.code(400).send({ error: 'vendor id must be a uuid' });
    const [v] = await tx<{ id: string }[]>`select id from vendors where id = ${id}::uuid`;
    if (v === undefined) return reply.code(404).send({ error: 'vendor not found' });
    const rows = await tx<{
      id: string; title: string; url: string | null; app_path: string | null; storage_key: string | null; byte_size: number | null;
      filename: string | null; note: string | null; created_at: Date | string; name: string | null; email: string;
    }[]>`
      select d.id, d.title, d.url, d.app_path, d.storage_key, d.byte_size, d.filename, d.note, d.created_at,
             u.display_name as name, u.email
      from vendor_documents d left join users u on u.id = d.created_by
      where d.vendor_id = ${id}::uuid order by d.created_at desc, d.id desc`;
    return {
      documents: rows.map((d) => ({
        id: d.id, title: d.title, url: d.url, appPath: d.app_path, isFile: d.storage_key !== null,
        filename: d.filename, byteSize: d.byte_size, note: d.note,
        createdBy: d.name ?? d.email,
        createdAt: d.created_at instanceof Date ? d.created_at.toISOString() : String(d.created_at),
      })),
      count: rows.length,
    };
  }));

  app.post('/v1/vendors/:id/documents', orgRoute(async ({ tx, membership, request, reply }) => {
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) return reply.code(400).send({ error: 'vendor id must be a uuid' });
    const body = (request.body ?? {}) as Record<string, unknown>;
    const extra = unknownFields(body, ['title', 'url', 'note', 'sha256', 'filename']);
    if (extra.length > 0) return reply.code(400).send({ error: `unknown field(s): ${extra.join(', ')}` });
    const read = readFields([
      { key: 'title', column: 'title', kind: 'text', max: 200, required: true },
      { key: 'url', column: 'url', kind: 'https', max: 500 },
      { key: 'note', column: 'note', kind: 'text', max: 1000 },
      { key: 'filename', column: 'filename', kind: 'text', max: 200 },
    ], body, 'create');
    if ('error' in read) return reply.code(400).send({ error: read.error });
    const url = read.values.get('url') ?? null;
    const sha = body['sha256'];
    if ((url === null) === (sha === undefined)) {
      return reply.code(400).send({ error: 'give either a link (url) or an uploaded PDF (sha256), not both' });
    }
    const [v] = await tx<{ id: string }[]>`select id from vendors where id = ${id}::uuid`;
    if (v === undefined) return reply.code(404).send({ error: 'vendor not found' });

    let file: { key: string; sha: string; size: number } | null = null;
    if (sha !== undefined) {
      if (typeof sha !== 'string' || !SHA256.test(sha.toLowerCase())) {
        return reply.code(400).send({ error: 'sha256 must be a 64-character hex digest' });
      }
      const projectId = projectIdOf(request.query);
      if (projectId === null) return reply.code(400).send({ error: 'projectId query parameter is required for an upload' });
      const [p] = await tx<{ id: string }[]>`select id from projects where id = ${projectId}::uuid`;
      if (p === undefined) return reply.code(404).send({ error: 'project not found' });
      const key = storageKeyFor(membership.orgId, projectId, sha.toLowerCase());
      const head = await storage.head(key);
      if (head === null) return reply.code(409).send({ error: 'the uploaded file is not readable — try the upload again' });
      if (head.size > MAX_PDF_BYTES) return reply.code(400).send({ error: `the file is ${head.size} bytes; up to ${MAX_PDF_BYTES} are accepted` });
      // A PDF by its first bytes, not by its name: the allowlist is PDF only.
      const bytes = await storage.get(key);
      if (new TextDecoder().decode(bytes.slice(0, 5)) !== '%PDF-') {
        return reply.code(400).send({ error: 'only a PDF can be uploaded here' });
      }
      file = { key, sha: sha.toLowerCase(), size: head.size };
    }
    const [row] = await tx<{ id: string }[]>`
      insert into vendor_documents (org_id, vendor_id, title, url, storage_key, sha256, byte_size, filename, note, created_by)
      values (${membership.orgId}::uuid, ${id}::uuid, ${read.values.get('title') as string}, ${url as string | null},
        ${file?.key ?? null}, ${file?.sha ?? null}, ${file?.size ?? null},
        ${(read.values.get('filename') ?? null) as string | null}, ${(read.values.get('note') ?? null) as string | null},
        ${membership.userId}::uuid)
      returning id`;
    return reply.code(201).send({ id: row?.id });
  }));

  app.delete('/v1/vendor-documents/:id', orgRoute(async ({ tx, request, reply }) => {
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) return reply.code(400).send({ error: 'document id must be a uuid' });
    const rows = await tx<{ id: string }[]>`delete from vendor_documents where id = ${id}::uuid returning id`;
    if (rows.length === 0) return reply.code(404).send({ error: 'document not found' });
    return reply.code(204).send(undefined);
  }));

  /** The stored PDF, as an attachment. Never inline, never sniffed. */
  app.get('/v1/vendor-documents/:id/file', orgRoute(async ({ tx, request, reply }) => {
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) return reply.code(400).send({ error: 'document id must be a uuid' });
    const [d] = await tx<{ storage_key: string | null; filename: string | null; title: string }[]>`
      select storage_key, filename, title from vendor_documents where id = ${id}::uuid`;
    if (d === undefined || d.storage_key === null) return reply.code(404).send({ error: 'document not found' });
    const bytes = await storage.get(d.storage_key);
    const name = (d.filename ?? `${d.title}.pdf`).replace(/[^A-Za-z0-9 ._-]/g, '_');
    reply.header('content-type', 'application/pdf');
    reply.header('content-disposition', `attachment; filename="${name}"`);
    reply.header('x-content-type-options', 'nosniff');
    return reply.code(200).send(Buffer.from(bytes));
  }));

  /* ── clientele from this production: derived, never typed ── */

  app.get('/v1/vendors/:id/clientele', orgRoute(async ({ tx, request, reply }) => {
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) return reply.code(400).send({ error: 'vendor id must be a uuid' });
    const projectId = projectIdOf(request.query);
    if (projectId === null) return reply.code(400).send({ error: 'projectId query parameter is required' });
    const [p] = await tx<{ id: string }[]>`select id from projects where id = ${projectId}::uuid`;
    if (p === undefined) return reply.code(404).send({ error: 'project not found' });
    const [v] = await tx<{ id: string }[]>`select id from vendors where id = ${id}::uuid`;
    if (v === undefined) return reply.code(404).send({ error: 'vendor not found' });
    /*
     * Two sources, merged per character: costumes this vendor is assigned to
     * (the change key names the character, `c:NAME:<scene key>`, matched to the
     * roster by its normalised name) and orders naming a character. Counts and
     * totals are of rows; totals are per currency, never added across two.
     */
    const rows = await tx<{
      character_id: string; name: string; assignments: string; orders: string;
      totals: { currency: string; totalMinor: string }[] | null;
    }[]>`
      with assigned as (
        select c.id as character_id, count(*) as n
        from costume_vendor_assignments a
        join scripts s on s.id = a.script_id and s.project_id = ${projectId}::uuid
        join characters c on c.project_id = ${projectId}::uuid
          and c.normalized = split_part(a.change_key, ':', 2)
        where a.vendor_id = ${id}::uuid
        group by c.id
      ),
      ordered as (
        select po.character_id, count(distinct po.id) as n
        from purchase_orders po
        where po.vendor_id = ${id}::uuid and po.project_id = ${projectId}::uuid and po.character_id is not null
        group by po.character_id
      ),
      money as (
        select po.character_id, po.currency, round(sum(l.quantity * l.rate_minor)) as total
        from purchase_orders po join purchase_order_lines l on l.purchase_order_id = po.id
        where po.vendor_id = ${id}::uuid and po.project_id = ${projectId}::uuid
          and po.character_id is not null and po.status <> 'cancelled'
        group by po.character_id, po.currency
      )
      select c.id as character_id, c.canonical_name as name,
             coalesce(a.n, 0)::text as assignments, coalesce(o.n, 0)::text as orders,
             (select json_agg(json_build_object('currency', m.currency, 'totalMinor', m.total::text) order by m.currency)
              from money m where m.character_id = c.id) as totals
      from characters c
      left join assigned a on a.character_id = c.id
      left join ordered o on o.character_id = c.id
      where c.project_id = ${projectId}::uuid and (a.n is not null or o.n is not null)
      order by c.canonical_name asc`;
    return {
      characters: rows.map((r) => ({
        characterId: r.character_id, name: r.name,
        assignments: Number(r.assignments), orders: Number(r.orders),
        totals: (r.totals ?? []).map((t) => ({ currency: t.currency, totalMinor: Number(t.totalMinor) })),
      })),
      count: rows.length,
    };
  }));
}
