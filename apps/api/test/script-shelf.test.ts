/**
 * UPDATE 5 · PROMPT 13c — the Scripts tab's shelf (preview36 `openScripts`).
 *
 * Pinned here:
 *   - one row per production, in the projects list's order, a production with
 *     no script included (it is offered Upload);
 *   - each script with the parser's own figures and its status, newest first;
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
const ORG = 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1';
const OTHER = 'f2f2f2f2-f2f2-4f2f-8f2f-f2f2f2f2f2f2';

let app: FastifyInstance;
let owner: postgres.Sql;
const users: Record<string, string> = {};
const ids: Record<string, string> = {};

const get = (who: string, org: string) => app.inject({
  method: 'GET', url: '/v1/script-shelf', headers: { authorization: `Bearer ${app.jwt.sign({ sub: users[who] ?? '' })}`, 'x-org-id': org },
});

interface Shelf { productions: { id: string; title: string; typeLabel: string | null; scripts: { id: string; filename: string | null; sourceFormat: string; pageCount: number | null; sceneCount: number | null; status: string; uploadedAt: string }[] }[] }

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  owner = postgres(OWNER_URL, { max: 2, onnotice: () => {} });
  for (const [org, name] of [[ORG, 'Shelf Co'], [OTHER, 'Elsewhere Co']] as const) {
    await owner`insert into orgs (id, org_id, name) values (${org}, ${org}, ${name})`;
  }
  for (const [who, org] of [['designer', ORG], ['outsider', OTHER]] as const) {
    const [u] = await owner<{ id: string }[]>`insert into users (email) values (${`${who}@shelf.test`}) returning id`;
    users[who] = u?.id ?? '';
    await owner`insert into memberships (org_id, user_id, role) values (${org}, ${users[who] ?? ''}::uuid, 'designer')`;
  }
  const [a] = await owner<{ id: string }[]>`insert into projects (org_id, title, content_type) values (${ORG}, 'Monsoon Film', 'feature') returning id`;
  const [b] = await owner<{ id: string }[]>`insert into projects (org_id, title, created_at) values (${ORG}, 'Quiet Reel', now() + interval '1 minute') returning id`;
  ids['film'] = a?.id ?? '';
  ids['reel'] = b?.id ?? '';
  const [old] = await owner<{ id: string }[]>`
    insert into scripts (org_id, project_id, filename, sha256, source_format, parser_version, page_count, scene_count, status, created_at)
    values (${ORG}, ${ids['film'] ?? ''}, 'draft-one.pdf', 'sha-shelf-1', 'pdf', '1.0.0', 4, 15, 'ready', now() - interval '2 days') returning id`;
  const [fresh] = await owner<{ id: string }[]>`
    insert into scripts (org_id, project_id, filename, sha256, source_format, parser_version, page_count, scene_count, status)
    values (${ORG}, ${ids['film'] ?? ''}, 'draft-two.fountain', 'sha-shelf-2', 'fountain', '1.0.0', 3, 9, 'ready') returning id`;
  ids['old'] = old?.id ?? '';
  ids['fresh'] = fresh?.id ?? '';
  const [o] = await owner<{ id: string }[]>`insert into projects (org_id, title) values (${OTHER}, 'Elsewhere Film') returning id`;
  await owner`insert into scripts (org_id, project_id, filename, sha256, source_format, parser_version, page_count, status)
    values (${OTHER}, ${o?.id ?? ''}, 'theirs.pdf', 'sha-shelf-3', 'pdf', '1.0.0', 2, 'ready')`;
  app = await buildServer({ databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 2, storage: TEST_STORAGE });
  await app.ready();
}, 60_000);

afterAll(async () => {
  await app.close();
  await owner.end();
});

describe('GET /v1/script-shelf', () => {
  it('lists every production, each with its scripts newest first and the parser’s own figures', async () => {
    const r = await get('designer', ORG);
    expect(r.statusCode, r.body).toBe(200);
    const shelf = r.json() as Shelf;
    expect(shelf.productions.map((p) => p.id)).toEqual([ids['film'], ids['reel']]);
    const film = shelf.productions.find((p) => p.id === ids['film']);
    expect(film?.typeLabel).toBe('Feature Film');
    expect(film?.scripts.map((s) => s.id)).toEqual([ids['fresh'], ids['old']]);
    expect(film?.scripts.find((s) => s.id === ids['old'])).toMatchObject({
      filename: 'draft-one.pdf', sourceFormat: 'pdf', pageCount: 4, sceneCount: 15, status: 'ready',
    });
    // A production with no script is still a row, so the pane can offer Upload.
    expect(shelf.productions.find((p) => p.id === ids['reel'])?.scripts).toEqual([]);
  });

  it('another organisation sees only its own', async () => {
    const r = await get('outsider', OTHER);
    expect(r.statusCode).toBe(200);
    const shelf = r.json() as Shelf;
    expect(shelf.productions.map((p) => p.title)).toEqual(['Elsewhere Film']);
    expect(shelf.productions[0]?.scripts.map((s) => s.filename)).toEqual(['theirs.pdf']);
  });
});
