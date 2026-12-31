/**
 * DESIGNER HOME, PART 1 — research notes (private to their author), clients,
 * the closet, brands and their productions, shop bookmarks, saved articles,
 * the overview's figures and the activity feed.
 *
 * Figures are asserted against rows this file wrote, the arithmetic beside
 * each. A second member shows a note is private; a second org shows the scope.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const ORG = 'a7a7a7a7-a7a7-4a7a-8a7a-a7a7a7a7a7a7';
const OTHER = 'b8b8b8b8-b8b8-4b8b-8b8b-b8b8b8b8b8b8';

let app: FastifyInstance;
let owner: postgres.Sql;
let ana = '';
let ben = '';
let outsider = '';
let projectId = '';
let vendorId = '';

const as = (sub: string, org = ORG) => ({ authorization: `Bearer ${app.jwt.sign({ sub })}`, 'x-org-id': org });
const call = (method: 'GET' | 'POST' | 'PATCH' | 'DELETE', url: string, payload?: unknown, headers = as(ana)) =>
  app.inject({ method, url, headers, ...(payload === undefined ? {} : { payload: payload as never }) });

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  owner = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
  await owner`select set_config('app.current_org', ${ORG}, false)`;
  await owner`insert into orgs (id, org_id, name) values (${ORG}, ${ORG}, 'Atelier Nine')`;
  const [a] = await owner<{ id: string }[]>`insert into users (email, display_name) values ('ana@d.test', 'Ana Brook') returning id`;
  const [b] = await owner<{ id: string }[]>`insert into users (email) values ('ben@d.test') returning id`;
  ana = a?.id ?? ''; ben = b?.id ?? '';
  await owner`insert into memberships (org_id, user_id, role) values (${ORG}, ${ana}::uuid, 'designer'), (${ORG}, ${ben}::uuid, 'designer')`;
  const [p] = await owner<{ id: string }[]>`insert into projects (org_id, title) values (${ORG}, 'Harbour Lights') returning id`;
  projectId = p?.id ?? '';
  await owner`insert into projects (org_id, title) values (${ORG}, 'Second Feature')`;
  await owner`insert into characters (org_id, project_id, normalized, canonical_name) values
    (${ORG}, ${projectId}, 'VESNA', 'Vesna'), (${ORG}, ${projectId}, 'DRAGUTIN', 'Dragutin')`;
  const [v] = await owner<{ id: string }[]>`insert into vendors (org_id, name, created_by) values (${ORG}, 'Needle Row', ${ana}::uuid) returning id`;
  vendorId = v?.id ?? '';
  await owner`select set_config('app.current_org', ${OTHER}, false)`;
  await owner`insert into orgs (id, org_id, name) values (${OTHER}, ${OTHER}, 'Elsewhere')`;
  const [o] = await owner<{ id: string }[]>`insert into users (email) values ('o@x.test') returning id`;
  outsider = o?.id ?? '';
  await owner`insert into memberships (org_id, user_id, role) values (${OTHER}, ${outsider}::uuid, 'designer')`;
  await owner`select set_config('app.current_org', ${ORG}, false)`;
  app = await buildServer({ databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 1, storage: TEST_STORAGE });
  await app.ready();
}, 60_000);

afterAll(async () => {
  await app?.close();
  await owner?.end({ timeout: 5 });
});

describe('research notes are private to their author', () => {
  let noteId = '';
  it('saves a note with sources and tags, trimmed and deduplicated', async () => {
    const r = await call('POST', '/v1/research-notes', {
      title: 'Naval insignia, 1812', body: 'Epaulettes by rank.', projectId,
      sources: ['https://archive.example/a', ' https://archive.example/a '], tags: ['Period', 'period', 'navy'],
    });
    expect(r.statusCode, r.body).toBe(201);
    noteId = r.json().item.id as string;
    expect(r.json().item.sources).toEqual(['https://archive.example/a']);
    expect(r.json().item.tags).toEqual(['Period', 'navy']);
  });

  it('another member of the same org sees none of it, and cannot edit or delete it', async () => {
    expect((await call('GET', '/v1/research-notes', undefined, as(ben))).json().count).toBe(0);
    expect((await call('PATCH', `/v1/research-notes/${noteId}`, { title: 'Mine now' }, as(ben))).statusCode).toBe(404);
    expect((await call('DELETE', `/v1/research-notes/${noteId}`, undefined, as(ben))).statusCode).toBe(404);
    expect((await call('GET', '/v1/research-notes')).json().count).toBe(1);
  });

  it('refuses a source that is not https', async () => {
    expect((await call('POST', '/v1/research-notes', { title: 'X', sources: ['http://plain.example'] })).statusCode).toBe(400);
  });
});

describe('the client and vendor directories (0256)', () => {
  it('keeps one list by category, and another organisation can neither see nor change it', async () => {
    const made = await call('POST', '/v1/directory', { category: 'own', name: 'A. Okafor', tags: ['Silk'], linkedin: 'https://a.example' });
    expect(made.statusCode, made.body).toBe(201);
    const id = made.json().item.id as string;
    expect((await call('PATCH', `/v1/directory/${id}`, { category: 'vendor' })).json().item).toMatchObject({ category: 'vendor', name: 'A. Okafor', tags: ['Silk'] });
    expect((await call('POST', '/v1/directory', { category: 'other', name: 'B' })).statusCode).toBe(400);
    expect((await call('POST', '/v1/directory', { category: 'client', name: 'B', email: 'no' })).statusCode).toBe(400);
    expect((await call('GET', '/v1/directory')).json().count).toBe(1);
    const theirs = as(outsider, OTHER);
    expect((await call('GET', '/v1/directory', undefined, theirs)).json().count).toBe(0);
    expect((await call('PATCH', `/v1/directory/${id}`, { name: 'Taken' }, theirs)).statusCode).toBe(404);
    expect((await call('DELETE', `/v1/directory/${id}`, undefined, theirs)).statusCode).toBe(404);
    expect((await call('GET', '/v1/directory')).json().items[0].name).toBe('A. Okafor');
    expect((await call('DELETE', `/v1/directory/${id}`)).statusCode).toBe(204);
  });

  /** What the database itself hands a person, whatever the API asks it: the app's own role, with that person acting. */
  const asPerson = async <T>(user: string | null, run: (tx: postgres.TransactionSql) => Promise<T>): Promise<T> => {
    const db = postgres(APP_URL, { max: 1, onnotice: () => {} });
    try {
      return await db.begin(async (tx) => {
        await tx`select set_config('app.current_org', ${ORG}, true)`;
        if (user !== null) await tx`select set_config('app.current_user', ${user}, true)`;
        return run(tx);
      }) as T;
    } finally {
      await db.end({ timeout: 5 });
    }
  };

  it('My Contacts are private to who added them: another member, the owner included, cannot see, edit or delete one', async () => {
    const [boss] = await owner<{ id: string }[]>`insert into users (email) values ('boss@d.test') returning id`;
    const bossId = boss?.id ?? '';
    await owner`insert into memberships (org_id, user_id, role) values (${ORG}, ${bossId}::uuid, 'owner')`;
    const made = await call('POST', '/v1/directory', { category: 'own', name: 'Private Person', phone: '+44 20 7946 0001' });
    expect(made.statusCode, made.body).toBe(201);
    const id = made.json().item.id as string;
    expect((await call('GET', '/v1/directory')).json().items.map((c: { id: string }) => c.id)).toEqual([id]);

    for (const other of [ben, bossId]) {
      expect((await call('GET', '/v1/directory', undefined, as(other))).json()).toMatchObject({ items: [], count: 0 });
      expect((await call('PATCH', `/v1/directory/${id}`, { name: 'Taken' }, as(other))).statusCode).toBe(404);
      expect((await call('PATCH', `/v1/directory/${id}`, { category: 'client' }, as(other))).statusCode).toBe(404);
      expect((await call('DELETE', `/v1/directory/${id}`, undefined, as(other))).statusCode).toBe(404);
      // The table's own policy, with no route in the way.
      expect(await asPerson(other, (tx) => tx`select id from directory_contacts where id = ${id}::uuid`)).toHaveLength(0);
      expect((await asPerson(other, (tx) => tx`update directory_contacts set name = 'Taken' where id = ${id}::uuid`)).count).toBe(0);
      expect((await asPerson(other, (tx) => tx`delete from directory_contacts where id = ${id}::uuid`)).count).toBe(0);
    }
    expect(await asPerson(null, (tx) => tx`select id from directory_contacts where id = ${id}::uuid`)).toHaveLength(0);
    expect(await asPerson(ana, (tx) => tx`select id from directory_contacts where id = ${id}::uuid`)).toHaveLength(1);
    // Nobody can plant one in another person's book either.
    await expect(asPerson(ben, (tx) => tx`insert into directory_contacts (org_id, category, name, created_by) values (${ORG}, 'own', 'Planted', ${ana}::uuid)`))
      .rejects.toThrow(/row-level security/);
    expect((await call('GET', '/v1/directory')).json().items).toMatchObject([{ id, name: 'Private Person', category: 'own' }]);

    // Moved to a directory it is the studio's; only who added it can take it back.
    expect((await call('PATCH', `/v1/directory/${id}`, { category: 'client' })).statusCode).toBe(200);
    expect((await call('GET', '/v1/directory', undefined, as(ben))).json().items).toMatchObject([{ id, category: 'client' }]);
    expect((await call('PATCH', `/v1/directory/${id}`, { focus: 'Suits' }, as(ben))).statusCode).toBe(400);
    expect((await call('PATCH', `/v1/directory/${id}`, { location: 'Pune' }, as(ben))).statusCode).toBe(200);
    expect((await call('PATCH', `/v1/directory/${id}`, { category: 'own' }, as(ben))).statusCode).toBe(403);
    await expect(asPerson(ben, (tx) => tx`update directory_contacts set category = 'own' where id = ${id}::uuid`)).rejects.toThrow(/row-level security/);
    expect((await call('PATCH', `/v1/directory/${id}`, { category: 'own' })).statusCode).toBe(200);
    expect((await call('GET', '/v1/directory', undefined, as(ben))).json().count).toBe(0);
  });
});

