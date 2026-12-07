/**
 * SIR'S CMS — its foundation (docs/cms.md; migration 0164; routes/cms.ts).
 *
 * Pinned:
 *   - /me says who is signed in to the panel, their role in his words, and
 *     the modules it opens;
 *   - his Roles and permissions are enforced IN THE DATABASE: a Support admin
 *     is refused a Settings page with one sentence, then let in the moment a
 *     Super admin switches Settings on for Support — and that switch writes
 *     one audit row carrying the request's IP and no invented reason;
 *   - the admin team: an existing account joins at once, a new address joins
 *     when it signs up, each with one email in the outbox; nobody removes a
 *     Super admin or themselves;
 *   - the sidebar's counts equal counts read here, before the call;
 *   - the top bar's search finds a person by name.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const HOME = 'c1c1c1c1-c1c1-4c1c-8c1c-c1c1c1c1c1c1';
const STUDIO = 'c2c2c2c2-c2c2-4c2c-8c2c-c2c2c2c2c2c2';

let app: FastifyInstance;
let owner: postgres.Sql;
const who: Record<'boss' | 'support' | 'owner', { id: string; org: string }> = {
  boss: { id: '', org: HOME }, support: { id: '', org: HOME }, owner: { id: '', org: STUDIO },
};
const as = (k: keyof typeof who, method: 'GET' | 'POST' | 'PUT' | 'DELETE', url: string, payload?: Record<string, unknown>) => app.inject({
  method, url, headers: { authorization: `Bearer ${app.jwt.sign({ sub: who[k].id })}`, 'x-org-id': who[k].org, 'x-forwarded-for': '203.0.113.7' },
  remoteAddress: '203.0.113.7',
  ...(payload === undefined ? {} : { payload }),
});
const n = async (q: Promise<{ n: string }[]>): Promise<number> => Number((await q)[0]?.n ?? '-1');

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  owner = postgres(OWNER_URL, { max: 2, onnotice: () => {} });
  await owner`insert into orgs (id, org_id, name) values (${HOME}, ${HOME}, 'Platform Home'), (${STUDIO}, ${STUDIO}, 'Saffron Lane Productions')`;
  for (const [k, role, admin, persona] of [['boss', 'owner', true, 'designer'], ['support', 'designer', true, 'designer'], ['owner', 'owner', false, 'production']] as const) {
    who[k].id = (await owner<{ id: string }[]>`insert into users (email, display_name, is_platform_admin, email_verified_at, persona)
      values (${`${k}@cms.test`}, ${`Person ${k}`}, ${admin}, now(), ${persona}) returning id`)[0]?.id ?? '';
    await owner`insert into memberships (org_id, user_id, role) values (${who[k].org}, ${who[k].id}::uuid, ${role})`;
  }
  await owner`update users set admin_role = 'support' where id = ${who.support.id}`;
  app = await buildServer({ databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 2, storage: TEST_STORAGE, throttle: { trustedProxyHops: 0 }, publicUrl: 'https://studio.example' });
  await app.ready();
}, 120_000);

afterAll(async () => {
  await app?.close();
  await owner?.end({ timeout: 5 });
});

describe('who is signed in to the panel', () => {
  it('a Super admin opens every module; a Support admin the four his table gives Support', async () => {
    const boss = await as('boss', 'GET', '/v1/admin/cms/me');
    expect(boss.statusCode).toBe(200);
    expect(boss.json()).toMatchObject({ name: 'Person boss', role: 'Super admin', modules: ['Users', 'Content', 'Commerce', 'Leads', 'Logs', 'Settings', 'Storage', 'Messaging'] });
    const support = await as('support', 'GET', '/v1/admin/cms/me');
    expect(support.json()).toMatchObject({ role: 'Support', modules: ['Leads', 'Logs', 'Messaging', 'Users'] });
  });

  it('the owner of an ordinary studio is refused with the console’s one sentence', async () => {
    const r = await as('owner', 'GET', '/v1/admin/cms/me');
    expect(r.statusCode).toBe(403);
    expect(r.json()).toEqual({ error: 'The platform console is for the platform’s administrators.' });
  });
});

describe('his Roles and permissions, enforced by the database', () => {
  it('Support is refused Settings, then let in once a Super admin switches it on — one audit row, the IP, no reason', async () => {
    const refused = await as('support', 'GET', '/v1/admin/cms/admins');
    expect(refused.statusCode).toBe(403);
    expect(refused.json()).toEqual({ error: 'Your admin role does not include Settings.' });

    const before = await n(owner`select count(*)::text as n from admin_audit`);
    const flip = await as('boss', 'PUT', '/v1/admin/cms/roles', { role: 'Support', module: 'Settings', allowed: true });
    expect(flip.statusCode).toBe(200);
    expect(await n(owner`select count(*)::text as n from admin_audit`)).toBe(before + 1);
    const [row] = await owner<{ action: string; target_id: string; reason: string | null; ip: string | null }[]>`
      select action, target_id, reason, host(ip) as ip from admin_audit order by created_at desc, id desc limit 1`;
    expect(row).toEqual({ action: 'role.permission.set', target_id: 'Support / Settings', reason: null, ip: '203.0.113.7' });

    expect((await as('support', 'GET', '/v1/admin/cms/admins')).statusCode).toBe(200);
    await as('boss', 'PUT', '/v1/admin/cms/roles', { role: 'Support', module: 'Settings', allowed: false });
    expect((await as('support', 'GET', '/v1/admin/cms/admins')).statusCode).toBe(403);
  });

  it('Super admin is every module and cannot be switched', async () => {
    const r = await as('boss', 'PUT', '/v1/admin/cms/roles', { role: 'Super admin', module: 'Users', allowed: false });
    expect(r.statusCode).toBe(400);
    expect(r.json()).toEqual({ error: 'Super admin has every module and cannot be changed.' });
  });

  it('the matrix lists his five editable roles across his eight modules', async () => {
    const r = await as('boss', 'GET', '/v1/admin/cms/roles');
    const body = r.json() as { matrix: { role: string; module: string; allowed: boolean }[] };
    expect(body.matrix).toHaveLength(40);
    expect(body.matrix.find((x) => x.role === 'Finance' && x.module === 'Commerce')?.allowed).toBe(true);
    expect(body.matrix.find((x) => x.role === 'Finance' && x.module === 'Users')?.allowed).toBe(false);
  });
});

describe('his Admin team', () => {
  it('an existing account joins at once; a new address joins on sign-up; each gets one email', async () => {
    const mails = async (to: string): Promise<number> => n(owner`select count(*)::text as n from mail_outbox where to_email = ${to}`);
    const now = await as('boss', 'POST', '/v1/admin/cms/admins', { email: 'owner@cms.test', name: 'Studio Owner', role: 'Analyst' });
    expect(now.statusCode).toBe(201);
    expect(now.json()).toMatchObject({ result: 'granted' });
    expect((await owner<{ r: string }[]>`select admin_role as r from users where id = ${who.owner.id}`)[0]?.r).toBe('analyst');
    expect(await mails('owner@cms.test')).toBe(1);

    const later = await as('boss', 'POST', '/v1/admin/cms/admins', { email: 'New.Person@cms.test', name: 'New Person', role: 'Finance' });
    expect(later.json()).toMatchObject({ result: 'invited' });
    expect(await mails('new.person@cms.test')).toBe(1);
    const team = (await as('boss', 'GET', '/v1/admin/cms/admins')).json() as { invites: { email: string; role: string; status: string }[] };
    expect(team.invites).toEqual([expect.objectContaining({ email: 'new.person@cms.test', role: 'Finance', status: 'Invited' })]);
    await owner`insert into users (email, display_name) values ('new.person@cms.test', 'New Person')`;
    expect((await owner<{ r: string; a: boolean }[]>`select admin_role as r, is_platform_admin as a from users where email = 'new.person@cms.test'`)[0]).toEqual({ r: 'finance', a: true });
    expect(await n(owner`select count(*)::text as n from cms_admin_invites`)).toBe(0);
  });

  it('nobody removes a Super admin, nobody removes themselves, and a removed admin is refused at once', async () => {
    const sa = await as('boss', 'DELETE', `/v1/admin/cms/admins/${encodeURIComponent('boss@cms.test')}`);
    expect(sa.json()).toEqual({ error: 'Super admins cannot be removed here.' });
    await owner`update cms_role_permissions set allowed = true where role = 'analyst' and module = 'Settings'`;
    const self = await as('owner', 'DELETE', `/v1/admin/cms/admins/${encodeURIComponent('owner@cms.test')}`);
    expect(self.json()).toEqual({ error: 'You cannot remove yourself.' });
    await owner`update cms_role_permissions set allowed = false where role = 'analyst' and module = 'Settings'`;
    expect((await as('boss', 'DELETE', `/v1/admin/cms/admins/${encodeURIComponent('owner@cms.test')}`)).statusCode).toBe(200);
    expect((await as('owner', 'GET', '/v1/admin/cms/me')).statusCode).toBe(403);
  });
});

describe('the sidebar’s counts and the top bar’s search', () => {
  it('each count equals the count read here', async () => {
    const want = {
      users: await n(owner`select count(*)::text as n from users`),
      houses: await n(owner`select count(distinct m.org_id)::text as n from memberships m join users u on u.id = m.user_id where m.role = 'owner' and u.persona = 'production'`),
    };
    expect(want.houses).toBe(1);
    const r = await as('boss', 'GET', '/v1/admin/cms/counts');
    expect(r.json()).toMatchObject({ counts: want });
  });

  it('finds a person by name and a production house by its name', async () => {
    const people = (await as('boss', 'GET', '/v1/admin/cms/search?q=Person%20sup')).json() as { hits: { kind: string; title: string }[] };
    expect(people.hits).toEqual([expect.objectContaining({ kind: 'Users', title: 'Person support' })]);
    const houses = (await as('boss', 'GET', '/v1/admin/cms/search?q=saffron')).json() as { hits: { kind: string; title: string }[] };
    expect(houses.hits).toEqual([expect.objectContaining({ kind: 'Production houses', title: 'Saffron Lane Productions' })]);
  });
});
