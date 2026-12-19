/**
 * THE SECURITY PASS, AT THE API — Update 5, Prompt 19.2 and 19.3.
 *
 * Pinned here:
 *   - the login throttle holds under a script of 50 attempts from one source:
 *     the first six are judged, the other 44 are refused before any password
 *     is looked at, the right password is refused too while that source waits,
 *     a second source is untouched, and the door reopens when the wait is over
 *     (no lockout — see auth/throttle.ts for why);
 *   - one request id across the tiers: the web's id names the request in the
 *     log and on the answer; an unusable id, or none, is replaced;
 *   - nothing key-shaped reaches the log. Every secret this file sends — the
 *     passwords, the session token, the refresh secret, a reset token, an
 *     invitation token in a URL, the JWT secret — is absent from everything
 *     the logger wrote, and so is anything shaped like one. It runs LAST, so it
 *     reads the log of every request above it, the 50 wrong passwords included.
 *
 * A failure names the pattern and never prints what matched (CLAUDE.md: never
 * print a key value).
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import { FREE_ATTEMPTS } from '../src/auth/throttle.js';
import { KEY_SHAPES, pagePathForEvents, urlForLog } from '../src/log-redact.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';

const JWT_SECRET = 'security-pass-secret-at-least-32-characters';
const EMAIL = 'lead@security-pass.test';
const PASSWORD = 'quilted brocade lining 77';
const NEW_PASSWORD = 'a second long phrase for the reset';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

let app: FastifyInstance;
let owner: postgres.Sql;
let clock = Date.now();
/** Every line the logger wrote, in order. */
const logged: string[] = [];
/** Every secret value this file sent or was given, for the last test to look for. */
const secrets = new Map<string, string>([['the JWT secret', JWT_SECRET], ['the password', PASSWORD], ['the new password', NEW_PASSWORD]]);

interface Issued { token: string; refreshToken: string; orgId: string; projectId: string }

const post = (url: string, payload: unknown, headers: Record<string, string> = {}) =>
  app.inject({ method: 'POST', url, payload: payload as Record<string, unknown>, headers });
const authed = (s: Issued) => ({ authorization: `Bearer ${s.token}`, 'x-org-id': s.orgId });

/** The link token from the latest mail of a kind to an address, as accounts.test.ts reads it. */
async function mailedToken(to: string, kind: string): Promise<string> {
  const [m] = await owner<{ text_body: string }[]>`select text_body from mail_outbox where to_email = ${to} and kind = ${kind} order by created_at desc limit 1`;
  const found = /(?:token=|\/reset\/|\/invite\/)([A-Za-z0-9_%-]+)/.exec(m?.text_body ?? '');
  return decodeURIComponent(found?.[1] ?? '');
}

let lead: Issued;

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  owner = postgres(OWNER_URL, { max: 2, onnotice: () => {} });
  app = await buildServer({
    databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 2, storage: TEST_STORAGE,
    // One, as behind the web app: the source is the entry the proxy wrote (auth/throttle.ts).
    throttle: { trustedProxyHops: 1 }, now: () => clock, publicUrl: 'https://studio.example',
    // The production logger's own options, writing here instead of stdout.
    logger: { stream: { write: (line: string) => { logged.push(line); } } },
  });
  await app.ready();
  const r = await post('/v1/auth/signup', { persona: 'designer', name: 'Lead Designer', email: EMAIL, password: PASSWORD, answers: { studio: 'Security Pass Studio' } });
  expect(r.statusCode, r.body).toBe(201);
  lead = r.json() as Issued;
  secrets.set('the sign-up token', lead.token);
  secrets.set('the sign-up refresh secret', lead.refreshToken);
}, 120_000);

afterAll(async () => {
  await app?.close();
  await owner?.end();
});

describe('the login throttle holds under a script of 50 attempts', () => {
  it('judges six, refuses 44 before looking, refuses even the right password while the source waits, and reopens', async () => {
    clock += 61_000;
    const source = { 'x-forwarded-for': '203.0.113.50' };
    const statuses: number[] = [];
    let retryAfter = 0;
    for (let attempt = 1; attempt <= 50; attempt += 1) {
      const r = await post('/v1/auth/login', { email: EMAIL, password: `wrong guess number ${attempt}` }, source);
      statuses.push(r.statusCode);
      if (r.statusCode === 429) retryAfter = Number(r.headers['retry-after']);
    }
    expect(statuses, 'every attempt answered').toHaveLength(50);
    // The free attempts, plus the one that starts the wait, are judged: a wrong password each.
    const judged = FREE_ATTEMPTS + 1;
    expect(statuses.slice(0, judged)).toEqual(Array.from({ length: judged }, () => 401));
    expect(statuses.slice(judged)).toEqual(Array.from({ length: 50 - judged }, () => 429));
    expect(retryAfter, 'a 429 says how long to wait').toBeGreaterThanOrEqual(1);

    // The right password changes nothing while the source waits: the throttle answers before the password is read.
    expect((await post('/v1/auth/login', { email: EMAIL, password: PASSWORD }, source)).statusCode).toBe(429);
    // Another source is not locked out by this one.
    const other = await post('/v1/auth/login', { email: EMAIL, password: PASSWORD }, { 'x-forwarded-for': '203.0.113.51' });
    expect(other.statusCode, other.body).toBe(200);
    secrets.set('a login token', (other.json() as Issued).token);
    secrets.set('a login refresh secret', (other.json() as Issued).refreshToken);

    // And nothing is permanent: once the wait is over, the right password signs in from the first source.
    clock += retryAfter * 1000;
    const after = await post('/v1/auth/login', { email: EMAIL, password: PASSWORD }, source);
    expect(after.statusCode, after.body).toBe(200);
    secrets.set('a second login token', (after.json() as Issued).token);
  });
});

