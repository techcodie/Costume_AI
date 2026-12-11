/**
 * Tenant isolation, OVER THE WIRE.
 *
 * Every assertion here goes through HTTP — routing, hooks, auth, the org-scoped
 * transaction, the pool — because that is the path a real request takes and
 * therefore the only path whose properties matter. packages/db already proves
 * the policies isolate when driven directly; this proves the API drives them
 * correctly, which is a different claim and the one that ships.
 */
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import { NO_ORG_CONTEXT, ORG_SETTING } from '../src/org-context.js';
import { decodeCursor, encodeCursor } from '../src/routes/projects.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import type { StorageConfig } from '../src/storage.js';
import { TEST_STORAGE } from './s3-url.js';

/**
 * These tests never touch storage — they are about auth and the org context —
 * but buildServer requires a configuration, so it gets one that is never
 * called. A stub Storage would be an alternative; a config is closer to what
 * production passes, and an accidental call fails loudly against a port that
 * may not be listening rather than silently succeeding against a fake.
 */
const STORAGE = TEST_STORAGE;

const HERE = path.dirname(fileURLToPath(import.meta.url));

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';

const ORG_A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const ORG_B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

let app: FastifyInstance;
const users = { alice: '', bob: '', nomad: '' };

async function seed(): Promise<void> {
  const owner = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
  try {
    const mk = async (orgId: string, name: string, email: string, titles: string[]) => {
      await owner`insert into orgs (id, org_id, name) values (${orgId}, ${orgId}, ${name})`;
      const [user] = await owner<{ id: string }[]>`
        insert into users (email) values (${email}) returning id`;
      await owner`
        insert into memberships (org_id, user_id, role)
        values (${orgId}, ${user?.id ?? ''}, 'designer')`;
      for (const title of titles) {
        await owner`insert into projects (org_id, title, production_house)
                    values (${orgId}, ${title}, ${name})`;
      }
      return user?.id ?? '';
    };
    users.alice = await mk(ORG_A, 'Alpha Pictures', 'alice@alpha.test',
      ['The Winter Palace', 'Anna and the Fox', 'Zed']);
    users.bob = await mk(ORG_B, 'Beta Films', 'bob@beta.test',
      ['Harbour Road', 'Nightjar']);
    // A real, verifiable identity that belongs to no organisation. This is the
    // 403 case, and it must be a genuine user rather than a made-up id — those
    // two fail for different reasons and only one of them is interesting.
    const [nomad] = await owner<{ id: string }[]>`
      insert into users (email) values ('nomad@nowhere.test') returning id`;
    users.nomad = nomad?.id ?? '';
  } finally {
    await owner.end({ timeout: 5 });
  }
}

/**
 * POOL SIZE 1 THROUGHOUT.
 *
 * Connection REUSE is the condition under which tenant context leaks. A pool
 * large enough that no two requests ever share a connection cannot demonstrate
 * the property in either direction — it would pass whether or not the context
 * were transaction-local, which is the definition of a test that proves
 * nothing. One connection means every request after the first is a reuse.
 */
beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  await seed();
  app = await buildServer({ databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 1, storage: STORAGE });
  await app.ready();
}, 60_000);

afterAll(async () => {
  await app?.close();
});

const token = (userId: string): string => app.jwt.sign({ sub: userId });

const get = (userId: string | null, orgId: string | null, url = '/v1/projects') =>
  app.inject({
    method: 'GET',
    url,
    headers: {
      ...(userId === null ? {} : { authorization: `Bearer ${token(userId)}` }),
      ...(orgId === null ? {} : { 'x-org-id': orgId }),
    },
  });

