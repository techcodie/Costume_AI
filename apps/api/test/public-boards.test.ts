/**
 * UPDATE 5 · PROMPT 9 — sharing across studios, safely (0126).
 *
 * Three studios (A posts, B takes part, C is a bystander) and a platform admin.
 * Pinned here:
 *   - B reads A's published lead; B cannot change it — a direct UPDATE is
 *     refused by the database, and the function refuses with its sentence;
 *   - A's private leads are invisible to B; contact details never reach the
 *     published copy (asserted on the column set, and on the answer);
 *   - an application is visible to A and B and to no third studio;
 *   - withdrawing takes a lead off B's board; a platform admin's hide takes it
 *     off everyone's, and settles its reports; anyone else is refused;
 *   - over the day's limit is 429 with when to try again;
 *   - a hire request mails the freelancer from A's side without B ever reading
 *     the address; an enquiry and a workshop piece cross the same way;
 *   - gigs kept in a browser arrive unpublished.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import { LIMITS } from '../src/routes/public-boards.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const ORGS = { a: 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1', b: 'b2b2b2b2-b2b2-4b2b-8b2b-b2b2b2b2b2b2', c: 'c3c3c3c3-c3c3-4c3c-8c3c-c3c3c3c3c3c3' };

let app: FastifyInstance;
let owner: postgres.Sql;
let asApp: postgres.Sql;
const users: Record<string, { id: string; org: string }> = {};

const call = (who: string, method: 'GET' | 'POST', url: string, payload?: unknown) => app.inject({
  method, url,
  headers: { authorization: `Bearer ${app.jwt.sign({ sub: users[who]?.id ?? '' })}`, 'x-org-id': users[who]?.org ?? '' },
  ...(payload === undefined ? {} : { payload: payload as Record<string, unknown> }),
});
const one = async (q: Promise<{ id: string }[]>): Promise<string> => (await q)[0]?.id ?? '';
/** A query as the app role, inside one org's context: what RLS and the grants allow, nothing more. */
const inOrg = <T>(org: string, run: (tx: postgres.TransactionSql) => Promise<T>) => asApp.begin(async (tx) => {
  await tx`select set_config('app.current_org', ${org}, true)`;
  return run(tx);
}) as Promise<T>;

const LEAD = {
  title: 'Pattern maker for a period film', category: 'Pattern makers', budget: '₹40,000', neededBy: '2026-12-20', place: 'Mumbai',
  brief: 'Six bodices, 1940s cut.', needs: 'Draping\nGrading', deliverables: 'Six patterns',
  contact: { name: 'Lead Designer', role: 'Costume designer', email: 'secret-contact@a.test', phone: '+91 98200 00000' },
};

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  owner = postgres(OWNER_URL, { max: 2, onnotice: () => {} });
  asApp = postgres(APP_URL, { max: 1, onnotice: () => {} });
  for (const [k, id] of Object.entries(ORGS)) await owner`insert into orgs (id, org_id, name) values (${id}, ${id}, ${`Studio ${k.toUpperCase()}`})`;
  for (const [who, org] of [['a', ORGS.a], ['b', ORGS.b], ['c', ORGS.c], ['admin', ORGS.c]] as const) {
    const id = await one(owner<{ id: string }[]>`insert into users (email, display_name, is_platform_admin) values (${`${who}@boards.test`}, ${`User ${who}`}, ${who === 'admin'}) returning id`);
    await owner`insert into memberships (org_id, user_id, role) values (${org}, ${id}::uuid, 'owner')`;
    users[who] = { id, org };
  }
  app = await buildServer({ databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 2, storage: TEST_STORAGE, publicUrl: 'https://studio.example' });
  await app.ready();
}, 120_000);

afterAll(async () => {
  await app.close();
  await asApp.end();
  await owner.end();
});

