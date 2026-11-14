/**
 * THE TAILOR NETWORK, PART 2 — patterns, material requests and the team
 * thread, inventory, quotes, couriers and shipments.
 *
 * Arithmetic is written out beside each assertion. A second org exists so a
 * missing scope fails loudly; a second member exists so the thread is shown
 * to reach somebody other than its author.
 */
import { createHash } from 'node:crypto';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const ORG = 'e5e5e5e5-e5e5-4e5e-8e5e-e5e5e5e5e5e5';
const OTHER = 'f6f6f6f6-f6f6-4f6f-8f6f-f6f6f6f6f6f6';

let app: FastifyInstance;
let owner: postgres.Sql;
let alice = '';
let bea = '';
let outsider = '';
let projectId = '';
let vendorId = '';
let characterId = '';

const as = (sub: string, org = ORG) => ({ authorization: `Bearer ${app.jwt.sign({ sub })}`, 'x-org-id': org });
const call = (method: 'GET' | 'POST' | 'PATCH' | 'DELETE', url: string, payload?: unknown, headers = as(alice)) =>
  app.inject({ method, url, headers, ...(payload === undefined ? {} : { payload: payload as never }) });

async function upload(bytes: Uint8Array): Promise<string> {
  const sha256 = createHash('sha256').update(bytes).digest('hex');
  const p = await app.inject({ method: 'POST', url: `/v1/projects/${projectId}/uploads`, headers: as(alice), payload: { sha256 } });
  expect(p.statusCode, p.body).toBe(200);
  const put = await fetch((p.json() as { url: string }).url, { method: 'PUT', body: bytes });
  expect(put.ok).toBe(true);
  return sha256;
}

const text = (s: string): Uint8Array => new TextEncoder().encode(s);
const PDF = text('%PDF-1.4\n% pattern\n%%EOF\n');
const SVG = text('<?xml version="1.0"?>\n<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><path d="M0 0L10 10"/></svg>\n');
const DXF = text('0\nSECTION\n2\nHEADER\n0\nENDSEC\n0\nEOF\n');

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  owner = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
  await owner`select set_config('app.current_org', ${ORG}, false)`;
  await owner`insert into orgs (id, org_id, name) values (${ORG}, ${ORG}, 'Pattern Co')`;
  const [a] = await owner<{ id: string }[]>`insert into users (email, display_name) values ('alice@p.test', 'Alice Ferro') returning id`;
  const [b] = await owner<{ id: string }[]>`insert into users (email, display_name) values ('bea@p.test', 'Bea Lund') returning id`;
  alice = a?.id ?? ''; bea = b?.id ?? '';
  await owner`insert into memberships (org_id, user_id, role) values (${ORG}, ${alice}::uuid, 'designer'), (${ORG}, ${bea}::uuid, 'designer')`;
  const [p] = await owner<{ id: string }[]>`insert into projects (org_id, title) values (${ORG}, 'Harbour Lights') returning id`;
  projectId = p?.id ?? '';
  const [v] = await owner<{ id: string }[]>`insert into vendors (org_id, name, created_by) values (${ORG}, 'Needle Row', ${alice}::uuid) returning id`;
  vendorId = v?.id ?? '';
  const [c] = await owner<{ id: string }[]>`
    insert into characters (org_id, project_id, normalized, canonical_name) values (${ORG}, ${projectId}, 'VESNA', 'Vesna') returning id`;
  characterId = c?.id ?? '';
  await owner`select set_config('app.current_org', ${OTHER}, false)`;
  await owner`insert into orgs (id, org_id, name) values (${OTHER}, ${OTHER}, 'Elsewhere')`;
  const [o] = await owner<{ id: string }[]>`insert into users (email) values ('out@x.test') returning id`;
  outsider = o?.id ?? '';
  await owner`insert into memberships (org_id, user_id, role) values (${OTHER}, ${outsider}::uuid, 'designer')`;

  app = await buildServer({ databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 1, storage: TEST_STORAGE });
  await app.ready();
}, 60_000);

afterAll(async () => {
  await app?.close();
  await owner?.end({ timeout: 5 });
});