describe('clients, closet, brands, bookmarks, articles', () => {
  it('a personal client refuses a malformed email with a 400, not a failed write', async () => {
    expect((await call('POST', '/v1/personal-clients', { name: 'A. Okafor', email: 'not an address' })).statusCode).toBe(400);
    expect((await call('POST', '/v1/personal-clients', { name: 'A. Okafor', email: 'a@okafor.example', focus: 'Bespoke suits' })).statusCode).toBe(201);
  });

  it('a closet piece has its own vocabulary and item route', async () => {
    const r = await call('POST', '/v1/closet', { title: 'Linen overshirt', brand: 'Loom & Lantern', category: 'top', year: 2021 });
    expect(r.statusCode, r.body).toBe(201);
    expect((await call('POST', '/v1/closet', { title: 'X', category: 'coat' })).statusCode).toBe(400);
    expect((await call('PATCH', `/v1/closet/${r.json().item.id as string}`, { note: 'Fits a 40 chest' })).statusCode).toBe(200);
    // A piece from before the wider categories is given one; its first category stays as it was.
    expect((await call('PATCH', `/v1/closet/${r.json().item.id as string}`, { group: 'Fashion Casuals', type: 'Shirts' })).json().item)
      .toMatchObject({ group: 'Fashion Casuals', type: 'Shirts', category: 'top' });
  });

  it('plans closet pieces, keeps a look, and never takes another org\'s piece', async () => {
    const made = await call('POST', '/v1/closet', { title: 'Teal sherwani', group: 'Fashion Couture', type: 'Sherwani', colour: '#0F7A5A', occasions: ['Wedding'] });
    expect(made.statusCode, made.body).toBe(201);
    const id = made.json().item.id as string;
    expect(made.json().item).toMatchObject({ group: 'Fashion Couture', type: 'Sherwani', colour: '#0f7a5a', occasions: ['Wedding'] });
    expect((await call('POST', '/v1/closet/plan', { slot: 'd:Sat', itemIds: [id] })).statusCode).toBe(204);
    expect((await call('POST', '/v1/closet/occasions', { name: 'Reception' })).statusCode).toBe(201);
    expect((await call('POST', '/v1/closet/occasions', { name: 'reception' })).statusCode).toBe(409);
    const look = { name: 'Evening', slot: 'o:Reception', tags: ['Regal'], notes: 'Silk', items: [{ itemId: id, x: 40, y: 50, scale: 110, z: 1 }] };
    const saved = await call('POST', '/v1/closet/looks', look);
    expect(saved.statusCode, saved.body).toBe(201);
    const board = (await call('GET', '/v1/closet/board')).json();
    expect(board.plan.map((p: { slot: string }) => p.slot).sort()).toEqual(['d:Sat', 'o:Reception']);
    expect(board.looks[0]).toMatchObject({ name: 'Evening', slot: 'o:Reception', tags: ['Regal'], items: look.items });

    // The other org sees none of it, and cannot pin this org's piece to its own canvas or look.
    const theirs = as(outsider, OTHER);
    expect((await call('GET', '/v1/closet/board', undefined, theirs)).json()).toEqual({ plan: [], occasions: [], looks: [] });
    expect((await call('POST', '/v1/closet/plan', { slot: 'd:Sat', itemIds: [id] }, theirs)).statusCode).toBe(404);
    expect((await call('POST', '/v1/closet/looks', look, theirs)).statusCode).toBe(404);
    expect((await call('PATCH', `/v1/closet/looks/${saved.json().id as string}`, look, theirs)).statusCode).toBe(404);
    expect((await call('DELETE', `/v1/closet/looks/${saved.json().id as string}`, undefined, theirs)).statusCode).toBe(404);

    // Removing the piece takes it off the canvas and the board.
    expect((await call('DELETE', `/v1/closet/${id}`)).statusCode).toBe(204);
    const after = (await call('GET', '/v1/closet/board')).json();
    expect(after.plan).toEqual([]);
    expect(after.looks[0].items).toEqual([]);
  });

  it('a brand is favourited, and counts the productions it worked with', async () => {
    const r = await call('POST', '/v1/brands', { name: 'Loom & Lantern', city: 'Jaipur', categories: ['bridal', 'block print'] });
    expect(r.statusCode, r.body).toBe(201);
    const id = r.json().item.id as string;
    expect(r.json().item.favourite).toBe(false);
    expect((await call('PATCH', `/v1/brands/${id}`, { favourite: true })).json().item.favourite).toBe(true);
    expect((await call('PATCH', `/v1/brands/${id}`, { favourite: 'yes' })).statusCode).toBe(400);
    expect((await call('POST', `/v1/brands/${id}/productions`, { projectId })).statusCode).toBe(201);
    expect((await call('POST', `/v1/brands/${id}/productions`, { projectId })).statusCode).toBe(201); // idempotent
    const links = (await call('GET', '/v1/brand-productions')).json().links as { brandId: string }[];
    expect(links.filter((l) => l.brandId === id)).toHaveLength(1);
  });

  it('a bookmark needs an https link; an article can be tagged to a production', async () => {
    expect((await call('POST', '/v1/shop-bookmarks', { name: 'Thread Street', url: 'http://thread.example' })).statusCode).toBe(400);
    expect((await call('POST', '/v1/shop-bookmarks', { name: 'Thread Street', url: 'https://thread.example' })).statusCode).toBe(201);
    const a = await call('POST', '/v1/saved-articles', { title: 'Ageing wool by hand', url: 'https://notes.example/a', readMinutes: 9, projectId });
    expect(a.statusCode, a.body).toBe(201);
    expect(a.json().item.projectId).toBe(projectId);
  });

  it("another org's production cannot be named on an article", async () => {
    const r = await call('POST', '/v1/saved-articles', { title: 'X', url: 'https://x.example', projectId }, as(outsider, OTHER));
    expect(r.statusCode).toBe(404);
  });
});

