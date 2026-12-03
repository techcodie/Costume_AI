/**
 * THE BUDGET PLAN — lines per costume, buffers, the lock, and the projection.
 *
 * PROPOSAL. `apps/api/**` is Ritik's area. Migration 0092.
 *
 * Six claims:
 *
 *   1. A line belongs to a costume that exists. A row uuid or a dead key is
 *      refused; a line that loses its costume later is collected and named,
 *      in no total, until somebody moves it.
 *   2. The buffers are wastage on materials, contingency on everything so
 *      far, tax on everything above — and the parts add up to the total
 *      exactly. Asserted with the arithmetic written out, not recomputed.
 *   3. The projection is planned lines plus the rate card's figure for every
 *      costume nobody has planned — and NULL, not a smaller number, when an
 *      unplanned costume has no figure at all.
 *   4. Invoiced money is shown beside the plan and never added to it.
 *   5. A locked plan refuses every change, and names who locked it.
 *   6. Lines survive a real re-parse, and another organisation sees nothing.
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
import { applyBuffers, lineTotal } from '../src/routes/budget-plan.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const CORPUS = path.resolve(HERE, '../../../packages/screenplay-parser/test/corpus/scripts');

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const ORG = 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1';
const OTHER_ORG = 'b2b2b2b2-b2b2-4b2b-8b2b-b2b2b2b2b2b2';

let app: FastifyInstance;
let owner: postgres.Sql;
let userId = '';
let otherUserId = '';
let projectId = '';
let scriptId = '';
/** Costume change keys, read from the API — never recomputed here. */
let keys: string[] = [];

const auth = () => ({ authorization: `Bearer ${app.jwt.sign({ sub: userId })}`, 'x-org-id': ORG });
const otherAuth = () => ({
  authorization: `Bearer ${app.jwt.sign({ sub: otherUserId })}`, 'x-org-id': OTHER_ORG,
});

interface Line { id: string; changeKey: string; totalMinor: number }
interface Plan {
  plan: { currency: string; wastageBps: number; contingencyBps: number; taxBps: number;
    lockedAt: string | null; lockedBy: string | null } | null;
  costumes: { costumeId: string; changeKey: string; lines: Line[]; plannedMinor: number | null;
    rateCardEstimateMinor: number | null }[];
  orphanLines: Line[];
  totals: {
    currency: string | null;
    byCategory: Record<string, number>;
    subtotal: number; wastage: number; contingency: number; tax: number; total: number;
    costumesTotal: number; costumesPlanned: number; costumesUnpriced: number;
    unplannedEstimateMinor: number | null; projectedMinor: number | null;
    allocatedMinor: number | null; remainingMinor: number | null;
  };
  invoiced: { kind: string; minor: number };
}

const url = (suffix = '') => `/v1/scripts/${scriptId}/budget-plan${suffix}?projectId=${projectId}`;
const linesUrl = (suffix = '') => `/v1/scripts/${scriptId}/budget-lines${suffix}?projectId=${projectId}`;

async function read(): Promise<Plan> {
  const r = await app.inject({ method: 'GET', url: url(), headers: auth() });
  expect(r.statusCode, r.body).toBe(200);
  return r.json() as Plan;
}

const key = (i: number): string => {
  const k = keys[i];
  if (k === undefined) throw new Error(`the fixture derived no costume ${i}`);
  return k;
};

