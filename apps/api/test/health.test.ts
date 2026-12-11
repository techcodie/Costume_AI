/**
 * UPDATE 5 · PROMPT 16f — health, watched (D59).
 *
 * Pinned:
 *   - a stopped Redis opens an incident after TWO runs and mails the
 *     platform admins once; starting it again closes the incident and mails
 *     once; a check that flaps cannot mail again within 30 minutes;
 *   - a service with no credentials reads "not set up" and opens nothing;
 *   - a provider is asked only for its list, authenticated, and its key is
 *     never in a detail — the OpenAI-compatible text service (LLM_BASE_URL,
 *     0194's llm_compat) at `<base>/models`, named by its missing variables
 *     until all three are set;
 *   - GET /healthz answers from the latest rows plus a live database ping,
 *     with states only.
 */
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import { presenceFrom } from '../src/admin/connections.js';
import { createHealthRunner } from '../src/health/checks.js';
import { createS3Storage, ensureBucket } from '../src/storage.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const HOME = 'fbfbfbfb-fbfb-4fbf-8fbf-fbfbfbfbfbfb';
const REDIS_UP = `redis://localhost:${process.env['REDIS_PORT'] ?? '6379'}`;
// Nothing listens here: a stopped Redis, as the check sees it.
const REDIS_DOWN = 'redis://127.0.0.1:1';
const KEY = 'sk-test-health-0000-secret';

let app: FastifyInstance;
let owner: postgres.Sql;
let pool: postgres.Sql;
let providerStatus = 200;
const seen: { url: string; auth: string | undefined }[] = [];
let origin = '';
let closeProvider: () => Promise<void> = async () => {};

const runner = (redisUrl: string, env: Record<string, string> = {}) => createHealthRunner({
  sql: pool, storage: createS3Storage(TEST_STORAGE), redisUrl, mail: null, razorpay: null, env,
  presence: presenceFrom(env, { mail: false, razorpay: false, stock: false, freepik: false, redis: true }),
  endpoints: { anthropic: origin, openai: origin },
});
const outbox = async (): Promise<number> => Number((await owner<{ n: string }[]>`select count(*)::text as n from mail_outbox where subject like 'CostumeAI health:%'`)[0]?.n ?? '-1');

