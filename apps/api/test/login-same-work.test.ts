/**
 * AN UNKNOWN EMAIL AND A WRONG PASSWORD DO THE SAME WORK — Update 5, Prompt 6.
 *
 * ── WHAT THIS REPLACED, AND WHY ──
 *
 * This file was `login-touches-no-database.test.ts`, which asserted the login
 * ran no query at all: the one credential lived in configuration, so a login
 * that touched the database could only be an oracle. Accounts (Prompt 6) put
 * credentials in the database ON PURPOSE, so the login must query. The
 * property that mattered was never "no query" for its own sake — it was "a
 * stranger cannot tell whether an email has an account". That is what is
 * asserted now, directly:
 *
 *   - an unknown email and a known email with a wrong password send the SAME
 *     statements, in the same order (counted on the pool itself);
 *   - each runs argon2 verification EXACTLY ONCE (the unknown one against a
 *     decoy hash) — counted by spying on `passwords.verify`;
 *   - both answer the same status and body.
 *
 * The spy is proved to count (a right password counts one too), and the
 * query instrument is proved to record (a normal route moves it), so neither
 * assertion can pass by measuring nothing.
 */
import { randomBytes } from 'node:crypto';

import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import { hashPassword, passwords } from '../src/auth/credential.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const ORG = '11110000-aaaa-4aaa-8aaa-aaaa00001111';
const EMAIL = 'operator@costume.test';
const PASSWORD = 'correct horse battery staple';

let app: FastifyInstance;
let queries: string[] = [];
let clock = Date.now();

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  const owner = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
  try {
    await owner`insert into orgs (id, org_id, name) values (${ORG}, ${ORG}, 'Solo')`;
    const [user] = await owner<{ id: string }[]>`insert into users (email, persona) values (${EMAIL}, 'designer') returning id`;
    await owner`insert into memberships (org_id, user_id, role) values (${ORG}, ${user?.id ?? ''}, 'owner')`;
    await owner`insert into projects (org_id, title) values (${ORG}, 'Solo Feature')`;
    await owner`insert into user_credentials (user_id, password_hash) values (${user?.id ?? ''}, ${await hashPassword(PASSWORD, randomBytes(16))})`;
  } finally {
    await owner.end({ timeout: 5 });
  }
  app = await buildServer({
    databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 1, storage: TEST_STORAGE,
    throttle: { trustedProxyHops: 0 },
    now: () => clock,
    onQuery: (q) => { queries.push(q); },
  });
}, 120_000);

afterAll(async () => { await app?.close(); });

async function attempt(email: string, password: string): Promise<{ status: number; body: string; queries: string[]; verifies: number }> {
  clock += 3_600_000; // past any backoff, so the throttle is not what answers
  queries = [];
  const spy = vi.spyOn(passwords, 'verify');
  try {
    const r = await app.inject({ method: 'POST', url: '/v1/auth/login', payload: { email, password } });
    return { status: r.statusCode, body: r.body, queries: [...queries], verifies: spy.mock.calls.length };
  } finally {
    spy.mockRestore();
  }
}

describe('the login does the same work whether or not the email has an account', () => {
  it('the instruments record: a right password queries, and verifies once', async () => {
    const ok = await attempt(EMAIL, PASSWORD);
    expect(ok.status).toBe(200);
    expect(ok.queries.length).toBeGreaterThan(0);
    expect(ok.verifies).toBe(1);
  });

  it('an unknown email and a wrong password send the same statements, verify once each, and answer alike', async () => {
    const unknown = await attempt('nobody-here@costume.test', PASSWORD);
    const wrong = await attempt(EMAIL, 'not the password at all');
    expect(unknown.verifies).toBe(1);
    expect(wrong.verifies).toBe(1);
    expect(unknown.queries.length).toBeGreaterThan(0);
    expect(unknown.queries).toEqual(wrong.queries);
    expect([unknown.status, unknown.body]).toEqual([wrong.status, wrong.body]);
    expect(unknown.status).toBe(401);
  });
});
