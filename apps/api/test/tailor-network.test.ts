/**
 * THE TAILOR NETWORK, PART 1 — workshop fields, the simple lists, reviews,
 * purchase orders, study materials, clientele, and the stats computed from them.
 *
 * Every stat is asserted against orders this file wrote, with the arithmetic
 * written out beside it. A second org exists so a missing scope fails loudly.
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
const ORG = 'c3c3c3c3-c3c3-4c3c-8c3c-c3c3c3c3c3c3';
const OTHER = 'd4d4d4d4-d4d4-4d4d-8d4d-d4d4d4d4d4d4';

let app: FastifyInstance;
let owner: postgres.Sql;
let userId = '';
let secondUser = '';
let outsider = '';
let projectId = '';
let otherProject = '';
let characterId = '';
let vendorId = '';

const auth = (sub = userId, org = ORG) => ({
  authorization: `Bearer ${app.jwt.sign({ sub })}`,
  'x-org-id': org,
});

const call = (method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE', url: string, payload?: unknown, headers = auth()) =>
  app.inject({ method, url, headers, ...(payload === undefined ? {} : { payload: payload as never }) });

/** The moodboard upload sequence's first half: presign, then PUT the bytes. */
async function upload(bytes: Uint8Array, project = projectId, headers = auth()): Promise<string> {
  const sha256 = createHash('sha256').update(bytes).digest('hex');
  const presigned = await app.inject({
    method: 'POST', url: `/v1/projects/${project}/uploads`, headers, payload: { sha256 },
  });
  expect(presigned.statusCode, presigned.body).toBe(200);
  const put = await fetch((presigned.json() as { url: string }).url, { method: 'PUT', body: bytes });
  expect(put.ok, `storage PUT failed ${put.status}`).toBe(true);
  return sha256;
}

// The smallest valid PNG: 1x1, generated here rather than committed as a file.
const PNG = Uint8Array.from(Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGD4DwABBAEAwS2OUAAAAABJRU5ErkJggg==', 'base64'));
const PDF = new TextEncoder().encode('%PDF-1.4\n% a tiny test document\n%%EOF\n');

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  owner = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
  await owner`select set_config('app.current_org', ${ORG}, false)`;
  await owner`insert into orgs (id, org_id, name) values (${ORG}, ${ORG}, 'Stitch Co')`;
  const [u] = await owner<{ id: string }[]>`
    insert into users (email, display_name) values ('rana@tailor.test', 'Rana Osei') returning id`;
  userId = u?.id ?? '';
  const [u2] = await owner<{ id: string }[]>`insert into users (email) values ('tomas@tailor.test') returning id`;
  secondUser = u2?.id ?? '';
  await owner`insert into memberships (org_id, user_id, role) values
    (${ORG}, ${userId}::uuid, 'designer'), (${ORG}, ${secondUser}::uuid, 'designer')`;
  const [p] = await owner<{ id: string }[]>`
    insert into projects (org_id, title) values (${ORG}, 'Harbour Lights') returning id`;
  projectId = p?.id ?? '';
  const [c] = await owner<{ id: string }[]>`
    insert into characters (org_id, project_id, normalized, canonical_name)
    values (${ORG}, ${projectId}, 'VESNA', 'Vesna') returning id`;
  characterId = c?.id ?? '';

  await owner`select set_config('app.current_org', ${OTHER}, false)`;
  await owner`insert into orgs (id, org_id, name) values (${OTHER}, ${OTHER}, 'Elsewhere')`;
  const [o] = await owner<{ id: string }[]>`insert into users (email) values ('out@other.test') returning id`;
  outsider = o?.id ?? '';
  await owner`insert into memberships (org_id, user_id, role) values (${OTHER}, ${outsider}::uuid, 'designer')`;
  const [op] = await owner<{ id: string }[]>`
    insert into projects (org_id, title) values (${OTHER}, 'Other Feature') returning id`;
  otherProject = op?.id ?? '';

  app = await buildServer({ databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 1, storage: TEST_STORAGE });
  await app.ready();

  const created = await call('POST', '/v1/vendors', { name: 'Needle Row', kind: 'tailor', city: 'Pune' });
  expect(created.statusCode, created.body).toBe(201);
  vendorId = created.json().vendor.id as string;
}, 60_000);