beforeAll(async () => {
  const server = createServer((req, res) => {
    seen.push({ url: req.url ?? '', auth: (req.headers['x-api-key'] as string | undefined) ?? req.headers.authorization });
    res.writeHead(providerStatus, { 'content-type': 'application/json' });
    res.end(JSON.stringify(providerStatus === 200 ? { data: [] } : { error: { message: `bad key ${KEY}` } }));
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  closeProvider = () => new Promise((resolve) => { server.closeAllConnections(); server.close(() => resolve()); });
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  await ensureBucket(TEST_STORAGE);
  owner = postgres(OWNER_URL, { max: 2, onnotice: () => {} });
  pool = postgres(APP_URL, { max: 2, onnotice: () => {} });
  await owner`insert into orgs (id, org_id, name) values (${HOME}, ${HOME}, 'Platform Home')`;
  const admin = (await owner<{ id: string }[]>`insert into users (email, is_platform_admin) values ('admin@health.test', true) returning id`)[0]?.id ?? '';
  await owner`insert into memberships (org_id, user_id, role) values (${HOME}, ${admin}::uuid, 'owner')`;
  app = await buildServer({ databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 2, storage: TEST_STORAGE, environment: {} });
  await app.ready();
}, 120_000);

afterAll(async () => {
  await app?.close();
  await pool?.end({ timeout: 5 });
  await owner?.end({ timeout: 5 });
  await closeProvider();
});

describe('a stopped Redis', () => {
  const t0 = new Date('2026-11-23T10:00:00Z');
  const at = (minutes: number) => new Date(t0.getTime() + minutes * 60_000);

  it('opens an incident after two runs and mails once', async () => {
    const down = runner(REDIS_DOWN);
    const first = await down.runOnce(at(0));
    expect(first.find((r) => r.key === 'redis')).toMatchObject({ state: 'failing', incident: null, mailed: 0 });
    expect(await outbox()).toBe(0);
    const second = await down.runOnce(at(5));
    expect(second.find((r) => r.key === 'redis')).toMatchObject({ state: 'failing', incident: 'opened', mailed: 1 });
    expect(await outbox()).toBe(1);
    // Still down: the incident stays open and nobody is mailed again.
    expect((await down.runOnce(at(10))).find((r) => r.key === 'redis')).toMatchObject({ incident: null, mailed: 0 });
    expect(await outbox()).toBe(1);
    const open = await owner<{ n: number }[]>`select count(*)::int as n from health_incidents where check_key = 'redis' and closed_at is null`;
    expect(open[0]?.n).toBe(1);
    await down.stop();
  });

  it('started again, closes the incident and mails once', async () => {
    const up = runner(REDIS_UP);
    const run = await up.runOnce(at(40));
    expect(run.find((r) => r.key === 'redis')).toMatchObject({ state: 'ok', incident: 'closed', mailed: 1 });
    expect(await outbox()).toBe(2);
    const [mail] = await owner<{ subject: string; to_email: string }[]>`select subject, to_email from mail_outbox order by created_at desc limit 1`;
    expect(mail).toEqual({ subject: 'CostumeAI health: redis has recovered', to_email: 'admin@health.test' });
    await up.stop();
  });

  it('a check that flaps mails at most once in 30 minutes', async () => {
    const down = runner(REDIS_DOWN);
    await down.runOnce(at(45));
    const reopened = (await down.runOnce(at(50))).find((r) => r.key === 'redis');
    // Opened again ten minutes after the recovery mail: recorded, not mailed.
    expect(reopened).toMatchObject({ incident: 'opened', mailed: 0 });
    expect(await outbox()).toBe(2);
    const [row] = await owner<{ mailed: boolean }[]>`select opened_mailed_at is not null as mailed from health_incidents where check_key = 'redis' and closed_at is null`;
    expect(row?.mailed).toBe(false);
    await down.stop();
    await runner(REDIS_UP).runOnce(at(55));
  });
});

describe('services with no credentials', () => {
  it('read Not set up and open nothing, however many runs', async () => {
    const r = runner(REDIS_UP);
    const t = new Date('2026-11-23T12:00:00Z');
    let last: { key: string; state: string }[] = [];
    for (let i = 0; i < 3; i += 1) last = await r.runOnce(new Date(t.getTime() + i * 300_000));
    const states = Object.fromEntries(last.map((x) => [x.key, x.state]));
    expect(states).toMatchObject({ anthropic: 'not_set_up', openai: 'not_set_up', llm_compat: 'not_set_up', razorpay: 'not_set_up', smtp: 'not_set_up', mail_outbox: 'not_set_up', backups: 'not_set_up' });
    const [compat] = await owner<{ detail: string | null }[]>`select detail from health_checks where check_key = 'llm_compat' and checked_at = ${new Date(t.getTime() + 600_000)}`;
    expect(compat?.detail).toBe('LLM_BASE_URL, LLM_MODEL, LLM_API_KEY are not set.');
    expect(states).toMatchObject({ database: 'ok', storage: 'ok', jobs: 'ok', redis: 'ok' });
    const incidents = await owner<{ check_key: string }[]>`select distinct check_key from health_incidents where check_key in ('anthropic','openai','llm_compat','razorpay','smtp','mail_outbox','backups')`;
    expect(incidents).toEqual([]);
    await r.stop();
  });
});

describe('a provider with a key', () => {
  it('is asked only for its model list, authenticated; a refusal fails without the key in the detail', async () => {
    const r = runner(REDIS_UP, { ANTHROPIC_API_KEY: KEY, OPENAI_API_KEY: KEY });
    const t = new Date('2026-11-23T14:00:00Z');
    providerStatus = 200;
    const ok = await r.runOnce(t);
    expect(ok.find((x) => x.key === 'anthropic')?.state).toBe('ok');
    expect(ok.find((x) => x.key === 'openai')?.state).toBe('ok');
    expect(seen.map((s) => s.url).sort()).toEqual(['/v1/models', '/v1/models?limit=1']);
    expect(seen.find((s) => s.url === '/v1/models?limit=1')?.auth).toBe(KEY);
    expect(seen.find((s) => s.url === '/v1/models')?.auth).toBe(`Bearer ${KEY}`);
    providerStatus = 401;
    await r.runOnce(new Date(t.getTime() + 300_000));
    const rows = await owner<{ detail: string | null }[]>`select detail from health_checks where check_key in ('anthropic','openai') and state = 'failing'`;
    expect(rows.map((x) => x.detail)).toEqual(['refused: HTTP 401', 'refused: HTTP 401']);
    const all = await owner<{ detail: string | null }[]>`select detail from health_checks`;
    expect(all.some((x) => (x.detail ?? '').includes(KEY))).toBe(false);
    await r.stop();
  });
});

describe('GET /healthz', () => {
  it('answers from the latest rows and a live ping, with states only', async () => {
    const r = await app.inject({ method: 'GET', url: '/healthz' });
    const body = r.json() as { ok: boolean; database: boolean; failing: string[]; checks: { check: string; state: string }[] };
    expect(body.database).toBe(true);
    // The providers' last run above refused, so it is not ok, and says which.
    expect(r.statusCode).toBe(503);
    expect(body.failing.sort()).toEqual(['anthropic', 'openai']);
    expect(body.checks.length).toBe(11);
    expect(r.body).not.toContain('refused: HTTP');
  });
});

// After /healthz, which reads the providers' last run: these runs record their own rows.
describe('the OpenAI-compatible text service (LLM_PROVIDER=compat)', () => {
  const COMPAT_KEY = 'gsk-test-health-compat-NOT-REAL';
  const detailAt = async (at: Date): Promise<string | null | undefined> =>
    (await owner<{ detail: string | null }[]>`select detail from health_checks where check_key = 'llm_compat' and checked_at = ${at}`)[0]?.detail;

  it('is asked for <base>/models with its own key as Bearer, and a refusal fails without the key in the detail', async () => {
    const env = { LLM_BASE_URL: `${origin}/openai/v1/`, LLM_MODEL: 'llama-3.3-70b-versatile', LLM_API_KEY: COMPAT_KEY };
    const r = runner(REDIS_UP, env);
    const t = new Date('2026-11-23T16:00:00Z');
    providerStatus = 200;
    seen.length = 0;
    expect((await r.runOnce(t)).find((x) => x.key === 'llm_compat')).toMatchObject({ state: 'ok' });
    expect(seen).toEqual([{ url: '/openai/v1/models', auth: `Bearer ${COMPAT_KEY}` }]);
    providerStatus = 401;
    const refusedAt = new Date(t.getTime() + 300_000);
    expect((await r.runOnce(refusedAt)).find((x) => x.key === 'llm_compat')).toMatchObject({ state: 'failing' });
    expect(await detailAt(refusedAt)).toBe('refused: HTTP 401');
    const all = await owner<{ detail: string | null }[]>`select detail from health_checks where check_key = 'llm_compat'`;
    expect(all.length).toBeGreaterThan(0);
    expect(all.some((x) => (x.detail ?? '').includes(COMPAT_KEY))).toBe(false);
    await r.stop();
  });

  it('half a setting is not set up, names what is missing, and asks nobody', async () => {
    const r = runner(REDIS_UP, { LLM_BASE_URL: `${origin}/openai/v1`, LLM_API_KEY: COMPAT_KEY });
    const at = new Date('2026-11-23T17:00:00Z');
    seen.length = 0;
    expect((await r.runOnce(at)).find((x) => x.key === 'llm_compat')).toMatchObject({ state: 'not_set_up', incident: null });
    expect(await detailAt(at)).toBe('LLM_MODEL is not set.');
    expect(seen).toEqual([]);
    await r.stop();
  });
});