async function addLine(payload: Record<string, unknown>): Promise<string> {
  const r = await app.inject({ method: 'POST', url: linesUrl(), headers: auth(), payload });
  expect(r.statusCode, r.body).toBe(201);
  return r.json().lineId as string;
}

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  owner = postgres(OWNER_URL, { max: 2, onnotice: () => {} });

  for (const [org, name] of [[ORG, 'Plan Co'], [OTHER_ORG, 'Elsewhere Co']] as const) {
    await owner`insert into orgs (id, org_id, name) values (${org}, ${org}, ${name})`;
  }
  const [user] = await owner<{ id: string }[]>`insert into users (email) values ('plan@test') returning id`;
  userId = user?.id ?? '';
  const [other] = await owner<{ id: string }[]>`insert into users (email) values ('elsewhere-plan@test') returning id`;
  otherUserId = other?.id ?? '';
  await owner`insert into memberships (org_id, user_id, role) values (${ORG}, ${userId}::uuid, 'designer')`;
  await owner`insert into memberships (org_id, user_id, role) values (${OTHER_ORG}, ${otherUserId}::uuid, 'designer')`;
  const [project] = await owner<{ id: string }[]>`
    insert into projects (org_id, title) values (${ORG}, 'Plan') returning id`;
  projectId = project?.id ?? '';

  app = await buildServer({ databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 1, storage: TEST_STORAGE });
  await app.ready();

  const bytes = new Uint8Array(await readFile(path.join(CORPUS, 'pdf-standard.pdf')));
  const digest = createHash('sha256').update(bytes).digest('hex');
  const presigned = await app.inject({
    method: 'POST', url: `/v1/projects/${projectId}/uploads`, headers: auth(), payload: { sha256: digest },
  });
  expect(presigned.statusCode, presigned.body).toBe(200);
  const put = await fetch((presigned.json() as { url: string }).url, { method: 'PUT', body: bytes });
  expect(put.ok, `storage PUT failed ${put.status}`).toBe(true);
  const created = await app.inject({
    method: 'POST', url: `/v1/projects/${projectId}/scripts`,
    headers: { ...auth(), 'idempotency-key': 'plan-1' }, payload: { sha256: digest, filename: 'SCRIPT-A.pdf' },
  });
  expect(created.statusCode, created.body).toBe(202);
  scriptId = created.json().scriptId as string;

  const first = await read();
  keys = first.costumes.map((c) => c.changeKey);
  expect(keys.length, 'the fixture needs at least three costumes').toBeGreaterThanOrEqual(3);
}, 180_000);

afterAll(async () => {
  await app?.close();
  await owner?.end({ timeout: 5 });
});

describe('arithmetic, as pure functions', () => {
  it('multiplies a two-decimal quantity by whole paise and rounds once', () => {
    expect(lineTotal(4.5, 120000)).toBe(540000);
    expect(lineTotal(0.33, 1)).toBe(0);
    expect(lineTotal(2.25, 333)).toBe(749);
  });

  it('builds the buffers in order and the parts add up to the total exactly', () => {
    const b = applyBuffers({ material: 540000, tailoring: 220000, sourcing: 0, overhead: 0 },
      { wastage: 500, contingency: 1000, tax: 500 });
    // wastage 5% of materials only; contingency 10% of 787000; tax 5% of 865700.
    expect(b).toEqual({ subtotal: 760000, wastage: 27000, contingency: 78700, tax: 43285, total: 908985 });
    expect(b.subtotal + b.wastage + b.contingency + b.tax).toBe(b.total);
  });
});

describe('before the plan is set up', () => {
  it('lists every costume, and projects nothing it cannot price', async () => {
    const p = await read();
    expect(p.plan).toBeNull();
    expect(p.totals.costumesTotal).toBe(keys.length);
    // No rate card yet: no tier figure stands in, so the projection is NULL —
    // not the planned total, which would read as a complete wardrobe.
    expect(p.totals.costumesUnpriced).toBe(keys.length);
    expect(p.totals.projectedMinor).toBeNull();
  });

  it('refuses a line until the plan has a currency', async () => {
    const r = await app.inject({
      method: 'POST', url: linesUrl(), headers: auth(),
      payload: { changeKey: key(0), category: 'material', description: 'Cotton', quantity: 1, unit: 'm', unitRateMinor: 100 },
    });
    expect(r.statusCode).toBe(409);
    expect(r.json().error).toBe('there is no plan yet');
  });

  it('refuses to set up without a currency', async () => {
    const r = await app.inject({ method: 'PUT', url: url(), headers: auth(), payload: { wastageBps: 500 } });
    expect(r.statusCode).toBe(400);
    expect(r.json().detail).toContain('currency is required to set up the plan');
  });
});

