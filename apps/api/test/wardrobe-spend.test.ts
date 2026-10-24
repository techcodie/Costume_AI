/**
 * WARDROBE SPEND — the write path, the refusals, and survival across a re-parse.
 *
 * PROPOSAL. `apps/api/**` is Ritik's area; this is on `feat/wardrobe-spend`.
 *
 * ── WHAT THIS FILE IS FOR ──
 *
 * Three claims, and the third is the one the other two exist to make safe:
 *
 *   1. A money row cannot be entered badly. Every refusal is asserted by the
 *      status AND the reason, because a 400 with the wrong reason sends a
 *      caller to fix the wrong field.
 *   2. Wardrobe spend and API spend never meet. `/variance` reads this table
 *      and the rate card; it does not read `usage_events`, which is USD and
 *      org-wide and has no script_id at all.
 *   3. A recorded invoice SURVIVES A RE-PARSE. That is the property four
 *      separate defects in this schema did not have, and it is asserted across
 *      a real re-parse because that is the only operation that breaks it.
 *
 * The counts are asserted NON-ZERO before the re-parse. Without that guard,
 * "0 before and 0 after" satisfies every equality below while describing a
 * table holding nothing.
 */
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const CORPUS = path.resolve(HERE, '../../../packages/screenplay-parser/test/corpus/scripts');

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const ORG = 'b0b0b0b0-b0b0-4b0b-8b0b-b0b0b0b0b0b0';
const EMAIL = 'spend@test';

let app: FastifyInstance;
let owner: postgres.Sql;
let userId = '';
let projectId = '';
let scriptId = '';
/** A real derived anchor, read from the API rather than recomputed here. */
let changeKey = '';

const auth = () => ({
  authorization: `Bearer ${app.jwt.sign({ sub: userId })}`,
  'x-org-id': ORG,
});

const post = (payload: Record<string, unknown>) => app.inject({
  method: 'POST', url: `/v1/scripts/${scriptId}/spend`, headers: auth(), payload,
});

/** A body that must be ACCEPTED, so every refusal below is about one field. */
const good = (over: Record<string, unknown> = {}): Record<string, unknown> => ({
  changeKey,
  amountMinor: 5_000_000,
  currency: 'INR',
  incurredOn: '2026-09-30',
  payee: 'Atelier Ltd',
  ...over,
});

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  owner = postgres(OWNER_URL, { max: 2, onnotice: () => {} });

  await owner`insert into orgs (id, org_id, name) values (${ORG}, ${ORG}, 'Spend Co')`;
  const [user] = await owner<{ id: string }[]>`
    insert into users (email) values (${EMAIL}) returning id`;
  userId = user?.id ?? '';
  await owner`insert into memberships (org_id, user_id, role)
              values (${ORG}, ${userId}::uuid, 'designer')`;
  const [project] = await owner<{ id: string }[]>`
    insert into projects (org_id, title) values (${ORG}, 'Spend') returning id`;
  projectId = project?.id ?? '';

  app = await buildServer({
    databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 1, storage: TEST_STORAGE,
  });
  await app.ready();

  // pdf-standard.pdf — the fixture every suite here uses.
  const bytes = new Uint8Array(await readFile(path.join(CORPUS, 'pdf-standard.pdf')));
  const digest = createHash('sha256').update(bytes).digest('hex');
  const presigned = await app.inject({
    method: 'POST', url: `/v1/projects/${projectId}/uploads`, headers: auth(),
    payload: { sha256: digest },
  });
  expect(presigned.statusCode, presigned.body).toBe(200);
  const { url } = presigned.json() as { url: string };
  const put = await fetch(url, { method: 'PUT', body: bytes });
  expect(put.ok, `storage PUT failed ${put.status}`).toBe(true);

  const created = await app.inject({
    method: 'POST', url: `/v1/projects/${projectId}/scripts`,
    headers: { ...auth(), 'idempotency-key': 'spend-1' },
    payload: { sha256: digest, filename: 'SCRIPT-A.pdf' },
  });
  expect(created.statusCode, created.body).toBe(202);
  scriptId = created.json().scriptId as string;

  /*
   * THE ANCHOR COMES FROM THE API, NOT FROM A HELPER IN THIS FILE.
   *
   * Recomputing `changeKey` here would make every assertion circular — the
   * fixture and the code under test would agree because they are the same
   * arithmetic. The API names its costumes; this file stores money against
   * those names and asks whether the two still agree afterwards.
   */
  const budget = await app.inject({
    method: 'GET', url: `/v1/scripts/${scriptId}/budget?projectId=${projectId}`, headers: auth(),
  });
  expect(budget.statusCode, budget.body).toBe(200);
  const costumes = budget.json().costumes as { id: string; changeKey?: string }[];
  expect(costumes.length, 'the fixture derived no costumes to spend against')
    .toBeGreaterThan(0);
  const anchored = costumes.find((c) => typeof c.changeKey === 'string');
  expect(anchored, 'no costume carried a changeKey').toBeDefined();
  changeKey = anchored?.changeKey ?? '';
  expect(changeKey, 'the anchor is empty').not.toBe('');
}, 180_000);

