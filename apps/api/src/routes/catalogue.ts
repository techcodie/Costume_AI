/**
 * THE CATALOGUE — sir's 7 December Inventory sheet, and the products of his
 * Billing app, which are the same rows (0176).
 *
 *   GET                 /v1/catalogue                         the sheet: lock, layout, rows
 *   POST                /v1/catalogue/products                a product (his Add Product, Billing's Add product, + Add row)
 *   PATCH DELETE        /v1/catalogue/products/:id            a cell edited, a row deleted
 *   POST                /v1/catalogue/products/order          rows reordered (every id, in the new order)
 *   POST                /v1/catalogue/products/:id/stock      Billing's − / + on Inventory / Stock
 *   PUT DELETE          /v1/catalogue/products/:id/images/:view   his Product visual
 *   POST                /v1/catalogue/columns                 a column added (text or number)
 *   PATCH DELETE        /v1/catalogue/columns/:key            renamed; deleted with its values
 *   POST                /v1/catalogue/columns/order           columns reordered (every key, in the new order)
 *   POST                /v1/catalogue/lock                    lock or unlock the sheet
 *   POST                /v1/catalogue/import                  a CSV, every line checked; all or nothing
 *
 * ── THE LOCK IS THE SERVER'S ──
 *
 * His "Lock sheet" turns editing off. Here every write above except the lock
 * itself is refused (423) while the sheet is locked, from whichever page it
 * came: the sheet, Billing's products, an import. Each write reads the lock
 * FOR SHARE and the lock takes it FOR UPDATE, so a lock and an edit in flight
 * cannot both win.
 *
 * ── ROWS AND COLUMNS BY IDENTITY ──
 *
 * A row is its id and a column its key, never a position: a reorder names
 * every id (or key) in its new order and is refused if the set differs from
 * what is stored, so a page that read an older sheet cannot reorder a newer
 * one. A column a person adds gets a key minted here.
 *
 * ── NOTHING IS INVENTED ──
 *
 * His layout is computed for a sheet nobody has changed, never seeded. No rate
 * of GST is chosen for anybody: an empty cell is NULL, and his computed Price
 * is "—" until both the price and the rate are given.
 */
import { randomBytes } from 'node:crypto';

import type { FastifyInstance } from 'fastify';

import type { DeferredReply, OrgRouteWrapper } from '../app.js';
import { readCsv, readNumberCell } from '../csv-lines.js';
import { UUID, unknownFields } from '../library.js';
import type { Membership, OrgTx } from '../org-context.js';

export type ColumnKind = 't' | 'n' | 'g' | 'c';
export interface SheetColumn { key: string; label: string; kind: ColumnKind; width: number }

/** His COLS0, as he wrote them: key, label, type, width. */
export const DEFAULT_COLUMNS: readonly SheetColumn[] = [
  { key: 'cat', label: 'Product category', kind: 't', width: 150 },
  { key: 'name', label: 'Product name', kind: 't', width: 210 },
  { key: 'brand', label: 'Brand', kind: 't', width: 130 },
  { key: 'sku', label: 'SKU', kind: 't', width: 120 },
  { key: 'hsn', label: 'HSN code', kind: 't', width: 90 },
  { key: 'qty', label: 'Qty', kind: 'n', width: 70 },
  { key: 'sizes', label: 'Sizes', kind: 't', width: 110 },
  { key: 'color', label: 'Color', kind: 't', width: 100 },
  { key: 'supplier', label: 'Supplier', kind: 't', width: 170 },
  { key: 'loc', label: 'Location', kind: 't', width: 150 },
  { key: 'moq', label: 'MOQ', kind: 'n', width: 70 },
  { key: 'pb', label: 'Price before GST', kind: 'n', width: 120 },
  { key: 'gst', label: 'GST %', kind: 'g', width: 80 },
  { key: 'price', label: 'Price', kind: 'c', width: 100 },
];

/** Each of his columns and the product column that holds it (his Price holds nothing: it is computed). */
const BUILTIN_COLUMN: Record<string, string | null> = {
  cat: 'category', name: 'name', brand: 'brand', sku: 'sku', hsn: 'hsn', qty: 'quantity', sizes: 'sizes', color: 'color',
  supplier: 'supplier', loc: 'location', moq: 'moq', pb: 'rate_minor', gst: 'gst_rate', price: null,
};
const CUSTOM_KEY = /^x_[0-9a-f]{8}$/;

export const TEAM_ONLY = 'Only the studio’s team changes the catalogue.';
export const LOCKED = 'The sheet is locked, so editing is off. Unlock it to change the catalogue.';
const CURRENCY = 'INR';

/* ── product fields ───────────────────────────────────────────────────────── */

