/**
 * THE TAILOR NETWORK, PART 2 — patterns, material requests and the team thread,
 * inventory, quotes, couriers and shipments. Designer Home reuses every one of
 * these in its Operations screens.
 *
 * ── FILES ARE CHECKED BY THEIR BYTES AND SERVED AS ATTACHMENTS ──
 *
 * A pattern may be a PDF, DXF, SVG, PNG or JPEG. The type is decided from the
 * file's extension AND its first bytes, never from what the browser claims, and
 * the file only ever leaves as `Content-Disposition: attachment` with
 * `X-Content-Type-Options: nosniff`. An SVG can carry script; it is never
 * rendered inline from here.
 *
 * ── STATUS AND MONEY ARE COMPUTED ──
 *
 * Inventory's In stock / Low / Out, a quote's subtotals and grand total, a
 * courier's on-time count and this month's courier spend are all computed on
 * read from stored rows. None is stored, so none can drift.
 */
import type { FastifyInstance } from 'fastify';

import type { OrgRouteWrapper } from '../app.js';
import {
  UUID, attachImage, projectIdOf, readFields, registerLibrary, unknownFields,
  type Field, type FieldValue, type LibrarySpec,
} from '../library.js';
import type { OrgTx } from '../org-context.js';
import { storageKeyFor, type Storage } from '../storage.js';
import { MessageTooLong, patternCode, writeRequest, type NewItem } from '../tailor/requests.js';

const SHA256 = /^[0-9a-f]{64}$/;
const SCENE_KEY = /^(p|m|a):[0-9a-z]+$/;
const CHANGE_KEY = /^c:[^:]+:(p|m|a):[0-9a-z]+$/;
const CURRENCY = /^[A-Z]{3}$/;
const MAX_PATTERN_BYTES = 20 * 1024 * 1024;
const GARMENTS = ['coat', 'jacket', 'shirt', 'trouser', 'skirt', 'dress', 'vest', 'cape', 'blouse', 'kurta', 'other'] as const;

const iso = (v: Date | string | null): string | null => (v === null ? null : v instanceof Date ? v.toISOString() : String(v));
const fail = (status: number, error: string) => ({ status, error });

async function exists(tx: OrgTx, table: string, id: string, extra = ''): Promise<boolean> {
  const rows = await tx.unsafe<{ id: string }[]>(`select id from "${table}" where id = $1::uuid ${extra}`, [id]);
  return rows.length > 0;
}

/* ── patterns: the file type by extension and by bytes ─────────────────── */

/** The stored media type for a pattern file, or null when it is not one we accept. */
export function patternType(fileName: string, head: Uint8Array): string | null {
  const ext = fileName.toLowerCase().split('.').pop() ?? '';
  const text = new TextDecoder().decode(head.slice(0, 1024)).trimStart();
  if (ext === 'pdf') return text.startsWith('%PDF-') ? 'application/pdf' : null;
  if (ext === 'png') return head[0] === 0x89 && head[1] === 0x50 && head[2] === 0x4e && head[3] === 0x47 ? 'image/png' : null;
  if (ext === 'jpg' || ext === 'jpeg') return head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff ? 'image/jpeg' : null;
  if (ext === 'svg') return /<svg[\s>]/i.test(text) ? 'image/svg+xml' : null;
  // DXF has no registered type; accepted by extension when it reads as DXF text.
  if (ext === 'dxf') return /^0\s*\r?\n\s*SECTION/.test(text) || text.includes('SECTION') ? 'application/dxf' : null;
  return null;
}

interface PatternRow {
  id: string; name: string; garment: string; version_label: string | null; vendor_id: string | null;
  vendor_name: string | null; character_id: string | null; character_name: string | null;
  file_name: string; file_media_type: string; file_byte_size: number; preview_storage_key: string | null;
  note: string | null; updated_at: Date | string; created_at: Date | string; who: string | null; email: string;
  project_id: string | null; project_title: string | null; sizes: string | null; request_id: string | null;
}

function toPattern(r: PatternRow, storage: Storage): Record<string, unknown> {
  return {
    id: r.id, name: r.name, garment: r.garment, versionLabel: r.version_label,
    /** "PT-1A2B3C4D", derived from the id on every read (Update 3): the code a workshop quotes. */
    code: patternCode(r.id),
    projectId: r.project_id, projectTitle: r.project_title, sizes: r.sizes,
    /** The request this pattern was sent in, when it was attached for a workshop: where "Message" opens. */
    requestId: r.request_id,
    vendorId: r.vendor_id, vendorName: r.vendor_name, characterId: r.character_id, characterName: r.character_name,
    fileName: r.file_name, fileMediaType: r.file_media_type, fileByteSize: r.file_byte_size,
    previewUrl: r.preview_storage_key === null ? null : storage.presignDownload(r.preview_storage_key).url,
    note: r.note, updatedAt: iso(r.updated_at), createdAt: iso(r.created_at), createdBy: r.who ?? r.email,
  };
}

const PATTERN_SELECT = `
  select p.id, p.name, p.garment, p.version_label, p.vendor_id, v.name as vendor_name,
         p.character_id, c.canonical_name as character_name, p.file_name, p.file_media_type, p.file_byte_size,
         p.preview_storage_key, p.note, p.updated_at, p.created_at, u.display_name as who, u.email,
         p.project_id, pr.title as project_title, p.sizes,
         (select ri.request_id from tailor_request_items ri join tailor_requests tr on tr.id = ri.request_id
            where ri.item_kind = 'pattern' and ri.ref_id = p.id order by tr.created_at desc, tr.id desc limit 1) as request_id
  from patterns p left join vendors v on v.id = p.vendor_id
  left join characters c on c.id = p.character_id left join users u on u.id = p.created_by
  left join projects pr on pr.id = p.project_id`;

/* ── quotes ─────────────────────────────────────────────────────────────── */

interface QuoteLineRow {
  id: string; quote_id: string; section: string; label: string; hours: string | null; quantity_note: string | null;
  rate_minor: string | null; amount_minor: string; sort: number;
}

async function readQuotes(tx: OrgTx, where: string, params: unknown[]): Promise<Record<string, unknown>[]> {
  const quotes = await tx.unsafe<{
    id: string; project_id: string; vendor_id: string; vendor_name: string; change_key: string | null; title: string;
    status: string; currency: string; approved_budget_minor: string | null; updated_at: Date | string;
    who: string | null; email: string;
  }[]>(`select q.id, q.project_id, q.vendor_id, v.name as vendor_name, q.change_key, q.title, q.status, q.currency,
          q.approved_budget_minor::text, q.updated_at, u.display_name as who, u.email
        from style_quotes q join vendors v on v.id = q.vendor_id left join users u on u.id = q.created_by
        where ${where} order by q.created_at desc, q.id desc`, params as never[]);
  if (quotes.length === 0) return [];
  const lines = await tx<QuoteLineRow[]>`
    select id, quote_id, section, label, hours::text, quantity_note, rate_minor::text, amount_minor::text, sort
    from style_quote_lines where quote_id = any(${quotes.map((q) => q.id)}::uuid[]) order by sort asc, created_at asc, id asc`;
  return quotes.map((q) => {
    const mine = lines.filter((l) => l.quote_id === q.id);
    const subtotal = (section: string): number => mine.filter((l) => l.section === section).reduce((n, l) => n + Number(l.amount_minor), 0);
    const total = mine.reduce((n, l) => n + Number(l.amount_minor), 0);
    const hours = mine.reduce((n, l) => n + (l.hours === null ? 0 : Number(l.hours)), 0);
    const approved = q.approved_budget_minor === null ? null : Number(q.approved_budget_minor);
    return {
      id: q.id, projectId: q.project_id, vendorId: q.vendor_id, vendorName: q.vendor_name, changeKey: q.change_key,
      title: q.title, status: q.status, currency: q.currency, approvedBudgetMinor: approved,
      lines: mine.map((l) => ({
        id: l.id, section: l.section, label: l.label, hours: l.hours === null ? null : Number(l.hours),
        quantityNote: l.quantity_note, rateMinor: l.rate_minor === null ? null : Number(l.rate_minor),
        amountMinor: Number(l.amount_minor),
      })),
      subtotals: { labor: subtotal('labor'), embroidery_pattern: subtotal('embroidery_pattern'), misc_shipping: subtotal('misc_shipping') },
      totalMinor: total,
      totalHours: hours,
      /** Approved minus quoted. Null when no budget is set; negative means the quote is over. */
      differenceMinor: approved === null ? null : approved - total,
      updatedAt: iso(q.updated_at), createdBy: q.who ?? q.email,
    };
  });
}