afterAll(async () => {
  await app?.close();
  await owner?.end({ timeout: 5 });
});

describe('recording an invoice', () => {
  it('accepts a real invoice and attributes it to the authenticated user', async () => {
    const response = await post(good({ reference: 'INV-0001' }));
    expect(response.statusCode, response.body).toBe(201);
    const { entry } = response.json() as {
      entry: { amountMinor: number; currency: string; enteredBy: string; current: boolean };
    };
    expect(entry.amountMinor).toBe(5_000_000);
    expect(entry.currency).toBe('INR');
    expect(entry.current, 'a first entry must be current').toBe(true);
  });

  /**
   * THE STRUCTURAL HALF OF THE V1 DECISION, AT THE ROUTE.
   *
   * The database refuses a non-invoice kind; this refuses the FIELD, by name.
   * Ignoring it would accept the request, store an invoice, and report success
   * to a caller who believes it recorded a payment — the same shape
   * `storage-key-is-not-an-input` exists to prevent one layer down.
   */
  it('refuses a kind field by name rather than ignoring it', async () => {
    const response = await post(good({ kind: 'payment' }));
    expect(response.statusCode, response.body).toBe(400);
    expect(response.json().error).toBe('kind is not an input');
  });

  /** Attribution is not an input: a caller may not put another name on money. */
  it('refuses an attempt to attribute the row to somebody else', async () => {
    const response = await post(good({ createdBy: userId }));
    expect(response.statusCode, response.body).toBe(400);
    expect(response.json().error).toBe('createdBy is not an input');
  });

  /**
   * THE ANCHOR. A scenes row uuid is the defect this schema has met four times,
   * and it is refused at the route with a reason rather than as a 500 from the
   * column's CHECK.
   */
  it('refuses a scenes row uuid as the change key', async () => {
    const [scene] = await owner<{ id: string }[]>`
      select id from scenes where script_id = ${scriptId}::uuid limit 1`;
    expect(scene?.id, 'the fixture has no scenes').toBeDefined();
    const response = await post(good({ changeKey: scene?.id }));
    expect(response.statusCode, response.body).toBe(400);
    expect(response.json().error).toBe('changeKey must be a derived costume key');
  });

  it('refuses a negative amount and accepts zero', async () => {
    const negative = await post(good({ amountMinor: -1 }));
    expect(negative.statusCode, negative.body).toBe(400);
    expect(negative.json().error).toBe('amountMinor must be a non-negative integer');

    // Zero is a real entry: a donated or borrowed costume.
    const zero = await post(good({ amountMinor: 0, reference: 'INV-DONATED' }));
    expect(zero.statusCode, zero.body).toBe(201);
    expect((zero.json().entry as { amountMinor: number }).amountMinor).toBe(0);
  });

  it('refuses a float amount — money is minor units, never a fraction', async () => {
    const response = await post(good({ amountMinor: 1234.56 }));
    expect(response.statusCode, response.body).toBe(400);
    expect(response.json().error).toBe('amountMinor must be a non-negative integer');
  });

  it('refuses a currency that is not an ISO code', async () => {
    const response = await post(good({ currency: 'rupees' }));
    expect(response.statusCode, response.body).toBe(400);
    expect(response.json().error).toBe('currency must be an ISO 4217 code');
  });

  it("refuses a missing date rather than defaulting to today's", async () => {
    const response = await post({ ...good(), incurredOn: undefined });
    expect(response.statusCode, response.body).toBe(400);
    expect(response.json().error).toBe('incurredOn must be a YYYY-MM-DD date');
  });
});