describe('authentication', () => {
  it('401 with no identity at all', async () => {
    const response = await get(null, ORG_A);
    expect(response.statusCode).toBe(401);
    expect(response.json()).toEqual({ error: 'unauthenticated' });
  });

  it('401 with a token signed by the wrong secret', async () => {
    // A forged token is the same answer as no token, and gives no hint that it
    // was well-formed.
    const other = await buildServer({
      databaseUrl: APP_URL, jwtSecret: 'a-completely-different-secret-32-chars', poolSize: 1,
      storage: STORAGE,
    });
    await other.ready();
    const forged = other.jwt.sign({ sub: users.alice });
    await other.close();

    const response = await app.inject({
      method: 'GET',
      url: '/v1/projects',
      headers: { authorization: `Bearer ${forged}`, 'x-org-id': ORG_A },
    });
    expect(response.statusCode).toBe(401);
  });

  it('403 with a real identity but no membership in the claimed org', async () => {
    // The distinction that matters: 401 means "who are you", 403 means "I know
    // who you are and you may not". Collapsing them would tell an attacker
    // whether their token was valid.
    const response = await get(users.nomad, ORG_A);
    expect(response.statusCode).toBe(403);
    expect(response.json()).toEqual({ error: 'forbidden' });
  });

  it('403 when a member of one org claims another — the org id is not trusted', async () => {
    // Alice has a perfectly good token. She simply is not in org B, and the
    // membership lookup runs INSIDE the org context, so the policy itself is
    // what refuses her.
    const response = await get(users.alice, ORG_B);
    expect(response.statusCode).toBe(403);
  });

  it('403 body is identical whether or not the org exists', async () => {
    // Otherwise the API is an oracle for which production houses are customers.
    const real = await get(users.nomad, ORG_A);
    const fictional = await get(users.nomad, 'cccccccc-cccc-4ccc-8ccc-cccccccccccc');
    expect(real.statusCode).toBe(fictional.statusCode);
    expect(real.body).toBe(fictional.body);
  });

  it('400 when the org header is missing or malformed', async () => {
    expect((await get(users.alice, null)).statusCode).toBe(400);
    expect((await get(users.alice, 'not-a-uuid')).statusCode).toBe(400);
  });
});

describe('tenant isolation over the wire', () => {
  it('a user in org A cannot see org B projects', async () => {
    const a = await get(users.alice, ORG_A);
    expect(a.statusCode).toBe(200);
    const titlesA = a.json().projects.map((p: { title: string }) => p.title);
    expect(titlesA.sort()).toEqual(['Anna and the Fox', 'The Winter Palace', 'Zed']);
    expect(titlesA).not.toContain('Harbour Road');
    expect(a.json().role).toBe('designer');

    const b = await get(users.bob, ORG_B);
    expect(b.statusCode).toBe(200);
    const titlesB = b.json().projects.map((p: { title: string }) => p.title);
    expect(titlesB.sort()).toEqual(['Harbour Road', 'Nightjar']);
    expect(titlesB).not.toContain('The Winter Palace');
  });

  it('paginates by cursor and never crosses the tenant boundary mid-page', async () => {
    // Paging is where a hand-written org filter would most plausibly be
    // forgotten on the second query. There is no hand-written filter, and this
    // walks every page to prove the second one is as isolated as the first.
    const seen: string[] = [];
    let cursor: string | null = null;
    for (let page = 0; page < 5; page += 1) {
      const url = `/v1/projects?limit=1${cursor === null ? '' : `&cursor=${cursor}`}`;
      const response = await get(users.alice, ORG_A, url);
      expect(response.statusCode).toBe(200);
      const body = response.json();
      expect(body.projects.length).toBeLessThanOrEqual(1);
      seen.push(...body.projects.map((p: { title: string }) => p.title));
      cursor = body.nextCursor;
      if (cursor === null) break;
    }
    expect(seen.sort()).toEqual(['Anna and the Fox', 'The Winter Palace', 'Zed']);
  });

  it('rejects a malformed cursor rather than silently restarting', async () => {
    const response = await get(users.alice, ORG_A, '/v1/projects?cursor=%%%not-base64%%%');
    expect(response.statusCode).toBe(400);
  });

  it("a cursor built in one org yields nothing in another, not a position", async () => {
    // The cursor resolves the row's timestamp through a subquery on the same
    // table, so it is subject to the same policy. Bob replaying Alice's cursor
    // learns nothing about where her list is — the subquery finds no row, the
    // comparison is NULL, and the page is empty.
    const alice = await get(users.alice, ORG_A, '/v1/projects?limit=1');
    const stolen = alice.json().nextCursor as string;
    expect(stolen).not.toBeNull();

    const bob = await get(users.bob, ORG_B, `/v1/projects?limit=5&cursor=${stolen}`);
    expect(bob.statusCode).toBe(200);
    expect(bob.json().projects).toEqual([]);
    expect(bob.json().nextCursor).toBeNull();
  });

  it('the cursor carries no timestamp — the precision bug cannot come back', () => {
    // Two silent truncations lived here: a JS Date holds milliseconds where
    // timestamptz holds microseconds, and postgres.js re-parses a date-shaped
    // string parameter back into a Date before sending it. Either one puts the
    // cursor just BEHIND its own row, and every page returns that row forever.
    // The fix is that no timestamp crosses the wire at all.
    const encoded = encodeCursor({ id: '2a376761-23c8-49d3-b700-82982f0394c7' });
    expect(Buffer.from(encoded, 'base64url').toString('utf8'))
      .toBe('2a376761-23c8-49d3-b700-82982f0394c7');
    expect(Buffer.from(encoded, 'base64url').toString('utf8')).not.toMatch(/\d{4}-\d{2}-\d{2}/);
    expect(decodeCursor(encoded)).toEqual({ id: '2a376761-23c8-49d3-b700-82982f0394c7' });
    // Anything that is not a uuid is refused before it reaches SQL.
    expect(decodeCursor(Buffer.from('2026-08-13T21:36:21.268Z', 'utf8').toString('base64url')))
      .toBeNull();
    expect(decodeCursor('not-base64-at-all!!')).toBeNull();
  });
});