/** A quote line from a request. Hours × rate is computed; a different amount is refused. */
function readQuoteLine(body: Record<string, unknown>, mode: 'create' | 'update'):
  { values: Map<string, FieldValue> } | { error: string } {
  const extra = unknownFields(body, ['section', 'label', 'hours', 'quantityNote', 'rateMinor', 'amountMinor']);
  if (extra.length > 0) return { error: `unknown field(s): ${extra.join(', ')}` };
  const read = readFields([
    { key: 'section', column: 'section', kind: 'enum', options: ['labor', 'embroidery_pattern', 'misc_shipping'], required: true },
    { key: 'label', column: 'label', kind: 'text', max: 120, required: true },
    { key: 'quantityNote', column: 'quantity_note', kind: 'text', max: 60 },
  ], body, mode);
  if ('error' in read) return read;
  const num = (key: string, integer: boolean): number | null | 'bad' | undefined => {
    if (!(key in body)) return undefined;
    const v = body[key];
    if (v === null) return null;
    if (typeof v !== 'number' || v < 0 || (integer && !Number.isInteger(v))) return 'bad';
    return v;
  };
  const hours = num('hours', false);
  const rate = num('rateMinor', true);
  const amount = num('amountMinor', true);
  if (hours === 'bad' || (hours !== undefined && hours !== null && hours <= 0)) return { error: 'hours must be a number above 0' };
  if (rate === 'bad') return { error: 'rateMinor must be a whole number of minor units, 0 or more' };
  if (amount === 'bad') return { error: 'amountMinor must be a whole number of minor units, 0 or more' };
  if (hours !== undefined) read.values.set('hours', hours);
  if (rate !== undefined) read.values.set('rate_minor', rate);
  const h = hours ?? null;
  const r = rate ?? null;
  if (h !== null && r !== null) {
    const computed = Math.round(h * r);
    if (amount !== undefined && amount !== null && amount !== computed) {
      return { error: `amountMinor must be hours × rate (${computed}); leave it out and it is computed` };
    }
    read.values.set('amount_minor', computed);
  } else if (amount !== undefined && amount !== null) {
    read.values.set('amount_minor', amount);
  } else if (mode === 'create') {
    return { error: 'give an amountMinor, or hours and a rateMinor to compute it from' };
  }
  return read;
}

/* ── shipments ──────────────────────────────────────────────────────────── */

const SHIPMENT_SELECT = `
  select s.id, s.project_id, s.title, s.from_label, s.to_label, s.vendor_id, v.name as vendor_name,
         s.courier_id, c.name as courier_name, c.tracking_url_pattern, s.purchase_order_id, s.tracking_ref,
         s.cost_minor::text, s.currency, s.status, s.shipped_on::text, s.due_on::text, s.delivered_on::text,
         case when s.due_on is null or s.status in ('delivered','cancelled') then null else (s.due_on - current_date) end as due_in_days,
         s.length_cm::text, s.width_cm::text, s.height_cm::text, s.weight_kg::text, s.pickup_on::text, s.pickup_slot,
         s.pickup_address, s.deliver_address, s.created_at, u.display_name as who, u.email
  from shipments s left join vendors v on v.id = s.vendor_id left join couriers c on c.id = s.courier_id
  left join users u on u.id = s.created_by`;

function toShipment(r: Record<string, unknown>): Record<string, unknown> {
  const pattern = r['tracking_url_pattern'] as string | null;
  const ref = r['tracking_ref'] as string | null;
  return {
    id: r['id'], projectId: r['project_id'], title: r['title'], fromLabel: r['from_label'], toLabel: r['to_label'],
    vendorId: r['vendor_id'], vendorName: r['vendor_name'], courierId: r['courier_id'], courierName: r['courier_name'],
    purchaseOrderId: r['purchase_order_id'], trackingRef: ref,
    /** The courier's own page for this reference, from the pattern the team entered. Nothing is fetched. */
    trackingUrl: pattern !== null && ref !== null ? pattern.replace('{ref}', encodeURIComponent(ref)) : null,
    costMinor: r['cost_minor'] === null ? null : Number(r['cost_minor']), currency: r['currency'],
    status: r['status'], shippedOn: r['shipped_on'], dueOn: r['due_on'], deliveredOn: r['delivered_on'],
    dueInDays: r['due_in_days'], createdAt: iso(r['created_at'] as Date | string), createdBy: (r['who'] as string | null) ?? r['email'],
    /** The box and the pickup (0113). Each null when nobody entered it. */
    lengthCm: dec(r['length_cm']), widthCm: dec(r['width_cm']), heightCm: dec(r['height_cm']), weightKg: dec(r['weight_kg']),
    pickupOn: r['pickup_on'] ?? null, pickupSlot: r['pickup_slot'] ?? null,
    pickupAddress: r['pickup_address'] ?? null, deliverAddress: r['deliver_address'] ?? null,
  };
}

function dec(v: unknown): number | null {
  return v === null || v === undefined ? null : Number(v);
}

/* ── inventory ──────────────────────────────────────────────────────────── */

const INVENTORY_FIELDS: readonly Field[] = [
  { key: 'name', column: 'name', kind: 'text', max: 120, required: true },
  { key: 'category', column: 'category', kind: 'enum', required: true,
    options: ['fabric', 'garment', 'trim', 'button', 'embroidery', 'accessory', 'footwear', 'prop', 'jewellery', 'other'] },
  { key: 'unit', column: 'unit', kind: 'enum', options: ['m', 'pc', 'pk', 'spool', 'set', 'kg'], required: true },
  { key: 'locationNote', column: 'location_note', kind: 'text', max: 200 },
  { key: 'note', column: 'note', kind: 'text', max: 1000 },
];

function readQuantities(body: Record<string, unknown>): Map<string, number | null> | string {
  const out = new Map<string, number | null>();
  for (const [key, column] of [['onHand', 'on_hand'], ['received', 'received'], ['reorderLevel', 'reorder_level']] as const) {
    if (!(key in body)) continue;
    const v = body[key];
    if (v === null && key !== 'onHand') { out.set(column, null); continue; }
    if (typeof v !== 'number' || !(v >= 0) || v > 1e9) return `${key} must be a number, 0 or more`;
    out.set(column, v);
  }
  return out;
}

const INVENTORY_SELECT = `
  select i.id, i.name, i.category, i.unit, i.on_hand::text, i.received::text, i.reorder_level::text,
         i.vendor_id, v.name as vendor_name, i.location_note, i.storage_key, i.note, i.created_at,
         i.dispatch_vendor_id, i.dispatched_at, u.display_name as who, u.email
  from inventory_items i left join vendors v on v.id = i.vendor_id left join users u on u.id = i.created_by`;

function toInventory(r: Record<string, unknown>, storage: Storage): Record<string, unknown> {
  const onHand = Number(r['on_hand']);
  const reorder = r['reorder_level'] === null ? null : Number(r['reorder_level']);
  return {
    id: r['id'], name: r['name'], category: r['category'], unit: r['unit'], onHand,
    received: r['received'] === null ? null : Number(r['received']), reorderLevel: reorder,
    /** Computed every read: out at zero, low at or under the reorder level, else in stock. */
    stockStatus: onHand === 0 ? 'out' : reorder !== null && onHand <= reorder ? 'low' : 'in_stock',
    vendorId: r['vendor_id'], vendorName: r['vendor_name'], locationNote: r['location_note'],
    imageUrl: r['storage_key'] === null ? null : storage.presignDownload(r['storage_key'] as string).url,
    note: r['note'], createdAt: iso(r['created_at'] as Date | string), createdBy: (r['who'] as string | null) ?? r['email'],
    /** Earmarked for a workshop (0113), and when it was sent there — null until "Send". */
    dispatchVendorId: r['dispatch_vendor_id'] ?? null,
    dispatchedAt: iso((r['dispatched_at'] ?? null) as Date | string | null),
  };
}

export const REQUEST_PHOTOS: LibrarySpec = {
  table: 'library_items', noun: 'reference photo',
  owner: { table: 'material_requests', column: 'request_id', noun: 'request' },
  listPath: '/v1/material-requests/:id/photos',
  fields: [{ key: 'title', column: 'title', kind: 'text', max: 120, required: true }],
  fixed: { column: 'library', value: 'request_ref' },
  order: 't.created_at asc, t.id asc', image: true, hasUpdatedAt: true,
};

