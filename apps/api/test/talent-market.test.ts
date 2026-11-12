/**
 * GRAPHIC DESIGNERS AND THE MARKETPLACE (prototype parity, Prompt 10) — Hire
 * creates a job with that person; ratings come from reviews; an enquiry reaches
 * the seller's inbox and nobody else's; ♥ is per person; the price sort follows
 * the stored price; drafts are the seller's alone. A second org shows scope.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const ORG = 'e7e7e7e7-e7e7-4e7e-8e7e-e7e7e7e7e7e7';
const OTHER = 'f8f8f8f8-f8f8-4f8f-8f8f-f8f8f8f8f8f8';

let app: FastifyInstance;
let owner: postgres.Sql;
let seller = '';
let buyer = '';
let outsider = '';

const as = (sub: string, org = ORG) => ({ authorization: `Bearer ${app.jwt.sign({ sub })}`, 'x-org-id': org });
const call = (method: 'GET' | 'POST' | 'PATCH' | 'DELETE', url: string, payload: unknown, headers: Record<string, string>) =>
  app.inject({ method, url, headers, ...(payload === undefined ? {} : { payload: payload as never }) });

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  owner = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
  await owner`select set_config('app.current_org', ${ORG}, false)`;
  await owner`insert into orgs (id, org_id, name) values (${ORG}, ${ORG}, 'Atelier Nine')`;
  seller = (await owner<{ id: string }[]>`insert into users (email, display_name) values ('s@m.test', 'Sana Ilves') returning id`)[0]?.id ?? '';
  buyer = (await owner<{ id: string }[]>`insert into users (email, display_name) values ('b@m.test', 'Bo Lund') returning id`)[0]?.id ?? '';
  for (const u of [seller, buyer]) await owner`insert into memberships (org_id, user_id, role) values (${ORG}, ${u}::uuid, 'designer')`;
  await owner`select set_config('app.current_org', ${OTHER}, false)`;
  await owner`insert into orgs (id, org_id, name) values (${OTHER}, ${OTHER}, 'Elsewhere')`;
  outsider = (await owner<{ id: string }[]>`insert into users (email) values ('o@x.test') returning id`)[0]?.id ?? '';
  await owner`insert into memberships (org_id, user_id, role) values (${OTHER}, ${outsider}::uuid, 'designer')`;
  await owner`select set_config('app.current_org', ${ORG}, false)`;
  app = await buildServer({ databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 1, storage: TEST_STORAGE });
  await app.ready();
}, 60_000);

afterAll(async () => {
  await app?.close();
  await owner?.end({ timeout: 5 });
});

describe('creative talent', () => {
  let talentId = '';
  it('a profile has no rating until reviewed; one review per member', async () => {
    const r = await call('POST', '/v1/talent', { name: 'Wren Hollis', role: 'surface_design', skills: ['repeat prints', 'ikat'], rateNote: '₹4,000 / day, as quoted' }, as(seller));
    expect(r.statusCode, r.body).toBe(201);
    talentId = r.json().talent.id as string;
    expect(r.json().talent).toMatchObject({ reviewAverage: null, reviewCount: 0, rateNote: '₹4,000 / day, as quoted' });
    expect((await call('POST', `/v1/talent/${talentId}/reviews`, { rating: 5 }, as(seller))).statusCode).toBe(201);
    expect((await call('POST', `/v1/talent/${talentId}/reviews`, { rating: 4 }, as(seller))).statusCode).toBe(409);
    await call('POST', `/v1/talent/${talentId}/reviews`, { rating: 4, comment: 'Fast turnarounds.' }, as(buyer));
    // (5 + 4) / 2 = 4.5
    expect((await call('GET', `/v1/talent/${talentId}`, undefined, as(buyer))).json().talent).toMatchObject({ reviewAverage: 4.5, reviewCount: 2 });
  });

  it('Hire creates a job in progress with that person; Post a Job is open with nobody', async () => {
    const hire = await call('POST', '/v1/talent-jobs', { title: 'Poster key art', role: 'graphic_design', talentId }, as(seller));
    expect(hire.statusCode, hire.body).toBe(201);
    expect(hire.json().job).toMatchObject({ status: 'in_progress', talentId, talentName: 'Wren Hollis' });
    const open = await call('POST', '/v1/talent-jobs', { title: 'Jacquard repeat', role: 'jacquard' }, as(seller));
    expect(open.json().job).toMatchObject({ status: 'open', talentId: null });
    expect((await call('PATCH', `/v1/talent-jobs/${open.json().job.id as string}`, { status: 'in_progress' }, as(seller))).statusCode).toBe(400);
    expect((await call('GET', `/v1/talent/${talentId}`, undefined, as(seller))).json().jobs).toHaveLength(1);
    expect((await call('GET', '/v1/talent', undefined, as(outsider, OTHER))).json().count).toBe(0);
  });
});

describe('the marketplace', () => {
  const ids: Record<string, string> = {};
  it('the price sort follows the stored price; a draft is the seller’s alone', async () => {
    for (const [key, price, status] of [['cheap', 120000, 'listed'], ['dear', 950000, 'listed'], ['mid', 450000, 'listed'], ['draft', 10, 'draft']] as const) {
      const r = await call('POST', '/v1/market/listings', { title: `Piece ${key}`, priceMinor: price, currency: 'INR', category: 'period', status, sizes: ['M'] }, as(seller));
      expect(r.statusCode, r.body).toBe(201);
      ids[key] = r.json().listing.id as string;
    }
    const asc = (await call('GET', '/v1/market/listings?sort=price_asc', undefined, as(buyer))).json().listings as { id: string; priceMinor: number }[];
    expect(asc.map((l) => l.priceMinor)).toEqual([120000, 450000, 950000]);
    const desc = (await call('GET', '/v1/market/listings?sort=price_desc', undefined, as(buyer))).json().listings as { priceMinor: number }[];
    expect(desc.map((l) => l.priceMinor)).toEqual([950000, 450000, 120000]);
    expect((await call('GET', '/v1/market/listings', undefined, as(seller))).json().listings).toHaveLength(4);
    expect((await call('GET', `/v1/market/listings/${ids['draft'] ?? ''}`, undefined, as(buyer))).statusCode).toBe(404);
    expect((await call('PATCH', `/v1/market/listings/${ids['cheap'] ?? ''}`, { priceMinor: 1 }, as(buyer))).statusCode).toBe(404);
  });

  it('♥ persists per person', async () => {
    expect((await call('POST', `/v1/market/listings/${ids['mid'] ?? ''}/save`, undefined, as(buyer))).json()).toEqual({ saved: true });
    const forBuyer = (await call('GET', `/v1/market/listings/${ids['mid'] ?? ''}`, undefined, as(buyer))).json().listing;
    const forSeller = (await call('GET', `/v1/market/listings/${ids['mid'] ?? ''}`, undefined, as(seller))).json().listing;
    expect(forBuyer).toMatchObject({ saved: true, saves: 1 });
    expect(forSeller).toMatchObject({ saved: false, saves: 1 });
    expect((await call('POST', `/v1/market/listings/${ids['mid'] ?? ''}/save`, undefined, as(buyer))).json()).toEqual({ saved: false });
  });

  it('an enquiry reaches the seller’s inbox and nobody else’s; not on your own, not on a draft', async () => {
    const e = { kind: 'custom', message: 'Could you make this in navy, size L?', contactName: 'Bo Lund', contactEmail: 'bo@lund.example' };
    expect((await call('POST', `/v1/market/listings/${ids['cheap'] ?? ''}/enquiries`, e, as(seller))).statusCode).toBe(409);
    expect((await call('POST', `/v1/market/listings/${ids['draft'] ?? ''}/enquiries`, e, as(buyer))).statusCode).toBe(404);
    expect((await call('POST', `/v1/market/listings/${ids['cheap'] ?? ''}/enquiries`, e, as(buyer))).statusCode).toBe(201);
    const inbox = (await call('GET', '/v1/market/inbox', undefined, as(seller))).json().enquiries as { id: string; listingTitle: string; kind: string }[];
    expect(inbox).toHaveLength(1);
    expect(inbox[0]).toMatchObject({ listingTitle: 'Piece cheap', kind: 'custom' });
    expect((await call('GET', '/v1/market/inbox', undefined, as(buyer))).json().enquiries).toHaveLength(0);
    expect((await call('PATCH', `/v1/market/enquiries/${inbox[0]?.id ?? ''}`, { status: 'replied' }, as(buyer))).statusCode).toBe(404);
    expect((await call('PATCH', `/v1/market/enquiries/${inbox[0]?.id ?? ''}`, { status: 'replied' }, as(seller))).statusCode).toBe(200);
    expect((await call('GET', '/v1/market/listings', undefined, as(outsider, OTHER))).json().listings).toHaveLength(0);
  });
});
