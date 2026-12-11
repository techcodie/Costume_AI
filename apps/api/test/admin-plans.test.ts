/**
 * UPDATE 5 · PROMPT 11e — plans, trials and platform settings for the
 * platform's administrators (D39), and the public policies.
 *
 * Pinned:
 *   - a member of any studio gets 403 from every admin route, in the
 *     database's words;
 *   - an administrator sees every organisation with its plan and what it
 *     holds, sets a plan (Enterprise with its own limits, which then hold),
 *     extends a trial (taking a studio that fell to Starter back to a Studio
 *     trial), and sets the company's details;
 *   - a wrong GSTIN is refused; a policy is readable with no session.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';
import { CONSOLE_REFUSED } from '../src/admin/reason.js';

/** Prompt 16: every platform action carries a reason, kept in admin_audit. */
const R = 'Agreed with the studio';

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const HOME = 'e1e1e1e1-e1e1-4e1e-8e1e-e1e1e1e1e1e1';
const OTHER = 'e2e2e2e2-e2e2-4e2e-8e2e-e2e2e2e2e2e2';

let app: FastifyInstance;
let owner: postgres.Sql;
let admin = '';
let member = '';

const as = (who: string, org: string, method: 'GET' | 'POST' | 'PUT', url: string, payload?: Record<string, unknown>) => app.inject({
  method, url, headers: { authorization: `Bearer ${app.jwt.sign({ sub: who })}`, 'x-org-id': org }, ...(payload === undefined ? {} : { payload }),
});

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  owner = postgres(OWNER_URL, { max: 2, onnotice: () => {} });
  await owner`insert into orgs (id, org_id, name) values (${HOME}, ${HOME}, 'Platform Home'), (${OTHER}, ${OTHER}, 'Customer Studio')`;
  admin = (await owner<{ id: string }[]>`insert into users (email, is_platform_admin) values ('admin@platform.test', true) returning id`)[0]?.id ?? '';
  member = (await owner<{ id: string }[]>`insert into users (email) values ('member@customer.test') returning id`)[0]?.id ?? '';
  await owner`insert into memberships (org_id, user_id, role) values (${HOME}, ${admin}::uuid, 'owner'), (${OTHER}, ${member}::uuid, 'owner')`;
  app = await buildServer({ databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 2, storage: TEST_STORAGE });
  await app.ready();
}, 60_000);

afterAll(async () => {
  await app?.close();
  await owner?.end({ timeout: 5 });
});

describe('only the platform’s administrators', () => {
  it.each([
    ['GET', '/v1/admin/orgs', undefined],
    ['PUT', `/v1/admin/orgs/${HOME}/plan`, { plan: 'gold' }],
    ['POST', `/v1/admin/orgs/${HOME}/trial`, { days: 30 }],
    ['PUT', `/v1/admin/orgs/${HOME}/limits`, { storageGb: 1, generations: 1, scripts: 1, productions: 1 }],
    ['GET', '/v1/admin/settings', undefined],
    ['PUT', '/v1/admin/settings/company.legalName', { value: 'Mine now' }],
  ] as const)('%s %s answers a studio member 403', async (method, url, payload) => {
    const r = await as(member, OTHER, method, url, payload);
    expect(r.statusCode).toBe(403);
    // Prompt 16: the console refuses before any function is reached, in one sentence.
    expect((r.json() as { error: string }).error).toBe(CONSOLE_REFUSED);
  });
});

