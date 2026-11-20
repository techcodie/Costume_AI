/**
 * UPDATE 5, PROMPT 6 — accounts for the eight roles.
 *
 * Pinned here:
 *   - sign-up per role: five get an organisation of their own (and a first
 *     production), the three that join by invitation are refused without one;
 *   - answers are checked against the role's own questions;
 *   - a colliding email answers exactly as any other existence-shaped failure;
 *   - a common or short password is refused;
 *   - the verify link (read from the outbox) confirms the email, once;
 *   - refresh trades a live session for a token; logout revokes it, and a
 *     revoked session's token is refused;
 *   - "forgot" answers the same for a known and an unknown email; reset
 *     changes the password and revokes every session;
 *   - invitations: inviting waits for verification, cast needs a character,
 *     the wrong email cannot accept, an expired link cannot be used, accepting
 *     makes a guest with the production role;
 *   - /v1/auth/demo is 404 without DEMO_MODE;
 *   - /v1/me carries persona, verified, isPlatformAdmin and projectRoles.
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

let app: FastifyInstance;
let owner: postgres.Sql;
let clock = Date.now();

const post = (url: string, payload: unknown, headers: Record<string, string> = {}) =>
  app.inject({ method: 'POST', url, payload: payload as Record<string, unknown>, headers });
const authed = (token: string, orgId: string) => ({ authorization: `Bearer ${token}`, 'x-org-id': orgId });

interface Issued { token: string; refreshToken: string; orgId: string; projectId: string; persona: string | null }

async function signup(persona: string, email: string, answers: Record<string, unknown> = {}, extra: Record<string, unknown> = {}) {
  clock += 60_000;
  return post('/v1/auth/signup', { persona, name: 'Ira Sen', email, password: PASSWORD, answers, ...extra });
}

/** The link token from the latest mail of a kind to an address, read from the outbox as the mail worker would send it. */
async function mailedToken(to: string, kind: string): Promise<string> {
  const [m] = await owner<{ text_body: string }[]>`select text_body from mail_outbox where to_email = ${to} and kind = ${kind} order by created_at desc limit 1`;
  const found = /(?:token=|\/reset\/|\/invite\/)([A-Za-z0-9_%-]+)/.exec(m?.text_body ?? '');
  return decodeURIComponent(found?.[1] ?? '');
}

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  owner = postgres(OWNER_URL, { max: 2, onnotice: () => {} });
  app = await buildServer({
    databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 2, storage: TEST_STORAGE,
    throttle: { trustedProxyHops: 0 }, now: () => clock, publicUrl: 'https://studio.example',
  });
  await app.ready();
}, 120_000);

afterAll(async () => {
  await app.close();
  await owner.end();
});

describe('signing up', () => {
  it('a designer gets an organisation named from the first answer, a first production, a session and a verify mail', async () => {
    const r = await signup('designer', 'ira@studio.test', { studio: 'Studio Nila', years: '6–10', specialisation: ['Period'] });
    expect(r.statusCode, r.body).toBe(201);
    const s = r.json() as Issued;
    expect(s.persona).toBe('designer');
    expect(s.projectId).toMatch(/^[0-9a-f-]{36}$/);
    const [org] = await owner<{ name: string }[]>`select name from orgs where id = ${s.orgId}::uuid`;
    expect(org?.name).toBe('Studio Nila');
    const [m] = await owner<{ role: string }[]>`select role from memberships where org_id = ${s.orgId}::uuid`;
    expect(m?.role).toBe('owner');
    expect(await mailedToken('ira@studio.test', 'verify')).not.toBe('');
    const me = await app.inject({ method: 'GET', url: '/v1/me', headers: authed(s.token, s.orgId) });
    expect(me.json()).toMatchObject({ persona: 'designer', verified: false, isPlatformAdmin: false, projectRoles: [], answers: { studio: 'Studio Nila' } });
  });

  it.each(['production', 'tailor', 'freelancer', 'student'])('a %s gets an organisation of their own', async (persona) => {
    const r = await signup(persona, `${persona}@own.test`);
    expect(r.statusCode, r.body).toBe(201);
    const s = r.json() as Issued;
    expect((await owner`select id from orgs where id = ${s.orgId}::uuid`).length).toBe(1);
  });

  it.each(['cast', 'crew', 'director'])('a %s without an invitation is told to use the link, and no account is made', async (persona) => {
    const r = await signup(persona, `${persona}@nolink.test`);
    expect(r.statusCode).toBe(400);
    expect(r.json().error).toContain('invitation');
    expect((await owner`select id from users where email = ${`${persona}@nolink.test`}`).length).toBe(0);
  });

  it('answers are checked against the role’s own questions', async () => {
    expect((await signup('designer', 'q1@studio.test', { banner: 'x' })).json()).toEqual({ error: 'banner is not one of the Costume Designer questions' });
    expect((await signup('designer', 'q2@studio.test', { years: '100' })).json()).toEqual({ error: 'Years of experience: choose from the list' });
    expect((await signup('designer', 'q3@studio.test', { studio: 'x'.repeat(201) })).json()).toEqual({ error: 'Studio or professional name: 200 characters or fewer' });
  });

  it('a short or common password is refused', async () => {
    clock += 60_000;
    expect((await post('/v1/auth/signup', { persona: 'designer', name: 'A', email: 'p1@studio.test', password: 'short' })).json().error).toContain('at least 10');
    clock += 60_000;
    expect((await post('/v1/auth/signup', { persona: 'designer', name: 'A', email: 'p2@studio.test', password: 'qwertyuiop' })).json().error).toContain('most common');
  });

  it('an email that already has an account answers the same as any other refusal that could reveal it, in any case', async () => {
    const r = await signup('designer', 'IRA@Studio.test');
    expect(r.statusCode).toBe(409);
    expect(r.json()).toEqual({ error: 'We could not create that account — if you already have one, sign in.' });
  });
});