describe('the overview and the activity feed', () => {
  it('counts what is due, open and in transit, and the tiles, from stored rows', async () => {
    const day = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
    await owner`insert into purchase_orders (org_id, project_id, vendor_id, title, status, ordered_on, due_on, delivered_on, currency, created_by) values
      (${ORG}, ${projectId}, ${vendorId}, 'Due soon', 'sent', ${day(-3)}, ${day(3)}, null, 'INR', ${ana}::uuid),
      (${ORG}, ${projectId}, ${vendorId}, 'Overdue', 'in_progress', ${day(-20)}, ${day(-2)}, null, 'INR', ${ana}::uuid),
      (${ORG}, ${projectId}, ${vendorId}, 'Done', 'delivered', ${day(-30)}, ${day(-10)}, ${day(-11)}, 'INR', ${ana}::uuid)`;
    await owner`insert into material_requests (org_id, project_id, vendor_id, title, direction, created_by) values (${ORG}, ${projectId}, ${vendorId}, 'Buttons', 'arrange', ${ana}::uuid)`;
    await owner`insert into shipments (org_id, project_id, title, from_label, to_label, status, created_by)
      values (${ORG}, ${projectId}, 'Toiles', 'Workshop', 'Set', 'in_transit', ${ana}::uuid)`;
    const r = await call('GET', `/v1/designer/overview?projectId=${projectId}`);
    expect(r.statusCode, r.body).toBe(200);
    expect(r.json().today).toEqual({ ordersDueThisWeek: 1, openRequests: 1, shipmentsInTransit: 1 });
    // 2 productions, 2 characters; open = sent + in_progress = 2, overdue = 1; no invoices this month.
    expect(r.json().tiles).toEqual({ productions: 2, characters: 2, openOrders: 2, overdueOrders: 1, spendThisMonth: [] });
  });

  it("the feed lists what happened, newest first, and keeps a note to its author's feed", async () => {
    const mine = (await call('GET', '/v1/activity')).json().events as { kind: string; at: string }[];
    expect(mine.length).toBeGreaterThan(5);
    expect(mine.some((e) => e.kind === 'note')).toBe(true);
    const sorted = [...mine].sort((x, y) => y.at.localeCompare(x.at));
    expect(mine.map((e) => e.at)).toEqual(sorted.map((e) => e.at));
    const theirs = (await call('GET', '/v1/activity', undefined, as(ben))).json().events as { kind: string }[];
    expect(theirs.some((e) => e.kind === 'note')).toBe(false);
  });

  it('every event in the feed has its own identity, so a page can key on it', async () => {
    const events = (await call('GET', '/v1/activity')).json().events as { kind: string; id: string }[];
    // Non-vacuous: the fixture above writes more than five events.
    expect(events.length).toBeGreaterThan(5);
    expect(events.every((e) => typeof e.id === 'string' && e.id !== '')).toBe(true);
    expect(new Set(events.map((e) => `${e.kind}:${e.id}`)).size).toBe(events.length);
  });
});