describe('an administrator', () => {
  it('sees every organisation with its plan, its status and what it holds', async () => {
    const r = await as(admin, HOME, 'GET', '/v1/admin/orgs');
    expect(r.statusCode, r.body).toBe(200);
    const body = r.json() as { orgs: { orgId: string; plan: { key: string }; status: string; usage: { productions: number } }[]; unmatchedWebhooks: number };
    const other = body.orgs.find((o) => o.orgId === OTHER);
    expect(other).toMatchObject({ plan: { key: 'plus' }, status: 'trialing', usage: { productions: 0 } });
    expect(body.unmatchedWebhooks).toBe(0);
  });

  it('sets Enterprise with its own limits, and the limits then hold', async () => {
    const missing = await as(admin, HOME, 'PUT', `/v1/admin/orgs/${OTHER}/plan`, { plan: 'enterprise', reason: R });
    expect(missing.statusCode).toBe(400);
    const r = await as(admin, HOME, 'PUT', `/v1/admin/orgs/${OTHER}/plan`, { plan: 'enterprise', limits: { storageGb: 200, generations: 5000, scripts: 500, productions: 1 }, reason: R });
    expect(r.statusCode, r.body).toBe(200);
    expect((await as(member, OTHER, 'POST', '/v1/projects', { title: 'The one' })).statusCode).toBe(201);
    const second = await as(member, OTHER, 'POST', '/v1/projects', { title: 'One too many' });
    expect(second.statusCode).toBe(402);
    expect((second.json() as { error: string }).error).toBe('Your plan, Enterprise, allows 1 production — you have 1. See Plans & pricing.');
    const limits = await as(admin, HOME, 'PUT', `/v1/admin/orgs/${OTHER}/limits`, { storageGb: 200, generations: 5000, scripts: 500, productions: 3, reason: R });
    expect(limits.statusCode, limits.body).toBe(200);
    expect((await as(member, OTHER, 'POST', '/v1/projects', { title: 'Now allowed' })).statusCode).toBe(201);
  });

  it('extends an ended trial, which takes a studio on Starter back to a Studio trial', async () => {
    await owner`update subscriptions set plan = 'plus', status = 'trialing', custom_limits = null, trial_ends_at = now() - interval '2 days' where org_id = ${OTHER}`;
    // Sir's file (0192): an ended trial is Starter, which allows two productions. The studio holds two, so a third is refused.
    const listed = (await as(admin, HOME, 'GET', '/v1/admin/orgs')).json() as { orgs: { orgId: string; plan: { key: string }; status: string }[] };
    expect(listed.orgs.find((o) => o.orgId === OTHER)).toMatchObject({ plan: { key: 'starter' }, status: 'active' });
    const refused = await as(member, OTHER, 'POST', '/v1/projects', { title: 'Refused' });
    expect(refused.statusCode).toBe(402);
    expect((refused.json() as { error: string }).error).toBe('Your plan, Starter, allows 2 productions — you have 2. See Plans & pricing.');
    const r = await as(admin, HOME, 'POST', `/v1/admin/orgs/${OTHER}/trial`, { days: 7, reason: R });
    expect(r.statusCode, r.body).toBe(200);
    const [sub] = await owner<{ status: string; days: number }[]>`
      select status, round(extract(epoch from trial_ends_at - now()) / 86400)::int as days from subscriptions where org_id = ${OTHER}`;
    expect(sub).toEqual({ status: 'trialing', days: 7 });
    expect((await owner<{ plan: string }[]>`select plan from subscriptions where org_id = ${OTHER}`)[0]?.plan).toBe('plus');
    expect((await as(member, OTHER, 'POST', '/v1/projects', { title: 'Back to work' })).statusCode).not.toBe(402);
  });

  it('sets the company’s details, refuses a wrong GSTIN, and a policy is readable with no session', async () => {
    const wrong = await as(admin, HOME, 'PUT', '/v1/admin/settings/company.gstin', { value: '27-NOT-A-GSTIN', reason: R });
    expect(wrong.statusCode).toBe(400);
    const right = await as(admin, HOME, 'PUT', '/v1/admin/settings/company.gstin', { value: '27aaacc1234f1z5', reason: R });
    expect(right.json()).toEqual({ key: 'company.gstin', value: '27AAACC1234F1Z5' });
    const settings = (await as(admin, HOME, 'GET', '/v1/admin/settings')).json() as { settings: { key: string; value: string | null }[] };
    expect(settings.settings.find((s) => s.key === 'company.gstin')?.value).toBe('27AAACC1234F1Z5');
    const before = await app.inject({ method: 'GET', url: '/v1/legal/refunds' });
    expect(before.json()).toEqual({ title: 'Refund policy', text: null, updatedAt: null });
    await as(admin, HOME, 'PUT', '/v1/admin/settings/legal.refunds', { value: 'Refunds within seven days.', reason: R });
    const after = (await app.inject({ method: 'GET', url: '/v1/legal/refunds' })).json() as { text: string };
    expect(after.text).toBe('Refunds within seven days.');
  });
});