describe('patterns', () => {
  const create = async (bytes: Uint8Array, fileName: string, extra: Record<string, unknown> = {}) => {
    const sha256 = await upload(bytes);
    return call('POST', `/v1/patterns?projectId=${projectId}`,
      { name: 'Greatcoat block', garment: 'coat', fileName, sha256, vendorId, characterId, versionLabel: '3', ...extra });
  };

  it('accepts a PDF, an SVG and a DXF, each stored under its own type', async () => {
    for (const [bytes, name, type] of [[PDF, 'coat.pdf', 'application/pdf'], [SVG, 'coat.svg', 'image/svg+xml'], [DXF, 'coat.dxf', 'application/dxf']] as const) {
      const r = await create(bytes, name);
      expect(r.statusCode, r.body).toBe(201);
      expect(r.json().pattern.fileMediaType).toBe(type);
      expect(r.json().pattern.characterName).toBe('Vesna');
    }
    expect((await call('GET', `/v1/patterns?vendorId=${vendorId}`)).json().count).toBe(3);
  });

  it('refuses a file whose contents do not match its extension, and an unknown type', async () => {
    expect((await create(SVG, 'coat.pdf')).statusCode).toBe(400);
    expect((await create(PDF, 'coat.html')).statusCode).toBe(400);
  });

  it('a pattern downloads as an attachment, with nosniff and a sandboxing policy', async () => {
    const id = (await create(SVG, 'coat.svg')).json().pattern.id as string;
    const r = await call('GET', `/v1/patterns/${id}/file`);
    expect(r.statusCode).toBe(200);
    expect(r.headers['content-disposition']).toBe('attachment; filename="coat.svg"');
    expect(r.headers['x-content-type-options']).toBe('nosniff');
    expect(String(r.headers['content-security-policy'])).toContain('sandbox');
  });
});

