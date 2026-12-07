/**
 * SIR'S INVENTORY SHEET, ON STORED ROWS (0176).
 *
 * Every assertion reads the database or the API's answer: a cell typed is a
 * row changed, a column deleted is values gone from every row, a locked sheet
 * refuses every write from every route and changes nothing, an import is
 * refused line by line and writes nothing until every line is good. Rows and
 * columns are found by id and key, never by position.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import { DEFAULT_COLUMNS, LOCKED, TEAM_ONLY } from '../src/routes/catalogue.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const ORG = 'e5e5e5e5-e5e5-4e5e-8e5e-e5e5e5e5e5e5';
const OTHER = 'f6f6f6f6-f6f6-4f6f-8f6f-f6f6f6f6f6f6';

let app: FastifyInstance;
let owner: postgres.Sql;
let ana = '';
let viewer = '';
let outsider = '';
let pictureId = '';
let pdfId = '';
let theirPicture = '';

const as = (sub: string, org = ORG) => ({ authorization: `Bearer ${app.jwt.sign({ sub })}`, 'x-org-id': org });
const call = (method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE', url: string, payload?: unknown, headers = as(ana)) =>
  app.inject({ method, url, headers, ...(payload === undefined ? {} : { payload: payload as never }) });

interface Product { id: string; name: string | null; sku: string | null; brand: string | null; quantity: number | null; rateMinor: number | null; gstRate: number | null; extra: Record<string, string | number>; images: { view: string; fileId: string }[] }
interface Column { key: string; label: string; kind: string }

const productRow = async (id: string) => (await owner<Record<string, unknown>[]>`
  select name, sku, brand, quantity::text as quantity, rate_minor::text as rate, gst_rate::text as gst, extra, position from catalogue_products where id = ${id}::uuid`)[0];

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  owner = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
  await owner`select set_config('app.current_org', ${ORG}, false)`;
  await owner`insert into orgs (id, org_id, name) values (${ORG}, ${ORG}, 'Atelier Nine')`;
  const [a] = await owner<{ id: string }[]>`insert into users (email, display_name) values ('ana@cat.test', 'Ana Brook') returning id`;
  ana = a?.id ?? '';
  const [v] = await owner<{ id: string }[]>`insert into users (email) values ('vera@cat.test') returning id`;
  viewer = v?.id ?? '';
  await owner`insert into memberships (org_id, user_id, role) values (${ORG}, ${ana}::uuid, 'designer'), (${ORG}, ${viewer}::uuid, 'viewer')`;
  await owner`insert into vendors (org_id, name, kind, created_by) values (${ORG}, 'Needle Row', 'tailor', ${ana}::uuid)`;
  const [f] = await owner<{ id: string }[]>`insert into org_files (org_id, kind, storage_key, sha256, byte_size, content_type, original_name, created_by)
    values (${ORG}, 'picture', ${`orgs/${ORG}/front.png`}, ${'a'.repeat(64)}, 10, 'image/png', 'front.png', ${ana}::uuid) returning id`;
  pictureId = f?.id ?? '';
  const [d] = await owner<{ id: string }[]>`insert into org_files (org_id, kind, storage_key, sha256, byte_size, content_type, original_name, created_by)
    values (${ORG}, 'document', ${`orgs/${ORG}/list.pdf`}, ${'b'.repeat(64)}, 10, 'application/pdf', 'list.pdf', ${ana}::uuid) returning id`;
  pdfId = d?.id ?? '';

  await owner`select set_config('app.current_org', ${OTHER}, false)`;
  await owner`insert into orgs (id, org_id, name) values (${OTHER}, ${OTHER}, 'Elsewhere')`;
  const [o] = await owner<{ id: string }[]>`insert into users (email) values ('o@cat.test') returning id`;
  outsider = o?.id ?? '';
  await owner`insert into memberships (org_id, user_id, role) values (${OTHER}, ${outsider}::uuid, 'designer')`;
  const [tf] = await owner<{ id: string }[]>`insert into org_files (org_id, kind, storage_key, sha256, byte_size, content_type, original_name, created_by)
    values (${OTHER}, 'picture', ${`orgs/${OTHER}/theirs.png`}, ${'c'.repeat(64)}, 10, 'image/png', 'theirs.png', ${outsider}::uuid) returning id`;
  theirPicture = tf?.id ?? '';
  await owner`select set_config('app.current_org', ${ORG}, false)`;

  app = await buildServer({ databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 1, storage: TEST_STORAGE });
  await app.ready();
}, 60_000);

afterAll(async () => {
  await app.close();
  await owner.end();
});

describe('a sheet nobody has changed', () => {
  it('reads his fourteen columns, in his order, with no rows stored for them, and no products', async () => {
    const r = await call('GET', '/v1/catalogue');
    expect(r.statusCode).toBe(200);
    const body = r.json<{ columns: Column[]; products: Product[]; sheet: { locked: boolean }; canWrite: boolean; suppliers: string[] }>();
    expect(body.columns.map((c) => c.key)).toEqual(DEFAULT_COLUMNS.map((c) => c.key));
    expect(body.columns.find((c) => c.key === 'pb')?.label).toBe('Price before GST');
    expect(body.products).toHaveLength(0);
    expect(body.sheet.locked).toBe(false);
    expect(body.canWrite).toBe(true);
    expect(body.suppliers).toEqual(['Needle Row']);
    const [{ n } = { n: -1 }] = await owner<{ n: number }[]>`select count(*)::int as n from catalogue_columns where org_id = ${ORG}`;
    expect(n).toBe(0);
  });
});

describe('products', () => {
  let silk = '';
  it('Add Product stores every field as given, with no rate of GST chosen for it', async () => {
    const r = await call('POST', '/v1/catalogue/products', {
      name: 'Raw silk, 44 in', category: 'Fabric', brand: 'Raghav', sku: 'FAB-SLK-001', hsn: '5007', quantity: 120, moq: 30,
      sizes: 'Per metre', color: 'Ivory', supplier: 'Needle Row', location: 'Main store', rateMinor: 78000, unit: 'mtr', description: 'Hand-loomed',
    });
    expect(r.statusCode).toBe(201);
    const p = r.json<{ product: Product }>().product;
    silk = p.id;
    expect(p.gstRate).toBeNull();
    const row = await productRow(silk);
    expect(row).toMatchObject({ name: 'Raw silk, 44 in', sku: 'FAB-SLK-001', quantity: '120.000', rate: '78000', gst: null, position: 0 });
  });

  it('+ Add row is a blank row; a SKU names one product', async () => {
    const blank = await call('POST', '/v1/catalogue/products', {});
    expect(blank.statusCode).toBe(201);
    const id = blank.json<{ product: Product }>().product.id;
    expect(await productRow(id)).toMatchObject({ name: null, sku: null, quantity: null, position: 1 });
    const dup = await call('POST', '/v1/catalogue/products', { name: 'Another silk', sku: 'fab-slk-001' });
    expect(dup.statusCode).toBe(409);
    expect(dup.json<{ error: string }>().error).toBe('SKU fab-slk-001 is already used by another product.');
  });

  it('a cell typed is the row changed — every character of it — and a bad one is refused in words', async () => {
    const r = await call('PATCH', `/v1/catalogue/products/${silk}`, { name: 'Raw silk, ivory, 44 in', gstRate: 5, quantity: 118.5 });
    expect(r.statusCode).toBe(200);
    expect(await productRow(silk)).toMatchObject({ name: 'Raw silk, ivory, 44 in', gst: '5.00', quantity: '118.500' });
    const bad = await call('PATCH', `/v1/catalogue/products/${silk}`, { hsn: '50O7' });
    expect(bad.statusCode).toBe(400);
    expect(bad.json<{ error: string }>().error).toBe('HSN code must be 2 to 8 digits (an HSN or SAC code)');
    const negative = await call('PATCH', `/v1/catalogue/products/${silk}`, { quantity: -3 });
    expect(negative.json<{ error: string }>().error).toBe('Qty must be a number, 0 or more');
    // Clearing a cell stores NULL, not a zero.
    await call('PATCH', `/v1/catalogue/products/${silk}`, { color: '' });
    const [c] = await owner<{ color: string | null }[]>`select color from catalogue_products where id = ${silk}::uuid`;
    expect(c?.color).toBeNull();
  });

  it('Billing’s − / + moves the count, never below zero, and refuses a product nobody counts', async () => {
    const up = await call('POST', `/v1/catalogue/products/${silk}/stock`, { delta: 10 });
    expect(up.json<{ product: Product }>().product.quantity).toBe(128.5);
    const down = await call('POST', `/v1/catalogue/products/${silk}/stock`, { delta: -1000 });
    expect(down.json<{ product: Product }>().product.quantity).toBe(0);
    const service = await call('POST', '/v1/catalogue/products', { name: 'Hand embroidery (per piece)', category: 'Services', rateMinor: 120000 });
    const none = await call('POST', `/v1/catalogue/products/${service.json<{ product: Product }>().product.id}/stock`, { delta: 10 });
    expect(none.statusCode).toBe(409);
    expect(none.json<{ error: string }>().error).toBe('This product’s stock is not counted. Enter its quantity on the Inventory sheet first.');
  });

  it('a product visual is the studio’s own picture; another studio’s file is not found', async () => {
    const ok = await call('PUT', `/v1/catalogue/products/${silk}/images/front`, { fileId: pictureId });
    expect(ok.statusCode).toBe(200);
    expect(ok.json<{ product: Product }>().product.images).toEqual([{ view: 'front', fileId: pictureId }]);
    expect((await call('PUT', `/v1/catalogue/products/${silk}/images/back`, { fileId: pdfId })).statusCode).toBe(400);
    expect((await call('PUT', `/v1/catalogue/products/${silk}/images/back`, { fileId: theirPicture })).statusCode).toBe(404);
  });

  it('rows are reordered by naming every id; a page that read an older sheet is refused', async () => {
    const ids = (await call('GET', '/v1/catalogue')).json<{ products: Product[] }>().products.map((p) => p.id);
    const reversed = [...ids].reverse();
    const r = await call('POST', '/v1/catalogue/products/order', { ids: reversed });
    expect(r.statusCode).toBe(200);
    const after = (await call('GET', '/v1/catalogue')).json<{ products: Product[] }>().products.map((p) => p.id);
    expect(after).toEqual(reversed);
    const stale = await call('POST', '/v1/catalogue/products/order', { ids: reversed.slice(1) });
    expect(stale.statusCode).toBe(409);
  });

  it('another studio cannot read or write these rows', async () => {
    const theirs = await call('GET', '/v1/catalogue', undefined, as(outsider, OTHER));
    expect(theirs.json<{ products: Product[] }>().products).toHaveLength(0);
    const r = await call('PATCH', `/v1/catalogue/products/${silk}`, { name: 'Taken over' }, as(outsider, OTHER));
    expect(r.statusCode).toBe(404);
    expect((await productRow(silk))?.['name']).toBe('Raw silk, ivory, 44 in');
  });

  it('a viewer reads the sheet and changes nothing', async () => {
    const read = await call('GET', '/v1/catalogue', undefined, as(viewer));
    expect(read.json<{ canWrite: boolean }>().canWrite).toBe(false);
    const r = await call('PATCH', `/v1/catalogue/products/${silk}`, { name: 'Viewer edit' }, as(viewer));
    expect(r.statusCode).toBe(403);
    expect(r.json<{ error: string }>().error).toBe(TEAM_ONLY);
  });
});

describe('columns', () => {
  let added = '';
  it('a column added gets a minted key, and its values are kept by that key', async () => {
    const r = await call('POST', '/v1/catalogue/columns', { label: 'Fabric width', kind: 'n' });
    expect(r.statusCode).toBe(201);
    added = r.json<{ column: Column }>().column.key;
    expect(added).toMatch(/^x_[0-9a-f]{8}$/);
    const [{ n } = { n: -1 }] = await owner<{ n: number }[]>`select count(*)::int as n from catalogue_columns where org_id = ${ORG}`;
    expect(n).toBe(DEFAULT_COLUMNS.length + 1);
    const [p] = (await call('GET', '/v1/catalogue')).json<{ products: Product[] }>().products.filter((x) => x.sku === 'FAB-SLK-001');
    const set = await call('PATCH', `/v1/catalogue/products/${p?.id ?? ''}`, { extra: { [added]: 44 } });
    expect(set.statusCode).toBe(200);
    expect((await productRow(p?.id ?? ''))?.['extra']).toEqual({ [added]: 44 });
    const wrong = await call('PATCH', `/v1/catalogue/products/${p?.id ?? ''}`, { extra: { [added]: 'wide' } });
    expect(wrong.json<{ error: string }>().error).toBe('Fabric width must be a number');
  });

  it('renamed by key, reordered by naming every key', async () => {
    const r = await call('PATCH', '/v1/catalogue/columns/supplier', { label: 'Vendor' });
    expect(r.json<{ columns: Column[] }>().columns.find((c) => c.key === 'supplier')?.label).toBe('Vendor');
    expect((await call('PATCH', '/v1/catalogue/columns/supplier', { label: '  ' })).statusCode).toBe(400);
    const keys = (await call('GET', '/v1/catalogue')).json<{ columns: Column[] }>().columns.map((c) => c.key);
    const moved = [keys[1] ?? '', keys[0] ?? '', ...keys.slice(2)];
    const o = await call('POST', '/v1/catalogue/columns/order', { keys: moved });
    expect(o.json<{ columns: Column[] }>().columns.map((c) => c.key)).toEqual(moved);
    expect((await call('POST', '/v1/catalogue/columns/order', { keys: moved.slice(1) })).statusCode).toBe(409);
  });

  it('deleting a column removes its values from every row: his and a person’s', async () => {
    await call('PATCH', `/v1/catalogue/products/${(await owner<{ id: string }[]>`select id from catalogue_products where sku = 'FAB-SLK-001'`)[0]?.id ?? ''}`, { brand: 'Raghav' });
    const [{ n: before } = { n: -1 }] = await owner<{ n: number }[]>`select count(*)::int as n from catalogue_products where brand is not null`;
    expect(before).toBeGreaterThan(0);
    expect((await call('DELETE', '/v1/catalogue/columns/brand')).statusCode).toBe(200);
    const [{ n: after } = { n: -1 }] = await owner<{ n: number }[]>`select count(*)::int as n from catalogue_products where brand is not null`;
    expect(after).toBe(0);
    expect((await call('DELETE', `/v1/catalogue/columns/${added}`)).statusCode).toBe(200);
    const [{ n: kept } = { n: -1 }] = await owner<{ n: number }[]>`select count(*)::int as n from catalogue_products where extra ? ${added}`;
    expect(kept).toBe(0);
    const left = (await call('GET', '/v1/catalogue')).json<{ columns: Column[] }>().columns.map((c) => c.key);
    expect(left).not.toContain('brand');
    expect(left).not.toContain(added);
  });
});

describe('the lock', () => {
  it('refuses every write, from every route, and changes nothing; unlocking lets them through', async () => {
    const [p] = await owner<{ id: string; name: string }[]>`select id, name from catalogue_products where sku = 'FAB-SLK-001'`;
    const id = p?.id ?? '';
    const lock = await call('POST', '/v1/catalogue/lock', { locked: true });
    expect(lock.json<{ sheet: { locked: boolean; lockedBy: string } }>().sheet).toMatchObject({ locked: true, lockedBy: 'Ana Brook' });
    const [{ n: count } = { n: -1 }] = await owner<{ n: number }[]>`select count(*)::int as n from catalogue_products`;
    const attempts = await Promise.all([
      call('POST', '/v1/catalogue/products', { name: 'Sneaked in' }),
      call('PATCH', `/v1/catalogue/products/${id}`, { name: 'Edited while locked' }),
      call('DELETE', `/v1/catalogue/products/${id}`),
      call('POST', `/v1/catalogue/products/${id}/stock`, { delta: 5 }),
      call('POST', '/v1/catalogue/columns', { label: 'Lining' }),
      call('PATCH', '/v1/catalogue/columns/sku', { label: 'Code' }),
      call('DELETE', '/v1/catalogue/columns/sku'),
      call('POST', '/v1/catalogue/import', { csv: 'Product name\nSneaked in by file\n' }),
    ]);
    for (const a of attempts) {
      expect(a.statusCode).toBe(423);
      expect(a.json<{ error: string }>().error).toBe(LOCKED);
    }
    const [{ n: still } = { n: -1 }] = await owner<{ n: number }[]>`select count(*)::int as n from catalogue_products`;
    expect(still).toBe(count);
    expect((await productRow(id))?.['name']).toBe(p?.name);
    expect((await call('POST', '/v1/catalogue/lock', { locked: false })).json<{ sheet: { locked: boolean } }>().sheet.locked).toBe(false);
    expect((await call('PATCH', `/v1/catalogue/products/${id}`, { name: 'Raw silk after the count' })).statusCode).toBe(200);
  });
});

describe('import', () => {
  it('refuses the file line by line, by the line a person sees, and writes nothing', async () => {
    const [{ n: before } = { n: -1 }] = await owner<{ n: number }[]>`select count(*)::int as n from catalogue_products`;
    const csv = [
      'Product category,Product name,SKU,HSN code,Qty,Price before GST,GST %',
      'Fabric,Cotton mulmul,FAB-MUL-002,5208,260,140,5',
      'Trims,Zari border lace,TRM-ZRI-004,5810,lots,95,12',
      'Trims,Brass buttons,TRM-BTN-005,96O6,36,260,12',
      '',
      'Fabric,Repeat,FAB-SLK-001,5007,1,1,5',
      'Fabric,Twice,FAB-MUL-002,5208,1,1,5',
    ].join('\n');
    const r = await call('POST', '/v1/catalogue/import', { csv });
    expect(r.statusCode).toBe(400);
    const body = r.json<{ error: string; refused: { line: number; reason: string }[] }>();
    expect(body.error).toBe('4 lines were refused, so nothing was imported. Correct them and import the file again.');
    expect(body.refused).toEqual([
      { line: 3, reason: 'Qty must be a number, 0 or more (it says "lots").' },
      { line: 4, reason: 'HSN code must be 2 to 8 digits (an HSN or SAC code) (it says "96O6").' },
      { line: 6, reason: 'SKU FAB-SLK-001 is already used by another product.' },
      { line: 7, reason: 'SKU FAB-MUL-002 appears on an earlier line of this file.' },
    ]);
    const [{ n: after } = { n: -1 }] = await owner<{ n: number }[]>`select count(*)::int as n from catalogue_products`;
    expect(after).toBe(before);
  });

  it('a good file adds every row, a quoted cell may hold a comma, and a name the sheet lacks becomes a column', async () => {
    const csv = 'Product name,SKU,Qty,Price before GST,Price,Lining\n"Lehenga, gold zardozi",GAR-LHG-009,6,"24,000",28320,Silk\nTurban,HDW-TRB-013,7,950,,\n';
    const r = await call('POST', '/v1/catalogue/import', { csv });
    expect(r.statusCode).toBe(201);
    expect(r.json<{ imported: number; columnsAdded: string[] }>()).toEqual({ imported: 2, columnsAdded: ['Lining'] });
    const [lehenga] = await owner<{ name: string; rate: string; extra: Record<string, string> }[]>`
      select name, rate_minor::text as rate, extra from catalogue_products where sku = 'GAR-LHG-009'`;
    expect(lehenga?.name).toBe('Lehenga, gold zardozi');
    expect(lehenga?.rate).toBe('2400000');
    const lining = (await call('GET', '/v1/catalogue')).json<{ columns: Column[] }>().columns.find((c) => c.label === 'Lining');
    expect(lining?.kind).toBe('t');
    expect(lehenga?.extra).toEqual({ [lining?.key ?? '']: 'Silk' });
  });
});