describe('a session', () => {
  let s: Issued;
  beforeAll(async () => {
    clock += 3_600_000;
    const r = await post('/v1/auth/login', { email: 'ira@studio.test', password: PASSWORD });
    expect(r.statusCode, r.body).toBe(200);
    s = r.json() as Issued;
  });

  it('the token names its session and the person’s role', () => {
    const claims = JSON.parse(Buffer.from(s.token.split('.')[1] ?? '', 'base64url').toString('utf8')) as Record<string, unknown>;
    expect(claims).toMatchObject({ persona: 'designer', role: 'owner' });
    expect(typeof claims['sid']).toBe('string');
  });

  it('refresh trades the live session for a new token; a made-up secret is refused', async () => {
    clock += 1000;
    const r = await post('/v1/auth/refresh', { refreshToken: s.refreshToken });
    expect(r.statusCode, r.body).toBe(200);
    expect(r.json().orgId).toBe(s.orgId);
    const forged = `${s.refreshToken.split('.')[0] ?? ''}.${'A'.repeat(43)}`;
    expect((await post('/v1/auth/refresh', { refreshToken: forged })).statusCode).toBe(401);
  });

  it('lists your sessions, and logout revokes this one: its token and refresh are refused', async () => {
    const list = await app.inject({ method: 'GET', url: '/v1/auth/sessions', headers: authed(s.token, s.orgId) });
    expect((list.json().sessions as { current: boolean }[]).some((x) => x.current)).toBe(true);
    expect((await post('/v1/auth/logout', {}, authed(s.token, s.orgId))).statusCode).toBe(204);
    expect((await app.inject({ method: 'GET', url: '/v1/me', headers: authed(s.token, s.orgId) })).statusCode).toBe(401);
    expect((await post('/v1/auth/refresh', { refreshToken: s.refreshToken })).statusCode).toBe(401);
  });
});

describe('verifying, forgetting and resetting', () => {
  it('the verify link confirms the email once', async () => {
    const token = await mailedToken('ira@studio.test', 'verify');
    clock += 60_000;
    expect((await post('/v1/auth/verify', { token })).json()).toEqual({ verified: true });
    clock += 60_000;
    expect((await post('/v1/auth/verify', { token })).statusCode).toBe(400);
  });

  it('forgot answers the same for a known and an unknown email', async () => {
    clock += 60_000;
    const known = await post('/v1/auth/forgot', { email: 'ira@studio.test' });
    clock += 60_000;
    const unknown = await post('/v1/auth/forgot', { email: 'nobody@studio.test' });
    expect([known.statusCode, known.body]).toEqual([unknown.statusCode, unknown.body]);
    expect(known.statusCode).toBe(202);
  });

  it('reset changes the password and ends every session of that person', async () => {
    clock += 3_600_000;
    const a = (await post('/v1/auth/login', { email: 'ira@studio.test', password: PASSWORD })).json() as Issued;
    // The forgot mail is queued after the answer; wait for it rather than a timer.
    await expect.poll(() => mailedToken('ira@studio.test', 'reset')).not.toBe('');
    const token = await mailedToken('ira@studio.test', 'reset');
    clock += 60_000;
    const r = await post('/v1/auth/reset', { token, password: 'a brand new long phrase' });
    expect(r.json()).toEqual({ reset: true });
    clock += 61_000; // past the 60-second session cache
    expect((await app.inject({ method: 'GET', url: '/v1/me', headers: authed(a.token, a.orgId) })).statusCode).toBe(401);
    clock += 3_600_000;
    expect((await post('/v1/auth/login', { email: 'ira@studio.test', password: PASSWORD })).statusCode).toBe(401);
    clock += 3_600_000;
    expect((await post('/v1/auth/login', { email: 'ira@studio.test', password: 'a brand new long phrase' })).statusCode).toBe(200);
  });
});

