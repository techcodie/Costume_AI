/**
 * THE RECEIPT. What has been spent, and the case where the rows cannot say.
 *
 * The property that matters is not "the endpoint adds up". It is that a charge
 * SURVIVES the rollback of the work it paid for — §4, a write that fails after
 * the model ran has already spent the money, and this project has lost $0.0168
 * exactly that way with no record a user could see.
 */
import { afterAll, beforeAll, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import { recordUsage } from '../src/spend/usage.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import type { StorageConfig } from '../src/storage.js';
import { TEST_STORAGE } from './s3-url.js';

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const ORG = '7a7a7a7a-7a7a-4a7a-8a7a-7a7a7a7a7a7a';

const STORAGE = TEST_STORAGE;

let app: FastifyInstance;
let userId = '';
let sql: postgres.Sql;

const auth = () => ({
  authorization: `Bearer ${app.jwt.sign({ sub: userId })}`,
  'x-org-id': ORG,
});

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  const owner = postgres(OWNER_URL, { max: 2, onnotice: () => {} });
  try {
    await owner`insert into orgs (id, org_id, name) values (${ORG}, ${ORG}, 'Spend Co')`;
    const [u] = await owner<{ id: string }[]>`
      insert into users (email) values ('spend@test') returning id`;
    userId = u?.id ?? '';
    await owner`insert into memberships (org_id, user_id, role)
                values (${ORG}, ${userId}::uuid, 'designer')`;
  } finally {
    await owner.end({ timeout: 5 });
  }
  app = await buildServer({
    databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 4, storage: STORAGE,
  });
  await app.ready();
  sql = postgres(APP_URL, { max: 2, onnotice: () => {} });
}, 120_000);

afterAll(async () => { await app?.close(); await sql?.end({ timeout: 5 }); });

const spend = async () => {
  const response = await app.inject({ method: 'GET', url: '/v1/spend', headers: auth() });
  expect(response.statusCode, response.body).toBe(200);
  return response.json() as {
    totalUsd: number | null; unpricedEvents: number;
    byKind: { kind: string; events: number; usd: number | null }[];
    recordedOnRowsUsd: number | null; unaccountedUsd: number | null; since: string | null;
  };
};

it('with nothing recorded, the total is NULL and not zero', async () => {
  const body = await spend();
  // Zero would claim somebody spent nothing. Null says nothing has been
  // recorded, which is the true statement about an empty ledger.
  expect(body.totalUsd).toBeNull();
  expect(body.byKind).toEqual([]);
  expect(body.since).toBeNull();
});

it('records a charge and totals it by kind', async () => {
  await recordUsage(sql, {
    orgId: ORG, kind: 'analysis', inputTokens: 1000, outputTokens: 500, costUsd: 0.0123,
  });
  await recordUsage(sql, {
    orgId: ORG, kind: 'look', inputTokens: 200, outputTokens: 900, costUsd: 0.04,
  });
  const body = await spend();
  expect(body.totalUsd).toBeCloseTo(0.0523, 6);
  expect(body.byKind.map((k) => k.kind)).toEqual(['analysis', 'look']);
  expect(body.since).not.toBeNull();
});

/**
 * A MODEL WITH NO PRICE ON FILE BILLED SOMETHING NOBODY CAN PRICE.
 *
 * It must not disappear into the total and must not be counted as zero — the
 * total is then LOWER than what was billed, and the response says so rather
 * than quietly under-reporting.
 */
it('an unpriced charge is counted separately, never as zero', async () => {
  const before = await spend();
  await recordUsage(sql, {
    orgId: ORG, kind: 'image', inputTokens: 10, outputTokens: 20, costUsd: null,
  });
  const after = await spend();
  expect(after.unpricedEvents).toBe(before.unpricedEvents + 1);
  // The total did NOT move — the charge is real and its size is unknown.
  expect(after.totalUsd).toBeCloseTo(before.totalUsd ?? 0, 6);
});

/**
 * THE WHOLE REASON THIS IS A SEPARATE TABLE.
 *
 * Money spent on work that rolled back has no domain row and never will. A
 * total derived from `scene_analyses` and `costume_looks` reports less than the
 * card was charged; this reports the gap.
 */
