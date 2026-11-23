/**
 * THE BUDGETING OVERVIEW (preview36 completion, `renderBA` 15868–15880).
 *
 * PROPOSAL. `apps/api/**` is Ritik's area.
 *
 * Claims:
 *   1. Each production's figures are its plan's own: the overview's numbers for
 *      a parsed, planned production equal what its plan page reads.
 *   2. Over budget is the projected total over the allocation, OR money already
 *      paid over it; no allocation, no plan and no script are said as such.
 *   3. Totals are per currency, never across, and say how many plans each is
 *      from; the category split is the plan's lines, summed.
 *   4. An archived production is not listed; another org sees nothing.
 *
 * Every production and plan is matched by id, never by position.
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
import { planState } from '../src/routes/budget-overview.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const CORPUS = path.resolve(HERE, '../../../packages/screenplay-parser/test/corpus/scripts');
const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const ORG = 'e4e4e4e4-e4e4-4e4e-8e4e-e4e4e4e4e4e4';
const OTHER = 'f5f5f5f5-f5f5-4f5f-8f5f-f5f5f5f5f5f5';

let app: FastifyInstance;
let owner: postgres.Sql;
let userId = '';
let outsider = '';
const ids: Record<string, string> = {};
const scriptOf: Record<string, string> = {};

const auth = (sub = userId, org = ORG) => ({ authorization: `Bearer ${app.jwt.sign({ sub })}`, 'x-org-id': org });

interface PlanOut {
  scriptId: string; currency: string | null; allocatedMinor: number | null; projectedMinor: number | null;
  remainingMinor: number | null; paidMinor: number; invoices: number; byCategory: Record<string, number> | null; state: string;
}
interface Overview {
  productions: { id: string; title: string; house: string | null; plans: PlanOut[] }[];
  totals: { currency: string; plans: number; allocatedMinor: number; allocatedFrom: number; projectedMinor: number; projectedFrom: number;
    remainingMinor: number; remainingFrom: number; paidMinor: number; paidAgainstAllocationMinor: number; over: number; byCategory: Record<string, number> }[];
  unreadable: number;
}

async function overview(sub = userId, org = ORG): Promise<Overview> {
  const r = await app.inject({ method: 'GET', url: '/v1/budget/overview', headers: auth(sub, org) });
  expect(r.statusCode, r.body).toBe(200);
  return r.json() as Overview;
}
const production = (o: Overview, key: string) => {
  const p = o.productions.find((x) => x.id === ids[key]);
  if (p === undefined) throw new Error(`production ${key} is not in the overview`);
  return p;
};
const planOf = (o: Overview, key: string): PlanOut => {
  const p = production(o, key).plans.find((x) => x.scriptId === scriptOf[key]);
  if (p === undefined) throw new Error(`the plan of ${key} is not in the overview`);
  return p;
};

async function project(key: string, title: string): Promise<void> {
  const [p] = await owner<{ id: string }[]>`insert into projects (org_id, title) values (${ORG}, ${title}) returning id`;
  ids[key] = p?.id ?? '';
}
/** A script row with no parse: no costumes, so a plan of it projects exactly its planned lines — none. */
async function bareScript(key: string, n: number): Promise<void> {
  const [s] = await owner<{ id: string }[]>`
    insert into scripts (org_id, project_id, sha256, source_format, parser_version, filename)
    values (${ORG}, ${ids[key] ?? ''}, ${String(n).padStart(2, '0').repeat(32)}, 'fountain', 'test', ${`SCRIPT-${key}.fountain`}) returning id`;
  scriptOf[key] = s?.id ?? '';
}
async function invoice(key: string, amount: number, currency = 'INR'): Promise<void> {
  await owner`insert into wardrobe_spend (org_id, script_id, change_key, amount_minor, currency, incurred_on, created_by)
    values (${ORG}, ${scriptOf[key] ?? ''}, 'c:VESNA:p:k1', ${amount}, ${currency}, current_date, ${userId}::uuid)`;
}
async function rateCard(key: string, totalBudget: number | null, currency = 'INR'): Promise<void> {
  const r = await app.inject({
    method: 'PUT', url: `/v1/projects/${ids[key] ?? ''}/rate-card`, headers: auth(),
    payload: { currency, costumePrincipal: 600000, costumeSupporting: 250000, costumeIncidental: 80000, principalCount: 1, bufferBps: 1000, totalBudget },
  });
  expect(r.statusCode, r.body).toBe(201);
}
async function setUpPlan(key: string, currency: string): Promise<void> {
  const r = await app.inject({ method: 'PUT', url: `/v1/scripts/${scriptOf[key] ?? ''}/budget-plan?projectId=${ids[key] ?? ''}`, headers: auth(), payload: { currency } });
  expect(r.statusCode, r.body).toBe(200);
}

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  owner = postgres(OWNER_URL, { max: 2, onnotice: () => {} });
  for (const [org, name] of [[ORG, 'Atelier Nine'], [OTHER, 'Elsewhere']] as const) {
    await owner`insert into orgs (id, org_id, name) values (${org}, ${org}, ${name})`;
  }
  const [u] = await owner<{ id: string }[]>`insert into users (email) values ('ov@test') returning id`;
  const [o] = await owner<{ id: string }[]>`insert into users (email) values ('ov-elsewhere@test') returning id`;
  userId = u?.id ?? ''; outsider = o?.id ?? '';
  await owner`insert into memberships (org_id, user_id, role) values (${ORG}, ${userId}::uuid, 'designer'), (${OTHER}, ${outsider}::uuid, 'designer')`;
  await owner`select set_config('app.current_org', ${ORG}, false)`;

  await project('harbour', 'Harbour Lights');
  await project('second', 'Second Feature');
  await project('quiet', 'Quiet Hour');
  await project('night', 'Night Market');
  await project('dollar', 'Dollar Doc');
  await project('blank', 'Blank Slate');
  await project('open', 'Open Tab');
  await project('gone', 'Archived Piece');
  const [h] = await owner<{ id: string }[]>`insert into production_houses (org_id, name, created_by) values (${ORG}, 'Lantern Pictures', ${userId}::uuid) returning id`;
  await owner`update projects set production_house_id = ${h?.id ?? ''} where id = ${ids['harbour'] ?? ''}::uuid`;

  app = await buildServer({ databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 1, storage: TEST_STORAGE });
  await app.ready();

  // Harbour Lights: a real parse, so it has costumes, planned lines and a projection.
  const bytes = new Uint8Array(await readFile(path.join(CORPUS, 'pdf-standard.pdf')));
  const digest = createHash('sha256').update(bytes).digest('hex');
  const presigned = await app.inject({ method: 'POST', url: `/v1/projects/${ids['harbour'] ?? ''}/uploads`, headers: auth(), payload: { sha256: digest } });
  expect(presigned.statusCode, presigned.body).toBe(200);
  const put = await fetch((presigned.json() as { url: string }).url, { method: 'PUT', body: bytes });
  expect(put.ok, `storage PUT failed ${put.status}`).toBe(true);
  const created = await app.inject({
    method: 'POST', url: `/v1/projects/${ids['harbour'] ?? ''}/scripts`,
    headers: { ...auth(), 'idempotency-key': 'overview-1' }, payload: { sha256: digest, filename: 'SCRIPT-A.pdf' },
  });
  expect(created.statusCode, created.body).toBe(202);
  scriptOf['harbour'] = created.json().scriptId as string;
  await setUpPlan('harbour', 'INR');
  const plan = await app.inject({ method: 'GET', url: `/v1/scripts/${scriptOf['harbour'] ?? ''}/budget-plan?projectId=${ids['harbour'] ?? ''}`, headers: auth() });
  const key = (plan.json() as { costumes: { changeKey: string }[] }).costumes[0]?.changeKey;
  expect(key, 'the fixture needs a costume').toBeDefined();
  for (const line of [
    { category: 'material', description: 'Wool melton', quantity: 2, unit: 'm', unitRateMinor: 50_000 },
    { category: 'tailoring', description: 'Making up', quantity: 1, unit: 'pc', unitRateMinor: 30_000 },
  ]) {
    const r = await app.inject({ method: 'POST', url: `/v1/scripts/${scriptOf['harbour'] ?? ''}/budget-lines?projectId=${ids['harbour'] ?? ''}`, headers: auth(), payload: { changeKey: key, ...line } });
    expect(r.statusCode, r.body).toBe(201);
  }
  // ₹1,000 allocated: the rate card's figures for the unplanned costumes take the projection far over it.
  await rateCard('harbour', 100_000);

  // Second Feature: ₹5,000 allocated, nothing projected, ₹1,500 paid — on track.
  await bareScript('second', 2); await rateCard('second', 500_000); await invoice('second', 150_000);
  // Quiet Hour: ₹1,000 allocated, nothing projected, ₹1,500 paid — over, by what was paid.
  await bareScript('quiet', 3); await rateCard('quiet', 100_000); await invoice('quiet', 150_000);
  // Dollar Doc: a plan in dollars with no allocation.
  await bareScript('dollar', 4); await setUpPlan('dollar', 'USD');
  // Blank Slate: a script, and no plan or rate card at all. Night Market: no script.
  await bareScript('blank', 5);
  // Open Tab: a rupee plan with ₹200 paid and no allocation — paid, but against nothing.
  await bareScript('open', 7); await setUpPlan('open', 'INR'); await invoice('open', 20_000);
  // An archived production's plan is not listed. Archived last: an archived production refuses every change.
  await bareScript('gone', 6); await rateCard('gone', 999_900);
  await owner`update projects set archived_at = now() where id = ${ids['gone'] ?? ''}::uuid`;
}, 180_000);