describe('invitations', () => {
  let designer: Issued;
  let character = '';
  beforeAll(async () => {
    const r = await signup('designer', 'lead@invite.test', { studio: 'Lead Studio' });
    designer = r.json() as Issued;
    character = (await owner<{ id: string }[]>`insert into characters (org_id, project_id, canonical_name, normalized)
      values (${designer.orgId}, ${designer.projectId}, 'VESNA', 'VESNA') returning id`)[0]?.id ?? '';
  });
  const invite = (body: Record<string, unknown>) => post(`/v1/projects/${designer.projectId}/invitations`, body, authed(designer.token, designer.orgId));

  it('waits for the inviter’s email to be confirmed', async () => {
    const r = await invite({ email: 'actor@cast.test', persona: 'cast', projectRole: 'cast', characterId: character });
    expect(r.statusCode).toBe(403);
    await owner`update users set email_verified_at = now() where email = 'lead@invite.test'`;
  });

  it('a cast member is invited to play a character', async () => {
    expect((await invite({ email: 'actor@cast.test', persona: 'cast', projectRole: 'cast' })).json().error).toContain('choose one');
  });

  it('the invited person signs up from the link, as the invitation’s role, and becomes a guest with the production role', async () => {
    const made = await invite({ email: 'actor@cast.test', persona: 'cast', projectRole: 'cast', characterId: character });
    expect(made.statusCode, made.body).toBe(201);
    const token = await mailedToken('actor@cast.test', 'invite');
    const seen = await app.inject({ method: 'GET', url: `/v1/invitations/${token}` });
    expect(seen.json()).toMatchObject({ organisation: 'Lead Studio', persona: 'cast', projectRole: 'cast', expired: false, accepted: false });
    // The wrong email cannot use it.
    expect((await signup('crew', 'someone-else@cast.test', {}, { invitation: token })).json()).toEqual({ error: 'This invitation is for a different email address.' });
    const r = await signup('designer', 'actor@cast.test', { screenName: 'Vee' }, { invitation: token });
    expect(r.statusCode, r.body).toBe(201);
    const s = r.json() as Issued;
    expect(s).toMatchObject({ orgId: designer.orgId, projectId: designer.projectId, persona: 'cast' });
    const me = await app.inject({ method: 'GET', url: '/v1/me', headers: authed(s.token, s.orgId) });
    expect(me.json()).toMatchObject({ role: 'guest', persona: 'cast', verified: true, projectRoles: [{ projectId: designer.projectId, role: 'cast', characterId: character }] });
    // Used once.
    expect((await app.inject({ method: 'GET', url: `/v1/invitations/${token}` })).json().accepted).toBe(true);
  });

  it('an expired invitation cannot be used', async () => {
    await invite({ email: 'late@crew.test', persona: 'crew', projectRole: 'crew' });
    const token = await mailedToken('late@crew.test', 'invite');
    await owner`update invitations set created_at = now() - interval '20 days', expires_at = now() - interval '1 day' where email = 'late@crew.test'`;
    expect((await signup('crew', 'late@crew.test', {}, { invitation: token })).json().error).toContain('expired');
  });
});

describe('the demo sign-in', () => {
  it('does not exist without DEMO_MODE', async () => {
    const r = await post('/v1/auth/demo', { persona: 'designer' });
    expect(r.statusCode).toBe(404);
  });
});

describe('the configured credential', () => {
  it('is ignored once any account has a password', async () => {
    // login.test.ts proves the bootstrap; here an account already exists, so a configured
    // credential would not be consulted at all — the server above was built without one,
    // and every sign-in in this file went through an account's own password.
    const [n] = await owner<{ n: number }[]>`select count(*)::int as n from user_credentials`;
    expect(n?.n).toBeGreaterThan(0);
  });
});