export function registerTailorNetwork2(app: FastifyInstance, orgRoute: OrgRouteWrapper, storage: Storage): void {
  // Item routes for these photos are /v1/library-items/:id, registered with the catalogue.
  registerLibrary(app, orgRoute, storage, REQUEST_PHOTOS);

  /* ── patterns ── */

  app.get('/v1/patterns', orgRoute(async ({ tx, request, reply }) => {
    const q = request.query as { vendorId?: string; characterId?: string };
    const clauses: string[] = [];
    const params: unknown[] = [];
    for (const [key, column] of [['vendorId', 'p.vendor_id'], ['characterId', 'p.character_id']] as const) {
      const v = q[key];
      if (v === undefined) continue;
      if (!UUID.test(v)) return reply.code(400).send({ error: `${key} must be a uuid` });
      params.push(v);
      clauses.push(`${column} = $${params.length}::uuid`);
    }
    const rows = await tx.unsafe<PatternRow[]>(
      `${PATTERN_SELECT} ${clauses.length === 0 ? '' : `where ${clauses.join(' and ')}`} order by p.updated_at desc, p.id desc`,
      params as never[]);
    return { patterns: rows.map((r) => toPattern(r, storage)), count: rows.length };
  }));

  app.post('/v1/patterns', orgRoute(async ({ tx, membership, request, reply }) => {
    const body = (request.body ?? {}) as Record<string, unknown>;
    const extra = unknownFields(body, ['name', 'garment', 'versionLabel', 'vendorId', 'characterId', 'note',
      'sha256', 'fileName', 'previewSha256', 'previewMediaType', 'projectId', 'sizes']);
    if (extra.length > 0) return reply.code(400).send({ error: `unknown field(s): ${extra.join(', ')}` });
    const read = readFields([
      { key: 'name', column: 'name', kind: 'text', max: 120, required: true },
      { key: 'garment', column: 'garment', kind: 'enum', options: GARMENTS, required: true },
      { key: 'versionLabel', column: 'version_label', kind: 'text', max: 20 },
      { key: 'note', column: 'note', kind: 'text', max: 1000 },
      { key: 'fileName', column: 'file_name', kind: 'text', max: 200, required: true },
      { key: 'sizes', column: 'sizes', kind: 'text', max: 40 },
    ], body, 'create');
    if ('error' in read) return reply.code(400).send({ error: read.error });
    const projectId = projectIdOf(request.query);
    if (projectId === null) return reply.code(400).send({ error: 'projectId query parameter is required for an upload' });
    if (!(await exists(tx, 'projects', projectId))) return reply.code(404).send({ error: 'project not found' });
    /* The production a pattern is FOR; the upload's own production when not named (the Working-on one). */
    const forProject = body['projectId'] ?? projectId;
    if (typeof forProject !== 'string' || !UUID.test(forProject)) return reply.code(400).send({ error: 'projectId must be a uuid' });
    if (forProject !== projectId && !(await exists(tx, 'projects', forProject))) return reply.code(404).send({ error: 'project not found' });
    for (const key of ['vendorId', 'characterId'] as const) {
      const v = body[key];
      if (v === undefined || v === null) continue;
      if (typeof v !== 'string' || !UUID.test(v)) return reply.code(400).send({ error: `${key} must be a uuid` });
      if (!(await exists(tx, key === 'vendorId' ? 'vendors' : 'characters', v))) {
        return reply.code(404).send({ error: `${key === 'vendorId' ? 'vendor' : 'character'} not found` });
      }
    }
    const sha = body['sha256'];
    if (typeof sha !== 'string' || !SHA256.test(sha.toLowerCase())) return reply.code(400).send({ error: 'sha256 must be a 64-character hex digest' });
    const key = storageKeyFor(membership.orgId, projectId, sha.toLowerCase());
    const head = await storage.head(key);
    if (head === null) return reply.code(409).send({ error: 'the uploaded file is not readable — try the upload again' });
    if (head.size > MAX_PATTERN_BYTES) return reply.code(400).send({ error: `the file is ${head.size} bytes; up to ${MAX_PATTERN_BYTES} are accepted` });
    const mediaType = patternType(read.values.get('file_name') as string, (await storage.get(key)).slice(0, 1024));
    if (mediaType === null) {
      return reply.code(400).send({ error: 'a pattern must be a PDF, DXF, SVG, PNG or JPEG, and its contents must match its extension' });
    }
    let preview: { storageKey: string; sha256: string; mediaType: string; byteSize: number } | null = null;
    if (body['previewSha256'] !== undefined) {
      const attached = await attachImage(tx, storage, membership.orgId, projectId,
        { sha256: body['previewSha256'], mediaType: body['previewMediaType'] });
      if ('error' in attached) return reply.code(attached.status).send({ error: attached.error });
      preview = attached.image;
    }
    const [row] = await tx<{ id: string }[]>`
      insert into patterns (org_id, name, garment, version_label, vendor_id, character_id, file_storage_key, file_sha256,
        file_media_type, file_byte_size, file_name, preview_storage_key, preview_sha256, preview_media_type, preview_byte_size,
        note, project_id, sizes, created_by)
      values (${membership.orgId}::uuid, ${read.values.get('name') as string}, ${read.values.get('garment') as string},
        ${(read.values.get('version_label') ?? null) as string | null}, ${(body['vendorId'] ?? null) as string | null},
        ${(body['characterId'] ?? null) as string | null}, ${key}, ${sha.toLowerCase()}, ${mediaType}, ${head.size},
        ${read.values.get('file_name') as string}, ${preview?.storageKey ?? null}, ${preview?.sha256 ?? null},
        ${preview?.mediaType ?? null}, ${preview?.byteSize ?? null}, ${(read.values.get('note') ?? null) as string | null},
        ${forProject}::uuid, ${(read.values.get('sizes') ?? null) as string | null}, ${membership.userId}::uuid)
      returning id`;
    if (row === undefined) throw new Error('impossible: the pattern insert returned no row');
    /*
     * ATTACHED FOR A WORKSHOP, IT IS SENT (preview25 `tpAddPattern`): a request
     * of kind `pattern` in this same transaction, asking for the code in every
     * message. Without a workshop it is a library row, and nothing is sent.
     */
    const vendorFor = body['vendorId'] ?? null;
    if (typeof vendorFor === 'string') {
      const code = patternCode(row.id);
      const [names] = await tx<{ title: string; character: string | null }[]>`
        select p.title, (select canonical_name from characters where id = ${(body['characterId'] ?? null) as string | null}::uuid) as character
        from projects p where p.id = ${forProject}::uuid`;
      const what = read.values.get('name') as string;
      const items: NewItem[] = [{ kind: 'pattern', refId: row.id }];
      if (typeof body['characterId'] === 'string') items.push({ kind: 'character', characterId: body['characterId'] });
      try {
        await writeRequest(tx, {
          orgId: membership.orgId, projectId: forProject, vendorId: vendorFor, kind: 'pattern',
          subject: `Pattern ${code} — ${what}`, note: `Please quote ${code} in every message about it.`,
          author: { kind: 'member', userId: membership.userId }, items,
          message: `Pattern ${code} attached for ${names?.title ?? 'this production'}${names?.character == null ? '' : ` · ${names.character}`}. `
            + `Please quote ${code} in every message about it.`,
        });
      } catch (error) {
        if (error instanceof MessageTooLong) return reply.code(400).send({ error: error.message });
        throw error;
      }
    }
    const [created] = await tx.unsafe<PatternRow[]>(`${PATTERN_SELECT} where p.id = $1::uuid`, [row.id]);
    if (created === undefined) throw new Error('impossible: the pattern was inserted and is not readable');
    return reply.code(201).send({ pattern: toPattern(created, storage) });
  }));

  app.delete('/v1/patterns/:id', orgRoute(async ({ tx, request, reply }) => {
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) return reply.code(400).send({ error: 'pattern id must be a uuid' });
    const rows = await tx<{ id: string }[]>`delete from patterns where id = ${id}::uuid returning id`;
    if (rows.length === 0) return reply.code(404).send({ error: 'pattern not found' });
    return reply.code(204).send(undefined);
  }));

  app.get('/v1/patterns/:id/file', orgRoute(async ({ tx, request, reply }) => {
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) return reply.code(400).send({ error: 'pattern id must be a uuid' });
    const [p] = await tx<{ file_storage_key: string; file_name: string; file_media_type: string }[]>`
      select file_storage_key, file_name, file_media_type from patterns where id = ${id}::uuid`;
    if (p === undefined) return reply.code(404).send({ error: 'pattern not found' });
    const bytes = await storage.get(p.file_storage_key);
    reply.header('content-type', p.file_media_type);
    reply.header('content-disposition', `attachment; filename="${p.file_name.replace(/[^A-Za-z0-9 ._-]/g, '_')}"`);
    reply.header('x-content-type-options', 'nosniff');
    reply.header('content-security-policy', "default-src 'none'; sandbox");
    return reply.code(200).send(Buffer.from(bytes));
  }));

  /* ── material requests ── */

  const REQUEST_SELECT = `
    select r.id, r.project_id, r.vendor_id, v.name as vendor_name, r.title, r.character_id, c.canonical_name as character_name,
           r.scene_key, r.quantity, r.urgency, r.spec, r.status, r.created_at, r.direction, r.unit, r.supplier_name,
           (select count(*) from library_items li where li.request_id = r.id)::text as photo_count,
           (select li.storage_key from library_items li where li.request_id = r.id and li.storage_key is not null
              order by li.created_at asc, li.id asc limit 1) as photo_key,
           u.display_name as who, u.email
    from material_requests r join vendors v on v.id = r.vendor_id
    left join characters c on c.id = r.character_id left join users u on u.id = r.created_by`;
  const toRequest = (r: Record<string, unknown>) => ({
    id: r['id'], projectId: r['project_id'], vendorId: r['vendor_id'], vendorName: r['vendor_name'], title: r['title'],
    characterId: r['character_id'], characterName: r['character_name'], sceneKey: r['scene_key'], quantity: r['quantity'],
    urgency: r['urgency'], spec: r['spec'], status: r['status'], photoCount: Number(r['photo_count']),
    /** Which list (0113): "we are sending" or "tailor to arrange". */
    direction: r['direction'], unit: r['unit'], supplierName: r['supplier_name'],
    imageUrl: r['photo_key'] === null ? null : storage.presignDownload(r['photo_key'] as string).url,
    createdAt: iso(r['created_at'] as Date | string), createdBy: (r['who'] as string | null) ?? r['email'],
  });

  app.get('/v1/projects/:id/material-requests', orgRoute(async ({ tx, request, reply }) => {
    const projectId = (request.params as { id: string }).id;
    if (!UUID.test(projectId)) return reply.code(400).send({ error: 'project id must be a uuid' });
    if (!(await exists(tx, 'projects', projectId))) return reply.code(404).send({ error: 'project not found' });
    const vendorId = (request.query as { vendorId?: string }).vendorId;
    if (vendorId !== undefined && !UUID.test(vendorId)) return reply.code(400).send({ error: 'vendorId must be a uuid' });
    const rows = await tx.unsafe<Record<string, unknown>[]>(
      `${REQUEST_SELECT} where r.project_id = $1::uuid ${vendorId === undefined ? '' : 'and r.vendor_id = $2::uuid'}
       order by r.created_at desc, r.id desc`, (vendorId === undefined ? [projectId] : [projectId, vendorId]) as never[]);
    return { requests: rows.map(toRequest), count: rows.length, open: rows.filter((r) => r['status'] === 'open').length };
  }));

  app.post('/v1/projects/:id/material-requests', orgRoute(async ({ tx, membership, request, reply }) => {
    const projectId = (request.params as { id: string }).id;
    if (!UUID.test(projectId)) return reply.code(400).send({ error: 'project id must be a uuid' });
    const body = (request.body ?? {}) as Record<string, unknown>;
    const extra = unknownFields(body, ['vendorId', 'title', 'characterId', 'sceneKey', 'quantity', 'urgency', 'spec',
      'direction', 'unit', 'supplierName']);
    if (extra.length > 0) return reply.code(400).send({ error: `unknown field(s): ${extra.join(', ')}` });
    const read = readFields([
      { key: 'title', column: 'title', kind: 'text', max: 200, required: true },
      { key: 'quantity', column: 'quantity', kind: 'text', max: 60 },
      { key: 'urgency', column: 'urgency', kind: 'enum', options: ['standard', 'priority', 'urgent'] },
      { key: 'spec', column: 'spec', kind: 'text', max: 2000 },
      // Required, with no default: every writer says which list (0113).
      { key: 'direction', column: 'direction', kind: 'enum', options: ['send', 'arrange'], required: true },
      { key: 'unit', column: 'unit', kind: 'text', max: 20 },
      { key: 'supplierName', column: 'supplier_name', kind: 'text', max: 120 },
    ], body, 'create');
    if ('error' in read) return reply.code(400).send({ error: read.error });
    const vendorId = body['vendorId'];
    if (typeof vendorId !== 'string' || !UUID.test(vendorId)) return reply.code(400).send({ error: 'vendorId must be a uuid' });
    const sceneKey = body['sceneKey'] ?? null;
    if (sceneKey !== null && (typeof sceneKey !== 'string' || !SCENE_KEY.test(sceneKey))) {
      return reply.code(400).send({ error: 'sceneKey must be a derived scene key (p:, m: or a:), never a scene row id' });
    }
    const characterId = body['characterId'] ?? null;
    if (characterId !== null && (typeof characterId !== 'string' || !UUID.test(characterId))) {
      return reply.code(400).send({ error: 'characterId must be a uuid' });
    }
    if (!(await exists(tx, 'projects', projectId))) return reply.code(404).send({ error: 'project not found' });
    if (!(await exists(tx, 'vendors', vendorId))) return reply.code(404).send({ error: 'vendor not found' });
    if (characterId !== null && !(await exists(tx, 'characters', characterId as string, `and project_id = '${projectId}'::uuid`))) {
      return reply.code(404).send({ error: 'character not found in this production' });
    }
    const [row] = await tx<{ id: string }[]>`
      insert into material_requests (org_id, project_id, vendor_id, title, direction, unit, supplier_name, character_id,
        scene_key, quantity, urgency, spec, created_by)
      values (${membership.orgId}::uuid, ${projectId}::uuid, ${vendorId}::uuid, ${read.values.get('title') as string},
        ${read.values.get('direction') as string}, ${(read.values.get('unit') ?? null) as string | null},
        ${(read.values.get('supplier_name') ?? null) as string | null},
        ${characterId as string | null}, ${sceneKey as string | null}, ${(read.values.get('quantity') ?? null) as string | null},
        ${(read.values.get('urgency') as string | undefined) ?? 'standard'}, ${(read.values.get('spec') ?? null) as string | null},
        ${membership.userId}::uuid)
      returning id`;
    const [created] = await tx.unsafe<Record<string, unknown>[]>(`${REQUEST_SELECT} where r.id = $1::uuid`, [row?.id ?? '']);
    if (created === undefined) throw new Error('impossible: the request was inserted and is not readable');
    return reply.code(201).send({ request: toRequest(created) });
  }));

  app.patch('/v1/material-requests/:id', orgRoute(async ({ tx, request, reply }) => {
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) return reply.code(400).send({ error: 'request id must be a uuid' });
    const projectId = projectIdOf(request.query);
    if (projectId === null) return reply.code(400).send({ error: 'projectId query parameter is required' });
    const body = (request.body ?? {}) as Record<string, unknown>;
    const extra = unknownFields(body, ['status', 'title', 'quantity', 'urgency', 'spec', 'unit', 'supplierName']);
    if (extra.length > 0) return reply.code(400).send({ error: `unknown field(s): ${extra.join(', ')}` });
    const read = readFields([
      { key: 'status', column: 'status', kind: 'enum', options: ['open', 'approved', 'ordered', 'received', 'cancelled'], required: true },
      { key: 'title', column: 'title', kind: 'text', max: 200, required: true },
      { key: 'quantity', column: 'quantity', kind: 'text', max: 60 },
      { key: 'urgency', column: 'urgency', kind: 'enum', options: ['standard', 'priority', 'urgent'], required: true },
      { key: 'spec', column: 'spec', kind: 'text', max: 2000 },
      { key: 'unit', column: 'unit', kind: 'text', max: 20 },
      { key: 'supplierName', column: 'supplier_name', kind: 'text', max: 120 },
    ], body, 'update');
    if ('error' in read) return reply.code(400).send({ error: read.error });
    if (read.values.size === 0) return reply.code(400).send({ error: 'nothing to change' });
    if (!(await exists(tx, 'material_requests', id, `and project_id = '${projectId}'::uuid`))) {
      return reply.code(404).send({ error: 'request not found' });
    }
    const sets: string[] = [];
    const values: unknown[] = [];
    for (const [column, value] of read.values) { values.push(value); sets.push(`"${column}" = $${values.length}`); }
    values.push(id);
    await tx.unsafe(`update material_requests set ${sets.join(', ')}, updated_at = now() where id = $${values.length}::uuid`, values as never[]);
    const [updated] = await tx.unsafe<Record<string, unknown>[]>(`${REQUEST_SELECT} where r.id = $1::uuid`, [id]);
    return { request: updated === undefined ? null : toRequest(updated) };
  }));

  /* ── the team thread about a vendor ── */

  const threadFor = async (tx: OrgTx, orgId: string, userId: string, vendorId: string): Promise<string> => {
    const [found] = await tx<{ id: string }[]>`select id from message_threads where kind = 'vendor' and vendor_id = ${vendorId}::uuid`;
    if (found !== undefined) return found.id;
    const [made] = await tx<{ id: string }[]>`
      insert into message_threads (org_id, kind, vendor_id, created_by) values (${orgId}::uuid, 'vendor', ${vendorId}::uuid, ${userId}::uuid)
      on conflict (vendor_id) where kind = 'vendor' do update set kind = excluded.kind
      returning id`;
    if (made === undefined) throw new Error('impossible: the thread upsert returned no row');
    return made.id;
  };

  app.get('/v1/vendors/:id/thread', orgRoute(async ({ tx, membership, request, reply }) => {
    const vendorId = (request.params as { id: string }).id;
    if (!UUID.test(vendorId)) return reply.code(400).send({ error: 'vendor id must be a uuid' });
    if (!(await exists(tx, 'vendors', vendorId))) return reply.code(404).send({ error: 'vendor not found' });
    const [thread] = await tx<{ id: string }[]>`select id from message_threads where kind = 'vendor' and vendor_id = ${vendorId}::uuid`;
    if (thread === undefined) return { threadId: null, messages: [] };
    const rows = await tx<{
      id: string; body: string; created_at: Date | string; created_by: string; who: string | null; email: string;
      request_id: string | null; request_title: string | null; character_name: string | null; scene_key: string | null;
      image_storage_key: string | null;
    }[]>`
      select m.id, m.body, m.created_at, m.created_by, u.display_name as who, u.email, m.request_id,
             r.title as request_title, c.canonical_name as character_name, r.scene_key, m.image_storage_key
      from messages m left join users u on u.id = m.created_by
      left join material_requests r on r.id = m.request_id left join characters c on c.id = r.character_id
      where m.thread_id = ${thread.id}::uuid order by m.created_at asc, m.id asc limit 500`;
    return {
      threadId: thread.id,
      messages: rows.map((m) => ({
        id: m.id, body: m.body, createdAt: iso(m.created_at), author: m.who ?? m.email, mine: m.created_by === membership.userId,
        request: m.request_id === null ? null : { id: m.request_id, title: m.request_title, characterName: m.character_name, sceneKey: m.scene_key },
        imageUrl: m.image_storage_key === null ? null : storage.presignDownload(m.image_storage_key).url,
      })),
    };
  }));

  app.post('/v1/vendors/:id/thread/messages', orgRoute(async ({ tx, membership, request, reply }) => {
    const vendorId = (request.params as { id: string }).id;
    if (!UUID.test(vendorId)) return reply.code(400).send({ error: 'vendor id must be a uuid' });
    const body = (request.body ?? {}) as Record<string, unknown>;
    const extra = unknownFields(body, ['body', 'requestId', 'sha256', 'mediaType']);
    if (extra.length > 0) return reply.code(400).send({ error: `unknown field(s): ${extra.join(', ')}` });
    const read = readFields([{ key: 'body', column: 'body', kind: 'text', max: 4000, required: true }], body, 'create');
    if ('error' in read) return reply.code(400).send({ error: read.error });
    if (!(await exists(tx, 'vendors', vendorId))) return reply.code(404).send({ error: 'vendor not found' });
    const requestId = body['requestId'] ?? null;
    if (requestId !== null) {
      if (typeof requestId !== 'string' || !UUID.test(requestId)) return reply.code(400).send({ error: 'requestId must be a uuid' });
      if (!(await exists(tx, 'material_requests', requestId, `and vendor_id = '${vendorId}'::uuid`))) {
        return reply.code(404).send({ error: 'request not found for this vendor' });
      }
    }
    let image: { storageKey: string; sha256: string; mediaType: string; byteSize: number } | null = null;
    if (body['sha256'] !== undefined) {
      const attached = await attachImage(tx, storage, membership.orgId, projectIdOf(request.query), body);
      if ('error' in attached) return reply.code(attached.status).send({ error: attached.error });
      image = attached.image;
    }
    const threadId = await threadFor(tx, membership.orgId, membership.userId, vendorId);
    await tx`
      insert into messages (org_id, thread_id, body, request_id, image_storage_key, image_sha256, image_media_type, image_byte_size, created_by)
      values (${membership.orgId}::uuid, ${threadId}::uuid, ${read.values.get('body') as string}, ${requestId as string | null},
        ${image?.storageKey ?? null}, ${image?.sha256 ?? null}, ${image?.mediaType ?? null}, ${image?.byteSize ?? null},
        ${membership.userId}::uuid)`;
    return reply.code(201).send({ threadId });
  }));

  /* ── inventory ── */

  app.get('/v1/inventory', orgRoute(async ({ tx, request, reply }) => {
    const q = request.query as { vendorId?: string; dispatchVendorId?: string; list?: string };
    const vendorId = q.vendorId;
    if (vendorId !== undefined && !UUID.test(vendorId)) return reply.code(400).send({ error: 'vendorId must be a uuid' });
    if (q.dispatchVendorId !== undefined && !UUID.test(q.dispatchVendorId)) return reply.code(400).send({ error: 'dispatchVendorId must be a uuid' });
    if (q.list !== undefined && q.list !== 'have') return reply.code(400).send({ error: 'list must be have' });
    /*
     * Three views of one table (0113): held at a workshop (`vendorId`), earmarked
     * for or sent to a workshop (`dispatchVendorId`), and what we hold ourselves
     * and have earmarked for nobody (`list=have`).
     */
    const clauses: string[] = [];
    const params: unknown[] = [];
    if (vendorId !== undefined) { params.push(vendorId); clauses.push(`i.vendor_id = $${params.length}::uuid`); }
    if (q.dispatchVendorId !== undefined) { params.push(q.dispatchVendorId); clauses.push(`i.dispatch_vendor_id = $${params.length}::uuid`); }
    if (q.list === 'have') clauses.push('i.vendor_id is null and i.dispatch_vendor_id is null');
    const rows = await tx.unsafe<Record<string, unknown>[]>(
      `${INVENTORY_SELECT} ${clauses.length === 0 ? '' : `where ${clauses.join(' and ')}`} order by i.name asc, i.id asc`,
      params as never[]);
    const items = rows.map((r) => toInventory(r, storage));
    return { items, count: items.length };
  }));

  app.post('/v1/inventory', orgRoute(async ({ tx, membership, request, reply }) => {
    const body = (request.body ?? {}) as Record<string, unknown>;
    const extra = unknownFields(body, [...INVENTORY_FIELDS.map((f) => f.key), 'onHand', 'received', 'reorderLevel', 'vendorId',
      'dispatchVendorId', 'sha256', 'mediaType']);
    if (extra.length > 0) return reply.code(400).send({ error: `unknown field(s): ${extra.join(', ')}` });
    const read = readFields(INVENTORY_FIELDS, body, 'create');
    if ('error' in read) return reply.code(400).send({ error: read.error });
    const quantities = readQuantities(body);
    if (typeof quantities === 'string') return reply.code(400).send({ error: quantities });
    const vendorId = body['vendorId'] ?? null;
    const dispatchVendorId = body['dispatchVendorId'] ?? null;
    if (vendorId !== null && dispatchVendorId !== null) {
      return reply.code(400).send({ error: 'an item is either held at a workshop or earmarked for one, not both' });
    }
    for (const [key, v] of [['vendorId', vendorId], ['dispatchVendorId', dispatchVendorId]] as const) {
      if (v === null) continue;
      if (typeof v !== 'string' || !UUID.test(v)) return reply.code(400).send({ error: `${key} must be a uuid` });
      if (!(await exists(tx, 'vendors', v))) return reply.code(404).send({ error: 'vendor not found' });
    }
    // "Add to: we're sending" earmarks the item for that workshop (0113); it is sent with the next dispatch.
    const columns = ['org_id', 'created_by', 'vendor_id', 'dispatch_vendor_id'];
    const values: unknown[] = [membership.orgId, membership.userId, vendorId, dispatchVendorId];
    for (const [c, v] of [...read.values, ...quantities]) { columns.push(c); values.push(v); }
    if (body['sha256'] !== undefined) {
      const attached = await attachImage(tx, storage, membership.orgId, projectIdOf(request.query), body);
      if ('error' in attached) return reply.code(attached.status).send({ error: attached.error });
      columns.push('storage_key', 'sha256', 'media_type', 'byte_size');
      values.push(attached.image.storageKey, attached.image.sha256, attached.image.mediaType, attached.image.byteSize);
    }
    const [row] = await tx.unsafe<{ id: string }[]>(
      `insert into inventory_items (${columns.map((c) => `"${c}"`).join(', ')}) values (${values.map((_, i) => `$${i + 1}`).join(', ')}) returning id`,
      values as never[]);
    const [created] = await tx.unsafe<Record<string, unknown>[]>(`${INVENTORY_SELECT} where i.id = $1::uuid`, [row?.id ?? '']);
    if (created === undefined) throw new Error('impossible: the item was inserted and is not readable');
    return reply.code(201).send({ item: toInventory(created, storage) });
  }));

  app.patch('/v1/inventory/:id', orgRoute(async ({ tx, request, reply }) => {
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) return reply.code(400).send({ error: 'item id must be a uuid' });
    const body = (request.body ?? {}) as Record<string, unknown>;
    const extra = unknownFields(body, [...INVENTORY_FIELDS.map((f) => f.key), 'onHand', 'received', 'reorderLevel']);
    if (extra.length > 0) return reply.code(400).send({ error: `unknown field(s): ${extra.join(', ')}` });
    const read = readFields(INVENTORY_FIELDS, body, 'update');
    if ('error' in read) return reply.code(400).send({ error: read.error });
    const quantities = readQuantities(body);
    if (typeof quantities === 'string') return reply.code(400).send({ error: quantities });
    if (!(await exists(tx, 'inventory_items', id))) return reply.code(404).send({ error: 'item not found' });
    const sets: string[] = [];
    const values: unknown[] = [];
    for (const [c, v] of [...read.values, ...quantities]) { values.push(v); sets.push(`"${c}" = $${values.length}`); }
    if (sets.length === 0) return reply.code(400).send({ error: 'nothing to change' });
    values.push(id);
    await tx.unsafe(`update inventory_items set ${sets.join(', ')}, updated_at = now() where id = $${values.length}::uuid`, values as never[]);
    const [updated] = await tx.unsafe<Record<string, unknown>[]>(`${INVENTORY_SELECT} where i.id = $1::uuid`, [id]);
    return { item: updated === undefined ? null : toInventory(updated, storage) };
  }));

  app.delete('/v1/inventory/:id', orgRoute(async ({ tx, request, reply }) => {
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) return reply.code(400).send({ error: 'item id must be a uuid' });
    const rows = await tx<{ id: string }[]>`delete from inventory_items where id = ${id}::uuid returning id`;
    if (rows.length === 0) return reply.code(404).send({ error: 'item not found' });
    return reply.code(204).send(undefined);
  }));

  /* ── quotes ── */

  app.get('/v1/projects/:id/style-quotes', orgRoute(async ({ tx, request, reply }) => {
    const projectId = (request.params as { id: string }).id;
    if (!UUID.test(projectId)) return reply.code(400).send({ error: 'project id must be a uuid' });
    if (!(await exists(tx, 'projects', projectId))) return reply.code(404).send({ error: 'project not found' });
    const vendorId = (request.query as { vendorId?: string }).vendorId;
    if (vendorId !== undefined && !UUID.test(vendorId)) return reply.code(400).send({ error: 'vendorId must be a uuid' });
    const quotes = vendorId === undefined
      ? await readQuotes(tx, 'q.project_id = $1::uuid', [projectId])
      : await readQuotes(tx, 'q.project_id = $1::uuid and q.vendor_id = $2::uuid', [projectId, vendorId]);
    return { quotes, count: quotes.length };
  }));

  app.post('/v1/projects/:id/style-quotes', orgRoute(async ({ tx, membership, request, reply }) => {
    const projectId = (request.params as { id: string }).id;
    if (!UUID.test(projectId)) return reply.code(400).send({ error: 'project id must be a uuid' });
    const body = (request.body ?? {}) as Record<string, unknown>;
    const extra = unknownFields(body, ['vendorId', 'title', 'changeKey', 'currency']);
    if (extra.length > 0) return reply.code(400).send({ error: `unknown field(s): ${extra.join(', ')}` });
    const read = readFields([{ key: 'title', column: 'title', kind: 'text', max: 200, required: true }], body, 'create');
    if ('error' in read) return reply.code(400).send({ error: read.error });
    const vendorId = body['vendorId'];
    if (typeof vendorId !== 'string' || !UUID.test(vendorId)) return reply.code(400).send({ error: 'vendorId must be a uuid' });
    const currency = body['currency'];
    if (typeof currency !== 'string' || !CURRENCY.test(currency)) return reply.code(400).send({ error: 'currency must be a three-letter code' });
    const changeKey = body['changeKey'] ?? null;
    if (changeKey !== null && (typeof changeKey !== 'string' || !CHANGE_KEY.test(changeKey))) {
      return reply.code(400).send({ error: 'changeKey must be a derived costume key' });
    }
    if (!(await exists(tx, 'projects', projectId))) return reply.code(404).send({ error: 'project not found' });
    if (!(await exists(tx, 'vendors', vendorId))) return reply.code(404).send({ error: 'vendor not found' });
    const [row] = await tx<{ id: string }[]>`
      insert into style_quotes (org_id, project_id, vendor_id, change_key, title, currency, created_by)
      values (${membership.orgId}::uuid, ${projectId}::uuid, ${vendorId}::uuid, ${changeKey as string | null},
        ${read.values.get('title') as string}, ${currency}, ${membership.userId}::uuid) returning id`;
    const [quote] = await readQuotes(tx, 'q.id = $1::uuid', [row?.id ?? '']);
    return reply.code(201).send({ quote });
  }));

  const quoteInProject = async (tx: OrgTx, id: string, projectId: string): Promise<boolean> =>
    exists(tx, 'style_quotes', id, `and project_id = '${projectId}'::uuid`);

  app.patch('/v1/style-quotes/:id', orgRoute(async ({ tx, request, reply }) => {
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) return reply.code(400).send({ error: 'quote id must be a uuid' });
    const projectId = projectIdOf(request.query);
    if (projectId === null) return reply.code(400).send({ error: 'projectId query parameter is required' });
    const body = (request.body ?? {}) as Record<string, unknown>;
    const extra = unknownFields(body, ['title', 'status', 'approvedBudgetMinor']);
    if (extra.length > 0) return reply.code(400).send({ error: `unknown field(s): ${extra.join(', ')}` });
    const read = readFields([
      { key: 'title', column: 'title', kind: 'text', max: 200, required: true },
      { key: 'status', column: 'status', kind: 'enum', options: ['draft', 'under_review', 'approved'], required: true },
    ], body, 'update');
    if ('error' in read) return reply.code(400).send({ error: read.error });
    if ('approvedBudgetMinor' in body) {
      const v = body['approvedBudgetMinor'];
      if (v !== null && (typeof v !== 'number' || !Number.isInteger(v) || v < 0)) {
        return reply.code(400).send({ error: 'approvedBudgetMinor must be a whole number of minor units, or null' });
      }
      read.values.set('approved_budget_minor', v as number | null);
    }
    if (read.values.size === 0) return reply.code(400).send({ error: 'nothing to change' });
    if (!(await quoteInProject(tx, id, projectId))) return reply.code(404).send({ error: 'quote not found' });
    const sets: string[] = [];
    const values: unknown[] = [];
    for (const [c, v] of read.values) { values.push(v); sets.push(`"${c}" = $${values.length}`); }
    values.push(id);
    await tx.unsafe(`update style_quotes set ${sets.join(', ')}, updated_at = now() where id = $${values.length}::uuid`, values as never[]);
    const [quote] = await readQuotes(tx, 'q.id = $1::uuid', [id]);
    return { quote };
  }));

  app.post('/v1/style-quotes/:id/lines', orgRoute(async ({ tx, membership, request, reply }) => {
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) return reply.code(400).send({ error: 'quote id must be a uuid' });
    const projectId = projectIdOf(request.query);
    if (projectId === null) return reply.code(400).send({ error: 'projectId query parameter is required' });
    const read = readQuoteLine((request.body ?? {}) as Record<string, unknown>, 'create');
    if ('error' in read) return reply.code(400).send({ error: read.error });
    if (!(await quoteInProject(tx, id, projectId))) return reply.code(404).send({ error: 'quote not found' });
    const [next] = await tx<{ n: number }[]>`
      select coalesce(max(sort) + 1, 0)::int as n from style_quote_lines where quote_id = ${id}::uuid`;
    const columns = ['org_id', 'created_by', 'quote_id', 'sort'];
    const values: unknown[] = [membership.orgId, membership.userId, id, next?.n ?? 0];
    for (const [c, v] of read.values) { columns.push(c); values.push(v); }
    await tx.unsafe(`insert into style_quote_lines (${columns.map((c) => `"${c}"`).join(', ')}) values (${values.map((_, i) => `$${i + 1}`).join(', ')})`,
      values as never[]);
    await tx`update style_quotes set updated_at = now() where id = ${id}::uuid`;
    const [quote] = await readQuotes(tx, 'q.id = $1::uuid', [id]);
    return reply.code(201).send({ quote });
  }));

  app.patch('/v1/style-quotes/:id/lines/:lineId', orgRoute(async ({ tx, request, reply }) => {
    const { id, lineId } = request.params as { id: string; lineId: string };
    if (!UUID.test(id) || !UUID.test(lineId)) return reply.code(400).send({ error: 'ids must be uuids' });
    const projectId = projectIdOf(request.query);
    if (projectId === null) return reply.code(400).send({ error: 'projectId query parameter is required' });
    if (!(await quoteInProject(tx, id, projectId))) return reply.code(404).send({ error: 'quote not found' });
    const [line] = await tx<{ hours: string | null; rate_minor: string | null; amount_minor: string; section: string; label: string }[]>`
      select hours::text, rate_minor::text, amount_minor::text, section, label from style_quote_lines
      where id = ${lineId}::uuid and quote_id = ${id}::uuid`;
    if (line === undefined) return reply.code(404).send({ error: 'line not found' });
    // Merge onto the stored line so hours × rate is checked against what the line will hold.
    const merged = {
      section: line.section, label: line.label,
      hours: line.hours === null ? null : Number(line.hours), rateMinor: line.rate_minor === null ? null : Number(line.rate_minor),
      ...((request.body ?? {}) as Record<string, unknown>),
    };
    if (!('amountMinor' in (request.body as object ?? {})) && (merged.hours === null || merged.rateMinor === null)) {
      (merged as Record<string, unknown>)['amountMinor'] = Number(line.amount_minor);
    }
    const read = readQuoteLine(merged, 'create');
    if ('error' in read) return reply.code(400).send({ error: read.error });
    const sets: string[] = [];
    const values: unknown[] = [];
    for (const [c, v] of read.values) { values.push(v); sets.push(`"${c}" = $${values.length}`); }
    values.push(lineId);
    await tx.unsafe(`update style_quote_lines set ${sets.join(', ')} where id = $${values.length}::uuid`, values as never[]);
    await tx`update style_quotes set updated_at = now() where id = ${id}::uuid`;
    const [quote] = await readQuotes(tx, 'q.id = $1::uuid', [id]);
    return { quote };
  }));

  app.delete('/v1/style-quotes/:id/lines/:lineId', orgRoute(async ({ tx, request, reply }) => {
    const { id, lineId } = request.params as { id: string; lineId: string };
    if (!UUID.test(id) || !UUID.test(lineId)) return reply.code(400).send({ error: 'ids must be uuids' });
    const projectId = projectIdOf(request.query);
    if (projectId === null) return reply.code(400).send({ error: 'projectId query parameter is required' });
    if (!(await quoteInProject(tx, id, projectId))) return reply.code(404).send({ error: 'quote not found' });
    const rows = await tx<{ id: string }[]>`delete from style_quote_lines where id = ${lineId}::uuid and quote_id = ${id}::uuid returning id`;
    if (rows.length === 0) return reply.code(404).send({ error: 'line not found' });
    const [quote] = await readQuotes(tx, 'q.id = $1::uuid', [id]);
    return { quote };
  }));

  /* ── couriers ── */

  const COURIER_FIELDS: readonly Field[] = [
    { key: 'name', column: 'name', kind: 'text', max: 80, required: true },
    { key: 'service', column: 'service', kind: 'text', max: 80 },
    { key: 'usualDays', column: 'usual_days', kind: 'text', max: 40 },
    { key: 'trackingUrlPattern', column: 'tracking_url_pattern', kind: 'https', max: 300 },
    { key: 'note', column: 'note', kind: 'text', max: 1000 },
  ];
  const readCourier = (body: Record<string, unknown>, mode: 'create' | 'update') => {
    const extra = unknownFields(body, [...COURIER_FIELDS.map((f) => f.key), 'usualCostMinor', 'currency']);
    if (extra.length > 0) return fail(400, `unknown field(s): ${extra.join(', ')}`);
    const read = readFields(COURIER_FIELDS, body, mode);
    if ('error' in read) return fail(400, read.error);
    const pattern = read.values.get('tracking_url_pattern');
    if (typeof pattern === 'string' && !pattern.includes('{ref}')) {
      return fail(400, 'trackingUrlPattern must contain {ref}, where the tracking reference goes');
    }
    if ('usualCostMinor' in body || 'currency' in body) {
      const cost = body['usualCostMinor'] ?? null;
      const currency = body['currency'] ?? null;
      if ((cost === null) !== (currency === null)) return fail(400, 'a usual cost needs its currency, and a currency needs a cost');
      if (cost !== null && (typeof cost !== 'number' || !Number.isInteger(cost) || cost < 0)) return fail(400, 'usualCostMinor must be a whole number of minor units');
      if (currency !== null && (typeof currency !== 'string' || !CURRENCY.test(currency))) return fail(400, 'currency must be a three-letter code');
      read.values.set('usual_cost_minor', cost as number | null);
      read.values.set('currency', currency as string | null);
    }
    return read;
  };

  app.get('/v1/couriers', orgRoute(async ({ tx, request }) => {
    const projectId = projectIdOf(request.query);
    const rows = await tx<{
      id: string; name: string; service: string | null; usual_days: string | null; usual_cost_minor: string | null;
      currency: string | null; tracking_url_pattern: string | null; note: string | null; on_time: string; on_time_of: string;
      created_at: Date | string; who: string | null; email: string;
    }[]>`
      select c.id, c.name, c.service, c.usual_days, c.usual_cost_minor::text, c.currency, c.tracking_url_pattern, c.note,
             (select count(*) from shipments s where s.courier_id = c.id and s.status = 'delivered' and s.due_on is not null
                and s.delivered_on <= s.due_on and (${projectId}::uuid is null or s.project_id = ${projectId}::uuid))::text as on_time,
             (select count(*) from shipments s where s.courier_id = c.id and s.status = 'delivered' and s.due_on is not null
                and (${projectId}::uuid is null or s.project_id = ${projectId}::uuid))::text as on_time_of,
             c.created_at, u.display_name as who, u.email
      from couriers c left join users u on u.id = c.created_by order by c.name asc, c.id asc`;
    return {
      couriers: rows.map((c) => ({
        id: c.id, name: c.name, service: c.service, usualDays: c.usual_days,
        usualCostMinor: c.usual_cost_minor === null ? null : Number(c.usual_cost_minor), currency: c.currency,
        trackingUrlPattern: c.tracking_url_pattern, note: c.note,
        /** N of M over this production's delivered shipments that had a due date. Null when there are none. */
        onTime: Number(c.on_time_of) === 0 ? null : { n: Number(c.on_time), of: Number(c.on_time_of) },
        createdAt: iso(c.created_at), createdBy: c.who ?? c.email,
      })),
      count: rows.length,
    };
  }));

  app.post('/v1/couriers', orgRoute(async ({ tx, membership, request, reply }) => {
    const read = readCourier((request.body ?? {}) as Record<string, unknown>, 'create');
    if ('error' in read) return reply.code(read.status).send({ error: read.error });
    const columns = ['org_id', 'created_by'];
    const values: unknown[] = [membership.orgId, membership.userId];
    for (const [c, v] of read.values) { columns.push(c); values.push(v); }
    const [row] = await tx.unsafe<{ id: string }[]>(
      `insert into couriers (${columns.map((c) => `"${c}"`).join(', ')}) values (${values.map((_, i) => `$${i + 1}`).join(', ')}) returning id`,
      values as never[]);
    return reply.code(201).send({ id: row?.id });
  }));

  app.patch('/v1/couriers/:id', orgRoute(async ({ tx, request, reply }) => {
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) return reply.code(400).send({ error: 'courier id must be a uuid' });
    const read = readCourier((request.body ?? {}) as Record<string, unknown>, 'update');
    if ('error' in read) return reply.code(read.status).send({ error: read.error });
    if (!(await exists(tx, 'couriers', id))) return reply.code(404).send({ error: 'courier not found' });
    const sets: string[] = [];
    const values: unknown[] = [];
    for (const [c, v] of read.values) { values.push(v); sets.push(`"${c}" = $${values.length}`); }
    if (sets.length === 0) return reply.code(400).send({ error: 'nothing to change' });
    values.push(id);
    await tx.unsafe(`update couriers set ${sets.join(', ')}, updated_at = now() where id = $${values.length}::uuid`, values as never[]);
    return { ok: true };
  }));

  app.delete('/v1/couriers/:id', orgRoute(async ({ tx, request, reply }) => {
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) return reply.code(400).send({ error: 'courier id must be a uuid' });
    const rows = await tx<{ id: string }[]>`delete from couriers where id = ${id}::uuid returning id`;
    if (rows.length === 0) return reply.code(404).send({ error: 'courier not found' });
    return reply.code(204).send(undefined);
  }));

  /* ── shipments ── */

  app.get('/v1/projects/:id/shipments', orgRoute(async ({ tx, request, reply }) => {
    const projectId = (request.params as { id: string }).id;
    if (!UUID.test(projectId)) return reply.code(400).send({ error: 'project id must be a uuid' });
    if (!(await exists(tx, 'projects', projectId))) return reply.code(404).send({ error: 'project not found' });
    const vendorId = (request.query as { vendorId?: string }).vendorId;
    if (vendorId !== undefined && !UUID.test(vendorId)) return reply.code(400).send({ error: 'vendorId must be a uuid' });
    const rows = await tx.unsafe<Record<string, unknown>[]>(
      `${SHIPMENT_SELECT} where s.project_id = $1::uuid ${vendorId === undefined ? '' : 'and s.vendor_id = $2::uuid'}
       order by coalesce(s.shipped_on, s.created_at::date) desc, s.id desc`,
      (vendorId === undefined ? [projectId] : [projectId, vendorId]) as never[]);
    /*
     * "Courier spend this month · average per shipment", per currency, from the
     * rows: shipments with a cost, shipped (or recorded) this calendar month and
     * not cancelled. Never added across two currencies.
     */
    const [spend] = await tx<{ totals: { currency: string; total: string; n: string }[] | null }[]>`
      select json_agg(json_build_object('currency', t.currency, 'total', t.total::text, 'n', t.n::text) order by t.currency) as totals
      from (select s.currency, sum(s.cost_minor) as total, count(*) as n from shipments s
            where s.project_id = ${projectId}::uuid and s.cost_minor is not null and s.status <> 'cancelled'
              and date_trunc('month', coalesce(s.shipped_on, s.created_at::date)) = date_trunc('month', current_date)
            group by s.currency) t`;
    return {
      shipments: rows.map(toShipment),
      count: rows.length,
      thisMonth: (spend?.totals ?? []).map((t) => ({
        currency: t.currency, totalMinor: Number(t.total), shipments: Number(t.n),
        averageMinor: Math.round(Number(t.total) / Number(t.n)),
      })),
    };
  }));

  const SHIPMENT_FIELDS: readonly Field[] = [
    { key: 'title', column: 'title', kind: 'text', max: 200, required: true },
    { key: 'fromLabel', column: 'from_label', kind: 'text', max: 120, required: true },
    { key: 'toLabel', column: 'to_label', kind: 'text', max: 120, required: true },
    { key: 'trackingRef', column: 'tracking_ref', kind: 'text', max: 80 },
    { key: 'status', column: 'status', kind: 'enum', options: ['pickup_pending', 'in_transit', 'delivered', 'cancelled'] },
    { key: 'shippedOn', column: 'shipped_on', kind: 'date' },
    { key: 'dueOn', column: 'due_on', kind: 'date' },
    { key: 'deliveredOn', column: 'delivered_on', kind: 'date' },
    { key: 'pickupOn', column: 'pickup_on', kind: 'date' },
    { key: 'pickupSlot', column: 'pickup_slot', kind: 'text', max: 40 },
    { key: 'pickupAddress', column: 'pickup_address', kind: 'text', max: 300 },
    { key: 'deliverAddress', column: 'deliver_address', kind: 'text', max: 300 },
  ];

  const readShipment = async (tx: OrgTx, body: Record<string, unknown>, mode: 'create' | 'update') => {
    const extra = unknownFields(body, [...SHIPMENT_FIELDS.map((f) => f.key), 'vendorId', 'courierId', 'purchaseOrderId', 'costMinor', 'currency',
      'lengthCm', 'widthCm', 'heightCm', 'weightKg']);
    if (extra.length > 0) return fail(400, `unknown field(s): ${extra.join(', ')}`);
    const read = readFields(SHIPMENT_FIELDS, body, mode);
    if ('error' in read) return fail(400, read.error);
    // The box (0113): centimetres to one decimal, kilograms to two; null clears.
    for (const [key, column, places] of [['lengthCm', 'length_cm', 1], ['widthCm', 'width_cm', 1], ['heightCm', 'height_cm', 1],
      ['weightKg', 'weight_kg', 2]] as const) {
      if (!(key in body)) continue;
      const v = body[key];
      if (v === null) { read.values.set(column, null); continue; }
      if (typeof v !== 'number' || !(v >= 0) || v > 9999) return fail(400, `${key} must be a number from 0 to 9999`);
      read.values.set(column, Math.round(v * 10 ** places) / 10 ** places);
    }
    for (const [key, column, table] of [['vendorId', 'vendor_id', 'vendors'], ['courierId', 'courier_id', 'couriers'],
      ['purchaseOrderId', 'purchase_order_id', 'purchase_orders']] as const) {
      if (!(key in body)) continue;
      const v = body[key];
      if (v === null) { read.values.set(column, null); continue; }
      if (typeof v !== 'string' || !UUID.test(v)) return fail(400, `${key} must be a uuid`);
      if (!(await exists(tx, table, v))) return fail(404, `${key.replace('Id', '')} not found`);
      read.values.set(column, v);
    }
    if ('costMinor' in body || 'currency' in body) {
      const cost = body['costMinor'] ?? null;
      const currency = body['currency'] ?? null;
      if ((cost === null) !== (currency === null)) return fail(400, 'a cost needs its currency, and a currency needs a cost');
      if (cost !== null && (typeof cost !== 'number' || !Number.isInteger(cost) || cost < 0)) return fail(400, 'costMinor must be a whole number of minor units');
      if (currency !== null && (typeof currency !== 'string' || !CURRENCY.test(currency))) return fail(400, 'currency must be a three-letter code');
      read.values.set('cost_minor', cost as number | null);
      read.values.set('currency', currency as string | null);
    }
    return read;
  };

  app.post('/v1/projects/:id/shipments', orgRoute(async ({ tx, membership, request, reply }) => {
    const projectId = (request.params as { id: string }).id;
    if (!UUID.test(projectId)) return reply.code(400).send({ error: 'project id must be a uuid' });
    if (!(await exists(tx, 'projects', projectId))) return reply.code(404).send({ error: 'project not found' });
    const read = await readShipment(tx, (request.body ?? {}) as Record<string, unknown>, 'create');
    if ('error' in read) return reply.code(read.status).send({ error: read.error });
    if (read.values.get('status') === 'delivered' && !read.values.has('delivered_on')) {
      return reply.code(400).send({ error: 'a delivered shipment needs deliveredOn' });
    }
    const columns = ['org_id', 'created_by', 'project_id'];
    const values: unknown[] = [membership.orgId, membership.userId, projectId];
    for (const [c, v] of read.values) { columns.push(c); values.push(v); }
    const [row] = await tx.unsafe<{ id: string }[]>(
      `insert into shipments (${columns.map((c) => `"${c}"`).join(', ')}) values (${values.map((_, i) => `$${i + 1}`).join(', ')}) returning id`,
      values as never[]);
    const [created] = await tx.unsafe<Record<string, unknown>[]>(`${SHIPMENT_SELECT} where s.id = $1::uuid`, [row?.id ?? '']);
    return reply.code(201).send({ shipment: created === undefined ? null : toShipment(created) });
  }));

  app.patch('/v1/shipments/:id', orgRoute(async ({ tx, request, reply }) => {
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) return reply.code(400).send({ error: 'shipment id must be a uuid' });
    const projectId = projectIdOf(request.query);
    if (projectId === null) return reply.code(400).send({ error: 'projectId query parameter is required' });
    if (!(await exists(tx, 'shipments', id, `and project_id = '${projectId}'::uuid`))) return reply.code(404).send({ error: 'shipment not found' });
    const read = await readShipment(tx, (request.body ?? {}) as Record<string, unknown>, 'update');
    if ('error' in read) return reply.code(read.status).send({ error: read.error });
    const status = read.values.get('status');
    if (status === 'delivered' && !read.values.has('delivered_on')) {
      const [today] = await tx<{ d: string }[]>`select current_date::text as d`;
      read.values.set('delivered_on', today?.d ?? null);
    }
    if (status !== undefined && status !== 'delivered') read.values.set('delivered_on', null);
    const sets: string[] = [];
    const values: unknown[] = [];
    for (const [c, v] of read.values) { values.push(v); sets.push(`"${c}" = $${values.length}`); }
    if (sets.length === 0) return reply.code(400).send({ error: 'nothing to change' });
    values.push(id);
    await tx.unsafe(`update shipments set ${sets.join(', ')}, updated_at = now() where id = $${values.length}::uuid`, values as never[]);
    const [updated] = await tx.unsafe<Record<string, unknown>[]>(`${SHIPMENT_SELECT} where s.id = $1::uuid`, [id]);
    return { shipment: updated === undefined ? null : toShipment(updated) };
  }));

  app.delete('/v1/shipments/:id', orgRoute(async ({ tx, request, reply }) => {
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) return reply.code(400).send({ error: 'shipment id must be a uuid' });
    const projectId = projectIdOf(request.query);
    if (projectId === null) return reply.code(400).send({ error: 'projectId query parameter is required' });
    const rows = await tx<{ id: string }[]>`delete from shipments where id = ${id}::uuid and project_id = ${projectId}::uuid returning id`;
    if (rows.length === 0) return reply.code(404).send({ error: 'shipment not found' });
    return reply.code(204).send(undefined);
  }));
}