afterAll(async () => {
  await app?.close();
  await owner?.end({ timeout: 5 });
});

describe('the badge, as a pure rule', () => {
  const p = (currency: string | null, allocatedMinor: number | null, projectedMinor: number | null, paidMinor = 0) => ({ currency, allocatedMinor, projectedMinor, paidMinor });
  it('decides in order: no plan, no allocation, over, cannot project, on track', () => {
    expect(planState(p(null, 100, 50))).toBe('no-plan');
    expect(planState(p('INR', null, 50, 999))).toBe('no-allocation');
    expect(planState(p('INR', 100, 101))).toBe('over');
    expect(planState(p('INR', 100, 50, 101))).toBe('over');
    expect(planState(p('INR', 100, null, 101))).toBe('over');
    expect(planState(p('INR', 100, null, 40))).toBe('incomplete');
    expect(planState(p('INR', 100, 100, 100))).toBe('on-track');
  });
});

describe('GET /v1/budget/overview', () => {
  it('lists every live production once, in no particular trust of order, and not the archived one', async () => {
    const o = await overview();
    expect(o.productions.map((x) => x.id).sort()).toEqual(['harbour', 'second', 'quiet', 'night', 'dollar', 'blank', 'open'].map((k) => ids[k]).sort());
    expect(o.productions.some((x) => x.id === ids['gone'])).toBe(false);
    expect(production(o, 'harbour').house).toBe('Lantern Pictures');
    expect(production(o, 'night').plans).toEqual([]);
    expect(o.unreadable).toBe(0);
  });

  it('a parsed, planned production carries exactly its plan page’s figures, and is over by projection', async () => {
    const o = await overview();
    const page = await app.inject({ method: 'GET', url: `/v1/scripts/${scriptOf['harbour'] ?? ''}/budget-plan?projectId=${ids['harbour'] ?? ''}`, headers: auth() });
    const t = (page.json() as { totals: { allocatedMinor: number; projectedMinor: number; remainingMinor: number; byCategory: Record<string, number> } }).totals;
    const plan = planOf(o, 'harbour');
    expect(plan).toMatchObject({ currency: 'INR', allocatedMinor: t.allocatedMinor, projectedMinor: t.projectedMinor, remainingMinor: t.remainingMinor, paidMinor: 0 });
    expect(plan.byCategory).toEqual(t.byCategory);
    expect(plan.byCategory).toMatchObject({ material: 100_000, tailoring: 30_000, sourcing: 0, overhead: 0 });
    expect(t.projectedMinor).toBeGreaterThan(100_000);
    expect(plan.state).toBe('over');
  });

  it('on track, over by what was paid, no allocation, and no plan are each said', async () => {
    const o = await overview();
    expect(planOf(o, 'second')).toMatchObject({ currency: 'INR', allocatedMinor: 500_000, projectedMinor: 0, remainingMinor: 500_000, paidMinor: 150_000, invoices: 1, state: 'on-track' });
    expect(planOf(o, 'quiet')).toMatchObject({ allocatedMinor: 100_000, projectedMinor: 0, remainingMinor: 100_000, paidMinor: 150_000, state: 'over' });
    expect(planOf(o, 'dollar')).toMatchObject({ currency: 'USD', allocatedMinor: null, state: 'no-allocation' });
    expect(planOf(o, 'blank')).toMatchObject({ currency: null, allocatedMinor: null, state: 'no-plan' });
    expect(planOf(o, 'open')).toMatchObject({ currency: 'INR', allocatedMinor: null, remainingMinor: null, paidMinor: 20_000, state: 'no-allocation' });
  });

  it('totals per currency, each saying how many plans it is from; categories summed from the plans', async () => {
    const o = await overview();
    expect(o.totals.map((t) => t.currency)).toEqual(['INR', 'USD']);
    const harbour = planOf(o, 'harbour');
    const inr = o.totals.find((t) => t.currency === 'INR');
    expect(inr).toEqual({
      currency: 'INR', plans: 4,
      allocatedMinor: 100_000 + 500_000 + 100_000, allocatedFrom: 3,
      projectedMinor: (harbour.projectedMinor ?? Number.NaN) + 0 + 0 + 0, projectedFrom: 4,
      remainingMinor: (harbour.remainingMinor ?? Number.NaN) + 500_000 + 100_000, remainingFrom: 3,
      // Open Tab's ₹200 is paid, but against no allocation, so it is not set against the ₹7,000.
      paidMinor: 150_000 + 150_000 + 20_000, paidAgainstAllocationMinor: 150_000 + 150_000, over: 2,
      byCategory: { material: 100_000, tailoring: 30_000, sourcing: 0, overhead: 0 },
    });
    expect(o.totals.find((t) => t.currency === 'USD')).toMatchObject({ plans: 1, allocatedMinor: 0, allocatedFrom: 0, remainingFrom: 0, paidMinor: 0, paidAgainstAllocationMinor: 0, over: 0 });
  });

  it('another org sees no production of this one', async () => {
    const o = await overview(outsider, OTHER);
    expect(o.productions).toEqual([]);
    expect(o.totals).toEqual([]);
  });
});