afterAll(async () => {
  await app?.close();
  await owner?.end({ timeout: 5 });
});

const vendor = async (id = vendorId): Promise<Record<string, unknown> & { stats: Record<string, unknown> }> => {
  const r = await call('GET', '/v1/vendors');
  expect(r.statusCode, r.body).toBe(200);
  const v = (r.json().vendors as { id: string }[]).find((x) => x.id === id);
  expect(v, 'vendor is listed').toBeDefined();
  return v as never;
};

describe('workshop details', () => {
  it('a vendor starts with no stats to show — nulls, not zeros that read as measurements', async () => {
    const v = await vendor();
    expect(v.stats).toMatchObject({
      activeOrders: 0, deliveredOrders: 0, avgTurnaroundDays: null, onTime: null,
      reviewAverage: null, reviewCount: 0,
    });
  });

  it('accepts the new kinds, and every old one', async () => {
    for (const kind of ['raw_material', 'factory', 'dyer']) {
      const r = await call('POST', '/v1/vendors', { name: `Kind ${kind}`, kind });
      expect(r.statusCode, r.body).toBe(201);
    }
  });

  it('saves the workshop fields and attributes the video link', async () => {
    const r = await call('PATCH', `/v1/vendors/${vendorId}`, {
      tagline: 'Period coats and hand finishing', masterTailor: 'A. Brannigan', teamSize: 14,
      foundedYear: 1992, website: 'https://needle-row.test', videoUrl: 'https://video.test/walkthrough',
    });
    expect(r.statusCode, r.body).toBe(200);
    expect(r.json().vendor).toMatchObject({ tagline: 'Period coats and hand finishing', teamSize: 14, foundedYear: 1992 });
    const profile = await call('GET', `/v1/vendors/${vendorId}/profile`);
    expect(profile.json()).toMatchObject({ videoUrl: 'https://video.test/walkthrough', videoSetBy: 'Rana Osei' });
  });

  it('refuses a founding year in the future, a non-https website, and a team of zero', async () => {
    const next = new Date().getUTCFullYear() + 1;
    expect((await call('PATCH', `/v1/vendors/${vendorId}`, { foundedYear: next })).statusCode).toBe(400);
    expect((await call('PATCH', `/v1/vendors/${vendorId}`, { website: 'http://plain.test' })).statusCode).toBe(400);
    expect((await call('PATCH', `/v1/vendors/${vendorId}`, { teamSize: 0 })).statusCode).toBe(400);
  });

  it('a cover is uploaded through the derived key, and another org cannot attach to this one', async () => {
    const sha256 = await upload(PNG);
    const r = await call('PUT', `/v1/vendors/${vendorId}/cover?projectId=${projectId}`, { sha256, mediaType: 'image/png' });
    expect(r.statusCode, r.body).toBe(200);
    expect(r.json().coverUrl).toMatch(/^http/);
    expect((await vendor()).hasCover).toBe(true);
    // Another org naming this org's production: the project read goes through RLS.
    const foreign = await call('PUT', `/v1/vendors/${vendorId}/cover?projectId=${projectId}`,
      { sha256, mediaType: 'image/png' }, auth(outsider, OTHER));
    expect(foreign.statusCode).toBe(404);
  });

  it('refuses a storageKey field outright — a client never names an object', async () => {
    const r = await call('PUT', `/v1/vendors/${vendorId}/cover?projectId=${projectId}`,
      { sha256: 'a'.repeat(64), mediaType: 'image/png', storageKey: 'orgs/x/y' });
    expect(r.statusCode).toBe(400);
    expect(r.json().error).toMatch(/storageKey/);
  });
});