describe('the plan', () => {
  it('sets up with a currency and buffers', async () => {
    const r = await app.inject({
      method: 'PUT', url: url(), headers: auth(),
      payload: { currency: 'INR', wastageBps: 500, contingencyBps: 1000, taxBps: 500 },
    });
    expect(r.statusCode, r.body).toBe(200);
    expect((r.json() as Plan).plan).toMatchObject({ currency: 'INR', wastageBps: 500, contingencyBps: 1000, taxBps: 500 });
  });

  it('refuses every bad field of a line at once, naming each', async () => {
    const r = await app.inject({
      method: 'POST', url: linesUrl(), headers: auth(),
      payload: { changeKey: key(0), category: 'catering', description: ' ', quantity: 0, unit: 'bolt', unitRateMinor: 1.5 },
    });
    expect(r.statusCode).toBe(400);
    const detail = r.json().detail as string[];
    expect(detail.length).toBe(5);
  });

  it('refuses a row uuid where a costume key belongs', async () => {
    const r = await app.inject({
      method: 'POST', url: linesUrl(), headers: auth(),
      payload: { changeKey: scriptId, category: 'material', description: 'Cotton', quantity: 1, unit: 'm', unitRateMinor: 100 },
    });
    expect(r.statusCode).toBe(400);
  });

  it('totals the lines with the buffers, and the parts sum to the total', async () => {
    await addLine({ changeKey: key(0), category: 'material', description: 'Handloom cotton', quantity: 4.5, unit: 'm', unitRateMinor: 120000 });
    await addLine({ changeKey: key(0), category: 'tailoring', description: 'Blouse, hand-stitched', supplier: 'Kalyani Works', quantity: 1, unit: 'pc', unitRateMinor: 220000 });
    const p = await read();
    expect(p.totals.byCategory).toEqual({ material: 540000, tailoring: 220000, sourcing: 0, overhead: 0 });
    expect(p.totals).toMatchObject({ subtotal: 760000, wastage: 27000, contingency: 78700, tax: 43285, total: 908985 });
    expect(p.totals.costumesPlanned).toBe(1);
    expect(p.costumes.find((c) => c.changeKey === key(0))?.plannedMinor).toBe(760000);
  });

  it('copies a costume’s lines onto another', async () => {
    const r = await app.inject({
      method: 'POST', url: linesUrl('/copy'), headers: auth(),
      payload: { fromChangeKey: key(0), toChangeKey: key(1) },
    });
    expect(r.statusCode, r.body).toBe(200);
    expect(r.json().copied).toBe(2);
    const p = await read();
    expect(p.totals.costumesPlanned).toBe(2);
    expect(p.totals.subtotal).toBe(1520000);
  });

  it('lets the rate card stand in for unplanned costumes, against the allocated budget', async () => {
    const card = await app.inject({
      method: 'PUT', url: `/v1/projects/${projectId}/rate-card`, headers: auth(),
      payload: {
        currency: 'INR', costumePrincipal: 600000, costumeSupporting: 250000, costumeIncidental: 80000,
        principalCount: 1, bufferBps: 1000, totalBudget: 10000000,
      },
    });
    expect(card.statusCode, card.body).toBe(201);
    const p = await read();
    expect(p.totals.costumesUnpriced).toBe(0);
    const standIn = p.costumes
      .filter((c) => c.lines.length === 0)
      .reduce((n, c) => n + (c.rateCardEstimateMinor ?? Number.NaN), 0);
    expect(p.totals.unplannedEstimateMinor).toBe(standIn);
    expect(p.totals.projectedMinor).toBe(p.totals.total + standIn);
    expect(p.totals.allocatedMinor).toBe(10000000);
    expect(p.totals.remainingMinor).toBe(10000000 - (p.totals.total + standIn));
  });

  it('shows invoiced money beside the plan and never adds it in', async () => {
    const before = await read();
    const r = await app.inject({
      method: 'POST', url: `/v1/scripts/${scriptId}/spend?projectId=${projectId}`, headers: auth(),
      payload: { changeKey: key(0), amountMinor: 50000, currency: 'INR', incurredOn: '2026-11-06', payee: 'Kalyani Works' },
    });
    expect([200, 201]).toContain(r.statusCode);
    const after = await read();
    expect(after.invoiced).toEqual({ kind: 'actual', minor: 50000, rows: 1 });
    expect(after.totals.projectedMinor).toBe(before.totals.projectedMinor);
    expect(after.totals.total).toBe(before.totals.total);
  });

  it('fixes the currency once lines exist', async () => {
    const r = await app.inject({ method: 'PUT', url: url(), headers: auth(), payload: { currency: 'USD' } });
    expect(r.statusCode).toBe(409);
  });
});