type FieldSpec = { key: string; column: string } & (
  | { kind: 'text'; max: number }
  | { kind: 'hsn' }
  | { kind: 'qty' }
  | { kind: 'minor' }
  | { kind: 'rate' }
);
/** What a request may write, by the API's name, and the column it lands in. */
export const PRODUCT_FIELDS: readonly FieldSpec[] = [
  { key: 'category', column: 'category', kind: 'text', max: 120 },
  { key: 'name', column: 'name', kind: 'text', max: 200 },
  { key: 'brand', column: 'brand', kind: 'text', max: 120 },
  { key: 'sku', column: 'sku', kind: 'text', max: 60 },
  { key: 'hsn', column: 'hsn', kind: 'hsn' },
  { key: 'quantity', column: 'quantity', kind: 'qty' },
  { key: 'unit', column: 'unit', kind: 'text', max: 20 },
  { key: 'sizes', column: 'sizes', kind: 'text', max: 120 },
  { key: 'color', column: 'color', kind: 'text', max: 60 },
  { key: 'supplier', column: 'supplier', kind: 'text', max: 200 },
  { key: 'location', column: 'location', kind: 'text', max: 120 },
  { key: 'moq', column: 'moq', kind: 'qty' },
  { key: 'rateMinor', column: 'rate_minor', kind: 'minor' },
  { key: 'gstRate', column: 'gst_rate', kind: 'rate' },
  { key: 'description', column: 'description', kind: 'text', max: 2000 },
];
/** The API's name for each of his built-in column keys. */
const KEY_FIELD: Record<string, string> = {
  cat: 'category', name: 'name', brand: 'brand', sku: 'sku', hsn: 'hsn', qty: 'quantity', sizes: 'sizes', color: 'color',
  supplier: 'supplier', loc: 'location', moq: 'moq', pb: 'rateMinor', gst: 'gstRate',
};

const LABEL: Record<string, string> = {
  category: 'Product category', name: 'Product name', brand: 'Brand', sku: 'SKU', hsn: 'HSN code', quantity: 'Qty', unit: 'Unit',
  sizes: 'Sizes', color: 'Color', supplier: 'Supplier', location: 'Location', moq: 'MOQ', rateMinor: 'Price before GST',
  gstRate: 'GST %', description: 'Description',
};

/** One value, read against its field: the stored value, or the sentence saying why not. Empty is NULL. */
export function readValue(f: FieldSpec, raw: unknown): { value: string | number | null } | { error: string } {
  const name = LABEL[f.key] ?? f.key;
  if (raw === null || raw === undefined || (typeof raw === 'string' && raw.trim() === '')) return { value: null };
  switch (f.kind) {
    case 'text': {
      if (typeof raw !== 'string' && typeof raw !== 'number') return { error: `${name} must be text` };
      const t = String(raw).trim();
      if (t.length > f.max) return { error: `${name} must be ${f.max} characters or fewer` };
      return { value: t };
    }
    case 'hsn': {
      const t = String(raw).trim();
      if (!/^[0-9]{2,8}$/.test(t)) return { error: `${name} must be 2 to 8 digits (an HSN or SAC code)` };
      return { value: t };
    }
    case 'qty': {
      if (typeof raw !== 'number' || !Number.isFinite(raw) || raw < 0 || raw > 1e9) return { error: `${name} must be a number, 0 or more` };
      return { value: Math.round(raw * 1000) / 1000 };
    }
    case 'minor': {
      if (typeof raw !== 'number' || !Number.isSafeInteger(raw) || raw < 0) return { error: `${name} must be 0 or more (a whole number of paise)` };
      return { value: raw };
    }
    case 'rate': {
      if (typeof raw !== 'number' || !Number.isFinite(raw) || raw < 0 || raw > 100) return { error: `${name} must be a rate between 0 and 100` };
      return { value: Math.round(raw * 100) / 100 };
    }
  }
}

/* ── reads ────────────────────────────────────────────────────────────────── */

export interface ProductRead {
  id: string; position: number; category: string | null; name: string | null; brand: string | null; sku: string | null;
  hsn: string | null; quantity: number | null; unit: string | null; sizes: string | null; color: string | null;
  supplier: string | null; location: string | null; moq: number | null; rateMinor: number | null; currency: string;
  gstRate: number | null; description: string | null; extra: Record<string, string | number>;
  images: { view: string; fileId: string }[];
}

const num = (v: unknown): number | null => (v === null || v === undefined ? null : Number(v));