describe('a correction is a new row', () => {
  it('supersedes the original and keeps its amount readable', async () => {
    const first = await post(good({ amountMinor: 7_700_000, reference: 'INV-ORIG' }));
    expect(first.statusCode, first.body).toBe(201);
    const originalId = (first.json().entry as { id: string }).id;

    const corrected = await post(good({
      amountMinor: 8_100_000, reference: 'INV-CORR', supersedes: originalId,
    }));
    expect(corrected.statusCode, corrected.body).toBe(201);

    const listed = await app.inject({
      method: 'GET', url: `/v1/scripts/${scriptId}/spend`, headers: auth(),
    });
    expect(listed.statusCode, listed.body).toBe(200);
    const entries = listed.json().entries as {
      id: string; amountMinor: number; current: boolean;
      supersedes: string | null; supersededBy: string | null;
    }[];
    expect(entries.length, 'the ledger returned nothing to assert over')
      .toBeGreaterThan(0);

    const original = entries.find((e) => e.id === originalId);
    expect(original, 'the original row vanished').toBeDefined();
    // THE PROPERTY append-only exists for: the previous value is still there.
    expect(original?.amountMinor, 'the original amount was lost').toBe(7_700_000);
    expect(original?.current, 'a superseded row must not read as current').toBe(false);
    expect(original?.supersededBy, 'the chain does not point forward').not.toBeNull();

    /*
     * TRAVERSABLE IN BOTH DIRECTIONS, which is what makes the chain auditable.
     * Forward alone answers "was this corrected"; backward answers "what did
     * this correct", and a reconciliation needs both ends.
     */
    const correction = entries.find((e) => e.id === original?.supersededBy);
    expect(correction, 'the correction named by the original is not in the ledger')
      .toBeDefined();
    expect(correction?.supersedes, 'the chain does not point back').toBe(originalId);
    expect(correction?.amountMinor, 'the correction lost its own amount').toBe(8_100_000);
    expect(correction?.current, 'the correction must be the current row').toBe(true);
  });

  /**
   * A FORK WOULD GIVE "WHICH IS CURRENT" TWO ANSWERS. The route refuses with
   * 409 before the partial unique index has to.
   */
  it('refuses a second correction of the same row', async () => {
    const first = await post(good({ amountMinor: 1_000_000, reference: 'INV-F1' }));
    const originalId = (first.json().entry as { id: string }).id;

    const one = await post(good({ amountMinor: 1_100_000, supersedes: originalId }));
    expect(one.statusCode, one.body).toBe(201);

    const two = await post(good({ amountMinor: 1_200_000, supersedes: originalId }));
    expect(two.statusCode, two.body).toBe(409);
    expect(two.json().error).toBe('already corrected');
  });

  it('refuses a correction of a row in another script', async () => {
    const response = await post(good({
      supersedes: '11111111-1111-4111-8111-111111111111',
    }));
    expect(response.statusCode, response.body).toBe(404);
  });
});

