/**
 * THE LOGIN ENDPOINT ISSUES NO QUERY. ASSERTED, NOT INFERRED.
 *
 * ── WHY THIS IS A TEST AND NOT A COMMENT ──
 *
 * It is currently true because of how the identity is configured, which is a
 * reason that can evaporate in one edit. The moment somebody adds "look up the
 * user's display name for the greeting", the endpoint becomes an
 * unauthenticated surface that talks to the database, and every property that
 * followed from it goes quietly:
 *
 *   - no user enumeration, because there is no row to be found or not found
 *   - no timing signal between an address that exists and one that does not
 *   - no way to make an unauthenticated caller hold a pooled connection open,
 *     which is a denial of service that needs no credential at all
 *
 * So the property is pinned where it can fail loudly. The pool is instrumented
 * and the login is driven through the real route; any statement at all fails
 * this file.
 */
import { randomBytes } from 'node:crypto';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import { hashPassword } from '../src/auth/credential.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const ORG = '11110000-aaaa-4aaa-8aaa-aaaa00001111';
const PROJECT = '22220000-bbbb-4bbb-8bbb-bbbb00002222';
const EMAIL = 'operator@costume.test';
const PASSWORD = 'correct horse battery staple';

let app: FastifyInstance;
let userId = '';
let queries: string[] = [];

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);

  const owner = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
  try {
    await owner`insert into orgs (id, org_id, name) values (${ORG}, ${ORG}, 'Solo')`;
    const [user] = await owner<{ id: string }[]>`
      insert into users (email) values (${EMAIL}) returning id`;
    userId = user?.id ?? '';
    await owner`insert into memberships (org_id, user_id, role)
                values (${ORG}, ${userId}, 'owner')`;
    await owner`insert into projects (id, org_id, title)
                values (${PROJECT}, ${ORG}, 'Solo Feature')`;
  } finally {
    await owner.end({ timeout: 5 });
  }

  app = await buildServer({
    databaseUrl: APP_URL,
    jwtSecret: JWT_SECRET,
    poolSize: 1,
    storage: TEST_STORAGE,
    auth: {
      email: EMAIL,
      passwordHash: await hashPassword(PASSWORD, randomBytes(16)),
      userId,
      orgId: ORG,
      projectId: PROJECT,
    },
    throttle: { trustedProxyHops: 0 },
    /*
     * EVERY STATEMENT THE PROCESS SENDS, recorded as it is sent.
     *
     * Not a wrapper around the decorated pool: routes use the instance closed
     * over inside `buildServer`, so decorating the property would instrument
     * something nothing calls and this file would pass by measuring nothing.
     * The hook sits on the pool itself.
     */
    onQuery: (q) => { queries.push(q); },
  });
}, 120_000);

afterAll(async () => { await app?.close(); });

describe('the login endpoint and the database', () => {
  /*
   * NON-VACUITY. If the counter never moves for ANY request, "it did not move
   * for the login" proves nothing about the login. An org route is driven
   * first to show the instrument records.
   */
  it('the instrument records queries when a normal route runs', async () => {
    queries = [];
    const token = app.jwt.sign({ sub: userId });
    const response = await app.inject({
      method: 'GET',
      url: `/v1/projects/${PROJECT}/scripts`,
      headers: { authorization: `Bearer ${token}`, 'x-org-id': ORG },
    });
    expect(response.statusCode, response.body).toBe(200);
    expect(
      queries.length,
      'an org-scoped route must issue at least one query, or this file measures nothing',
    ).toBeGreaterThan(0);
  }, 60_000);

  it('a SUCCESSFUL login issues none', async () => {
    queries = [];
    const response = await app.inject({
      method: 'POST',
      url: '/v1/auth/login',
      payload: { email: EMAIL, password: PASSWORD },
    });
    expect(response.statusCode, response.body).toBe(200);
    expect(queries, `the login queried: ${queries.join(' | ')}`).toEqual([]);
  }, 60_000);

  it('a FAILED login issues none either — no lookup on the way to refusing', async () => {
    queries = [];
    const wrongPassword = await app.inject({
      method: 'POST', url: '/v1/auth/login',
      payload: { email: EMAIL, password: 'not the password' },
    });
    expect(wrongPassword.statusCode).toBe(401);

    const wrongEmail = await app.inject({
      method: 'POST', url: '/v1/auth/login',
      payload: { email: 'nobody@costume.test', password: PASSWORD },
    });
    expect(wrongEmail.statusCode).toBe(401);

    expect(queries, `the login queried: ${queries.join(' | ')}`).toEqual([]);
  }, 60_000);

  it('an unauthenticated caller cannot reach the database through it at all', async () => {
    /*
     * The general form of the property: no shape of request to this endpoint
     * produces a query. A malformed body, an unknown field and an empty body
     * are the three an attacker tries first.
     */
    queries = [];
    for (const payload of [{}, { email: 1, password: [] }, { email: EMAIL, password: PASSWORD, extra: 'x' }]) {
      const response = await app.inject({ method: 'POST', url: '/v1/auth/login', payload });
      expect([401, 429]).toContain(response.statusCode);
    }
    expect(queries, `the login queried: ${queries.join(' | ')}`).toEqual([]);
  }, 60_000);
});
