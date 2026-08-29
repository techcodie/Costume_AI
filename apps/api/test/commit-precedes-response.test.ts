/**
 * A WRITE'S RESPONSE MUST NOT ARRIVE BEFORE ITS COMMIT.
 *
 * ── THE BUG THIS PINS ──
 *
 * Every handler runs inside `sql.begin`, and `reply.send()` dispatches
 * IMMEDIATELY — it does not wait for the handler's promise. So a handler
 * ending in `return reply.code(201).send({ id })` put an id on the wire while
 * the transaction that created that row was still open. A client that read the
 * id back landed on a different pooled connection and could not see the row.
 *
 * It reached users. A script uploaded, parsed and committed — it is in the
 * table, status `ready` — was answered `404 script not found` on the very next
 * request, and Scene Studio rendered "The script could not be processed" for a
 * file nothing was wrong with. Retrying always worked, which is precisely why
 * it survived: the second attempt is the one anybody looks at.
 *
 * ── WHY THIS TEST USES REAL HTTP AND A SECOND CONNECTION ──
 *
 * NOT because `app.inject()` waits for the handler. It does not — measured at
 * 16ms against 1200ms of post-`send()` work, so inject ends when the response
 * ends, exactly like a socket. That explanation was written down first and was
 * wrong; see docs/parser-design.md §3.
 *
 * What hid this from 198 inject-based tests is that every one of their
 * read-backs goes BACK THROUGH THE API. A full request round-trip takes longer
 * than the commit it would be racing, so the window shuts before the reader
 * arrives — PUT-then-GET through the API is 0 stale in 25, at poolSize 1 and at
 * poolSize 10 alike. The second connection here is the point: it asks the
 * database directly, at the instant the response lands, which is the position a
 * browser is in and no existing test occupies.
 *
 * ── AND WHY IT LOOPS ──
 *
 * The window is the gap between `send()` and `COMMIT`, and it scales with what
 * the transaction wrote — microseconds for this one row. A browser lost the
 * same race 1-in-12 on an upload, which writes a whole breakdown. One iteration
 * here would pass on broken code most of the time, so the assertion is over
 * many and the count is printed rather than assumed.
 *
 * Verified to FAIL on the unfixed handler before being kept: 19/20 at poolSize
 * 4, 17/20 at poolSize 1, 20/20 once fixed. A race test never seen red is
 * decoration.
 */
import { afterAll, beforeAll, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import { ORG_SETTING } from '../src/org-context.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import type { StorageConfig } from '../src/storage.js';

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const ORG = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';

/** Never called — this route touches no storage. Present because the server requires one. */
const STORAGE: StorageConfig = {
  endpoint: process.env['S3_ENDPOINT'] ?? `http://localhost:${process.env['MINIO_PORT'] ?? '9000'}`,
  region: 'us-east-1',
  bucket: 'costume-test',
  accessKeyId: process.env['S3_ACCESS_KEY_ID'] ?? 'costume',
  secretAccessKey: process.env['S3_SECRET_ACCESS_KEY'] ?? 'costume-secret',
};

let app: FastifyInstance;
let base = '';
let owner: postgres.Sql;
let userId = '';
let projectId = '';
let token = '';

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);

  owner = postgres(OWNER_URL, { max: 2, onnotice: () => {} });
  await owner`insert into orgs (id, org_id, name) values (${ORG}, ${ORG}, 'commit-order')`;
  const [user] = await owner<{ id: string }[]>`
    insert into users (email) values ('commit-order@test') returning id`;
  userId = user?.id ?? '';
  await owner`insert into memberships (org_id, user_id, role)
              values (${ORG}, ${userId}::uuid, 'designer')`;
  const [project] = await owner<{ id: string }[]>`
    insert into projects (org_id, title) values (${ORG}, 'Commit Order') returning id`;
  projectId = project?.id ?? '';

  /*
   * poolSize 4, NOT the 1 every other suite here pins.
   *
   * 1 exists elsewhere to force connection REUSE, which is the condition under
   * which tenant context could leak — a good reason. It also serialises every
   * request by construction, so no test on it can ever exhibit contention. The
   * gap is still visible at 1 (17/20 unfixed) because the reader below is a
   * separate client rather than another API call, but 4 is what production
   * looks like and there is no reason to measure this under a setting chosen
   * for a different property.
   */
  app = await buildServer({
    databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 4, storage: STORAGE,
  });
  await app.listen({ port: 0, host: '127.0.0.1' });
  const address = app.server.address();
  if (address === null || typeof address === 'string') throw new Error('server did not listen');
  base = `http://127.0.0.1:${address.port}`;
  token = app.jwt.sign({ sub: userId });
});

afterAll(async () => {
  await app.close();
  await owner.end({ timeout: 5 });
});

it('a 201 is not sent until the row it describes is readable by another connection', async () => {
  // A second connection, as the app role, so RLS applies exactly as it does to
  // the next HTTP request. A superuser read would see through the very thing
  // being measured.
  const reader = postgres(APP_URL, { max: 1, onnotice: () => {} });
  const ROUNDS = 20;
  const invisible: number[] = [];

  try {
    // Session-scoped, so the one pooled connection carries it for every read
    // below. Without it `app.current_org()` RAISES and every query would fail —
    // which would look identical to "the row was not there".
    await reader`select set_config(${ORG_SETTING}, ${ORG}, false)`;

    for (let round = 0; round < ROUNDS; round += 1) {
      const response = await fetch(`${base}/v1/projects/${projectId}/rate-card`, {
        method: 'PUT',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${token}`,
          'x-org-id': ORG,
        },
        body: JSON.stringify({
          currency: 'INR',
          costumePrincipal: 600_000,
          costumeSupporting: 250_000,
          costumeIncidental: 80_000,
          principalCount: 3,
          bufferBps: 1_500,
          totalBudget: 100_000_000,
        }),
      });
      expect(response.status).toBe(201);
      const created = await response.json() as { version: number };

      // NO await between reading the body and this query beyond the one the
      // query itself needs. This is the moment a client would act on the id.
      // Not wrapped in a catch. A query that ERRORS is a broken test, and
      // swallowing it into "not found" would report this bug when the real
      // problem was the reader — the two must not look alike.
      const rows = await reader`
        select version from rate_cards
        where project_id = ${projectId}::uuid and version = ${created.version}`;
      if (rows.length === 0) invisible.push(created.version);
    }
  } finally {
    await reader.end({ timeout: 5 });
  }

  // Printed, not merely asserted: a count of zero that nothing prints is
  // indistinguishable from a loop that never ran.
  process.stdout.write(
    `\n  commit-before-response: ${ROUNDS - invisible.length}/${ROUNDS} rows readable `
    + `the instant the response landed\n`,
  );
  expect(invisible).toEqual([]);
});

it('the reader connection can see nothing of an org it is not scoped to', async () => {
  /*
   * PROOF THE READER IS REAL. The check above is only meaningful if that
   * connection could have failed to see a row — a reader that returns
   * everything regardless would report success without measuring anything.
   * This asserts it is genuinely RLS-scoped by watching it refuse.
   */
  const reader = postgres(APP_URL, { max: 1, onnotice: () => {} });
  try {
    await expect(reader`select count(*) from rate_cards`).rejects.toThrow(/organisation/i);
  } finally {
    await reader.end({ timeout: 5 });
  }
});