describe('the lock', () => {
  it('refuses every change while locked, names who locked it, and unlocks', async () => {
    const lock = await app.inject({ method: 'POST', url: url('/lock'), headers: auth(), payload: { locked: true } });
    expect(lock.statusCode, lock.body).toBe(200);
    expect((lock.json() as Plan).plan?.lockedBy).toBe('plan@test');

    const add = await app.inject({
      method: 'POST', url: linesUrl(), headers: auth(),
      payload: { changeKey: key(2), category: 'overhead', description: 'Courier', quantity: 1, unit: 'lot', unitRateMinor: 5000 },
    });
    expect(add.statusCode).toBe(409);
    expect(add.json().error).toBe('the budget is locked');
    const buffers = await app.inject({ method: 'PUT', url: url(), headers: auth(), payload: { taxBps: 1800 } });
    expect(buffers.statusCode).toBe(409);
    // The plan reads the current rate card, so a new version would move a locked plan: refused too.
    const card = await app.inject({
      method: 'PUT', url: `/v1/projects/${projectId}/rate-card`, headers: auth(),
      payload: { currency: 'INR', costumePrincipal: 700000, costumeSupporting: 250000, costumeIncidental: 80000, principalCount: 1, bufferBps: 1000, totalBudget: 10000000 },
    });
    expect([card.statusCode, (card.json() as { error: string }).error]).toEqual([409, 'the budget is locked']);
    const line = (await read()).costumes.find((c) => c.changeKey === key(0))?.lines[0];
    const del = await app.inject({ method: 'DELETE', url: linesUrl(`/${line?.id ?? ''}`), headers: auth() });
    expect(del.statusCode).toBe(409);

    const unlock = await app.inject({ method: 'POST', url: url('/lock'), headers: auth(), payload: { locked: false } });
    expect((unlock.json() as Plan).plan?.lockedAt).toBeNull();
  });
});

describe('a line whose costume no longer exists', () => {
  it('is collected, named, in no total — until it is moved to a costume', async () => {
    const before = await read();
    // A well-formed key no costume derives — what a re-cut span leaves behind.
    const dead = 'c:NOBODY:p:00000000000000000000000000000000';
    await owner.begin(async (t) => {
      await t`select set_config('app.current_org', ${ORG}, true)`;
      await t`
        insert into budget_lines (org_id, script_id, change_key, category, description, quantity, unit,
                                  unit_rate_minor, currency, created_by)
        values (${ORG}, ${scriptId}::uuid, ${dead}, 'sourcing', 'Rented boots', 1, 'pair', 30000, 'INR', ${userId}::uuid)`;
    });
    const orphaned = await read();
    expect(orphaned.orphanLines.map((l) => l.changeKey)).toEqual([dead]);
    expect(orphaned.totals.subtotal).toBe(before.totals.subtotal);

    const orphan = orphaned.orphanLines[0];
    const moved = await app.inject({
      method: 'PATCH', url: linesUrl(`/${orphan?.id ?? ''}`), headers: auth(), payload: { changeKey: key(2) },
    });
    expect(moved.statusCode, moved.body).toBe(200);
    const after = await read();
    expect(after.orphanLines).toEqual([]);
    expect(after.totals.byCategory['sourcing']).toBe(30000);
  });
});

describe('survival and isolation', () => {
  it('keeps every line attached across a real re-parse', async () => {
    const before = await read();
    expect(before.totals.costumesPlanned, 'nothing was planned before the re-parse').toBeGreaterThan(0);
    const r = await app.inject({
      method: 'PATCH', url: `/v1/scripts/${scriptId}/reparse?projectId=${projectId}`, headers: auth(), payload: {},
    });
    expect(r.statusCode, r.body).toBe(200);
    const after = await read();
    expect(after.orphanLines).toEqual([]);
    expect(after.totals.costumesPlanned).toBe(before.totals.costumesPlanned);
    expect(after.totals.subtotal).toBe(before.totals.subtotal);
  }, 180_000);

  it('another organisation cannot read or write this plan', async () => {
    const readOther = await app.inject({ method: 'GET', url: url(), headers: otherAuth() });
    expect(readOther.statusCode).toBe(404);
    const write = await app.inject({
      method: 'POST', url: linesUrl(), headers: otherAuth(),
      payload: { changeKey: key(0), category: 'material', description: 'x', quantity: 1, unit: 'm', unitRateMinor: 1 },
    });
    expect(write.statusCode).toBe(404);
  });
});