describe('the org context does not survive into the next request', () => {
  it('sequential requests as different orgs on ONE pooled connection do not bleed', async () => {
    // poolSize is 1, so every request after the first reuses the same physical
    // connection. If the context were session-local rather than
    // transaction-local, Bob's request would inherit Alice's org and this is
    // where it would show.
    for (let i = 0; i < 6; i += 1) {
      const alice = await get(users.alice, ORG_A);
      expect(alice.statusCode).toBe(200);
      expect(alice.json().projects).toHaveLength(3);

      const bob = await get(users.bob, ORG_B);
      expect(bob.statusCode).toBe(200);
      expect(bob.json().projects).toHaveLength(2);
      const bobTitles = bob.json().projects.map((p: { title: string }) => p.title);
      expect(bobTitles, `bleed on iteration ${i}`).not.toContain('The Winter Palace');
    }
  });

  it('a REJECTED request leaves no context behind for the next one', async () => {
    // The rollback path. A 403 rolls the transaction back, and a rolled-back
    // set_config reverts to the empty string rather than to unset — the pooled
    // connection hazard found in packages/db. The next request on that same
    // connection must still be correct.
    expect((await get(users.alice, ORG_B)).statusCode).toBe(403);
    const after = await get(users.bob, ORG_B);
    expect(after.statusCode).toBe(200);
    expect(after.json().projects).toHaveLength(2);
  });

  it('leaves the connection with NO usable context between requests', async () => {
    // Read the setting directly, on the same pool the API just used. It must be
    // absent or empty — never a stale org id.
    await get(users.alice, ORG_A);
    const [row] = await app.rawPoolForFailClosedProofOnly<{ v: string | null }[]>`
      select current_setting(${ORG_SETTING}, true) as v`;
    expect(row?.v === null || row?.v === '').toBe(true);
    expect(row?.v).not.toBe(ORG_A);
  });
});