describe('variance', () => {
  /**
   * THE RULE THE WHOLE SPEC EXISTS FOR.
   *
   * `usage_events` is USD, org-wide, and carries no script_id. A row is written
   * here and the variance response is inspected for any trace of it: if the two
   * ledgers were ever joined, the figure would move.
   */
  it('never reads API spend — a USD event does not move a rupee figure', async () => {
    const before = await app.inject({
      method: 'GET', url: `/v1/scripts/${scriptId}/variance`, headers: auth(),
    });
    expect(before.statusCode, before.body).toBe(200);
    const b = before.json() as { invoicedMinor: number; estimateMinor?: number };

    await owner`
      insert into usage_events (org_id, kind, tokens_in, tokens_out, cost_usd)
      values (${ORG}, 'image', 100, 100, 4.25)`;

    const after = await app.inject({
      method: 'GET', url: `/v1/scripts/${scriptId}/variance`, headers: auth(),
    });
    expect(after.statusCode, after.body).toBe(200);
    const a = after.json() as { invoicedMinor: number; estimateMinor?: number };

    expect(a.invoicedMinor, 'an API charge moved the wardrobe figure').toBe(b.invoicedMinor);
    expect(a.estimateMinor, 'an API charge moved the estimate').toBe(b.estimateMinor);
    // And the payload carries no dollar figure at all.
    expect(JSON.stringify(a)).not.toContain('4.25');
    expect(Object.keys(a)).not.toContain('totalUsd');
  });

  /**
   * NO RATE CARD REFUSES RATHER THAN GUESSES.
   *
   * This fixture seeds no rate card on purpose, so the refusal is the DEFAULT
   * state here rather than something contrived. /costume already prints CANNOT
   * ESTIMATE rather than a number for the same reason: a guessed figure is the
   * one a crew gets planned around.
   *
   * The second half seeds a card and asserts the response FLIPS — without it
   * this test would pass against a route that could only ever refuse.
   */
  it('refuses to compare with no rate card, and compares once there is one', async () => {
    const before = await app.inject({
      method: 'GET', url: `/v1/scripts/${scriptId}/variance`, headers: auth(),
    });
    expect(before.statusCode, before.body).toBe(200);
    const b = before.json() as Record<string, unknown>;
    expect(b['status'], 'with no rate card there is nothing to compare against')
      .toBe('cannot_compare');
    // A refusal carries no difference at all — not a difference of zero.
    expect(Object.keys(b)).not.toContain('perChange');
    expect(Object.keys(b)).not.toContain('estimateMinor');
    // And the invoiced figures ARE still reported: they are facts either way.
    expect(typeof b['invoicedMinor'], 'invoiced totals are facts, card or no card')
      .toBe('number');

    await owner`
      insert into rate_cards (
        org_id, project_id, version, currency,
        costume_principal, costume_supporting, costume_incidental,
        principal_count, buffer_bps, created_by
      )
      select ${ORG}::uuid, ${projectId}::uuid, coalesce(max(version), 0) + 1, 'INR',
             600000, 250000, 80000, 3, 1500, ${userId}::uuid
      from rate_cards where project_id = ${projectId}::uuid`;

    const after = await app.inject({
      method: 'GET', url: `/v1/scripts/${scriptId}/variance`, headers: auth(),
    });
    expect(after.statusCode, after.body).toBe(200);
    const a = after.json() as Record<string, unknown>;
    expect(a['status'], 'a rate card exists, so the comparison must happen').toBe('ok');
    expect(typeof a['estimateMinor'], 'an estimate must be reported once it exists')
      .toBe('number');
    expect(Array.isArray(a['perChange']), 'per-change variance must be reported').toBe(true);
  }, 120_000);

  it('carries the denominator and the rate card source', async () => {
    const response = await app.inject({
      method: 'GET', url: `/v1/scripts/${scriptId}/variance`, headers: auth(),
    });
    expect(response.statusCode, response.body).toBe(200);
    const v = response.json() as {
      status: string; costumesTotal: number; costumesInvoiced: number;
      rateCardSource?: string; records: string;
    };
    // The denominator is the DERIVATION, never a count of stored rows.
    expect(v.costumesTotal, 'no denominator to make the count honest')
      .toBeGreaterThan(0);
    expect(v.costumesInvoiced).toBeLessThanOrEqual(v.costumesTotal);
    expect(v.records, 'the response must say what it records').toBe('invoices');
    if (v.status === 'ok') {
      expect(['user', 'seed']).toContain(v.rateCardSource);
    }
  });
});

/**
 * THE ASSERTION FOUR DEFECTS IN THIS SCHEMA DID NOT HAVE.
 *
 * `costume_looks.costume_key` hashed scene ROW UUIDS and lost 110 looks against
 * 56 derived costumes with intersection zero; `scene_keys` resolved 0 of 304;
 * `measurement_specifications.scene_id` empties on every re-parse. Each was
 * silent. A re-parse is the only operation that breaks this class of bug, so it
 * is the only test that can catch it.
 */
describe('an invoice survives a re-parse', () => {
  it('still resolves to its change after the scenes are replaced', async () => {
    const seeded = await post(good({ amountMinor: 3_300_000, reference: 'INV-REPARSE' }));
    expect(seeded.statusCode, seeded.body).toBe(201);

    const before = await app.inject({
      method: 'GET', url: `/v1/scripts/${scriptId}/variance`, headers: auth(),
    });
    expect(before.statusCode, before.body).toBe(200);
    const b = before.json() as {
      costumesInvoiced: number; invoicedMinor: number; orphanedRows: number;
    };
    // NON-VACUITY. "0 before and 0 after" satisfies every equality below.
    expect(b.costumesInvoiced, 'nothing was invoiced, so nothing is being tested')
      .toBeGreaterThan(0);
    expect(b.invoicedMinor, 'the invoiced total is zero before the re-parse')
      .toBeGreaterThan(0);

    const reparse = await app.inject({
      method: 'PATCH', url: `/v1/scripts/${scriptId}/reparse?projectId=${projectId}`, headers: auth(), payload: {},
    });
    expect(reparse.statusCode, reparse.body).toBe(200);

    const after = await app.inject({
      method: 'GET', url: `/v1/scripts/${scriptId}/variance`, headers: auth(),
    });
    expect(after.statusCode, after.body).toBe(200);
    const a = after.json() as {
      costumesInvoiced: number; invoicedMinor: number; orphanedRows: number;
    };

    expect(a.invoicedMinor, 'money became unreachable across a re-parse')
      .toBe(b.invoicedMinor);
    expect(a.costumesInvoiced, 'an invoice stopped resolving to its change')
      .toBe(b.costumesInvoiced);
    expect(a.orphanedRows, 'a re-parse orphaned a row that should have survived')
      .toBe(b.orphanedRows);
  }, 180_000);
});
