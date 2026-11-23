/**
 * PREVIEW36 COMPLETION — a tailor's own account opens its workshop's desk
 * (D34; routes/workshop-account.ts, tailor/desk-claims.ts, migration 0137).
 *
 * Pinned here:
 *   - a tailor signed in to their own account keeps the desk a studio's link
 *     opens; the link goes on opening it for whoever holds it;
 *   - the account opens the desk with the link's own kind of token: it reads
 *     that workshop's inbox and no other workshop's, and is refused on every
 *     member route;
 *   - "what designers have sent you": each kept desk's requests, its own only;
 *   - only a tailor's account keeps a desk; a link is kept on ONE account; a
 *     tailor opens only a desk they keep; every wrong link gets the way in's
 *     one answer;
 *   - revoking the link, or retiring the workshop, closes the account's way in
 *     on its next request, as it closes the link's.
 *
 * Cross-tenant tiers (CLAUDE.md): DATABASE — a claim lives in the studio that
 * issued the link, and reads nothing from the tailor's own studio (asserted as
 * the application role, both ways); the account reads it only through the
 * definer function, keyed by the signed-in person. No storage, cache or queue
 * is touched. The refusals' bodies do not vary with whether the id is real.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import { LINK_REFUSED } from '../src/routes/tailor-enter.js';
import { KEPT_ELSEWHERE, NOT_A_TAILOR, NO_SUCH_DESK } from '../src/routes/workshop-account.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const STUDIO_A = 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1';
const STUDIO_B = 'b2b2b2b2-b2b2-4b2b-8b2b-b2b2b2b2b2b2';
const TARA_ORG = 'c3c3c3c3-c3c3-4c3c-8c3c-c3c3c3c3c3c3';
const TOM_ORG = 'd4d4d4d4-d4d4-4d4d-8d4d-d4d4d4d4d4d4';
const DANA_ORG = 'e5e5e5e5-e5e5-4e5e-8e5e-e5e5e5e5e5e5';

let app: FastifyInstance;
let owner: postgres.Sql;
const users: Record<string, string> = {};
const orgOf: Record<string, string> = {};
const ids = { needle: '', hem: '', loom: '', needleRequest: '', hemRequest: '', loomRequest: '' };
const links = { needle: { id: '', token: '' }, hem: { id: '', token: '' }, loom: { id: '', token: '' } };

const member = (who: string) => ({ authorization: `Bearer ${app.jwt.sign({ sub: users[who] ?? '' })}`, 'x-org-id': orgOf[who] ?? '' });
const call = (who: string, method: 'GET' | 'POST' | 'DELETE', url: string, payload?: Record<string, unknown>) =>
  app.inject({ method, url, headers: member(who), ...(payload === undefined ? {} : { payload }) });
const desk = (token: string, url: string) => app.inject({ method: 'GET', url, headers: { authorization: `Bearer ${token}` } });
const one = async (q: Promise<{ id: string }[]>): Promise<string> => (await q)[0]?.id ?? '';

async function issueLink(who: string, vendorId: string): Promise<{ id: string; token: string }> {
  const r = await call(who, 'POST', `/v1/vendors/${vendorId}/access-links`, { label: 'Sent to the master tailor' });
  expect(r.statusCode, r.body).toBe(201);
  const b = r.json() as { link: { id: string }; token: string };
  return { id: b.link.id, token: b.token };
}

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  owner = postgres(OWNER_URL, { max: 2, onnotice: () => {} });
  for (const [org, name] of [[STUDIO_A, 'Studio Alpha'], [STUDIO_B, 'Studio Beta'], [TARA_ORG, 'Tara Tailors'], [TOM_ORG, 'Tom Tailors'], [DANA_ORG, 'Dana Designs']] as const) {
    await owner`insert into orgs (id, org_id, name) values (${org}, ${org}, ${name})`;
  }
  for (const [who, persona, org] of [
    ['alice', 'designer', STUDIO_A], ['bea', 'designer', STUDIO_B], ['tara', 'tailor', TARA_ORG], ['tom', 'tailor', TOM_ORG], ['dana', 'designer', DANA_ORG],
  ] as const) {
    users[who] = await one(owner<{ id: string }[]>`insert into users (email, display_name, persona, email_verified_at) values (${`${who}@desk.test`}, ${who}, ${persona}, now()) returning id`);
    orgOf[who] = org;
    await owner`insert into memberships (org_id, user_id, role) values (${org}, ${users[who] ?? ''}::uuid, 'owner')`;
  }
  const projectA = await one(owner<{ id: string }[]>`insert into projects (org_id, title) values (${STUDIO_A}, 'Monsoon Letters') returning id`);
  const projectB = await one(owner<{ id: string }[]>`insert into projects (org_id, title) values (${STUDIO_B}, 'River Song') returning id`);
  ids.needle = await one(owner<{ id: string }[]>`insert into vendors (org_id, name, city, created_by) values (${STUDIO_A}, 'Needle Row', 'Mumbai', ${users['alice'] ?? ''}::uuid) returning id`);
  ids.hem = await one(owner<{ id: string }[]>`insert into vendors (org_id, name, created_by) values (${STUDIO_A}, 'Hem and Hollow', ${users['alice'] ?? ''}::uuid) returning id`);
  ids.loom = await one(owner<{ id: string }[]>`insert into vendors (org_id, name, created_by) values (${STUDIO_B}, 'Needle Row', ${users['bea'] ?? ''}::uuid) returning id`);
  for (const [org, project, vendor, subject, by, key] of [
    [STUDIO_A, projectA, ids.needle, 'Greatcoat for Vesna', 'alice', 'needleRequest'],
    [STUDIO_A, projectA, ids.hem, 'Capes for the chorus', 'alice', 'hemRequest'],
    [STUDIO_B, projectB, ids.loom, 'Sari blouse for Dragutin', 'bea', 'loomRequest'],
  ] as const) {
    ids[key] = await one(owner<{ id: string }[]>`insert into tailor_requests (org_id, project_id, vendor_id, kind, subject, status, created_by)
      values (${org}, ${project}::uuid, ${vendor}::uuid, 'manual', ${subject}, 'new', ${users[by] ?? ''}::uuid) returning id`);
  }
  app = await buildServer({ databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 2, storage: TEST_STORAGE });
  await app.ready();
  links.needle = await issueLink('alice', ids.needle);
  links.hem = await issueLink('alice', ids.hem);
  links.loom = await issueLink('bea', ids.loom);
}, 120_000);

afterAll(async () => {
  await app.close();
  await owner.end();
});

describe('a tailor’s own account keeps and opens its workshop’s desk', () => {
  it('a tailor signed in keeps the desk a studio’s link opens — and the link still opens it', async () => {
    const r = await call('tara', 'POST', '/v1/me/workshop-desks', { token: links.needle.token });
    expect(r.statusCode, r.body).toBe(201);
    expect(r.json()).toEqual({ linkId: links.needle.id, workshop: 'Needle Row' });
    // Keeping it again is the same desk, not a second one.
    expect((await call('tara', 'POST', '/v1/me/workshop-desks', { token: links.needle.token })).statusCode).toBe(201);
    const list = await call('tara', 'GET', '/v1/me/workshop-desks');
    expect(list.statusCode, list.body).toBe(200);
    const { desks } = list.json() as { desks: { linkId: string; studio: string; workshop: string }[] };
    expect(desks).toHaveLength(1);
    expect(desks.map((d) => [d.linkId, d.studio, d.workshop])).toEqual([[links.needle.id, 'Studio Alpha', 'Needle Row']]);
    // The private link works exactly as before.
    const enter = await app.inject({ method: 'POST', url: '/v1/tailor/enter', payload: { token: links.needle.token } });
    expect(enter.statusCode, enter.body).toBe(200);
  });

  it('the account opens the desk with the link’s own kind of token: its own inbox, and no member route', async () => {
    const r = await call('tara', 'POST', `/v1/me/workshop-desks/${links.needle.id}/open`);
    expect(r.statusCode, r.body).toBe(200);
    const token = (r.json() as { token: string }).token;
    const me = await desk(token, '/v1/tailor/me');
    expect(me.statusCode, me.body).toBe(200);
    expect((me.json() as { workshop: { id: string; name: string } }).workshop).toMatchObject({ id: ids.needle, name: 'Needle Row' });
    const inbox = await desk(token, '/v1/tailor/inbox');
    const cards = (inbox.json() as { requests: { id: string }[] }).requests;
    expect(cards).toHaveLength(1);
    expect(cards.map((c) => c.id)).toEqual([ids.needleRequest]);
    // Another workshop's request, by its id: absent.
    expect((await desk(token, `/v1/tailor/requests/${ids.hemRequest}`)).statusCode).toBe(404);
    // A desk token is a desk token: refused on a member's routes, the account's own included.
    expect((await desk(token, '/v1/me')).statusCode).toBe(403);
    expect((await desk(token, '/v1/me/workshop-desks')).statusCode).toBe(403);
  });

  it('“what designers have sent you”: each kept desk with its own requests only', async () => {
    expect((await call('tara', 'POST', '/v1/me/workshop-desks', { token: links.loom.token })).statusCode).toBe(201);
    const r = await call('tara', 'GET', '/v1/me/workshop-requests');
    expect(r.statusCode, r.body).toBe(200);
    const { desks } = r.json() as { desks: { linkId: string; studio: string; workshop: string; unreadable: boolean; requests: { id: string }[] }[] };
    expect(desks).toHaveLength(2);
    const byLink = new Map(desks.map((d) => [d.linkId, d]));
    expect(byLink.get(links.needle.id)?.requests.map((q) => q.id)).toEqual([ids.needleRequest]);
    expect(byLink.get(links.loom.id)?.requests.map((q) => q.id)).toEqual([ids.loomRequest]);
    expect(byLink.get(links.loom.id)?.studio).toBe('Studio Beta');
    expect(desks.every((d) => !d.unreadable)).toBe(true);
  });
});

describe('a tailor reaches only their own workshop’s desk', () => {
  it('only a tailor’s account keeps a desk — decided before the link is looked at', async () => {
    const r = await call('dana', 'POST', '/v1/me/workshop-desks', { token: links.hem.token });
    expect(r.statusCode).toBe(403);
    expect(r.json()).toEqual(NOT_A_TAILOR);
    expect((await call('dana', 'POST', '/v1/me/workshop-desks', { token: 'not-a-link' })).json()).toEqual(NOT_A_TAILOR);
  });

  it('a link is kept on ONE account: a second tailor is refused, keeps nothing, and cannot open the first’s desk', async () => {
    const r = await call('tom', 'POST', '/v1/me/workshop-desks', { token: links.needle.token });
    expect(r.statusCode).toBe(409);
    expect(r.json()).toEqual(KEPT_ELSEWHERE);
    expect((await call('tom', 'GET', '/v1/me/workshop-desks')).json()).toEqual({ desks: [] });
    const open = await call('tom', 'POST', `/v1/me/workshop-desks/${links.needle.id}/open`);
    expect(open.statusCode).toBe(404);
    expect(open.json()).toEqual(NO_SUCH_DESK);
    expect((await call('tom', 'GET', '/v1/me/workshop-requests')).json()).toEqual({ desks: [] });
  });

  it('every wrong link gets the way in’s one answer; an address that is not a desk kept here is the same 404', async () => {
    for (const body of [{ token: 'not-a-link' }, { token: `${STUDIO_A}.${'x'.repeat(43)}` }, { token: links.hem.token, extra: 1 }]) {
      const r = await call('tom', 'POST', '/v1/me/workshop-desks', body);
      expect(r.statusCode, JSON.stringify(body)).toBe(401);
      expect(r.json()).toEqual(LINK_REFUSED);
    }
    for (const id of ['00000000-0000-0000-0000-000000000000', 'not-a-uuid', links.hem.id]) {
      expect((await call('tara', 'POST', `/v1/me/workshop-desks/${id}/open`)).json()).toEqual(NO_SUCH_DESK);
    }
  });

  it('a claim lives in the studio that issued the link: the tailor’s own studio reads none of it (RLS, as the app role)', async () => {
    const appRole = postgres(APP_URL, { max: 1, onnotice: () => {} });
    try {
      const count = async (org: string): Promise<number> => appRole.begin(async (tx) => {
        await tx`select set_config('app.current_org', ${org}, true)`;
        const [row] = await tx<{ n: number }[]>`select count(*)::int as n from workshop_desk_claims`;
        return row?.n ?? -1;
      }) as Promise<number>;
      expect(await count(STUDIO_A)).toBe(1);
      expect(await count(STUDIO_B)).toBe(1);
      expect(await count(TARA_ORG)).toBe(0);
    } finally {
      await appRole.end({ timeout: 5 });
    }
  });

  it('revoking the link closes the account’s way in on its next request, as it closes the link’s', async () => {
    const opened = await call('tara', 'POST', `/v1/me/workshop-desks/${links.needle.id}/open`);
    const token = (opened.json() as { token: string }).token;
    expect((await desk(token, '/v1/tailor/me')).statusCode).toBe(200);
    expect((await call('alice', 'DELETE', `/v1/vendor-access-links/${links.needle.id}`)).statusCode).toBe(200);
    expect((await desk(token, '/v1/tailor/me')).statusCode).toBe(401);
    expect((await call('tara', 'POST', `/v1/me/workshop-desks/${links.needle.id}/open`)).json()).toEqual(NO_SUCH_DESK);
    const { desks } = (await call('tara', 'GET', '/v1/me/workshop-desks')).json() as { desks: { linkId: string }[] };
    expect(desks.map((d) => d.linkId)).toEqual([links.loom.id]);
  });

  it('retiring the workshop closes it too', async () => {
    await owner`update vendors set retired_at = now() where id = ${ids.loom}::uuid`;
    expect((await call('tara', 'GET', '/v1/me/workshop-desks')).json()).toEqual({ desks: [] });
    expect((await call('tara', 'POST', `/v1/me/workshop-desks/${links.loom.id}/open`)).statusCode).toBe(404);
  });
});