it('a charge whose work did not save still counts, and shows as unaccounted', async () => {
  const before = await spend();
  await recordUsage(sql, {
    orgId: ORG, kind: 'analysis', inputTokens: 100, outputTokens: 50, costUsd: 0.0168,
  });
  const after = await spend();

  expect(after.totalUsd).toBeCloseTo((before.totalUsd ?? 0) + 0.0168, 6);
  // No scene_analyses rows exist in this suite at all, so everything recorded
  // is unaccounted — which is exactly the shape of the real incident.
  expect(after.recordedOnRowsUsd).toBe(0);
  expect(after.unaccountedUsd).toBeCloseTo(after.totalUsd ?? 0, 6);
});

/**
 * A KEPT IMAGE IS NOT LOST MONEY (Update 2, Prompt 2b, E).
 *
 * Image charges are saved on `costume_images`, `design_request_concepts` and
 * `moodboard_image_edits`, each with its own `cost_usd`. Counting only
 * `scene_analyses` and `costume_looks` reported every kept image as "spent on
 * work that did not save". Here a priced image is charged AND its concept row
 * lands with the same cost: the unaccounted gap must not move.
 */
it('a kept image\'s charge is not unaccounted', async () => {
  const owner = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
  try {
    const before = await spend();
    const [project] = await owner<{ id: string }[]>`
      insert into projects (org_id, title) values (${ORG}, 'Kept image') returning id`;
    const projectId = project?.id ?? '';
    const [request] = await owner<{ id: string }[]>`
      insert into design_requests (org_id, project_id, requested_changes, created_by)
      values (${ORG}, ${projectId}::uuid, 'A kept concept', ${userId}::uuid) returning id`;
    const requestId = request?.id ?? '';
    await recordUsage(sql, {
      orgId: ORG, kind: 'image', inputTokens: 40, outputTokens: 1200, costUsd: 0.042,
    });
    await owner`
      insert into design_request_concepts
        (org_id, design_request_id, storage_key, width, height, provider, model, prompt, cost_usd, created_by)
      values (${ORG}, ${requestId}::uuid,
              ${`orgs/${ORG}/projects/${projectId}/design-requests/${requestId}/${'d4'.repeat(32)}.png`},
              512, 512, 'fake', 'fake-model', 'A kept concept', 0.042, ${userId}::uuid)`;
    const after = await spend();

    expect(after.totalUsd).toBeCloseTo((before.totalUsd ?? 0) + 0.042, 6);
    expect(after.recordedOnRowsUsd).toBeCloseTo((before.recordedOnRowsUsd ?? 0) + 0.042, 6);
    // The gap is exactly what it was: the image saved, so it is accounted for.
    expect(after.unaccountedUsd).toBeCloseTo(before.unaccountedUsd ?? 0, 6);
  } finally {
    await owner.end({ timeout: 5 });
  }
});

/**
 * A kind whose work saves no cost on any row is reported apart, never folded
 * into the gap, which no row could ever close.
 */
it('an attribute-choice charge is uncompared, not unaccounted', async () => {
  const before = await spend();
  await recordUsage(sql, {
    orgId: ORG, kind: 'attribute_choice', inputTokens: 10, outputTokens: 10, costUsd: 0.003,
  });
  const after = await spend() as Awaited<ReturnType<typeof spend>> & { uncomparedUsd: number | null };
  expect(after.unaccountedUsd).toBeCloseTo(before.unaccountedUsd ?? 0, 6);
  expect(after.uncomparedUsd).toBeCloseTo(0.003, 6);
  expect(after.totalUsd).toBeCloseTo((before.totalUsd ?? 0) + 0.003, 6);
});

it('is org-scoped — another org sees its own ledger, not this one', async () => {
  const other = 'b7b7b7b7-b7b7-4b7b-8b7b-b7b7b7b7b7b7';
  const owner = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
  let otherUser = '';
  try {
    await owner`insert into orgs (id, org_id, name) values (${other}, ${other}, 'Other')`;
    const [u] = await owner<{ id: string }[]>`
      insert into users (email) values ('spend-other@test') returning id`;
    otherUser = u?.id ?? '';
    await owner`insert into memberships (org_id, user_id, role)
                values (${other}, ${otherUser}::uuid, 'designer')`;
  } finally {
    await owner.end({ timeout: 5 });
  }
  const response = await app.inject({
    method: 'GET', url: '/v1/spend',
    headers: { authorization: `Bearer ${app.jwt.sign({ sub: otherUser })}`, 'x-org-id': other },
  });
  expect(response.statusCode).toBe(200);
  expect((response.json() as { totalUsd: number | null }).totalUsd).toBeNull();
});
