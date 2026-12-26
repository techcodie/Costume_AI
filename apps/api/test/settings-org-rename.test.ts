/**
 * RENAMING AN ORGANISATION CANNOT CREATE ONE — the claim no-signup's exemption
 * rests on.
 *
 * `no-signup.test.ts` reads Fastify's route table and refuses any write whose
 * path suggests it brings a user or a tenant into existence.
 * `PATCH /v1/settings/org` matches that path shape and is exempt, because a
 * rename is an UPDATE of the row the caller is already in.
 *
 * That exemption is only sound while the rename really cannot insert, and a
 * route table cannot say so — it knows methods and paths, not SQL. So the
 * claim is asserted here, against the database, in the only form that cannot
 * be talked out of disagreeing: COUNT THE ORGANISATIONS EITHER SIDE.
 *
 * A test that only checked the rename worked would pass against a handler
 * written as an upsert.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const ORG_A = 'a5a5a5a5-a5a5-4a5a-8a5a-a5a5a5a5a5a5';
const ORG_B = 'b5b5b5b5-b5b5-4b5b-8b5b-b5b5b5b5b5b5';

let app: FastifyInstance;
let owner: postgres.Sql;
let userA = '';
let userB = '';

const auth = (user: string, org: string) => ({
  authorization: `Bearer ${app.jwt.sign({ sub: user })}`,
  'x-org-id': org,
});

async function orgCount(): Promise<number> {
  const [row] = await owner<{ n: string }[]>`select count(*)::text as n from orgs`;
  return Number(row?.n ?? '0');
}

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  owner = postgres(OWNER_URL, { max: 2, onnotice: () => {} });

  for (const [org, label, email] of [
    [ORG_A, 'Alpha Pictures', 'rename-a@test'],
    [ORG_B, 'Beta Pictures', 'rename-b@test'],
  ] as const) {
    await owner`insert into orgs (id, org_id, name) values (${org}, ${org}, ${label})`;
    const [u] = await owner<{ id: string }[]>`
      insert into users (email) values (${email}) returning id`;
    const id = u?.id ?? '';
    expect(id, `no user for ${label}`).not.toBe('');
    await owner`insert into memberships (org_id, user_id, role)
                values (${org}, ${id}::uuid, 'designer')`;
    if (org === ORG_A) userA = id; else userB = id;
  }

  app = await buildServer({
    databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 1, storage: TEST_STORAGE,
  });
  await app.ready();
}, 120_000);

afterAll(async () => {
  await app?.close();
  await owner?.end({ timeout: 5 });
});

describe('the organisation rename', () => {
  it('renames the caller’s own organisation', async () => {
    const r = await app.inject({
      method: 'PATCH', url: '/v1/settings/org', headers: auth(userA, ORG_A),
      payload: { name: 'Sunflower Atelier' },
    });
    expect(r.statusCode, r.body).toBe(200);
    expect((r.json().org as { name: string }).name).toBe('Sunflower Atelier');
  });

  /**
   * THE ASSERTION THE EXEMPTION RESTS ON. An upsert would satisfy the test
   * above and fail this one.
   */
  it('does not change how many organisations exist', async () => {
    const before = await orgCount();
    expect(before, 'no organisations to count — the assertion would be vacuous')
      .toBeGreaterThan(0);

    const r = await app.inject({
      method: 'PATCH', url: '/v1/settings/org', headers: auth(userA, ORG_A),
      payload: { name: 'Renamed Again' },
    });
    expect(r.statusCode, r.body).toBe(200);

    expect(await orgCount(), 'the rename created an organisation').toBe(before);
  });

  /**
   * CROSS-TENANT, AT THE HTTP TIER. A rename is scoped by `membership.orgId`
   * and by RLS, so it cannot reach another tenant's row even with a valid
   * token — and the other org's name is read back to prove nothing moved.
   */
  it('cannot rename another organisation', async () => {
    const [b] = await owner<{ name: string }[]>`select name from orgs where id = ${ORG_B}::uuid`;
    expect(b?.name).toBe('Beta Pictures');

    const r = await app.inject({
      method: 'PATCH', url: '/v1/settings/org', headers: auth(userA, ORG_A),
      payload: { name: 'Hostile Takeover' },
    });
    expect(r.statusCode, r.body).toBe(200);

    const [after] = await owner<{ name: string }[]>`
      select name from orgs where id = ${ORG_B}::uuid`;
    expect(after?.name, 'org A’s rename reached org B').toBe('Beta Pictures');
  });

  /**
   * AND A MEMBER OF B CANNOT BORROW A'S ORG HEADER. The token says who; the
   * header says which org. A valid token for B presented with A's org id must
   * be refused, or the header is an authorisation bypass.
   */
  it('refuses a caller whose token has no membership in the org header', async () => {
    const r = await app.inject({
      method: 'PATCH', url: '/v1/settings/org', headers: auth(userB, ORG_A),
      payload: { name: 'Borrowed Header' },
    });
    expect([401, 403, 404], `expected a refusal, got ${r.statusCode}: ${r.body}`)
      .toContain(r.statusCode);

    const [a] = await owner<{ name: string }[]>`select name from orgs where id = ${ORG_A}::uuid`;
    expect(a?.name, 'a cross-org header change was applied').not.toBe('Borrowed Header');
  });
});