describe('a lead', () => {
  let leadId = '';
  let publicId = '';

  it('is published when posted, and B reads it — without its contact details', async () => {
    const r = await call('a', 'POST', '/v1/leads', LEAD);
    expect(r.statusCode, r.body).toBe(201);
    ({ id: leadId, publicId } = r.json() as { id: string; publicId: string });
    const board = await call('b', 'GET', '/v1/leads/board');
    const leads = board.json().leads as Record<string, unknown>[];
    expect(leads).toHaveLength(1);
    expect(leads[0]?.['id']).toBe(publicId);
    expect(leads[0]?.['poster']).toBe('Studio A');
    expect(leads[0]?.['mine']).toBe(false);
    expect(board.body).not.toContain('secret-contact@a.test');
    expect(board.body).not.toContain('98200');
  });

  it('the published copy has no column for contact details', async () => {
    const cols = (await owner<{ column_name: string }[]>`select column_name from information_schema.columns where table_name = 'public_leads'`).map((c) => c.column_name);
    expect(cols.length).toBeGreaterThan(0);
    expect(cols.filter((c) => c.startsWith('contact'))).toEqual([]);
  });

  it('B cannot change it: the database refuses a direct UPDATE, and the function refuses with its sentence', async () => {
    const direct = await inOrg(ORGS.b, (tx) => tx`update public_leads set title = 'Mine now' where id = ${publicId}::uuid`).catch((e: { code?: string }) => e.code);
    expect(direct).toBe('42501');
    const viaFn = await call('b', 'POST', `/v1/leads/${leadId}/status`, { status: 'filled' });
    expect(viaFn.statusCode).toBe(403);
    expect(viaFn.json().error).toBe('That lead is not your studio\'s to change.');
    const republish = await call('b', 'POST', `/v1/leads/${leadId}/publish`);
    expect(republish.statusCode).toBe(403);
    const [still] = await owner<{ title: string; status: string }[]>`select title, status from public_leads where id = ${publicId}::uuid`;
    expect(still).toEqual({ title: LEAD.title, status: 'open' });
  });

  it('A\'s private row is invisible to B', async () => {
    expect(await inOrg(ORGS.b, (tx) => tx`select 1 from leads`)).toHaveLength(0);
    expect((await call('b', 'GET', '/v1/leads/mine')).json().leads).toEqual([]);
    expect((await call('a', 'GET', '/v1/leads/mine')).json().leads).toHaveLength(1);
  });

  it('an application is visible to both studios and to no third', async () => {
    const r = await call('b', 'POST', `/v1/leads/board/${publicId}/apply`, { message: 'I have cut forty of these.', portfolioUrl: 'https://b.example/work' });
    expect(r.statusCode, r.body).toBe(201);
    expect((await call('b', 'POST', `/v1/leads/board/${publicId}/apply`, { message: 'Again' })).statusCode).toBe(409);
    expect((await call('a', 'POST', `/v1/leads/board/${publicId}/apply`, { message: 'Me' })).json().error).toBe('This is your own studio\'s lead.');
    const mine = (await call('a', 'GET', '/v1/leads/mine')).json().leads[0].applications as { id: string; name: string }[];
    expect(mine.map((x) => x.name)).toEqual(['User b']);
    expect((await call('b', 'GET', '/v1/leads/applications')).json().applications).toHaveLength(1);
    expect(await inOrg(ORGS.c, (tx) => tx`select 1 from lead_applications`)).toHaveLength(0);
    expect((await call('c', 'GET', '/v1/leads/applications')).json().applications).toEqual([]);
    // Only the poster decides it.
    expect((await call('b', 'POST', `/v1/lead-applications/${mine[0]?.id}/status`, { status: 'hired' })).statusCode).toBe(403);
    expect((await call('a', 'POST', `/v1/lead-applications/${mine[0]?.id}/status`, { status: 'shortlisted' })).statusCode).toBe(200);
    expect((await call('b', 'GET', '/v1/leads/applications')).json().applications[0].status).toBe('shortlisted');
  });

  it('withdrawing takes it off B\'s board', async () => {
    expect((await call('a', 'POST', `/v1/leads/${leadId}/status`, { status: 'withdrawn' })).statusCode).toBe(200);
    expect((await call('b', 'GET', '/v1/leads/board')).json().leads).toEqual([]);
    // The application is still B's to read, with the lead's title.
    expect((await call('b', 'GET', '/v1/leads/applications')).json().applications[0].leadTitle).toBe(LEAD.title);
  });
});

