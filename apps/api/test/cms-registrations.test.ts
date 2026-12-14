/**
 * SIR'S 14 DECEMBER REGISTRATIONS (0206; routes/cms-registrations.ts).
 *
 * Pinned, each against what the database holds:
 *   - a sign-up on its own records `self`; a sign-up from a studio's invitation
 *     records `invitation` with the inviter and the studio; an account made
 *     from the panel records `admin` with the admin; an account made before
 *     0206 records nothing and the page says so (NULL, never a guess);
 *   - the authority is the production house the invitation came from, else
 *     the costume designer who sent it;
 *   - the record is written once, and only for a new account;
 *   - the sidebar's drop-down figures count what each authority registered;
 *   - Instagram brands move through his stages, onboarding makes the Shop's
 *     brand, and a role without Commerce cannot onboard;
 *   - an admin whose role lacks Users is refused, by the server.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const PASSWORD = 'pleated organza hem 42';
const HOME = 'c1c1c1c1-c1c1-4c1c-8c1c-c1c1c1c1c1c1';

let app: FastifyInstance;
let owner: postgres.Sql;
let clock = Date.now();
const admins = { boss: '', helper: '', editor: '' };

interface Issued { token: string; orgId: string; projectId: string }
interface Person { id: string; name: string; role: string; via: string | null; regKind: string | null; regId: string | null; regName: string | null; regRole: string | null }
interface House { id: string; name: string; ownerId: string; via: string | null; projects: number }
interface Registrations { people: Person[]; houses: House[]; freelancers: { total: number }; insta: { total: number; onboarded: number; invited: number } }
interface Insta { id: string; ref: string; handle: string; name: string; followers: number; products: number; status: string; brandId: string | null }

const post = (url: string, payload: unknown, headers: Record<string, string> = {}) =>
  app.inject({ method: 'POST', url, payload: payload as Record<string, unknown>, headers });
const authed = (token: string, orgId: string) => ({ authorization: `Bearer ${token}`, 'x-org-id': orgId });
const as = (k: keyof typeof admins, method: 'GET' | 'POST', url: string, payload?: Record<string, unknown>) => app.inject({
  method, url, ...(payload === undefined ? {} : { payload }),
  headers: { authorization: `Bearer ${app.jwt.sign({ sub: admins[k] })}`, 'x-org-id': HOME },
});
const one = async (q: Promise<{ id: string }[]>): Promise<string> => (await q)[0]?.id ?? '';

async function signup(persona: string, email: string, answers: Record<string, unknown> = {}, extra: Record<string, unknown> = {}) {
  clock += 60_000;
  return post('/v1/auth/signup', { persona, name: 'Ira Sen', email, password: PASSWORD, answers, ...extra });
}
async function mailedToken(to: string, kind: string): Promise<string> {
  const [m] = await owner<{ text_body: string }[]>`select text_body from mail_outbox where to_email = ${to} and kind = ${kind} order by created_at desc limit 1`;
  const found = /(?:token=|\/reset\/|\/invite\/)([A-Za-z0-9_%-]+)/.exec(m?.text_body ?? '');
  return decodeURIComponent(found?.[1] ?? '');
}
async function recorded(email: string): Promise<{ id: string; via: string | null; by: string | null; org: string | null }> {
  const [r] = await owner<{ id: string; via: string | null; by: string | null; org: string | null }[]>`
    select id, registered_via as via, registered_by as by, registered_by_org as org from users where email = ${email}`;
  if (r === undefined) throw new Error(`no account for ${email}`);
  return r;
}
async function registrations(): Promise<Registrations> {
  const r = await as('boss', 'GET', '/v1/admin/cms/registrations');
  expect(r.statusCode, r.body).toBe(200);
  return r.json() as Registrations;
}
const personOf = (all: Registrations, id: string): Person => {
  const p = all.people.find((x) => x.id === id);
  if (p === undefined) throw new Error(`person ${id} is not listed`);
  return p;
};

const made = { designer: { token: '', orgId: '', projectId: '' } as Issued, house: { token: '', orgId: '', projectId: '' } as Issued, castId: '', crewId: '', addedId: '', oldId: '' };

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  owner = postgres(OWNER_URL, { max: 2, onnotice: () => {} });
  app = await buildServer({
    databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 2, storage: TEST_STORAGE,
    throttle: { trustedProxyHops: 0 }, now: () => clock, publicUrl: 'https://studio.example',
  });
  await app.ready();
  await owner`insert into orgs (id, org_id, name) values (${HOME}, ${HOME}, 'Platform Home')`;
  admins.boss = await one(owner`insert into users (email, display_name, is_platform_admin) values ('boss@regs.test', 'Boss', true) returning id`);
  admins.helper = await one(owner`insert into users (email, display_name, is_platform_admin, admin_role) values ('helper@regs.test', 'Helper', true, 'support') returning id`);
  admins.editor = await one(owner`insert into users (email, display_name, is_platform_admin, admin_role) values ('editor@regs.test', 'Editor', true, 'content_manager') returning id`);
  await owner`insert into memberships (org_id, user_id, role) values (${HOME}, ${admins.boss}, 'owner'), (${HOME}, ${admins.helper}, 'admin'), (${HOME}, ${admins.editor}, 'admin')`;
  // An account that existed before 0206: nobody recorded how it was made.
  made.oldId = await one(owner`insert into users (email, display_name, persona, created_at) values ('old@regs.test', 'Old Hand', 'tailor', now() - interval '90 days') returning id`);
}, 120_000);

afterAll(async () => {
  await app.close();
  await owner.end();
});

describe('who registered whom, recorded at sign-up', () => {
  it('a sign-up on its own records `self` and names nobody', async () => {
    const r = await signup('designer', 'lead@regs.test', { studio: 'Studio Nila', specialisation: ['Period'] });
    expect(r.statusCode, r.body).toBe(201);
    made.designer = r.json() as Issued;
    expect(await recorded('lead@regs.test')).toMatchObject({ via: 'self', by: null, org: null });
    const h = await signup('production', 'house@regs.test', { banner: 'North Pictures' });
    expect(h.statusCode, h.body).toBe(201);
    made.house = h.json() as Issued;
    expect(await recorded('house@regs.test')).toMatchObject({ via: 'self', by: null, org: null });
    await owner`update users set email_verified_at = now() where email in ('lead@regs.test', 'house@regs.test')`;
  });

  it('a sign-up from a costume designer’s invitation records the designer and the studio', async () => {
    const character = await one(owner`insert into characters (org_id, project_id, canonical_name, normalized)
      values (${made.designer.orgId}, ${made.designer.projectId}, 'VESNA', 'VESNA') returning id`);
    const inv = await post(`/v1/projects/${made.designer.projectId}/invitations`,
      { email: 'actor@regs.test', persona: 'cast', projectRole: 'cast', characterId: character }, authed(made.designer.token, made.designer.orgId));
    expect(inv.statusCode, inv.body).toBe(201);
    const r = await signup('cast', 'actor@regs.test', {}, { invitation: await mailedToken('actor@regs.test', 'invite') });
    expect(r.statusCode, r.body).toBe(201);
    const designerId = (await recorded('lead@regs.test')).id;
    const cast = await recorded('actor@regs.test');
    expect(cast).toMatchObject({ via: 'invitation', by: designerId, org: made.designer.orgId });
    made.castId = cast.id;
  });

  it('a sign-up from a production house’s invitation is registered under the house', async () => {
    const inv = await post(`/v1/projects/${made.house.projectId}/invitations`,
      { email: 'grip@regs.test', persona: 'crew', projectRole: 'crew' }, authed(made.house.token, made.house.orgId));
    expect(inv.statusCode, inv.body).toBe(201);
    const r = await signup('crew', 'grip@regs.test', {}, { invitation: await mailedToken('grip@regs.test', 'invite') });
    expect(r.statusCode, r.body).toBe(201);
    const crew = await recorded('grip@regs.test');
    expect(crew).toMatchObject({ via: 'invitation', by: (await recorded('house@regs.test')).id, org: made.house.orgId });
    made.crewId = crew.id;
  });

  it('an account made from the panel records the admin who made it', async () => {
    const r = await as('boss', 'POST', '/v1/admin/cms/users', { email: 'added@regs.test', name: 'Added Person', role: 'Tailor' });
    expect(r.statusCode, r.body).toBe(201);
    const added = await recorded('added@regs.test');
    expect(added).toMatchObject({ via: 'admin', by: admins.boss, org: null });
    made.addedId = added.id;
  });

  it('is written once, and never for an account older than the sign-up', async () => {
    const [again] = await owner<{ v: string | null }[]>`select app.auth_record_registration(${made.castId}::uuid, ${null}) as v`;
    expect(again?.v).toBeNull();
    expect((await recorded('actor@regs.test')).via).toBe('invitation');
    const [old] = await owner<{ v: string | null }[]>`select app.auth_record_registration(${made.oldId}::uuid, ${null}) as v`;
    expect(old?.v).toBeNull();
    expect((await recorded('old@regs.test')).via).toBeNull();
  });
});

describe('the Registrations pages read it back', () => {
  it('lists each person with the authority that registered them, and nothing for an old account', async () => {
    const all = await registrations();
    const designerId = (await recorded('lead@regs.test')).id;
    expect(personOf(all, made.castId)).toMatchObject({ role: 'Cast', via: 'invitation', regKind: 'CD', regId: designerId, regName: 'Ira Sen', regRole: 'Costume designer' });
    expect(personOf(all, made.crewId)).toMatchObject({ role: 'Crew', via: 'invitation', regKind: 'PH', regId: made.house.orgId, regName: 'North Pictures', regRole: 'Production house' });
    expect(personOf(all, made.addedId)).toMatchObject({ role: 'Tailor', via: 'admin', regKind: 'admin', regName: 'CostumeAI admin team' });
    expect(personOf(all, designerId)).toMatchObject({ via: 'self', regKind: null, regId: null });
    expect(personOf(all, made.oldId)).toMatchObject({ via: null, regKind: null, regId: null, regName: null });
    const house = all.houses.find((h) => h.id === made.house.orgId);
    expect(house).toMatchObject({ name: 'North Pictures', via: 'self', projects: 1 });
  });

  it('the sidebar counts what each authority registered, by role', async () => {
    const r = await as('boss', 'GET', '/v1/admin/cms/counts');
    expect(r.statusCode, r.body).toBe(200);
    const c = (r.json() as { counts: Record<string, number> }).counts;
    expect(c['rcd.Cast']).toBe(1);
    expect(c['rcd.All']).toBe(1);
    expect(c['rph.Crew']).toBe(1);
    expect(c['rph.All']).toBe(1);
    expect(c['rph.Cast']).toBeUndefined();
    expect(c['rcast']).toBe(1);
    expect(c['rcrew']).toBe(1);
    expect(c['rph']).toBe(1);
    const [users] = await owner<{ n: string }[]>`select count(*)::text as n from users where persona = 'designer'`;
    expect(c['rcd']).toBe(Number(users?.n ?? '-1'));
  });

  it('is refused to a role without Users, by the server', async () => {
    const r = await as('editor', 'GET', '/v1/admin/cms/registrations');
    expect(r.statusCode).toBe(403);
    expect(r.json().error).toBe('Your admin role does not include Users.');
  });
});

describe('Instagram brands', () => {
  let id = '';
  const list = async (): Promise<Insta[]> => ((await as('boss', 'GET', '/v1/admin/cms/instagram-brands')).json() as Insta[]);
  const row = async (): Promise<Insta> => {
    const x = (await list()).find((b) => b.id === id);
    if (x === undefined) throw new Error('the brand is not listed');
    return x;
  };

  it('adds a handle once, in one of his categories', async () => {
    const r = await as('boss', 'POST', '/v1/admin/cms/instagram-brands', { handle: '@thread.and.loom', followers: '12000', products: 40, category: 'Ethnic', city: 'Jaipur' });
    expect(r.statusCode, r.body).toBe(201);
    id = (r.json() as { id: string }).id;
    expect(await row()).toMatchObject({ handle: 'thread.and.loom', name: 'Thread And Loom', followers: 12000, products: 40, status: 'Not contacted', brandId: null });
    const badProducts = await as('boss', 'POST', '/v1/admin/cms/instagram-brands', { handle: 'other_label', products: -1, category: 'Ethnic' });
    expect(badProducts.json().error).toBe('Products seen is a number from 0 to 100,000.');
    expect((await row()).ref).toMatch(/^IG-\d+$/);
    const twice = await as('boss', 'POST', '/v1/admin/cms/instagram-brands', { handle: 'Thread.And.Loom', category: 'Ethnic' });
    expect(twice.statusCode).toBe(400);
    expect(twice.json().error).toBe('@Thread.And.Loom is already on the list.');
    const badCat = await as('boss', 'POST', '/v1/admin/cms/instagram-brands', { handle: 'other_label', category: 'Sarees' });
    expect(badCat.json().error).toBe('Pick one of the categories.');
    const badHandle = await as('boss', 'POST', '/v1/admin/cms/instagram-brands', { handle: 'has space', category: 'Ethnic' });
    expect(badHandle.json().error).toContain('letters, numbers, dots and underscores');
    const [audit] = await owner<{ n: string }[]>`select count(*)::text as n from admin_audit where action = 'insta.add' and target_id = ${id}`;
    expect(audit?.n).toBe('1');
  });

  it('cannot be onboarded before it was invited, and a role without Commerce cannot onboard', async () => {
    const early = await as('boss', 'POST', `/v1/admin/cms/instagram-brands/${id}/onboard`);
    expect(early.statusCode).toBe(400);
    expect(early.json().error).toBe('Only a brand that was invited or is interested can be onboarded.');
    expect((await as('helper', 'POST', `/v1/admin/cms/instagram-brands/${id}/invite`)).json()).toEqual({ status: 'Invited' });
    const helper = await as('helper', 'POST', `/v1/admin/cms/instagram-brands/${id}/onboard`);
    expect(helper.statusCode).toBe(403);
    expect(helper.json().error).toBe('Your admin role does not include Commerce.');
    expect((await row()).status).toBe('Invited');
  });

  it('moves through his stages and onboarding makes the Shop’s Instagram seller', async () => {
    const twice = await as('boss', 'POST', `/v1/admin/cms/instagram-brands/${id}/invite`);
    expect(twice.json().error).toBe('A brand that is invited cannot be marked invited.');
    expect((await as('boss', 'POST', `/v1/admin/cms/instagram-brands/${id}/interested`)).json()).toEqual({ status: 'Interested' });
    const r = await as('boss', 'POST', `/v1/admin/cms/instagram-brands/${id}/onboard`);
    expect(r.statusCode, r.body).toBe(200);
    const brandId = (r.json() as { brandId: string }).brandId;
    const [brand] = await owner<{ name: string; channel: string; instagram: string | null; status: string }[]>`
      select name, channel, instagram, status from cms_brands where id = ${brandId}`;
    expect(brand).toEqual({ name: 'Thread And Loom', channel: 'instagram', instagram: 'thread.and.loom', status: 'pending' });
    expect(await row()).toMatchObject({ status: 'Onboarded', brandId });
    const declined = await as('boss', 'POST', `/v1/admin/cms/instagram-brands/${id}/declined`);
    expect(declined.json().error).toBe('A brand that is onboarded cannot be marked declined.');
    const all = await registrations();
    expect(all.insta).toEqual({ total: 1, onboarded: 1, invited: 0 });
  });

  it('a stage that is not one of his is not a route', async () => {
    expect((await as('boss', 'POST', `/v1/admin/cms/instagram-brands/${id}/archive`)).statusCode).toBe(404);
  });
});