export async function readProducts(tx: OrgTx, where = '', params: unknown[] = []): Promise<ProductRead[]> {
  const rows = await tx.unsafe<Record<string, unknown>[]>(`
    select p.id, p.position, p.category, p.name, p.brand, p.sku, p.hsn, p.quantity::text, p.unit, p.sizes, p.color, p.supplier,
           p.location, p.moq::text, p.rate_minor::text, p.currency, p.gst_rate::text, p.description, p.extra,
           coalesce((select json_agg(json_build_object('view', i.view, 'fileId', i.file_id) order by i.view)
                     from catalogue_product_images i where i.product_id = p.id), '[]'::json) as images
    from catalogue_products p ${where}
    order by p.position asc, p.created_at asc, p.id asc`, params as never[]);
  return rows.map((r) => ({
    id: r['id'] as string, position: Number(r['position']),
    category: r['category'] as string | null, name: r['name'] as string | null, brand: r['brand'] as string | null,
    sku: r['sku'] as string | null, hsn: r['hsn'] as string | null, quantity: num(r['quantity']), unit: r['unit'] as string | null,
    sizes: r['sizes'] as string | null, color: r['color'] as string | null, supplier: r['supplier'] as string | null,
    location: r['location'] as string | null, moq: num(r['moq']), rateMinor: num(r['rate_minor']), currency: r['currency'] as string,
    gstRate: num(r['gst_rate']), description: r['description'] as string | null,
    extra: (r['extra'] ?? {}) as Record<string, string | number>,
    images: (r['images'] ?? []) as { view: string; fileId: string }[],
  }));
}

export async function readLayout(tx: OrgTx): Promise<SheetColumn[]> {
  const rows = await tx<{ col_key: string; label: string; kind: ColumnKind; width: number }[]>`
    select col_key, label, kind, width from catalogue_columns order by position asc, col_key asc`;
  if (rows.length === 0) return DEFAULT_COLUMNS.map((c) => ({ ...c }));
  return rows.map((r) => ({ key: r.col_key, label: r.label, kind: r.kind, width: r.width }));
}

/** The layout as stored rows: his, written down the first time anybody changes it. */
async function materialise(tx: OrgTx, orgId: string): Promise<SheetColumn[]> {
  const [{ n } = { n: 0 }] = await tx<{ n: number }[]>`select count(*)::int as n from catalogue_columns`;
  if (n === 0) {
    for (const [i, c] of DEFAULT_COLUMNS.entries()) {
      await tx`insert into catalogue_columns (org_id, col_key, label, kind, width, position)
        values (${orgId}::uuid, ${c.key}, ${c.label}, ${c.kind}, ${c.width}, ${i}) on conflict do nothing`;
    }
  }
  return readLayout(tx);
}

async function writeOrder(tx: OrgTx, keys: readonly string[]): Promise<void> {
  for (const [i, key] of keys.entries()) await tx`update catalogue_columns set position = ${i}, updated_at = now() where col_key = ${key}`;
}

export async function sheetState(tx: OrgTx, share = false): Promise<{ locked: boolean; lockedAt: string | null; lockedBy: string | null }> {
  const [row] = share
    ? await tx<{ locked: boolean; locked_at: Date | null; who: string | null }[]>`
        select s.locked, s.locked_at, null::text as who from catalogue_sheets s for share`
    : await tx<{ locked: boolean; locked_at: Date | null; who: string | null }[]>`
        select s.locked, s.locked_at, coalesce(nullif(btrim(u.display_name), ''), u.email) as who
        from catalogue_sheets s left join users u on u.id = s.locked_by`;
  return { locked: row?.locked === true, lockedAt: row?.locked_at === null || row === undefined ? null : row.locked_at.toISOString(), lockedBy: row?.who ?? null };
}

/** A viewer reads; a locked sheet refuses. The reply, when the write may not go ahead. */
export async function refuseWrite(tx: OrgTx, membership: Membership, reply: DeferredReply): Promise<DeferredReply | null> {
  if (membership.role === 'viewer' || membership.role === 'guest') return reply.code(403).send({ error: TEAM_ONLY });
  if ((await sheetState(tx, true)).locked) return reply.code(423).send({ error: LOCKED });
  return null;
}

/* ── writes ───────────────────────────────────────────────────────────────── */

const SKU_TAKEN = (sku: string): string => `SKU ${sku} is already used by another product.`;

/** Read a product body: the columns it sets, and the added columns' values (`extra`). */
function readProductBody(body: Record<string, unknown>, layout: readonly SheetColumn[]):
  { values: Map<string, string | number | null>; extraSet: Record<string, string | number>; extraUnset: string[] } | { error: string } {
  const extra = unknownFields(body, [...PRODUCT_FIELDS.map((f) => f.key), 'extra']);
  if (extra.length > 0) return { error: `unknown field(s): ${extra.join(', ')}` };
  const values = new Map<string, string | number | null>();
  for (const f of PRODUCT_FIELDS) {
    if (!(f.key in body)) continue;
    const read = readValue(f, body[f.key]);
    if ('error' in read) return read;
    values.set(f.column, read.value);
  }
  const extraSet: Record<string, string | number> = {};
  const extraUnset: string[] = [];
  const raw = body['extra'];
  if (raw !== undefined) {
    if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return { error: 'extra must be an object of column keys' };
    for (const [key, v] of Object.entries(raw as Record<string, unknown>)) {
      const col = layout.find((c) => c.key === key);
      if (col === undefined || !CUSTOM_KEY.test(key)) return { error: `${key} is not a column of this sheet` };
      if (v === null || (typeof v === 'string' && v.trim() === '')) { extraUnset.push(key); continue; }
      if (col.kind === 'n') {
        if (typeof v !== 'number' || !Number.isFinite(v)) return { error: `${col.label} must be a number` };
        extraSet[key] = v;
      } else {
        if (typeof v !== 'string' && typeof v !== 'number') return { error: `${col.label} must be text` };
        const t = String(v).trim();
        if (t.length > 200) return { error: `${col.label} must be 200 characters or fewer` };
        extraSet[key] = t;
      }
    }
  }
  return { values, extraSet, extraUnset };
}

