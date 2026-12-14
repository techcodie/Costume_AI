/**
 * SIR'S 14 DECEMBER SCRIPTS PAGE (0205; routes/cms-scripts.ts).
 *
 * Pinned, each against what the database holds:
 *   - every studio's scripts are listed, newest first, numbered in upload
 *     order within their production, with the uploader from the parse event
 *     and the characters the parser found in that script's own scenes;
 *   - a parse with warnings Needs review until Mark reviewed, which is
 *     audited and refused a second time;
 *   - Download hands out a link to the stored bytes, audited, and says so
 *     plainly when no file was stored;
 *   - an admin whose role lacks Users is refused, by the server;
 *   - the sidebar's figure is the number of scripts.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import { createS3Storage } from '../src/storage.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const HOME = 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1';
const NORTH = 'b2b2b2b2-b2b2-4b2b-8b2b-b2b2b2b2b2b2';
const SOUTH = 'b3b3b3b3-b3b3-4b3b-8b3b-b3b3b3b3b3b3';
const FP = (n: number): string => `${'b'.repeat(31)}${n}`;

let app: FastifyInstance;
let owner: postgres.Sql;
const ids = { boss: '', editor: '', maya: '', ravi: '', north: '', south: '', v1: '', v2: '', processing: '', bare: '' };
const as = (k: 'boss' | 'editor', method: 'GET' | 'POST', url: string) => app.inject({
  method, url, headers: { authorization: `Bearer ${app.jwt.sign({ sub: ids[k] })}`, 'x-org-id': HOME },
});
const one = async (q: Promise<{ id: string }[]>): Promise<string> => (await q)[0]?.id ?? '';
const n = async (q: Promise<{ n: string }[]>): Promise<number> => Number((await q)[0]?.n ?? '-1');

interface Row { id: string; pid: string; project: string; house: string; by: string | null; file: string; fmt: string; pages: number | null; ver: number; versions: number; latest: boolean; chars: number; scenes: number | null; status: string; hasFile: boolean }

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  owner = postgres(OWNER_URL, { max: 2, onnotice: () => {} });
  await owner`insert into orgs (id, org_id, name) values (${HOME}, ${HOME}, 'Platform Home'), (${NORTH}, ${NORTH}, 'North Pictures'), (${SOUTH}, ${SOUTH}, 'South Studio')`;
  ids.boss = await one(owner`insert into users (email, display_name, is_platform_admin) values ('boss@scripts.test', 'Boss', true) returning id`);
  ids.editor = await one(owner`insert into users (email, display_name, is_platform_admin) values ('editor@scripts.test', 'Editor', true) returning id`);
  await owner`update users set admin_role = 'content_manager' where id = ${ids.editor}`;
  ids.maya = await one(owner`insert into users (email, display_name, persona) values ('maya@scripts.test', 'Maya Rao', 'production') returning id`);
  ids.ravi = await one(owner`insert into users (email, display_name, persona) values ('ravi@scripts.test', 'Ravi Iyer', 'designer') returning id`);
  await owner`insert into memberships (org_id, user_id, role) values (${HOME}, ${ids.boss}, 'owner'), (${HOME}, ${ids.editor}, 'admin'), (${NORTH}, ${ids.maya}, 'owner'), (${SOUTH}, ${ids.ravi}, 'owner')`;
  ids.north = await one(owner`insert into projects (org_id, title, created_by) values (${NORTH}, 'Night Train', ${ids.maya}) returning id`);
  ids.south = await one(owner`insert into projects (org_id, title, created_by) values (${SOUTH}, 'Harbour Lights', ${ids.ravi}) returning id`);
  await owner`insert into projects (org_id, title, created_by) values (${SOUTH}, 'Nothing Yet', ${ids.ravi})`;

  const storage = createS3Storage(TEST_STORAGE);
  const key1 = `orgs/${NORTH}/projects/${ids.north}/${'1'.repeat(64)}`;
  const key2 = `orgs/${NORTH}/projects/${ids.north}/${'2'.repeat(64)}`;
  await storage.put(key1, new TextEncoder().encode('first draft bytes'), 'application/pdf');
  await storage.put(key2, new TextEncoder().encode('second draft bytes'), 'application/pdf');
  ids.v1 = await one(owner`insert into scripts (org_id, project_id, filename, mime, sha256, storage_key, source_format, parser_version, page_count, scene_count, status, created_at)
    values (${NORTH}, ${ids.north}, 'night-train-draft-1.pdf', 'application/pdf', ${'1'.repeat(64)}, ${key1}, 'pdf', '1.0.0', 90, 40, 'ready', now() - interval '3 days') returning id`);
  ids.v2 = await one(owner`insert into scripts (org_id, project_id, filename, mime, sha256, storage_key, source_format, parser_version, page_count, scene_count, status, warnings, created_at)
    values (${NORTH}, ${ids.north}, 'night-train-draft-2.pdf', 'application/pdf', ${'2'.repeat(64)}, ${key2}, 'pdf', '1.0.0', 96, 2, 'ready',
      ${owner.json([{ code: 'low_margin_confidence', severity: 'info', message: 'margins were not trustworthy' }])}, now() - interval '1 day') returning id`);
  ids.processing = await one(owner`insert into scripts (org_id, project_id, filename, sha256, source_format, parser_version, status, created_at)
    values (${SOUTH}, ${ids.south}, 'harbour.fdx', ${'3'.repeat(64)}, 'fdx', '1.0.0', 'parsing', now() - interval '2 hours') returning id`);
  await owner`insert into script_parse_events (org_id, project_id, script_id, kind, parser_version_after, scene_count_after, created_by)
    values (${NORTH}, ${ids.north}, ${ids.v2}, 'parse', '1.0.0', 2, ${ids.maya})`;
  // Two of the project's three characters speak in the second draft's scenes; the third only in the first draft.
  const ch = async (name: string): Promise<string> => one(owner`insert into characters (org_id, project_id, normalized, canonical_name) values (${NORTH}, ${ids.north}, ${name}, ${name}) returning id`);
  const vesna = await ch('VESNA');
  const dragutin = await ch('DRAGUTIN MILOSAVLJEVIC');
  const alexei = await ch('ALEXEI');
  const scene = async (script: string, i: number): Promise<string> => one(owner`
    insert into scenes (org_id, project_id, script_id, scene_index, order_key, fingerprint, slug_fingerprint, slug_occurrence, slug, location_parts, body, boundary_rule_id)
    values (${NORTH}, ${ids.north}, ${script}, ${i}, ${String(i + 1)}, ${FP(i)}, ${`s${i}`}, 0, ${`INT. ROOM ${i} - DAY`}, ${owner.array(['ROOM'])}, 'body', 'slug.intext.v1') returning id`);
  const a = await scene(ids.v2, 0);
  const b = await scene(ids.v2, 1);
  const old = await scene(ids.v1, 0);
  for (const [s, c] of [[a, vesna], [a, dragutin], [b, vesna], [old, alexei]] as const) {
    await owner`insert into scene_characters (org_id, scene_id, character_id, cue, speaking, physically_present) values (${NORTH}, ${s}, ${c}, 'VESNA', true, true)`;
  }
  app = await buildServer({ databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 2, storage: TEST_STORAGE, throttle: { trustedProxyHops: 0 }, publicUrl: 'https://studio.example' });
  await app.ready();
}, 120_000);

afterAll(async () => {
  await app?.close();
  await owner?.end({ timeout: 5 });
});

const list = async (): Promise<{ projects: number; scripts: Row[] }> => (await as('boss', 'GET', '/v1/admin/cms/scripts')).json() as { projects: number; scripts: Row[] };

describe('his Scripts page', () => {
  it('lists every studio’s scripts newest first, numbered in upload order within their production', async () => {
    const r = await list();
    expect(r.projects).toBe(3);
    expect(r.scripts.map((s) => s.id)).toEqual([ids.processing, ids.v2, ids.v1]);
    const byId = new Map(r.scripts.map((s) => [s.id, s]));
    expect(byId.get(ids.v1)).toMatchObject({ project: 'Night Train', house: 'North Pictures', ver: 1, versions: 2, latest: false, status: 'Superseded', fmt: 'PDF', pages: 90, hasFile: true });
    expect(byId.get(ids.v2)).toMatchObject({ ver: 2, versions: 2, latest: true, status: 'Needs review', by: 'Maya Rao', chars: 2, scenes: 2 });
    expect(byId.get(ids.processing)).toMatchObject({ house: 'South Studio', ver: 1, latest: true, status: 'Processing', fmt: 'Final Draft', by: null, hasFile: false, chars: 0 });
    // The first draft's own scenes name one character, not the project's three.
    expect(byId.get(ids.v1)?.chars).toBe(1);
  });

  it('Mark reviewed turns Needs review into Breakdown ready, once, audited', async () => {
    expect((await as('boss', 'POST', `/v1/admin/cms/scripts/${ids.v2}/review`)).json()).toEqual({ status: 'Breakdown ready' });
    expect((await list()).scripts.find((s) => s.id === ids.v2)?.status).toBe('Breakdown ready');
    expect(await n(owner`select count(*)::text as n from admin_audit where action = 'script.review' and target_kind = 'script' and target_id = ${ids.v2} and actor_user_id = ${ids.boss}`)).toBe(1);
    const again = await as('boss', 'POST', `/v1/admin/cms/scripts/${ids.v2}/review`);
    expect(again.statusCode).toBe(400);
    expect(again.json()).toEqual({ error: 'This script does not need a review.' });
    expect((await as('boss', 'POST', `/v1/admin/cms/scripts/${ids.v1}/review`)).statusCode).toBe(400);
  });

  it('Download links to the stored original, audited; a script with no stored file says so', async () => {
    const r = await as('boss', 'GET', `/v1/admin/cms/scripts/${ids.v1}/file`);
    expect(r.statusCode).toBe(200);
    const body = r.json() as { url: string; name: string };
    expect(body.name).toBe('night-train-draft-1.pdf');
    expect(await (await fetch(body.url)).text()).toBe('first draft bytes');
    expect(await n(owner`select count(*)::text as n from admin_audit where action = 'script.download' and target_id = ${ids.v1}`)).toBe(1);
    const none = await as('boss', 'GET', `/v1/admin/cms/scripts/${ids.processing}/file`);
    expect(none.statusCode).toBe(404);
    expect(none.json()).toEqual({ error: 'No original file was stored for this script.' });
    expect((await as('boss', 'GET', '/v1/admin/cms/scripts/00000000-0000-4000-8000-000000000000/file')).statusCode).toBe(404);
  });

  it('an admin whose role lacks Users is refused by the server, and nothing is audited for them', async () => {
    for (const [method, url] of [['GET', '/v1/admin/cms/scripts'], ['GET', `/v1/admin/cms/scripts/${ids.v2}/file`], ['POST', `/v1/admin/cms/scripts/${ids.v1}/review`]] as const) {
      const r = await as('editor', method, url);
      expect(r.statusCode).toBe(403);
      expect(r.json()).toEqual({ error: 'Your admin role does not include Users.' });
    }
    expect(await n(owner`select count(*)::text as n from admin_audit where actor_user_id = ${ids.editor}`)).toBe(0);
  });

  it('the sidebar counts every script, and the top bar finds one by its file name', async () => {
    const c = (await as('boss', 'GET', '/v1/admin/cms/counts')).json() as { counts: Record<string, number> };
    expect(c.counts['scripts']).toBe(await n(owner`select count(*)::text as n from scripts`));
    const s = (await as('boss', 'GET', '/v1/admin/cms/search?q=harbour.fdx')).json() as { hits: { kind: string; page: string; id: string }[] };
    expect(s.hits).toContainEqual(expect.objectContaining({ kind: 'Scripts', page: 'scripts', id: ids.processing }));
  });
});