describe('branches, tags and other clients', () => {
  it('adds and removes a branch', async () => {
    const r = await call('POST', `/v1/vendors/${vendorId}/branches`, { label: 'North yard', address: '12 Mill Lane' });
    expect(r.statusCode, r.body).toBe(201);
    expect(r.json().item).toMatchObject({ label: 'North yard', address: '12 Mill Lane', createdBy: 'Rana Osei' });
    const del = await call('DELETE', `/v1/vendor-branches/${r.json().item.id as string}`);
    expect(del.statusCode).toBe(204);
  });

  it('a tag is unique per workshop, case-insensitively, and appears on the directory row', async () => {
    expect((await call('POST', `/v1/vendors/${vendorId}/tags`, { kind: 'category', tag: 'Military' })).statusCode).toBe(201);
    const dup = await call('POST', `/v1/vendors/${vendorId}/tags`, { kind: 'category', tag: 'military' });
    expect(dup.statusCode).toBe(409);
    expect((await vendor()).tags).toEqual(['Military']);
  });

  it('a tag names its list: a category or a service, never filed by default', async () => {
    const missing = await call('POST', `/v1/vendors/${vendorId}/tags`, { tag: 'Alterations' });
    expect(missing.statusCode).toBe(400);
    expect(missing.json().error).toBe('kind is required');
    const wrong = await call('POST', `/v1/vendors/${vendorId}/tags`, { kind: 'colour', tag: 'Red' });
    expect(wrong.statusCode).toBe(400);
    // The same word may be on both lists — the design shows Embroidery as each.
    expect((await call('POST', `/v1/vendors/${vendorId}/tags`, { kind: 'category', tag: 'Embroidery' })).statusCode).toBe(201);
    expect((await call('POST', `/v1/vendors/${vendorId}/tags`, { kind: 'service', tag: 'Embroidery' })).statusCode).toBe(201);
    const list = await call('GET', `/v1/vendors/${vendorId}/tags`);
    expect(list.statusCode).toBe(200);
    const kinds = (list.json().items as { kind: string; tag: string }[])
      .filter((t) => t.tag === 'Embroidery').map((t) => t.kind);
    expect(kinds).toEqual(['category', 'service']);
    // The directory row keeps the two lists apart, so neither repeats a word.
    const row = await vendor();
    expect(row.tags).toEqual(['Embroidery', 'Military']);
    expect(row.services).toEqual(['Embroidery']);
  });

  it('refuses an unknown field by name', async () => {
    const r = await call('POST', `/v1/vendors/${vendorId}/clients`, { name: 'Okafor Bridal', rating: 5 });
    expect(r.statusCode).toBe(400);
    expect(r.json().error).toMatch(/rating/);
  });

  it('other clients are created, edited and deleted', async () => {
    const r = await call('POST', `/v1/vendors/${vendorId}/clients`, { name: 'Okafor Bridal', kind: 'personal' });
    expect(r.statusCode, r.body).toBe(201);
    const id = r.json().item.id as string;
    const edit = await call('PATCH', `/v1/vendor-clients/${id}`, { note: 'Recurring every season' });
    expect(edit.json().item).toMatchObject({ name: 'Okafor Bridal', note: 'Recurring every season' });
    expect((await call('GET', `/v1/vendors/${vendorId}/clients`)).json().count).toBe(1);
    expect((await call('DELETE', `/v1/vendor-clients/${id}`)).statusCode).toBe(204);
  });

  it("another org's vendor is a 404, the same as none", async () => {
    const foreign = await call('GET', `/v1/vendors/${vendorId}/clients`, undefined, auth(outsider, OTHER));
    expect(foreign.statusCode).toBe(404);
  });
});

describe('the catalogue and capabilities', () => {
  it('a catalogue piece carries an uploaded image; a capability lives in its own list', async () => {
    const sha256 = await upload(PNG);
    const work = await call('POST', `/v1/vendors/${vendorId}/work?projectId=${projectId}`,
      { title: 'Frock coat', category: 'Coat', year: 2024, sha256, mediaType: 'image/png' });
    expect(work.statusCode, work.body).toBe(201);
    expect(work.json().item.imageUrl).toMatch(/^http/);
    const cap = await call('POST', `/v1/vendors/${vendorId}/capabilities`, { title: 'Hand-stitched buttonholes' });
    expect(cap.statusCode, cap.body).toBe(201);
    expect(cap.json().item.imageUrl).toBeNull();
    expect((await call('GET', `/v1/vendors/${vendorId}/work`)).json().count).toBe(1);
    expect((await call('GET', `/v1/vendors/${vendorId}/capabilities`)).json().count).toBe(1);
  });
});