describe('a handler that forgets the org context', () => {
  it('gets an ERROR, not rows — proved with a deliberately broken handler', async () => {
    // The handler below is the mistake, written on purpose: it queries the raw
    // pool instead of the transaction it was given. This is what "fail closed"
    // has to mean — not that a careful author remembers, but that a careless
    // one cannot succeed.
    const broken = await buildServer({
      databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 1, storage: STORAGE,
    });
    broken.get('/broken/projects', async (_request, reply) => {
      try {
        const rows = await broken.rawPoolForFailClosedProofOnly`select id, title from projects`;
        // If this line is ever reached, the mechanism is broken and the test
        // must say so with the rows it wrongly obtained.
        return reply.code(200).send({ leaked: rows.length, titles: rows.map((r) => r['title']) });
      } catch (error) {
        return reply.code(500).send({ error: (error as Error).message });
      }
    });
    await broken.ready();

    try {
      const response = await broken.inject({
        method: 'GET',
        url: '/broken/projects',
        headers: { authorization: `Bearer ${broken.jwt.sign({ sub: users.alice })}` },
      });

      expect(response.statusCode, `the broken handler returned rows: ${response.body}`).toBe(500);
      const body = response.json();
      expect(body.leaked, 'a contextless query returned rows').toBeUndefined();
      expect(body.error).toContain(NO_ORG_CONTEXT);
    } finally {
      await broken.close();
    }
  });

  it('the error names what to do, rather than being a bare code', async () => {
    let caught: unknown;
    try {
      await app.rawPoolForFailClosedProofOnly`select 1 from projects limit 1`;
    } catch (error) {
      caught = error;
    }
    const e = caught as { message?: string; detail?: string; hint?: string; code?: string };
    expect(e.message).toContain(NO_ORG_CONTEXT);
    // 42501, insufficient_privilege. Not a syntax error, not a missing table —
    // a permission failure, which is what it is.
    expect(e.code).toBe('42501');
    expect(`${e.detail ?? ''}`).toContain('set_config');
    expect(`${e.hint ?? ''}`).toContain('org-scoped transaction');
  });
});

describe('the fail-closed rule is enforced, not agreed', () => {
  it('no route file reaches for the raw pool', async () => {
    // The escape hatch exists for exactly one test above. If it ever appears in
    // a route, the guarantee is gone and nothing else would notice.
    const dir = path.join(HERE, '..', 'src', 'routes');
    const files = (await readdir(dir)).filter((f) => f.endsWith('.ts'));
    expect(files.length).toBeGreaterThan(0);
    for (const file of files) {
      const source = await readFile(path.join(dir, file), 'utf8');
      expect(
        source.includes('rawPoolForFailClosedProofOnly'),
        `${file} uses the raw pool; handlers must only use the transaction they are given`,
      ).toBe(false);
    }
  });

  it('no route file writes its own org_id filter', async () => {
    // A hand-written `where org_id = ...` is not extra safety. It is a second
    // source of truth that can disagree with the policy, and it makes a query
    // keep working on the day RLS is misconfigured — which is precisely when it
    // should break.
    //
    // THE TENANCY COLUMN ITSELF, not every column whose name ends in it. A
    // two-party table's policy lets both studios read a row (0126's
    // `lead_applications_either_party`: poster OR applicant), so
    // `poster_org_id = app.current_org()` chooses a side — applications TO my
    // leads — and repeats no policy (Update 5, Prompt 15d's Needs you).
    // An equals sign followed by another is a JavaScript comparison of a value already read (`row.org_id === x`),
    // not a filter: SQL compares with one.
    const handWritten = /(?<![A-Za-z0-9_])org_id\s*=(?!=)/;
    expect(handWritten.test('where org_id = $1'), 'the pattern must still catch the tenancy column').toBe(true);
    expect(handWritten.test('if (j?.org_id === null) return'), 'a comparison in code is not a filter').toBe(false);
    expect(handWritten.test('where a.org_id = app.current_org()'), 'a qualified tenancy column too').toBe(true);
    expect(handWritten.test('where a.poster_org_id = app.current_org()'), 'a side of a two-party row is not tenancy').toBe(false);
    const dir = path.join(HERE, '..', 'src', 'routes');
    for (const file of (await readdir(dir)).filter((f) => f.endsWith('.ts'))) {
      const source = await readFile(path.join(dir, file), 'utf8');
      const code = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
      expect(handWritten.test(code), `${file} filters by org_id by hand`).toBe(false);
    }
  });

  it('the context is set transaction-locally, and the SQL says so', async () => {
    // The third argument to set_config is the entire difference between a
    // working policy and a cross-tenant leak behind a pool. Pinned because it
    // is one character and it is invisible in review.
    const source = await readFile(path.join(HERE, '..', 'src', 'org-context.ts'), 'utf8');
    expect(source).toMatch(/set_config\(\$\{ORG_SETTING\},\s*\$\{orgId\},\s*true\)/);
    expect(source).not.toMatch(/set_config\([^)]*,\s*false\)/);
  });
});