describe('one request id across the web and the API', () => {
  const linesFor = (id: string) => logged.filter((line) => (JSON.parse(line) as { reqId?: unknown }).reqId === id);

  it('the web\'s id names the request on the answer and in every line the log wrote for it', async () => {
    const id = 'f2b8c3d4-1a2b-4c3d-8e9f-0a1b2c3d4e5f';
    const r = await app.inject({ method: 'GET', url: '/health', headers: { 'x-request-id': id } });
    expect(r.headers['x-request-id']).toBe(id);
    const lines = linesFor(id);
    expect(lines.length, 'the incoming and the completed lines').toBeGreaterThanOrEqual(2);
  });

  it('a refusal carries the id too', async () => {
    const id = 'nginx0123456789abcdef0123456789ab';
    const r = await app.inject({ method: 'GET', url: '/v1/me', headers: { 'x-request-id': id } });
    expect(r.statusCode).toBe(401);
    expect(r.headers['x-request-id']).toBe(id);
  });

  it('an unusable id, or none, is replaced by a fresh one rather than written into the log', async () => {
    const injected = 'two words {"level":60,"msg":"forged"}';
    const bad = await app.inject({ method: 'GET', url: '/health', headers: { 'x-request-id': injected } });
    expect(String(bad.headers['x-request-id'])).toMatch(UUID);
    expect(logged.some((line) => line.includes('two words')), 'the offered id reached the log').toBe(false);
    const none = await app.inject({ method: 'GET', url: '/health' });
    expect(String(none.headers['x-request-id'])).toMatch(UUID);
    expect(none.headers['x-request-id']).not.toBe(bad.headers['x-request-id']);
  });
});