describe('GET /v1/settings names the AI services and models in use — names only', () => {
  const VARS = [
    'LLM_PROVIDER', 'LLM_BASE_URL', 'LLM_MODEL', 'LLM_API_KEY', 'LLM_VISION_MODEL', 'LLM_PRICE_INPUT_PER_MTOK', 'LLM_PRICE_OUTPUT_PER_MTOK',
    'BREAKDOWN_PROVIDER', 'OPENAI_MODEL', 'IMAGE_PROVIDER', 'CLOUDFLARE_ACCOUNT_ID', 'CLOUDFLARE_AI_TOKEN', 'CLOUDFLARE_IMAGE_MODEL',
    'TRANSCRIBE_PROVIDER', 'TRANSCRIBE_BASE_URL', 'TRANSCRIBE_MODEL', 'TRANSCRIBE_API_KEY',
  ] as const;

  it('on free keys: the compatible text service by host and model, Cloudflare pictures, another speech service — never a key', async () => {
    const saved = Object.fromEntries(VARS.map((k) => [k, process.env[k]]));
    for (const k of VARS) delete process.env[k];
    Object.assign(process.env, {
      LLM_PROVIDER: 'compat', LLM_BASE_URL: 'https://generativelanguage.googleapis.com/v1beta/openai', LLM_MODEL: 'gemini-2.5-flash',
      LLM_API_KEY: 'settings-test-llm-key-NOT-REAL', LLM_VISION_MODEL: 'gemini-2.5-flash',
      IMAGE_PROVIDER: 'cloudflare', CLOUDFLARE_ACCOUNT_ID: 'acct-settings-test', CLOUDFLARE_AI_TOKEN: 'settings-test-cf-token-NOT-REAL',
      TRANSCRIBE_BASE_URL: 'https://api.groq.com/openai/v1', TRANSCRIBE_MODEL: 'whisper-large-v3-turbo', TRANSCRIBE_API_KEY: 'settings-test-stt-key-NOT-REAL',
    });
    try {
      const r = await app.inject({ method: 'GET', url: '/v1/settings', headers: auth(userA, ORG_A) });
      expect(r.statusCode, r.body).toBe(200);
      const body = r.json() as Record<string, unknown>;
      expect(body['llm']).toMatchObject({
        provider: 'compat', fake: false, model: 'gemini-2.5-flash',
        compat: { host: 'generativelanguage.googleapis.com', model: 'gemini-2.5-flash', visionModel: 'gemini-2.5-flash', priced: false, missing: [] },
        breakdown: null,
      });
      // The script breakdown sent somewhere else is named, by service and model.
      process.env['BREAKDOWN_PROVIDER'] = 'openai';
      const split = (await app.inject({ method: 'GET', url: '/v1/settings', headers: auth(userA, ORG_A) })).json() as { llm: unknown };
      expect(split.llm).toMatchObject({ provider: 'compat', breakdown: { provider: 'openai', model: 'gpt-6-luna' } });
      expect(body['images']).toEqual({ provider: 'cloudflare', model: '@cf/black-forest-labs/flux-1-schnell', problem: null });
      expect(body['transcription']).toEqual({ provider: 'compat', model: 'whisper-large-v3-turbo', ready: true, problem: null });
      for (const secret of ['settings-test-llm-key-NOT-REAL', 'settings-test-cf-token-NOT-REAL', 'settings-test-stt-key-NOT-REAL', 'acct-settings-test', '/v1beta/openai']) {
        expect(r.body).not.toContain(secret);
      }
    } finally {
      for (const k of VARS) {
        const was = saved[k];
        if (was === undefined) delete process.env[k];
        else process.env[k] = was;
      }
    }
  });
});