describe('your team\'s reviews', () => {
  it('one review per member: a second write replaces the first', async () => {
    expect((await call('PUT', `/v1/vendors/${vendorId}/reviews/mine`, { rating: 3 })).statusCode).toBe(200);
    expect((await call('PUT', `/v1/vendors/${vendorId}/reviews/mine`, { rating: 5, comment: 'Clean seams' })).statusCode).toBe(200);
    expect((await call('PUT', `/v1/vendors/${vendorId}/reviews/mine`, { rating: 4 }, auth(secondUser))).statusCode).toBe(200);
    const list = await call('GET', `/v1/vendors/${vendorId}/reviews`);
    expect(list.json().count).toBe(2);
    // (5 + 4) / 2 = 4.5, from two reviews by this team.
    expect((await vendor()).stats).toMatchObject({ reviewAverage: 4.5, reviewCount: 2 });
  });

  it('refuses a rating outside 1–5', async () => {
    expect((await call('PUT', `/v1/vendors/${vendorId}/reviews/mine`, { rating: 6 })).statusCode).toBe(400);
  });
});

describe('purchase orders and the stats they produce', () => {
  const create = (over: Record<string, unknown>) => call('POST', `/v1/projects/${projectId}/purchase-orders`, {
    vendorId, title: 'Frock coat', orderedOn: '2026-09-01', currency: 'INR', ...over,
  });
  const deliver = (id: string, deliveredOn: string) =>
    call('PATCH', `/v1/purchase-orders/${id}?projectId=${projectId}`, { status: 'delivered', deliveredOn });

  it('an order computes its total from its lines and derives its reference', async () => {
    const r = await create({
      characterId, lines: [
        { description: 'Wool', quantity: 2.5, unit: 'm', rateMinor: 80000 },
        { description: 'Tailoring', quantity: 1, unit: 'pc', rateMinor: 450000 },
      ],
    });
    expect(r.statusCode, r.body).toBe(201);
    const order = r.json().order;
    // 2.5 × 80,000 + 1 × 450,000 = 650,000 minor units.
    expect(order.totalMinor).toBe(650000);
    expect(order.reference).toMatch(/^PO-[0-9A-F]{8}$/);
    expect(order.characterName).toBe('Vesna');
  });

  it('three delivered orders, two on time, give "2 of 3" and the average turnaround', async () => {
    // ordered 09-01; due 09-20; delivered 09-15 → 14 days, on time
    const a = (await create({ dueOn: '2026-09-20' })).json().order.id as string;
    // ordered 09-01; due 09-10; delivered 09-21 → 20 days, late
    const b = (await create({ dueOn: '2026-09-10' })).json().order.id as string;
    // ordered 09-01; due 09-30; delivered 09-30 → 29 days, on time (on the day counts)
    const c = (await create({ dueOn: '2026-09-30' })).json().order.id as string;
    for (const [id, on] of [[a, '2026-09-15'], [b, '2026-09-21'], [c, '2026-09-30']] as const) {
      const r = await deliver(id, on);
      expect(r.statusCode, r.body).toBe(200);
    }
    const stats = (await vendor()).stats;
    expect(stats.deliveredOrders).toBe(3);
    expect(stats.onTime).toEqual({ n: 2, of: 3 });
    // (14 + 20 + 29) / 3 = 21.0
    expect(stats.avgTurnaroundDays).toBe(21);
    expect(stats.turnaroundFrom).toBe(3);
  });

  it('a sent order counts as active; marking it delivered without a date records today', async () => {
    const id = (await create({ status: 'sent' })).json().order.id as string;
    expect((await vendor()).stats.activeOrders).toBe(1);
    const r = await call('PATCH', `/v1/purchase-orders/${id}?projectId=${projectId}`, { status: 'delivered' });
    expect(r.statusCode, r.body).toBe(200);
    expect(r.json().order.deliveredOn).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect((await vendor()).stats.activeOrders).toBe(0);
  });

  it('says how many days until due, and that an order is overdue', async () => {
    const r = await create({ status: 'sent', orderedOn: '2020-01-01', dueOn: '2020-02-01' });
    expect(r.json().order.dueInDays).toBeLessThan(0);
  });

  it('only a draft can be deleted', async () => {
    const draft = (await create({})).json().order.id as string;
    const sent = (await create({ status: 'sent' })).json().order.id as string;
    expect((await call('DELETE', `/v1/purchase-orders/${draft}?projectId=${projectId}`)).statusCode).toBe(204);
    expect((await call('DELETE', `/v1/purchase-orders/${sent}?projectId=${projectId}`)).statusCode).toBe(409);
  });

  it('lines are added and removed, and the total follows', async () => {
    const id = (await create({})).json().order.id as string;
    const added = await call('POST', `/v1/purchase-orders/${id}/lines?projectId=${projectId}`,
      { description: 'Buttons', quantity: 12, unit: 'pc', rateMinor: 1500 });
    expect(added.statusCode, added.body).toBe(201);
    expect(added.json().order.totalMinor).toBe(18000); // 12 × 1,500
    const lineId = added.json().order.lines[0].id as string;
    const removed = await call('DELETE', `/v1/purchase-orders/${id}/lines/${lineId}?projectId=${projectId}`);
    expect(removed.json().order.totalMinor).toBe(0);
  });

  it('a mismatched production is a 404, and a non-derived costume key is refused', async () => {
    const id = (await create({})).json().order.id as string;
    const wrong = await call('PATCH', `/v1/purchase-orders/${id}?projectId=${otherProject}`, { status: 'sent' });
    expect(wrong.statusCode).toBe(404);
    expect((await create({ changeKey: '0b5f7c1e-scene-row-id' })).statusCode).toBe(400);
  });

  it('clientele derives the character from the orders, with the total per currency', async () => {
    const r = await call('GET', `/v1/vendors/${vendorId}/clientele?projectId=${projectId}`);
    expect(r.statusCode, r.body).toBe(200);
    const vesna = (r.json().characters as { characterId: string }[]).find((c) => c.characterId === characterId);
    expect(vesna).toMatchObject({ name: 'Vesna', orders: 1, totals: [{ currency: 'INR', totalMinor: 650000 }] });
  });
});