describe('material requests and the team thread', () => {
  let requestId = '';

  it('a request takes a derived scene key and refuses a scene row id', async () => {
    const ok = await call('POST', `/v1/projects/${projectId}/material-requests`,
      { vendorId, title: 'Brass buttons', characterId, sceneKey: 'p:abc123', quantity: '24 pieces', urgency: 'priority', direction: 'arrange' });
    expect(ok.statusCode, ok.body).toBe(201);
    requestId = ok.json().request.id as string;
    // Every other field valid, so the 400 is the scene key's and nothing else's.
    const bad = await call('POST', `/v1/projects/${projectId}/material-requests`,
      { vendorId, title: 'Wool', sceneKey: '3f2a9c1e-0000-4000-8000-000000000000', direction: 'arrange' });
    expect(bad.statusCode).toBe(400);
    expect(bad.json().error).toContain('sceneKey');
  });

  it('a request names its list — sending or to arrange — and is never filed by default (0113)', async () => {
    const missing = await call('POST', `/v1/projects/${projectId}/material-requests`, { vendorId, title: 'Lining' });
    expect(missing.statusCode).toBe(400);
    expect(missing.json().error).toBe('direction is required');
    const sending = await call('POST', `/v1/projects/${projectId}/material-requests`,
      { vendorId, title: 'Charcoal wool', quantity: '12', unit: 'm', supplierName: 'Mill Road Fabrics', direction: 'send' });
    expect(sending.statusCode, sending.body).toBe(201);
    expect(sending.json().request).toMatchObject({ direction: 'send', unit: 'm', supplierName: 'Mill Road Fabrics' });
    // Taken off the list without losing the record of having asked.
    const off = await call('PATCH', `/v1/material-requests/${sending.json().request.id as string}?projectId=${projectId}`, { status: 'cancelled' });
    expect(off.statusCode, off.body).toBe(200);
  });

  it('a request moves through its statuses; the open count follows', async () => {
    const list = await call('GET', `/v1/projects/${projectId}/material-requests?vendorId=${vendorId}`);
    expect(list.json().open).toBe(1);
    const r = await call('PATCH', `/v1/material-requests/${requestId}?projectId=${projectId}`, { status: 'approved' });
    expect(r.statusCode, r.body).toBe(200);
    expect((await call('GET', `/v1/projects/${projectId}/material-requests`)).json().open).toBe(0);
  });

  it('a reference photo is attached to the request', async () => {
    const png = Uint8Array.from(Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGD4DwABBAEAwS2OUAAAAABJRU5ErkJggg==', 'base64'));
    const sha256 = await upload(png);
    const r = await call('POST', `/v1/material-requests/${requestId}/photos?projectId=${projectId}`,
      { title: 'Button reference', sha256, mediaType: 'image/png' });
    expect(r.statusCode, r.body).toBe(201);
    // By identity, not by position: the list holds more than one request.
    const listed = (await call('GET', `/v1/projects/${projectId}/material-requests`)).json().requests as { id: string; photoCount: number }[];
    expect(listed.find((x) => x.id === requestId)?.photoCount).toBe(1);
  });

  it("a message posted by one member is read by another, with the request's tags", async () => {
    const empty = await call('GET', `/v1/vendors/${vendorId}/thread`);
    expect(empty.json()).toEqual({ threadId: null, messages: [] });
    const posted = await call('POST', `/v1/vendors/${vendorId}/thread/messages`, { body: 'Samples on Friday?', requestId });
    expect(posted.statusCode, posted.body).toBe(201);
    const read = await call('GET', `/v1/vendors/${vendorId}/thread`, undefined, as(bea));
    const [m] = read.json().messages as { author: string; mine: boolean; request: { characterName: string; sceneKey: string } }[];
    expect(m).toMatchObject({ author: 'Alice Ferro', mine: false });
    expect(m?.request).toMatchObject({ characterName: 'Vesna', sceneKey: 'p:abc123' });
    // One thread per vendor, whoever posts.
    await call('POST', `/v1/vendors/${vendorId}/thread/messages`, { body: 'Yes, Friday.' }, as(bea));
    expect((await call('GET', `/v1/vendors/${vendorId}/thread`)).json().messages).toHaveLength(2);
  });

  it("another org cannot read this vendor's thread", async () => {
    expect((await call('GET', `/v1/vendors/${vendorId}/thread`, undefined, as(outsider, OTHER))).statusCode).toBe(404);
  });
});

describe('inventory', () => {
  it('the stock status is computed: out at zero, low at or under the reorder level, else in stock', async () => {
    for (const [name, onHand, reorderLevel] of [['Wool', 12, 5], ['Velvet', 5, 5], ['Brass buttons', 0, 10], ['Thread', 3, null]] as const) {
      const r = await call('POST', '/v1/inventory', { name, category: 'fabric', unit: 'm', onHand, reorderLevel, vendorId });
      expect(r.statusCode, r.body).toBe(201);
    }
    const items = (await call('GET', `/v1/inventory?vendorId=${vendorId}`)).json().items as { name: string; stockStatus: string }[];
    const status = Object.fromEntries(items.map((i) => [i.name, i.stockStatus]));
    expect(status).toEqual({ Wool: 'in_stock', Velvet: 'low', 'Brass buttons': 'out', Thread: 'in_stock' });
  });

  it('refuses a negative quantity', async () => {
    expect((await call('POST', '/v1/inventory', { name: 'X', category: 'trim', unit: 'pc', onHand: -1 })).statusCode).toBe(400);
  });
});

describe('quotes', () => {
  let quoteId = '';

  it('hours × rate is computed; a different amount is refused', async () => {
    const q = await call('POST', `/v1/projects/${projectId}/style-quotes`, { vendorId, title: 'Greatcoat', currency: 'INR' });
    expect(q.statusCode, q.body).toBe(201);
    quoteId = q.json().quote.id as string;
    const labour = await call('POST', `/v1/style-quotes/${quoteId}/lines?projectId=${projectId}`,
      { section: 'labor', label: 'Cutting and making', hours: 12.5, rateMinor: 40000 });
    // 12.5 h × 40,000 = 500,000
    expect(labour.json().quote.subtotals.labor).toBe(500000);
    const wrong = await call('POST', `/v1/style-quotes/${quoteId}/lines?projectId=${projectId}`,
      { section: 'labor', label: 'Finishing', hours: 2, rateMinor: 40000, amountMinor: 70000 });
    expect(wrong.statusCode).toBe(400);
  });

  it('subtotals, the grand total, total hours and the difference from the approved budget', async () => {
    await call('POST', `/v1/style-quotes/${quoteId}/lines?projectId=${projectId}`,
      { section: 'embroidery_pattern', label: 'Collar embroidery', amountMinor: 150000 });
    await call('POST', `/v1/style-quotes/${quoteId}/lines?projectId=${projectId}`,
      { section: 'misc_shipping', label: 'Courier', amountMinor: 25000 });
    const r = await call('PATCH', `/v1/style-quotes/${quoteId}?projectId=${projectId}`, { approvedBudgetMinor: 600000, status: 'under_review' });
    const quote = r.json().quote;
    // 500,000 + 150,000 + 25,000 = 675,000; 600,000 − 675,000 = −75,000 (over budget)
    expect(quote.totalMinor).toBe(675000);
    expect(quote.totalHours).toBe(12.5);
    expect(quote.differenceMinor).toBe(-75000);
    expect(quote.status).toBe('under_review');
  });

  it('editing a line recomputes from the stored hours and a new rate', async () => {
    const quote = (await call('GET', `/v1/projects/${projectId}/style-quotes`)).json().quotes[0];
    const labourLine = (quote.lines as { id: string; section: string }[]).find((l) => l.section === 'labor');
    const r = await call('PATCH', `/v1/style-quotes/${quoteId}/lines/${labourLine?.id ?? ''}?projectId=${projectId}`, { rateMinor: 50000 });
    expect(r.statusCode, r.body).toBe(200);
    // 12.5 × 50,000 = 625,000
    expect(r.json().quote.subtotals.labor).toBe(625000);
  });
});

describe('couriers and shipments', () => {
  let courierId = '';

  it('a courier needs a tracking pattern with {ref}, and money with its currency', async () => {
    expect((await call('POST', '/v1/couriers', { name: 'Swift Parcel', trackingUrlPattern: 'https://track.example/x' })).statusCode).toBe(400);
    expect((await call('POST', '/v1/couriers', { name: 'Swift Parcel', usualCostMinor: 25000 })).statusCode).toBe(400);
    const r = await call('POST', '/v1/couriers', { name: 'Swift Parcel', usualCostMinor: 25000, currency: 'INR',
      trackingUrlPattern: 'https://track.example/{ref}' });
    expect(r.statusCode, r.body).toBe(201);
    courierId = r.json().id as string;
  });

  it('shipments: tracking link from the pattern, delivered gets a date, on time N of M, spend this month', async () => {
    const today = new Date().toISOString().slice(0, 10);
    const make = (title: string, cost: number, dueOn: string) => call('POST', `/v1/projects/${projectId}/shipments`, {
      title, fromLabel: 'Workshop', toLabel: 'Stage 4', courierId, vendorId, trackingRef: 'AB 12', costMinor: cost,
      currency: 'INR', shippedOn: today, dueOn });
    const a = await make('Fittings', 30000, today);
    const b = await make('Coats', 50000, today);
    expect(a.statusCode, a.body).toBe(201);
    expect(a.json().shipment.trackingUrl).toBe('https://track.example/AB%2012');
    const delivered = await call('PATCH', `/v1/shipments/${a.json().shipment.id as string}?projectId=${projectId}`, { status: 'delivered' });
    expect(delivered.json().shipment.deliveredOn).toBe(today);
    const couriers = (await call('GET', `/v1/couriers?projectId=${projectId}`)).json().couriers as { id: string; onTime: unknown }[];
    expect(couriers.find((c) => c.id === courierId)?.onTime).toEqual({ n: 1, of: 1 });
    const list = await call('GET', `/v1/projects/${projectId}/shipments`);
    // 30,000 + 50,000 = 80,000 over 2 shipments → average 40,000
    expect(list.json().thisMonth).toEqual([{ currency: 'INR', totalMinor: 80000, shipments: 2, averageMinor: 40000 }]);
    expect(b.json().shipment.status).toBe('pickup_pending');
  });

  it("another org cannot list this production's shipments", async () => {
    expect((await call('GET', `/v1/projects/${projectId}/shipments`, undefined, as(outsider, OTHER))).statusCode).toBe(404);
  });
});
