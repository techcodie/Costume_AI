/**
 * SIR'S PEOPLE PAGES (0165, 0170; routes/cms-people.ts, me-cms.ts, auth.ts).
 *
 * Pinned, each as an effect read back from the database:
 *   - every sign-in, failed or not, is in his login log with its device;
 *   - while sign-ups need approval, a new account has no session, is told so
 *     at sign-in once its password is right, and is let in once approved —
 *     with the welcome message queued;
 *   - a page a person opens is recorded against his feature, once per ten
 *     minutes, and his Users table counts it;
 *   - Add user makes an account, a studio, a first production and mails a
 *     set-password link that works;
 *   - Edit user changes role, place and plan; Suspend asks for a reason and
 *     ends the person's sessions;
 *   - a KYC document uploaded by the person waits in his queue, is opened
 *     through a short link (audited) and is verified;
 *   - a production house is verified and suspended (read-only, with reason).
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import { AWAITING_APPROVAL, REFUSED, SIGNUP_WAITING } from '../src/routes/auth.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const PASSWORD = 'pleated organza hem 42';
const HOME = 'e1e1e1e1-e1e1-4e1e-8e1e-e1e1e1e1e1e1';
const CHROME_MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';

let app: FastifyInstance;
let owner: postgres.Sql;
let boss = '';
const asBoss = (method: 'GET' | 'POST' | 'PATCH', url: string, payload?: Record<string, unknown>) => app.inject({
  method, url, headers: { authorization: `Bearer ${app.jwt.sign({ sub: boss })}`, 'x-org-id': HOME, 'user-agent': CHROME_MAC }, ...(payload === undefined ? {} : { payload }),
});
const post = (url: string, payload: Record<string, unknown>, headers: Record<string, string> = {}) =>
  app.inject({ method: 'POST', url, payload, headers: { 'user-agent': CHROME_MAC, ...headers } });
const one = async <T,>(q: Promise<T[]>): Promise<T | undefined> => (await q)[0];
const n = async (q: Promise<{ n: string }[]>): Promise<number> => Number((await q)[0]?.n ?? '-1');
async function mailedToken(to: string): Promise<string> {
  const m = await one(owner<{ text_body: string }[]>`select text_body from mail_outbox where to_email = ${to} order by created_at desc limit 1`);
  return decodeURIComponent(/\/reset\/([A-Za-z0-9_%-]+)/.exec(m?.text_body ?? '')?.[1] ?? '');
}

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  owner = postgres(OWNER_URL, { max: 2, onnotice: () => {} });
  await owner`insert into orgs (id, org_id, name) values (${HOME}, ${HOME}, 'Platform Home')`;
  boss = (await one(owner<{ id: string }[]>`insert into users (email, display_name, is_platform_admin) values ('boss@people.test', 'Boss', true) returning id`))?.id ?? '';
  await owner`insert into memberships (org_id, user_id, role) values (${HOME}, ${boss}::uuid, 'owner')`;
  app = await buildServer({ databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 2, storage: TEST_STORAGE, throttle: { trustedProxyHops: 0 }, publicUrl: 'https://studio.example' });
  await app.ready();
}, 120_000);

afterAll(async () => {
  await app?.close();
  await owner?.end({ timeout: 5 });
});

describe('sign-ins and approval', () => {
  it('a failed and a good sign-in are both in his login log, with the device', async () => {
    const up = await post('/v1/auth/signup', { persona: 'designer', name: 'Ira Sen', email: 'ira@people.test', password: PASSWORD, answers: {} });
    expect(up.statusCode).toBe(201);
    expect((await post('/v1/auth/login', { email: 'ira@people.test', password: 'not the password at all' })).json()).toEqual(REFUSED);
    expect((await post('/v1/auth/login', { email: 'ira@people.test', password: PASSWORD })).statusCode).toBe(200);
    // Written after the answer: give the two writes their moment.
    await new Promise((r) => setTimeout(r, 200));
    const rows = await owner<{ ok: boolean; device: string }[]>`select l.ok, l.device from login_events l join users u on u.id = l.user_id where u.email = 'ira@people.test' order by l.created_at`;
    expect(rows).toEqual([{ ok: false, device: 'Chrome · Mac' }, { ok: true, device: 'Chrome · Mac' }]);
  });

  it('while sign-ups need approval: no session, told so at sign-in, let in once approved, welcomed', async () => {
    await owner`update platform_settings set value = 'true'::jsonb where key = 'signups.needApproval'`;
    try {
      const up = await post('/v1/auth/signup', { persona: 'designer', name: 'Wait Er', email: 'wait@people.test', password: PASSWORD, answers: {} });
      expect(up.statusCode).toBe(202);
      expect(up.json()).toEqual(SIGNUP_WAITING);
      const login = await post('/v1/auth/login', { email: 'wait@people.test', password: PASSWORD });
      expect(login.statusCode).toBe(403);
      expect(login.json()).toEqual(AWAITING_APPROVAL);
      const id = (await one(owner<{ id: string }[]>`select id from users where email = 'wait@people.test'`))?.id ?? '';
      const queue = (await asBoss('GET', '/v1/admin/cms/queue/people')).json() as { signups: { id: string }[] };
      expect(queue.signups.map((s) => s.id)).toEqual([id]);
      expect((await asBoss('POST', `/v1/admin/cms/signups/${id}`, { approve: true })).json()).toEqual({ approved: true, welcomed: true });
      expect((await post('/v1/auth/login', { email: 'wait@people.test', password: PASSWORD })).statusCode).toBe(200);
      expect(await n(owner`select count(*)::text as n from cms_messages where to_user = ${id} and template = 'Sign-up approved'`)).toBe(2);
    } finally {
      await owner`update platform_settings set value = 'false'::jsonb where key = 'signups.needApproval'`;
    }
  });
});

describe('what people do, counted', () => {
  it('a page opened is one visit per ten minutes, under his feature, and his Users table counts the feature', async () => {
    const login = (await post('/v1/auth/login', { email: 'ira@people.test', password: PASSWORD })).json() as { token: string; orgId: string };
    const h = { authorization: `Bearer ${login.token}`, 'x-org-id': login.orgId };
    expect((await post('/v1/events/page', { path: '/notes?q=secret words' }, h)).json()).toEqual({ recorded: true, module: 'Notepad' });
    expect((await post('/v1/events/page', { path: '/notes' }, h)).json()).toEqual({ recorded: false, module: 'Notepad' });
    const ev = await one(owner<{ path: string; module: string }[]>`select path, module from user_events where path is not null`);
    // The query is never kept: it can carry what somebody typed.
    expect(ev).toEqual({ path: '/notes', module: 'Notepad' });
    const users = (await asBoss('GET', '/v1/admin/cms/users')).json() as { users: { email: string; ft: number; role: string }[] };
    expect(users.users.find((u) => u.email === 'ira@people.test')).toMatchObject({ ft: 1, role: 'Costume designer' });
  });
});

describe('his Users actions', () => {
  it('Add user: account, studio, first production, and a set-password link that works', async () => {
    const r = await asBoss('POST', '/v1/admin/cms/users', { name: 'Kabir Gill', email: 'Kabir@people.test', role: 'Tailor', plan: 'Gold' });
    expect(r.statusCode).toBe(201);
    const { userId, orgId } = r.json() as { userId: string; orgId: string };
    expect(await one(owner<{ persona: string; plan: string }[]>`select u.persona, s.plan from users u join subscriptions s on s.org_id = ${orgId} where u.id = ${userId}`)).toEqual({ persona: 'tailor', plan: 'gold' });
    expect(await n(owner`select count(*)::text as n from projects where org_id = ${orgId}`)).toBe(1);
    const token = await mailedToken('kabir@people.test');
    expect((await post('/v1/auth/reset', { token, password: PASSWORD })).statusCode).toBe(200);
    expect((await post('/v1/auth/login', { email: 'kabir@people.test', password: PASSWORD })).statusCode).toBe(200);
  });

  it('Edit user changes role, place and plan; each is audited', async () => {
    const id = (await one(owner<{ id: string }[]>`select id from users where email = 'ira@people.test'`))?.id ?? '';
    const r = await asBoss('PATCH', `/v1/admin/cms/users/${id}`, { role: 'Stylist' });
    expect(r.json()).toEqual({ error: 'Pick one of the roles.' });
    expect((await asBoss('PATCH', `/v1/admin/cms/users/${id}`, { role: 'Freelancer', city: 'Pune', country: 'India', plan: 'Platinum' })).statusCode).toBe(200);
    const u = (await asBoss('GET', `/v1/admin/cms/users/${id}`)).json() as { role: string; city: string; country: string; plan: string };
    // Sent as his old word, read back by the catalogue's name for that plan (0192, seeded from sir's 10 December file).
    expect(u).toMatchObject({ role: 'Freelancer', city: 'Pune', country: 'India', plan: 'Production House' });
    const acts = await owner<{ action: string }[]>`select action from admin_audit where target_id in (${id}, (select org_id::text from memberships where user_id = ${id} limit 1)) order by created_at`;
    expect(acts.map((a) => a.action)).toEqual(['user.edit', 'org.plan.set']);
  });

  it('Suspend asks for a reason, then ends every session; Reactivate lets them back', async () => {
    const id = (await one(owner<{ id: string }[]>`select id from users where email = 'ira@people.test'`))?.id ?? '';
    expect((await asBoss('POST', `/v1/admin/cms/users/${id}/suspend`, {})).json()).toEqual({ error: 'Give a reason — it is kept in the audit log.' });
    const r = await asBoss('POST', `/v1/admin/cms/users/${id}/suspend`, { reason: 'Shared their login' });
    expect(r.json()).toMatchObject({ suspended: true });
    expect(await n(owner`select count(*)::text as n from sessions where user_id = ${id} and revoked_at is null`)).toBe(0);
    expect((await post('/v1/auth/login', { email: 'ira@people.test', password: PASSWORD })).json()).toEqual(REFUSED);
    await asBoss('POST', `/v1/admin/cms/users/${id}/activate`, {});
    expect((await post('/v1/auth/login', { email: 'ira@people.test', password: PASSWORD })).statusCode).toBe(200);
  });

  it('Export data is a JSON file of the account, and the export is audited', async () => {
    const id = (await one(owner<{ id: string }[]>`select id from users where email = 'kabir@people.test'`))?.id ?? '';
    const r = await asBoss('GET', `/v1/admin/cms/users/${id}/export`);
    expect(r.headers['content-disposition']).toContain('attachment');
    expect((r.json() as { account: { email: string } }).account.email).toBe('kabir@people.test');
    expect(await n(owner`select count(*)::text as n from admin_audit where action = 'user.export' and target_id = ${id}`)).toBe(1);
  });
});

describe('KYC', () => {
  it('a document the person uploads waits in his queue, opens through a short audited link, and is verified', async () => {
    const login = (await post('/v1/auth/login', { email: 'kabir@people.test', password: PASSWORD })).json() as { token: string; orgId: string };
    const h = { authorization: `Bearer ${login.token}`, 'x-org-id': login.orgId };
    const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
    expect((await post('/v1/me/kyc', { kind: 'pan', dataUrl: png }, h)).statusCode).toBe(201);
    const id = (await one(owner<{ id: string }[]>`select id from users where email = 'kabir@people.test'`))?.id ?? '';
    const queue = (await asBoss('GET', '/v1/admin/cms/queue/people')).json() as { kyc: { id: string; documents: { kind: string }[] }[] };
    expect(queue.kyc).toEqual([expect.objectContaining({ id, documents: [expect.objectContaining({ kind: 'pan' })] })]);
    const link = (await asBoss('GET', `/v1/admin/cms/kyc/${id}/pan`)).json() as { url: string; expiresInSeconds: number };
    expect(link.expiresInSeconds).toBe(300);
    expect(link.url).toContain(`kyc/${id}/`);
    expect(await n(owner`select count(*)::text as n from admin_audit where action = 'kyc.view'`)).toBe(1);
    expect((await asBoss('POST', `/v1/admin/cms/kyc/${id}`, { verified: true })).json()).toEqual({ kyc: 'Verified' });
    expect(await one(owner<{ k: string }[]>`select kyc_status as k from users where id = ${id}`)).toEqual({ k: 'verified' });
  });
});

describe('Production houses', () => {
  it('Add production house, verify it, then suspend it (read-only, with a reason)', async () => {
    const r = await asBoss('POST', '/v1/admin/cms/houses', { name: 'Saffron Lane Productions', contact: 'Meera Nair', email: 'saffron@people.test', type: 'Studio', city: 'Mumbai' });
    expect(r.statusCode).toBe(201);
    const { orgId } = r.json() as { orgId: string };
    const houses = (await asBoss('GET', '/v1/admin/cms/houses')).json() as { houses: { id: string; name: string; contact: string; type: string; city: string; verified: string; projects: number }[] };
    // The house's name is the studio's; the contact person's is the account's.
    expect(houses.houses.find((h) => h.id === orgId)).toMatchObject({ name: 'Saffron Lane Productions', contact: 'Meera Nair', type: 'Studio', city: 'Mumbai', verified: 'Pending', projects: 1 });
    expect(await mailedToken('saffron@people.test')).not.toBe('');
    await asBoss('PATCH', `/v1/admin/cms/houses/${orgId}`, { verified: true, founded: 2009 });
    expect(((await asBoss('GET', '/v1/admin/cms/houses')).json() as { houses: { id: string; verified: string; since: number }[] }).houses.find((h) => h.id === orgId))
      .toMatchObject({ verified: 'Verified', since: 2009 });
    expect((await asBoss('POST', `/v1/admin/cms/houses/${orgId}/suspend`, {})).statusCode).toBe(400);
    expect((await asBoss('POST', `/v1/admin/cms/houses/${orgId}/suspend`, { reason: 'Unpaid invoices' })).json()).toEqual({ suspended: true });
    expect(await one(owner<{ ro: boolean }[]>`select read_only_imposed_at is not null as ro from subscriptions where org_id = ${orgId}`)).toEqual({ ro: true });
  });
});