describe('moderation', () => {
  it('a report reaches the admin; a hide takes the lead off every board and settles the report; anyone else is refused', async () => {
    const posted = (await call('a', 'POST', '/v1/leads', { ...LEAD, title: 'Buy followers cheap' })).json() as { publicId: string };
    expect((await call('b', 'POST', '/v1/reports', { kind: 'lead', id: posted.publicId, reason: 'spam', note: 'Not a job' })).statusCode).toBe(201);
    expect((await call('b', 'GET', '/v1/admin/moderation')).statusCode).toBe(403);
    const queue = (await call('admin', 'GET', '/v1/admin/moderation')).json().reports as { kind: string; targetId: string; title: string; reports: number }[];
    expect(queue).toHaveLength(1);
    expect(queue[0]).toMatchObject({ kind: 'lead', targetId: posted.publicId, title: 'Buy followers cheap', reports: 1 });
    expect((await call('b', 'POST', '/v1/admin/moderation/hide', { kind: 'lead', id: posted.publicId })).json().error).toBe('The platform console is for the platform’s administrators.');
    // Prompt 16: a hide carries its reason, kept in admin_audit.
    expect((await call('admin', 'POST', '/v1/admin/moderation/hide', { kind: 'lead', id: posted.publicId, reason: 'Reported as spam twice' })).statusCode).toBe(200);
    for (const who of ['a', 'b', 'c']) {
      const ids = ((await call(who, 'GET', '/v1/leads/board')).json().leads as { id: string }[]).map((l) => l.id);
      expect(ids, who).not.toContain(posted.publicId);
    }
    expect((await call('admin', 'GET', '/v1/admin/moderation')).json().reports).toEqual([]);
    // The poster still has their private lead, marked hidden.
    const mine = (await call('a', 'GET', '/v1/leads/mine')).json().leads as { publicId: string; hidden: boolean }[];
    expect(mine.find((l) => l.publicId === posted.publicId)?.hidden).toBe(true);
  });
});

describe('the daily limit', () => {
  it('answers 429 with when to try again', async () => {
    const [{ n } = { n: 0 }] = await owner<{ n: number }[]>`select count(*)::int as n from leads where org_id = ${ORGS.a}::uuid and created_at > now() - interval '1 day'`;
    for (let i = n; i < LIMITS.lead; i += 1) {
      await owner`insert into leads (org_id, title, category, created_by) values (${ORGS.a}, ${`Filler ${i}`}, 'Other', ${users['a']?.id ?? ''}::uuid)`;
    }
    const r = await call('a', 'POST', '/v1/leads', LEAD);
    expect(r.statusCode).toBe(429);
    expect(Number(r.headers['retry-after'])).toBeGreaterThan(0);
    expect(r.json().error).toMatch(/^That is the limit of 10 leads a day for your studio\. Try again after \d\d:\d\d UTC\.$/);
    expect(new Date(r.json().retryAt).getTime()).toBeGreaterThan(Date.now());
    // Another studio is not limited by A's posts.
    expect((await call('b', 'POST', '/v1/leads', LEAD)).statusCode).toBe(201);
  });
});