describe('nothing key-shaped reaches the log', () => {
  it('first, sends a secret through every place one travels', async () => {
    clock += 61_000;
    // A body (sign-in, refresh, reset, a new password), a header (the bearer token), and the one URL that
    // carries one (an invitation). The tests after this one read what the log made of all of it.
    const signedIn = await post('/v1/auth/login', { email: EMAIL, password: PASSWORD });
    expect(signedIn.statusCode, signedIn.body).toBe(200);
    const s = signedIn.json() as Issued;
    secrets.set('the sweep\'s token', s.token);
    secrets.set('the sweep\'s refresh secret', s.refreshToken);
    expect((await app.inject({ method: 'GET', url: '/v1/me', headers: authed(s) })).statusCode).toBe(200);
    const refreshed = await post('/v1/auth/refresh', { refreshToken: s.refreshToken });
    expect(refreshed.statusCode, refreshed.body).toBe(200);
    secrets.set('the refreshed token', (refreshed.json() as Issued).token);

    await owner`update users set email_verified_at = now() where email = ${EMAIL}`;
    const invited = await post(`/v1/projects/${lead.projectId}/invitations`, { email: 'crew@security-pass.test', persona: 'crew', projectRole: 'crew' }, authed(s));
    expect(invited.statusCode, invited.body).toBe(201);
    const invitation = await mailedToken('crew@security-pass.test', 'invite');
    expect(invitation, 'the invitation mail carries its token').not.toBe('');
    secrets.set('an invitation token', invitation);
    expect((await app.inject({ method: 'GET', url: `/v1/invitations/${invitation}` })).statusCode).toBe(200);

    clock += 61_000;
    expect((await post('/v1/auth/forgot', { email: EMAIL })).statusCode).toBe(202);
    await expect.poll(() => mailedToken(EMAIL, 'reset')).not.toBe('');
    const reset = await mailedToken(EMAIL, 'reset');
    secrets.set('a reset token', reset);
    clock += 61_000;
    expect((await post('/v1/auth/reset', { token: reset, password: NEW_PASSWORD })).json()).toEqual({ reset: true });
  });

  it('the log is not empty, and names the requests it is about', () => {
    expect(logged.length, 'no log was captured: the sweep below would pass having read nothing').toBeGreaterThan(50);
    expect(logged.some((line) => line.includes('"url":"/v1/auth/login"'))).toBe(true);
    expect(logged.some((line) => line.includes('"url":"/v1/invitations/[redacted]"')), 'the invitation lookup is logged, redacted').toBe(true);
  });

  it('holds none of the secrets this file sent or received', () => {
    const text = logged.join('');
    expect(secrets.size).toBeGreaterThanOrEqual(12);
    const found = [...secrets.entries()].filter(([, value]) => value !== '' && text.includes(value)).map(([name]) => name);
    expect(found, 'secrets in the log (named, never printed)').toEqual([]);
  });

  it('holds nothing shaped like a key, a token, a password or a hash', () => {
    const text = logged.join('');
    const found = KEY_SHAPES.filter(([, shape]) => shape.test(text)).map(([name]) => name);
    expect(found, 'key-shaped strings in the log (named, never printed)').toEqual([]);
  });

  it('the shapes match what they are for — a sweep that matches nothing proves nothing', () => {
    const named = (sample: string) => KEY_SHAPES.filter(([, shape]) => shape.test(sample)).map(([name]) => name);
    // Made-up samples of each shape; none is a real credential.
    expect(named('"authorization":"Bearer abcdefghijklmnopqrstu"')).toEqual(['a bearer header', 'a secret-named field']);
    expect(named('{"password":"x"}')).toEqual(['a secret-named field']);
    expect(named('"url":"/v1/invitations/abcdefghijklmnopqrstuv"')).toEqual(['an invitation token in a URL']);
    expect(named('"url":"/v1/invitations/[redacted]"')).toEqual([]);
    expect(named('$argon2id$v=19$m=19456')).toEqual(['an argon2 hash']);
    expect(named('X-Amz-Signature=0123456789abcdef0123')).toEqual(['a signed storage URL']);
    // An ordinary request line matches nothing.
    expect(named('{"level":30,"reqId":"f2b8c3d4-1a2b-4c3d-8e9f-0a1b2c3d4e5f","req":{"method":"GET","url":"/v1/me"},"msg":"incoming request"}')).toEqual([]);
  });

  it('redacts only the invitation\'s token, and leaves every other URL as it is', () => {
    expect(urlForLog('/v1/invitations/abcDEF123_-xyz/accept')).toBe('/v1/invitations/[redacted]/accept');
    expect(urlForLog('/v1/invitations/abcDEF123_-xyz?x=1')).toBe('/v1/invitations/[redacted]?x=1');
    expect(urlForLog('/v1/projects/abc/invitations')).toBe('/v1/projects/abc/invitations');
    expect(urlForLog('/v1/me')).toBe('/v1/me');
  });

  it('redacts a director\'s link to a breakdown version (0233) on both of its routes, and nothing of the team\'s', () => {
    // Made up, in the link's own shape: <org id>.<43 characters>. Not a real link.
    const token = '0b1c2d3e-4f5a-4b6c-8d7e-9f0a1b2c3d4e.abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQ';
    expect(urlForLog(`/v1/breakdown-links/${token}`)).toBe('/v1/breakdown-links/[redacted]');
    expect(urlForLog(`/v1/breakdown-links/${token}/decisions`)).toBe('/v1/breakdown-links/[redacted]/decisions');
    expect(urlForLog('/v1/breakdown-approvals/abc/links?projectId=p')).toBe('/v1/breakdown-approvals/abc/links?projectId=p');

    const named = (sample: string) => KEY_SHAPES.filter(([, shape]) => shape.test(sample)).map(([name]) => name);
    // Unredacted, the sweeps would catch it twice over: it is also shaped like a refresh token.
    expect(named(`"url":"/v1/breakdown-links/${token}/decisions"`)).toEqual(['a refresh token (<session>.<secret>)', 'a director’s breakdown link in a URL']);
    expect(named('"url":"/v1/breakdown-links/abcdefghijklmnopqrstuv"')).toEqual(['a director’s breakdown link in a URL']);
    // What redaction leaves behind matches nothing.
    expect(named(`"url":"${urlForLog(`/v1/breakdown-links/${token}/decisions`)}"`)).toEqual([]);
  });

  it('keeps a page that carries a credential in the usage analytics without it, and every other page as it is', () => {
    // Made up, in each page's shape. None is a real credential.
    const link = '0b1c2d3e-4f5a-4b6c-8d7e-9f0a1b2c3d4e.abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQ';
    expect(pagePathForEvents(`/breakdown/approvals/link/${link}`)).toBe('/breakdown/approvals/link/[redacted]');
    expect(pagePathForEvents('/invite/abcDEF123_-xyz')).toBe('/invite/[redacted]');
    expect(pagePathForEvents('/reset/abcDEF123_-xyz')).toBe('/reset/[redacted]');
    expect(pagePathForEvents('/students/join/abcDEF123_-xyz')).toBe('/students/join/[redacted]');
    // The team's own pages, and look-alikes that carry nothing, are kept whole.
    for (const kept of ['/breakdown/approvals/0b1c2d3e-4f5a-4b6c-8d7e-9f0a1b2c3d4e', '/breakdown/print', '/invite', '/reset', '/students', '/students/joined/x', '/inviteX/abc', '/notes', '/']) {
      expect(pagePathForEvents(kept), kept).toBe(kept);
    }
    const named = (sample: string) => KEY_SHAPES.filter(([, shape]) => shape.test(sample)).map(([name]) => name);
    expect(named(pagePathForEvents(`/breakdown/approvals/link/${link}`))).toEqual([]);
  });
});