async function insertProduct(tx: OrgTx, m: Membership, values: Map<string, string | number | null>, extraSet: Record<string, string | number>):
  Promise<{ id: string } | { error: string }> {
  const [{ next } = { next: 0 }] = await tx<{ next: number }[]>`select coalesce(max(position) + 1, 0)::int as next from catalogue_products`;
  const columns = ['org_id', 'created_by', 'position', 'currency', 'extra', ...values.keys()];
  const params: unknown[] = [m.orgId, m.userId, next, CURRENCY, JSON.stringify(extraSet), ...values.values()];
  const placeholders = columns.map((c, i) => (c === 'extra' ? `$${i + 1}::text::jsonb` : `$${i + 1}`));
  try {
    const [row] = await tx.savepoint((sp) => sp.unsafe<{ id: string }[]>(
      `insert into catalogue_products (${columns.map((c) => `"${c}"`).join(', ')}) values (${placeholders.join(', ')}) returning id`,
      params as never[]));
    if (row === undefined) throw new Error('impossible: the insert returned no row');
    return { id: row.id };
  } catch (error) {
    if ((error as { constraint_name?: string }).constraint_name === 'catalogue_products_sku_once') return { error: SKU_TAKEN(String(values.get('sku'))) };
    throw error;
  }
}

/* ── import ───────────────────────────────────────────────────────────────── */

export interface Refusal { line: number; reason: string }

class ImportRefused extends Error {
  constructor(readonly line: number, readonly reason: string) { super(`line ${line}: ${reason}`); }
}

/**
 * His Import CSV, checked line by line before anything is written. The first
 * line names the columns, matched to the sheet's by name (any case); a name
 * the sheet does not have becomes a new text column, as his import makes one;
 * his computed Price is not read. Every refused line is reported with its line
 * number and nothing is written; when no line is refused every row is added.
 */
export function planImport(csv: string, layout: readonly SheetColumn[], existingSkus: ReadonlySet<string>):
  { refused: Refusal[] } | { header: (SheetColumn | { newLabel: string } | null)[]; rows: { line: number; body: Record<string, unknown> }[]; newLabels: string[] } {
  const records = readCsv(csv);
  const head = records[0];
  if (head === undefined) return { refused: [{ line: 1, reason: 'The file is empty.' }] };
  const newLabels: string[] = [];
  const header = head.cells.map((cell) => {
    const label = cell.trim();
    if (label === '') return null;
    const found = layout.find((c) => c.label.trim().toLowerCase() === label.toLowerCase());
    if (found !== undefined) return found.kind === 'c' ? null : found;
    if (label.length > 60) return { newLabel: label.slice(0, 60) };
    if (!newLabels.some((l) => l.toLowerCase() === label.toLowerCase())) newLabels.push(label);
    return { newLabel: label };
  });
  if (header.every((h) => h === null)) return { refused: [{ line: head.line, reason: 'The first line must name the columns, e.g. Product name, SKU, Qty.' }] };
  const refused: Refusal[] = [];
  const rows: { line: number; body: Record<string, unknown> }[] = [];
  const seen = new Set<string>();
  for (const rec of records.slice(1)) {
    if (rec.cells.length > header.length && rec.cells.slice(header.length).some((c) => c.trim() !== '')) {
      refused.push({ line: rec.line, reason: `It has ${rec.cells.length} cells; the first line names ${header.length} columns.` });
      continue;
    }
    const body: Record<string, unknown> = {};
    const extra: Record<string, unknown> = {};
    let problem: string | null = null;
    for (const [i, h] of header.entries()) {
      if (h === null) continue;
      const raw = (rec.cells[i] ?? '').trim();
      if (raw === '') continue;
      if ('newLabel' in h) { extra[`new:${h.newLabel.toLowerCase()}`] = raw; continue; }
      if (CUSTOM_KEY.test(h.key)) {
        if (h.kind === 'n') {
          const n = readNumberCell(raw);
          if (n === undefined) { problem = `${h.label} must be a number (it says "${raw}").`; break; }
          extra[h.key] = n;
        } else extra[h.key] = raw;
        continue;
      }
      const field = KEY_FIELD[h.key];
      const spec = PRODUCT_FIELDS.find((f) => f.key === field);
      if (field === undefined || spec === undefined) continue;
      let value: unknown = raw;
      if (spec.kind === 'qty' || spec.kind === 'rate' || spec.kind === 'minor') {
        const n = readNumberCell(raw);
        if (n === undefined || n === null || n < 0) { problem = `${h.label} must be a number, 0 or more (it says "${raw}").`; break; }
        value = spec.kind === 'minor' ? Math.round(n * 100) : n;
      }
      const read = readValue(spec, value);
      if ('error' in read) { problem = `${read.error.replace(LABEL[spec.key] ?? '', h.label)} (it says "${raw}").`; break; }
      body[spec.key] = read.value;
    }
    if (problem === null && typeof body['sku'] === 'string') {
      const sku = (body['sku'] as string).toLowerCase();
      if (existingSkus.has(sku)) problem = `${SKU_TAKEN(body['sku'] as string)}`;
      else if (seen.has(sku)) problem = `SKU ${body['sku'] as string} appears on an earlier line of this file.`;
      seen.add(sku);
    }
    if (problem !== null) { refused.push({ line: rec.line, reason: problem }); continue; }
    if (Object.keys(extra).length > 0) body['extra'] = extra;
    rows.push({ line: rec.line, body });
  }
  if (refused.length > 0) return { refused };
  return { header, rows, newLabels };
}