describe('study materials', () => {
  it('a link is stored as given', async () => {
    const r = await call('POST', `/v1/vendors/${vendorId}/documents`, { title: 'Sizing chart', url: 'https://docs.test/chart' });
    expect(r.statusCode, r.body).toBe(201);
  });

  it('a PDF is stored and only ever served as an attachment, with nosniff', async () => {
    const sha256 = await upload(PDF);
    const r = await call('POST', `/v1/vendors/${vendorId}/documents?projectId=${projectId}`,
      { title: 'Ageing guide', sha256, filename: 'ageing.pdf' });
    expect(r.statusCode, r.body).toBe(201);
    const file = await call('GET', `/v1/vendor-documents/${r.json().id as string}/file`);
    expect(file.statusCode).toBe(200);
    expect(file.headers['content-disposition']).toBe('attachment; filename="ageing.pdf"');
    expect(file.headers['x-content-type-options']).toBe('nosniff');
    expect(file.headers['content-type']).toBe('application/pdf');
  });

  it('refuses a file that is not a PDF, and a document with both a link and a file', async () => {
    const sha256 = await upload(PNG);
    const notPdf = await call('POST', `/v1/vendors/${vendorId}/documents?projectId=${projectId}`, { title: 'X', sha256 });
    expect(notPdf.statusCode).toBe(400);
    const both = await call('POST', `/v1/vendors/${vendorId}/documents?projectId=${projectId}`,
      { title: 'X', sha256, url: 'https://docs.test' });
    expect(both.statusCode).toBe(400);
  });
});

describe('the shared item route', () => {
  it('edits and deletes a capability as well as a catalogue piece', async () => {
    const cap = await call('POST', `/v1/vendors/${vendorId}/capabilities`, { title: 'Pleating' });
    expect(cap.statusCode, cap.body).toBe(201);
    const id = cap.json().item.id as string;
    const edit = await call('PATCH', `/v1/library-items/${id}`, { note: 'Knife and box pleats' });
    expect(edit.statusCode, edit.body).toBe(200);
    expect((await call('DELETE', `/v1/library-items/${id}`)).statusCode).toBe(204);
  });
});