describe('community, marketplace and shop', () => {
  it('a hire request mails the freelancer from their studio; B never reads the address', async () => {
    const talent = await one(owner<{ id: string }[]>`insert into talent_profiles (org_id, name, role, email, created_by) values (${ORGS.a}, 'Rafiq', 'pattern_making', 'rafiq-private@a.test', ${users['a']?.id ?? ''}::uuid) returning id`);
    expect((await call('b', 'POST', `/v1/talent/${talent}/publish`)).statusCode).toBe(403);
    const pub = (await call('a', 'POST', `/v1/talent/${talent}/publish`)).json().publicId as string;
    const community = await call('b', 'GET', '/v1/public-profiles');
    expect((community.json().profiles as { id: string; studio: string }[]).map((p) => [p.id, p.studio])).toEqual([[pub, 'Studio A']]);
    expect(community.body).not.toContain('rafiq-private');
    const hire = await call('b', 'POST', `/v1/public-profiles/${pub}/hire`, { message: 'Free in December?' });
    expect(hire.statusCode, hire.body).toBe(201);
    expect(hire.json().mailed).toBe(true);
    expect(hire.body).not.toContain('rafiq-private');
    const [mail] = await owner<{ org_id: string; to_email: string; reply_to: string }[]>`select org_id, to_email, reply_to from mail_outbox where to_email = 'rafiq-private@a.test'`;
    expect(mail).toEqual({ org_id: ORGS.a, to_email: 'rafiq-private@a.test', reply_to: 'b@boards.test' });
    expect((await call('a', 'GET', '/v1/hire-requests')).json().requests.map((x: { from: string; sent: boolean }) => [x.from, x.sent])).toEqual([['User b', false]]);
    expect(await inOrg(ORGS.c, (tx) => tx`select 1 from hire_requests`)).toHaveLength(0);
  });

  it('an enquiry crosses to the listing\'s studio; a draft cannot be published', async () => {
    const listing = await one(owner<{ id: string }[]>`insert into market_listings (org_id, title, price_minor, currency, category, status, created_by)
      values (${ORGS.a}, 'Film-used sherwani', 4500000, 'INR', 'heritage', 'draft', ${users['a']?.id ?? ''}::uuid) returning id`);
    expect((await call('a', 'POST', `/v1/market/listings/${listing}/publish`)).json().error).toBe('List it first: only a listed piece is published.');
    await owner`update market_listings set status = 'listed' where id = ${listing}::uuid`;
    const pub = (await call('a', 'POST', `/v1/market/listings/${listing}/publish`)).json().publicId as string;
    expect(((await call('b', 'GET', '/v1/market/public')).json().listings as { id: string }[]).map((l) => l.id)).toEqual([pub]);
    expect((await call('b', 'POST', `/v1/market/public/${pub}/enquiries`, { kind: 'buy', message: 'Still for sale?' })).statusCode).toBe(201);
    const received = (await call('a', 'GET', '/v1/market/public-enquiries')).json().enquiries as { contactEmail: string; sent: boolean }[];
    expect(received.map((e) => [e.contactEmail, e.sent])).toEqual([['b@boards.test', false]]);
    expect(await inOrg(ORGS.c, (tx) => tx`select 1 from listing_enquiries`)).toHaveLength(0);
    // Unpublished: gone from B's view.
    await call('a', 'POST', `/v1/market/listings/${listing}/unpublish`);
    expect((await call('b', 'GET', '/v1/market/public')).json().listings).toEqual([]);
  });

  it('a workshop\'s piece reaches the shop; adding the workshop puts it in B\'s network once', async () => {
    const vendor = await one(owner<{ id: string }[]>`insert into vendors (org_id, name, city, created_by) values (${ORGS.a}, 'Kalbadevi Stitch', 'Mumbai', ${users['a']?.id ?? ''}::uuid) returning id`);
    const item = await one(owner<{ id: string }[]>`insert into library_items (org_id, library, vendor_id, title, price_minor, currency, created_by) values (${ORGS.a}, 'vendor_work', ${vendor}::uuid, 'Hand-embroidered yoke', 250000, 'INR', ${users['a']?.id ?? ''}::uuid) returning id`);
    const pub = (await call('a', 'POST', `/v1/library-items/${item}/publish`)).json().publicId as string;
    const shop = (await call('b', 'GET', '/v1/shop/public')).json().items as { id: string; workshop: string; city: string }[];
    expect(shop.map((s) => [s.id, s.workshop, s.city])).toEqual([[pub, 'Kalbadevi Stitch', 'Mumbai']]);
    const first = await call('b', 'POST', `/v1/shop/public/${pub}/network`);
    expect(first.statusCode).toBe(201);
    expect((await call('b', 'POST', `/v1/shop/public/${pub}/network`)).json().added).toBe(false);
    expect(await inOrg(ORGS.b, (tx) => tx`select name from vendors`)).toEqual([{ name: 'Kalbadevi Stitch' }]);
  });

  /*
   * TWO OF B'S WORKSHOPS ANSWER TO THE PUBLISHED NAME. The one already in the
   * network is the one added first. The match was `limit 1` with no order, so
   * the answer was whichever row the scan met first. The later twin is
   * inserted FIRST here, so an unordered scan meets it first and this fails
   * against the old query.
   */
  it('a published workshop whose name two of B\'s share resolves to the one B added first', async () => {
    const vendor = await one(owner<{ id: string }[]>`insert into vendors (org_id, name, city, created_by) values (${ORGS.a}, 'Zari Lane Works', 'Surat', ${users['a']?.id ?? ''}::uuid) returning id`);
    const item = await one(owner<{ id: string }[]>`insert into library_items (org_id, library, vendor_id, title, price_minor, currency, created_by) values (${ORGS.a}, 'vendor_work', ${vendor}::uuid, 'Zari border', 120000, 'INR', ${users['a']?.id ?? ''}::uuid) returning id`);
    const pub = (await call('a', 'POST', `/v1/library-items/${item}/publish`)).json().publicId as string;
    const later = await one(owner<{ id: string }[]>`insert into vendors (org_id, name, created_by, created_at) values (${ORGS.b}, 'zari lane works', ${users['b']?.id ?? ''}::uuid, '2026-02-01T00:00:00Z') returning id`);
    const earlier = await one(owner<{ id: string }[]>`insert into vendors (org_id, name, created_by, created_at) values (${ORGS.b}, 'Zari Lane Works ', ${users['b']?.id ?? ''}::uuid, '2026-01-01T00:00:00Z') returning id`);
    // Both seeded: an empty id from a failed insert would make the comparison below meaningless.
    expect([later, earlier].every((id) => /^[0-9a-f-]{36}$/.test(id))).toBe(true);
    const added = await call('b', 'POST', `/v1/shop/public/${pub}/network`);
    expect(added.statusCode, added.body).toBe(200);
    expect(added.json()).toEqual({ vendorId: earlier, added: false });
  });
});

describe('gigs kept in a browser', () => {
  it('arrive unpublished, and say their pictures stayed behind', async () => {
    const r = await call('c', 'POST', '/v1/imports/leads', { items: [{ id: 'gig-1', title: 'Stylist for a wedding film', category: 'Stylists', budget: '₹6,500 a day', needs: ['Saris'], deliverables: [], refs: ['f1'], contact: {} }] });
    expect(r.statusCode, r.body).toBe(200);
    expect(r.json().imported).toBe(1);
    expect(r.json().refused[0].reason).toBe('moved without its picture, which stay in this browser');
    const mine = (await call('c', 'GET', '/v1/leads/mine')).json().leads as { publicId: string | null; title: string }[];
    expect(mine.map((l) => [l.title, l.publicId])).toEqual([['Stylist for a wedding film', null]]);
    expect(((await call('b', 'GET', '/v1/leads/board')).json().leads as { title: string }[]).map((l) => l.title)).not.toContain('Stylist for a wedding film');
  });
});
