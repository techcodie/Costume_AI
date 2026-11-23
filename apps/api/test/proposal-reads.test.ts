/**
 * UPDATE 5 · PROMPT 13 — the read-only proposal aggregates.
 *
 * Pinned here (13b, "Prepare a proposal" as a picker):
 *   - every production is listed, in the projects list's order, with its type
 *     and house as the studio set them, and where its proposal stands — no
 *     proposal row reads as not started, never as a draft;
 *   - 205 productions come back as 205: the picker is not paged, so none is
 *     dropped past a page;
 *   - another organisation sees none of it.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const ORG = 'e5e5e5e5-e5e5-4e5e-8e5e-e5e5e5e5e5e5';
const OTHER = 'e6e6e6e6-e6e6-4e6e-8e6e-e6e6e6e6e6e6';
const MANY = 'e7e7e7e7-e7e7-4e7e-8e7e-e7e7e7e7e7e7';

let app: FastifyInstance;
let owner: postgres.Sql;
const users: Record<string, string> = {};
const ids: Record<string, string> = {};

const get = (who: string, path: string, org: string) => app.inject({
  method: 'GET', url: path, headers: { authorization: `Bearer ${app.jwt.sign({ sub: users[who] ?? '' })}`, 'x-org-id': org },
});

interface Row { id: string; title: string; typeLabel: string | null; houseName: string | null; proposal: { status: string; sentAt: string | null; decidedAt: string | null } | null }

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  owner = postgres(OWNER_URL, { max: 2, onnotice: () => {} });
  for (const [org, name] of [[ORG, 'Picker Co'], [OTHER, 'Elsewhere Co'], [MANY, 'Many Co']] as const) {
    await owner`insert into orgs (id, org_id, name) values (${org}, ${org}, ${name})`;
  }
  for (const [who, org] of [['designer', ORG], ['outsider', OTHER], ['busy', MANY]] as const) {
    const [u] = await owner<{ id: string }[]>`insert into users (email) values (${`${who}@picker.test`}) returning id`;
    users[who] = u?.id ?? '';
    await owner`insert into memberships (org_id, user_id, role) values (${org}, ${users[who] ?? ''}::uuid, 'designer')`;
  }
  const by = users['designer'] ?? '';
  const [house] = await owner<{ id: string }[]>`insert into production_houses (org_id, name, created_by) values (${ORG}, 'Harbour Pictures', ${by}) returning id`;
  // Created one after another, so the list's order (oldest first) is known.
  for (const [key, title, type, withHouse] of [['none', 'Quiet Reel', null, false], ['draft', 'Monsoon Film', 'feature', true], ['sent', 'Harbour Lights', 'series', false]] as const) {
    const [p] = await owner<{ id: string }[]>`
      insert into projects (org_id, title, content_type, production_house_id, created_at)
      values (${ORG}, ${title}, ${type}, ${withHouse ? house?.id ?? null : null}, now() + ${`${Object.keys(ids).length} seconds`}::interval) returning id`;
    ids[key] = p?.id ?? '';
  }
  await owner`insert into proposals (org_id, project_id, status, created_by) values (${ORG}, ${ids['draft'] ?? ''}, 'draft', ${by})`;
  await owner`insert into proposals (org_id, project_id, status, sent_at, created_by) values (${ORG}, ${ids['sent'] ?? ''}, 'sent', '2026-11-20T10:00:00Z', ${by})`;
  await owner`insert into projects (org_id, title) values (${OTHER}, 'Elsewhere Film')`;
  await owner`insert into projects (org_id, title, created_at)
    select ${MANY}, 'Production ' || lpad(n::text, 3, '0'), now() + (n || ' seconds')::interval from generate_series(1, 205) as n`;
  app = await buildServer({ databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 2, storage: TEST_STORAGE });
  await app.ready();
}, 60_000);

afterAll(async () => {
  await app.close();
  await owner.end();
});

describe('GET /v1/proposals/picker', () => {
  it('lists every production oldest first, with its type, its house and where its proposal stands', async () => {
    const r = await get('designer', '/v1/proposals/picker', ORG);
    expect(r.statusCode, r.body).toBe(200);
    const rows = (r.json() as { productions: Row[] }).productions;
    expect(rows.map((p) => p.id)).toEqual([ids['none'], ids['draft'], ids['sent']]);
    const byId = new Map(rows.map((p) => [p.id, p]));
    expect(byId.get(ids['none'] ?? '')).toEqual({ id: ids['none'], title: 'Quiet Reel', typeLabel: null, houseName: null, proposal: null });
    expect(byId.get(ids['draft'] ?? '')).toEqual({
      id: ids['draft'], title: 'Monsoon Film', typeLabel: 'Feature Film', houseName: 'Harbour Pictures',
      proposal: { status: 'draft', sentAt: null, decidedAt: null },
    });
    expect(byId.get(ids['sent'] ?? '')?.proposal).toEqual({ status: 'sent', sentAt: '2026-11-20T10:00:00.000Z', decidedAt: null });
    expect(byId.get(ids['sent'] ?? '')?.typeLabel).toBe('Series');
  });

  it('answers 205 productions with 205 — it is not paged', async () => {
    const r = await get('busy', '/v1/proposals/picker', MANY);
    expect(r.statusCode).toBe(200);
    const rows = (r.json() as { productions: Row[] }).productions;
    const [n] = await owner<{ n: number }[]>`select count(*)::int as n from projects where org_id = ${MANY}`;
    expect(n?.n).toBe(205);
    expect(rows).toHaveLength(205);
    expect(rows.at(-1)?.title).toBe('Production 205');
  });

  it('another organisation sees only its own', async () => {
    const r = await get('outsider', '/v1/proposals/picker', OTHER);
    expect(r.statusCode).toBe(200);
    const rows = (r.json() as { productions: Row[] }).productions;
    expect(rows.map((p) => p.title)).toEqual(['Elsewhere Film']);
  });
});