/* ── routes ───────────────────────────────────────────────────────────────── */

export function registerCatalogue(app: FastifyInstance, orgRoute: OrgRouteWrapper): void {
  app.get('/v1/catalogue', orgRoute(async ({ tx, membership }) => {
    const [sheet, columns, products, suppliers] = [await sheetState(tx), await readLayout(tx), await readProducts(tx),
      await tx<{ name: string }[]>`select name from vendors where retired_at is null order by lower(name), id`];
    return {
      sheet, columns, products, currency: CURRENCY,
      canWrite: membership.role !== 'viewer' && membership.role !== 'guest',
      /** The studio's workshops, for his Supplier field's suggestions. */
      suppliers: suppliers.map((s) => s.name),
    };
  }));

  app.post('/v1/catalogue/products', orgRoute(async ({ tx, membership, request, reply }) => {
    const refused = await refuseWrite(tx, membership, reply);
    if (refused !== null) return refused;
    const body = (request.body ?? {}) as Record<string, unknown>;
    const layout = await readLayout(tx);
    const read = readProductBody(body, layout);
    if ('error' in read) return reply.code(400).send({ error: read.error });
    const made = await insertProduct(tx, membership, read.values, read.extraSet);
    if ('error' in made) return reply.code(409).send({ error: made.error });
    const [product] = await readProducts(tx, 'where p.id = $1::uuid', [made.id]);
    return reply.code(201).send({ product });
  }));

  app.patch('/v1/catalogue/products/:id', orgRoute(async ({ tx, membership, request, reply }) => {
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) return reply.code(400).send({ error: 'product id must be a uuid' });
    const refused = await refuseWrite(tx, membership, reply);
    if (refused !== null) return refused;
    const body = (request.body ?? {}) as Record<string, unknown>;
    const read = readProductBody(body, await readLayout(tx));
    if ('error' in read) return reply.code(400).send({ error: read.error });
    const sets: string[] = [];
    const params: unknown[] = [];
    for (const [c, v] of read.values) { params.push(v); sets.push(`"${c}" = $${params.length}`); }
    if (Object.keys(read.extraSet).length > 0 || read.extraUnset.length > 0) {
      params.push(JSON.stringify(read.extraSet));
      const setAt = params.length;
      params.push(read.extraUnset);
      sets.push(`"extra" = (extra || $${setAt}::text::jsonb) - $${params.length}::text[]`);
    }
    if (sets.length === 0) return reply.code(400).send({ error: 'nothing to change' });
    params.push(id);
    try {
      const rows = await tx.savepoint((sp) => sp.unsafe<{ id: string }[]>(
        `update catalogue_products set ${sets.join(', ')}, updated_at = now() where id = $${params.length}::uuid returning id`, params as never[]));
      if (rows.length === 0) return reply.code(404).send({ error: 'product not found' });
    } catch (error) {
      if ((error as { constraint_name?: string }).constraint_name === 'catalogue_products_sku_once') {
        return reply.code(409).send({ error: SKU_TAKEN(String(read.values.get('sku'))) });
      }
      throw error;
    }
    const [product] = await readProducts(tx, 'where p.id = $1::uuid', [id]);
    return { product };
  }));

  app.delete('/v1/catalogue/products/:id', orgRoute(async ({ tx, membership, request, reply }) => {
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) return reply.code(400).send({ error: 'product id must be a uuid' });
    const refused = await refuseWrite(tx, membership, reply);
    if (refused !== null) return refused;
    const rows = await tx<{ id: string }[]>`delete from catalogue_products where id = ${id}::uuid returning id`;
    if (rows.length === 0) return reply.code(404).send({ error: 'product not found' });
    return reply.code(204).send(undefined);
  }));

  app.post('/v1/catalogue/products/order', orgRoute(async ({ tx, membership, request, reply }) => {
    const refused = await refuseWrite(tx, membership, reply);
    if (refused !== null) return refused;
    const body = (request.body ?? {}) as Record<string, unknown>;
    const extra = unknownFields(body, ['ids']);
    if (extra.length > 0) return reply.code(400).send({ error: `unknown field(s): ${extra.join(', ')}` });
    const ids = body['ids'];
    if (!Array.isArray(ids) || ids.some((x) => typeof x !== 'string' || !UUID.test(x))) return reply.code(400).send({ error: 'ids must be a list of product ids' });
    const stored = await tx<{ id: string }[]>`select id from catalogue_products`;
    const want = new Set(ids as string[]);
    if (want.size !== ids.length || stored.length !== want.size || stored.some((r) => !want.has(r.id))) {
      return reply.code(409).send({ error: 'The sheet changed since this page read it. Reload it and move the row again.' });
    }
    for (const [i, rowId] of (ids as string[]).entries()) await tx`update catalogue_products set position = ${i} where id = ${rowId}::uuid`;
    return { order: ids };
  }));

  app.post('/v1/catalogue/products/:id/stock', orgRoute(async ({ tx, membership, request, reply }) => {
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) return reply.code(400).send({ error: 'product id must be a uuid' });
    const refused = await refuseWrite(tx, membership, reply);
    if (refused !== null) return refused;
    const body = (request.body ?? {}) as Record<string, unknown>;
    const extra = unknownFields(body, ['delta']);
    if (extra.length > 0) return reply.code(400).send({ error: `unknown field(s): ${extra.join(', ')}` });
    const delta = body['delta'];
    if (typeof delta !== 'number' || !Number.isFinite(delta) || delta === 0 || Math.abs(delta) > 1e9) return reply.code(400).send({ error: 'delta must be a number other than 0' });
    const [found] = await tx<{ quantity: string | null }[]>`select quantity::text from catalogue_products where id = ${id}::uuid`;
    if (found === undefined) return reply.code(404).send({ error: 'product not found' });
    if (found.quantity === null) return reply.code(409).send({ error: 'This product’s stock is not counted. Enter its quantity on the Inventory sheet first.' });
    // His − takes out what is there and no more: the count stops at 0.
    await tx`update catalogue_products set quantity = greatest(0, quantity + ${delta}), updated_at = now() where id = ${id}::uuid`;
    const [product] = await readProducts(tx, 'where p.id = $1::uuid', [id]);
    return { product };
  }));

  app.put('/v1/catalogue/products/:id/images/:view', orgRoute(async ({ tx, membership, request, reply }) => {
    const { id, view } = request.params as { id: string; view: string };
    if (!UUID.test(id)) return reply.code(400).send({ error: 'product id must be a uuid' });
    if (!['front', 'back', 'side', 'care', 'other'].includes(view)) return reply.code(400).send({ error: 'view must be front, back, side, care or other' });
    const refused = await refuseWrite(tx, membership, reply);
    if (refused !== null) return refused;
    const body = (request.body ?? {}) as Record<string, unknown>;
    const extra = unknownFields(body, ['fileId']);
    if (extra.length > 0) return reply.code(400).send({ error: `unknown field(s): ${extra.join(', ')}` });
    const fileId = body['fileId'];
    if (typeof fileId !== 'string' || !UUID.test(fileId)) return reply.code(400).send({ error: 'fileId must be a file id' });
    const [product] = await tx<{ id: string }[]>`select id from catalogue_products where id = ${id}::uuid`;
    if (product === undefined) return reply.code(404).send({ error: 'product not found' });
    // The file is the studio's own upload (RLS answers for another studio's: not found), and a picture.
    const [file] = await tx<{ kind: string }[]>`select kind from org_files where id = ${fileId}::uuid`;
    if (file === undefined) return reply.code(404).send({ error: 'file not found' });
    if (file.kind !== 'picture') return reply.code(400).send({ error: 'A product visual is a picture: JPEG, PNG, WEBP or GIF.' });
    await tx`insert into catalogue_product_images (org_id, product_id, view, file_id, created_by)
      values (${membership.orgId}::uuid, ${id}::uuid, ${view}, ${fileId}::uuid, ${membership.userId}::uuid)
      on conflict (product_id, view) do update set file_id = excluded.file_id, created_by = excluded.created_by, created_at = now()`;
    const [read] = await readProducts(tx, 'where p.id = $1::uuid', [id]);
    return { product: read };
  }));

  app.delete('/v1/catalogue/products/:id/images/:view', orgRoute(async ({ tx, membership, request, reply }) => {
    const { id, view } = request.params as { id: string; view: string };
    if (!UUID.test(id)) return reply.code(400).send({ error: 'product id must be a uuid' });
    const refused = await refuseWrite(tx, membership, reply);
    if (refused !== null) return refused;
    const rows = await tx<{ view: string }[]>`delete from catalogue_product_images where product_id = ${id}::uuid and view = ${view} returning view`;
    if (rows.length === 0) return reply.code(404).send({ error: 'no picture for that view' });
    return reply.code(204).send(undefined);
  }));

  /* ── columns ── */

  app.post('/v1/catalogue/columns', orgRoute(async ({ tx, membership, request, reply }) => {
    const refused = await refuseWrite(tx, membership, reply);
    if (refused !== null) return refused;
    const body = (request.body ?? {}) as Record<string, unknown>;
    const extra = unknownFields(body, ['label', 'kind']);
    if (extra.length > 0) return reply.code(400).send({ error: `unknown field(s): ${extra.join(', ')}` });
    const label = typeof body['label'] === 'string' ? body['label'].trim() : '';
    if (label === '' || label.length > 60) return reply.code(400).send({ error: 'A column needs a name, up to 60 characters.' });
    const kind = body['kind'] ?? 't';
    if (kind !== 't' && kind !== 'n') return reply.code(400).send({ error: 'A column is Text or Number.' });
    const layout = await materialise(tx, membership.orgId);
    const key = `x_${randomBytes(4).toString('hex')}`;
    await tx`insert into catalogue_columns (org_id, col_key, label, kind, width, position)
      values (${membership.orgId}::uuid, ${key}, ${label}, ${kind}, 120, ${layout.length})`;
    return reply.code(201).send({ column: { key, label, kind, width: 120 }, columns: await readLayout(tx) });
  }));

  app.patch('/v1/catalogue/columns/:key', orgRoute(async ({ tx, membership, request, reply }) => {
    const key = (request.params as { key: string }).key;
    const refused = await refuseWrite(tx, membership, reply);
    if (refused !== null) return refused;
    const body = (request.body ?? {}) as Record<string, unknown>;
    const extra = unknownFields(body, ['label', 'width']);
    if (extra.length > 0) return reply.code(400).send({ error: `unknown field(s): ${extra.join(', ')}` });
    const layout = await materialise(tx, membership.orgId);
    if (!layout.some((c) => c.key === key)) return reply.code(404).send({ error: 'no such column on this sheet' });
    if (body['label'] !== undefined) {
      const label = typeof body['label'] === 'string' ? body['label'].trim() : '';
      if (label === '' || label.length > 60) return reply.code(400).send({ error: 'A column needs a name, up to 60 characters.' });
      await tx`update catalogue_columns set label = ${label}, updated_at = now() where col_key = ${key}`;
    }
    if (body['width'] !== undefined) {
      const width = body['width'];
      if (typeof width !== 'number' || !Number.isInteger(width) || width < 40 || width > 800) return reply.code(400).send({ error: 'width must be 40 to 800' });
      await tx`update catalogue_columns set width = ${width}, updated_at = now() where col_key = ${key}`;
    }
    return { columns: await readLayout(tx) };
  }));

  app.delete('/v1/catalogue/columns/:key', orgRoute(async ({ tx, membership, request, reply }) => {
    const key = (request.params as { key: string }).key;
    const refused = await refuseWrite(tx, membership, reply);
    if (refused !== null) return refused;
    const layout = await materialise(tx, membership.orgId);
    if (!layout.some((c) => c.key === key)) return reply.code(404).send({ error: 'no such column on this sheet' });
    if (layout.length <= 1) return reply.code(409).send({ error: 'A sheet needs at least one column.' });
    // His confirm: "Its values are removed from every row."
    if (CUSTOM_KEY.test(key)) await tx`update catalogue_products set extra = extra - ${key}::text where extra ? ${key}`;
    else {
      const column = BUILTIN_COLUMN[key];
      if (column !== null && column !== undefined) await tx.unsafe(`update catalogue_products set "${column}" = null, updated_at = now() where "${column}" is not null`);
    }
    await tx`delete from catalogue_columns where col_key = ${key}`;
    const left = await readLayout(tx);
    await writeOrder(tx, left.map((c) => c.key));
    return { columns: await readLayout(tx) };
  }));

  app.post('/v1/catalogue/columns/order', orgRoute(async ({ tx, membership, request, reply }) => {
    const refused = await refuseWrite(tx, membership, reply);
    if (refused !== null) return refused;
    const body = (request.body ?? {}) as Record<string, unknown>;
    const extra = unknownFields(body, ['keys']);
    if (extra.length > 0) return reply.code(400).send({ error: `unknown field(s): ${extra.join(', ')}` });
    const keys = body['keys'];
    if (!Array.isArray(keys) || keys.some((k) => typeof k !== 'string')) return reply.code(400).send({ error: 'keys must be a list of column keys' });
    const layout = await materialise(tx, membership.orgId);
    const want = new Set(keys as string[]);
    if (want.size !== keys.length || want.size !== layout.length || layout.some((c) => !want.has(c.key))) {
      return reply.code(409).send({ error: 'The sheet changed since this page read it. Reload it and move the column again.' });
    }
    await writeOrder(tx, keys as string[]);
    return { columns: await readLayout(tx) };
  }));

  /* ── the lock ── */

  app.post('/v1/catalogue/lock', orgRoute(async ({ tx, membership, request, reply }) => {
    if (membership.role === 'viewer' || membership.role === 'guest') return reply.code(403).send({ error: TEAM_ONLY });
    const body = (request.body ?? {}) as Record<string, unknown>;
    const extra = unknownFields(body, ['locked']);
    if (extra.length > 0) return reply.code(400).send({ error: `unknown field(s): ${extra.join(', ')}` });
    const locked = body['locked'];
    if (typeof locked !== 'boolean') return reply.code(400).send({ error: 'locked must be true or false' });
    await tx`insert into catalogue_sheets (org_id) values (${membership.orgId}::uuid) on conflict (org_id) do nothing`;
    await tx`select locked from catalogue_sheets for update`;
    if (locked) {
      await tx`update catalogue_sheets set locked = true, locked_by = ${membership.userId}::uuid, locked_at = coalesce(locked_at, now()), updated_at = now()
        where not locked`;
    } else {
      await tx`update catalogue_sheets set locked = false, locked_by = null, locked_at = null, updated_at = now()`;
    }
    return { sheet: await sheetState(tx) };
  }));

  /* ── import ── */

  app.post('/v1/catalogue/import', orgRoute(async ({ tx, membership, request, reply }) => {
    const refused = await refuseWrite(tx, membership, reply);
    if (refused !== null) return refused;
    const body = (request.body ?? {}) as Record<string, unknown>;
    const extra = unknownFields(body, ['csv']);
    if (extra.length > 0) return reply.code(400).send({ error: `unknown field(s): ${extra.join(', ')}` });
    const csv = body['csv'];
    if (typeof csv !== 'string' || csv.trim() === '') return reply.code(400).send({ error: 'Choose a CSV file with a line naming the columns, then a line per product.' });
    if (csv.length > 2_000_000) return reply.code(413).send({ error: 'The file is over 2 MB. Split it and import each part.' });
    const layout = await readLayout(tx);
    const skus = await tx<{ sku: string }[]>`select lower(sku) as sku from catalogue_products where sku is not null`;
    const plan = planImport(csv, layout, new Set(skus.map((s) => s.sku)));
    if ('refused' in plan) {
      const n = plan.refused.length;
      return reply.code(400).send({ error: `${n} line${n === 1 ? ' was' : 's were'} refused, so nothing was imported. Correct ${n === 1 ? 'it' : 'them'} and import the file again.`, refused: plan.refused });
    }
    if (plan.rows.length === 0) return reply.code(400).send({ error: 'The file names the columns but has no products under them.', refused: [] });
    if (plan.rows.length > 2000) return reply.code(413).send({ error: 'A file can add up to 2,000 products at a time.', refused: [] });
    // Every row goes in, or none: a refusal now (another write took a SKU between the check and the insert) undoes the lot.
    try {
      await tx.savepoint(async (sp) => {
        // His import adds a column for a name the sheet does not have.
        const minted = new Map<string, string>();
        if (plan.newLabels.length > 0) {
          const now = await materialise(sp, membership.orgId);
          for (const [i, label] of plan.newLabels.entries()) {
            const key = `x_${randomBytes(4).toString('hex')}`;
            minted.set(label.toLowerCase(), key);
            await sp`insert into catalogue_columns (org_id, col_key, label, kind, width, position)
              values (${membership.orgId}::uuid, ${key}, ${label}, 't', 120, ${now.length + i})`;
          }
        }
        const layoutNow = await readLayout(sp);
        for (const row of plan.rows) {
          const b = { ...row.body };
          const ex = (b['extra'] ?? {}) as Record<string, unknown>;
          const extraOut: Record<string, unknown> = {};
          for (const [k, v] of Object.entries(ex)) extraOut[k.startsWith('new:') ? (minted.get(k.slice(4)) ?? k) : k] = v;
          if (Object.keys(extraOut).length > 0) b['extra'] = extraOut; else delete b['extra'];
          const read = readProductBody(b, layoutNow);
          if ('error' in read) throw new Error(`impossible: line ${row.line} was checked and now fails: ${read.error}`);
          const made = await insertProduct(sp, membership, read.values, read.extraSet);
          if ('error' in made) throw new ImportRefused(row.line, made.error);
        }
      });
    } catch (error) {
      if (error instanceof ImportRefused) {
        return reply.code(409).send({ error: 'A line was refused while importing, so nothing was imported.', refused: [{ line: error.line, reason: error.reason }] });
      }
      throw error;
    }
    return reply.code(201).send({ imported: plan.rows.length, columnsAdded: plan.newLabels });
  }));
}
