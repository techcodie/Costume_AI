/**
 * SIR'S OVERVIEW AND SYSTEM PAGES (0172, 0173; routes/cms-system.ts).
 *
 * Pinned, each against what the database holds:
 *   - the dashboard's tiles equal counts read here, and its latest-activity
 *     list is what people really did;
 *   - his Usage analytics counts a page someone opened under its feature and
 *     their role (the heat map), and every sign-in in Login geography;
 *   - Move to next stage moves a studio's production, audited;
 *   - Notepad usage counts notes and words without ever sending a note's
 *     words, and his Set limit stops the next new note;
 *   - Raise quota lets a studio store past its plan;
 *   - a switch turned off in Settings closes the routes it covers;
 *   - Back up now is a request the backup service sees.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import { limitRefusal } from '../src/billing/state.js';
import { withOrgContext } from '../src/org-context.js';
import { FEATURE_OFF } from '../src/admin/features.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const HOME = 'a7a7a7a7-a7a7-4a7a-8a7a-a7a7a7a7a7a7';
const STUDIO = 'a8a8a8a8-a8a8-4a8a-8a8a-a8a8a8a8a8a8';
const PROJECT = 'a9a9a9a9-a9a9-4a9a-8a9a-a9a9a9a9a9a9';

let app: FastifyInstance;
let owner: postgres.Sql;
const ids = { boss: '', maya: '' };
const as = (k: 'boss' | 'maya', method: 'GET' | 'POST' | 'PUT', url: string, payload?: Record<string, unknown>) => app.inject({
  method, url, headers: { authorization: `Bearer ${app.jwt.sign({ sub: ids[k] })}`, 'x-org-id': k === 'boss' ? HOME : STUDIO, 'user-agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0) Safari/604.1' },
  ...(payload === undefined ? {} : { payload }),
});
const n = async (q: Promise<{ n: string }[]>): Promise<number> => Number((await q)[0]?.n ?? '-1');

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  owner = postgres(OWNER_URL, { max: 2, onnotice: () => {} });
  await owner`insert into orgs (id, org_id, name) values (${HOME}, ${HOME}, 'Platform Home'), (${STUDIO}, ${STUDIO}, 'Maya Studio')`;
  ids.boss = (await owner<{ id: string }[]>`insert into users (email, display_name, is_platform_admin) values ('boss@sys.test', 'Boss', true) returning id`)[0]?.id ?? '';
  ids.maya = (await owner<{ id: string }[]>`insert into users (email, display_name, persona) values ('maya@sys.test', 'Maya Rao', 'designer') returning id`)[0]?.id ?? '';
  await owner`insert into memberships (org_id, user_id, role) values (${HOME}, ${ids.boss}::uuid, 'owner'), (${STUDIO}, ${ids.maya}::uuid, 'owner')`;
  await owner`insert into projects (id, org_id, title, created_by) values (${PROJECT}, ${STUDIO}, 'Saffron Lane', ${ids.maya})`;
  app = await buildServer({ databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 2, storage: TEST_STORAGE, throttle: { trustedProxyHops: 0 }, publicUrl: 'https://studio.example' });
  await app.ready();
}, 120_000);

afterAll(async () => {
  await app?.close();
  await owner?.end({ timeout: 5 });
});

describe('his Dashboard and Usage analytics', () => {
  it('a page Maya opens is in the feed, counted under its feature and her role, and the tiles equal the counts read here', async () => {
    expect((await as('maya', 'POST', '/v1/events/page', { path: '/moodboards/123' })).json()).toEqual({ recorded: true, module: 'Pinterest mood board' });
    const d = (await as('boss', 'GET', '/v1/admin/cms/dashboard')).json() as { users: number; projects: number; features: { l: string; v: number }[]; feed: { user: string; act: string }[] };
    expect(d.users).toBe(await n(owner`select count(*)::text as n from users`));
    expect(d.projects).toBe(1);
    expect(d.features).toEqual([{ l: 'Pinterest mood board', v: 1 }]);
    expect(d.feed[0]).toMatchObject({ user: 'Maya Rao', act: 'Opened Pinterest mood board' });
    const a = (await as('boss', 'GET', '/v1/admin/cms/analytics')).json() as { heat: { f: string; role: string; n: number }[]; devices: { l: string; v: number }[]; features: string[] };
    expect(a.heat).toEqual([{ f: 'Pinterest mood board', role: 'Costume designer', n: 1 }]);
    expect(a.devices).toEqual([{ l: 'Safari · iPhone', v: 1 }]);
    expect(a.features).toContain('Pinterest mood board');
  });

  it('Login geography lists a sign-in with the place on the person’s profile', async () => {
    await owner`update users set country = 'India', state = 'Maharashtra', city = 'Pune' where id = ${ids.maya}`;
    await owner`select app.record_login(${ids.maya}::uuid, true, '49.36.1.2', 'Safari · iPhone')`;
    const r = (await as('boss', 'GET', '/v1/admin/cms/logins?days=7')).json() as { logins: { name: string; country: string; state: string; city: string; ok: boolean; ip: string }[] };
    expect(r.logins).toEqual([expect.objectContaining({ name: 'Maya Rao', country: 'India', state: 'Maharashtra', city: 'Pune', ok: true, ip: '49.36.1.2' })]);
    expect((await as('boss', 'GET', '/v1/admin/cms/logins?days=12')).statusCode).toBe(400);
  });
});

describe('Projects and Notepad', () => {
  it('Move to next stage moves the production and is audited', async () => {
    expect((await as('boss', 'POST', `/v1/admin/cms/projects/${PROJECT}/next-stage`)).json()).toEqual({ status: 'pre_production' });
    expect(await n(owner`select count(*)::text as n from admin_audit where action = 'project.stage' and target_id = ${PROJECT}`)).toBe(1);
    const p = (await as('boss', 'GET', '/v1/admin/cms/projects')).json() as { projects: { title: string; house: string; stage: string }[] };
    expect(p.projects).toEqual([expect.objectContaining({ title: 'Saffron Lane', house: 'Maya Studio', stage: 'Pre-production' })]);
  });

  it('a production’s detail opens, with each character’s first scene of the current script', async () => {
    // 0172 read characters.first_scene_id, dropped by 0033, so every detail answered 500 (0231).
    const script = async (sha: string, age: string) => (await owner<{ id: string }[]>`insert into scripts (org_id, project_id, sha256, source_format, parser_version, created_at)
      values (${STUDIO}, ${PROJECT}, ${sha}, 'fountain', 'test', now() - ${age}::interval) returning id`)[0]?.id ?? '';
    const older = await script('a'.repeat(64), '1 day');
    const current = await script('b'.repeat(64), '0 seconds');
    const scene = async (scriptId: string, index: number, shown: string | null, location: string) => (await owner<{ id: string }[]>`insert into scenes
      (org_id, project_id, script_id, scene_index, order_key, fingerprint, slug_fingerprint, slug_occurrence, slug, location_parts, body, boundary_rule_id, display_number)
      values (${STUDIO}, ${PROJECT}, ${scriptId}, ${index}, ${index + 1}, ${`f-${scriptId}-${index}`}, ${`s-${index}`}, 0, ${`INT. ${location} - DAY`}, ${[location]}, '', 'test', ${shown})
      returning id`)[0]?.id ?? '';
    const oldFirst = await scene(older, 0, '1', 'WAR ROOM');
    await scene(current, 0, '1', 'WAR ROOM');
    const second = await scene(current, 1, '5A', 'ROOFTOP');
    const character = async (name: string) => (await owner<{ id: string }[]>`insert into characters (org_id, project_id, normalized, canonical_name, scene_count)
      values (${STUDIO}, ${PROJECT}, ${name.toLowerCase()}, ${name}, 1) returning id`)[0]?.id ?? '';
    const vesna = await character('VESNA');
    await character('ALEXEI');
    for (const sceneId of [oldFirst, second]) {
      await owner`insert into scene_characters (org_id, scene_id, character_id, cue, speaking, physically_present) values (${STUDIO}, ${sceneId}, ${vesna}, 'VESNA', true, true)`;
    }
    const r = await as('boss', 'GET', `/v1/admin/cms/projects/${PROJECT}`);
    expect(r.statusCode).toBe(200);
    const d = r.json() as { locations: number; characters: { n: string; first: string | null; firstIndex: number | null }[] };
    expect(d.locations).toBe(2);
    // The older script's scene 0 is not the current script's: VESNA first appears in the current one at 5A.
    expect(d.characters).toEqual([
      expect.objectContaining({ n: 'ALEXEI', first: null, firstIndex: null }),
      expect.objectContaining({ n: 'VESNA', first: '5A', firstIndex: 1 }),
    ]);
  });

  it('Notepad usage counts notes and words, sends no note’s words, and his Set limit stops the next note', async () => {
    const note = async () => as('maya', 'POST', '/v1/notes', { title: 'Fitting', body: 'Bring the blue silk' });
    expect((await note()).statusCode).toBe(201);
    const u = (await as('boss', 'GET', '/v1/admin/cms/notepad')).json() as { people: { id: string; notes: number; words: number }[] };
    expect(u.people).toEqual([expect.objectContaining({ id: ids.maya, notes: 1, words: 5 })]);
    expect(JSON.stringify(u)).not.toContain('blue silk');
    expect((await as('boss', 'PUT', `/v1/admin/cms/notepad/${ids.maya}/limit`, { limit: 1 })).statusCode).toBe(200);
    const refused = await note();
    expect(refused.statusCode).toBe(403);
    expect((refused.json() as { error: string }).error).toContain('limit of 1 notes');
  });
});

describe('Storage, Settings and backups', () => {
  it('Raise quota lets a studio keep more than its plan allows — the very check an upload makes', async () => {
    // A Studio-plan studio (20 GB since sir's 10 December file, 0192) already holding 20,500 MB, by 41 org_files rows of
    // 500 MB, the most one file may be. It held 1 GB before, when two rows were enough.
    await owner`insert into org_files (org_id, kind, storage_key, sha256, byte_size, content_type, original_name, created_by)
      select ${STUDIO}::uuid, 'document', 'orgs/' || ${STUDIO}::text || '/projects/org/' || lpad(to_hex(g), 64, 'b'), lpad(to_hex(g), 64, 'b'),
             524288000, 'application/pdf', 'held-' || g || '.pdf', ${ids.maya}::uuid
      from generate_series(1, 41) g`;
    const appSql = postgres(APP_URL, { max: 1, onnotice: () => {} });
    try {
      const check = async (): Promise<unknown> => withOrgContext(appSql, ids.maya, STUDIO, (tx) => limitRefusal(tx, 'storage', 104857600));
      expect(await check()).not.toBeNull();
      expect((await as('boss', 'POST', `/v1/admin/cms/storage/${STUDIO}/quota`, { gb: 5 })).json()).toEqual({ extraGb: 5 });
      expect(await check()).toBeNull();
    } finally {
      await appSql.end({ timeout: 5 });
    }
  });

  it('a switch turned off in Settings closes the routes it covers; Back up now is a request the service sees', async () => {
    expect((await as('boss', 'PUT', '/v1/admin/cms/switches/publicBoards', { on: false })).json()).toEqual({ key: 'publicBoards', on: false });
    const closed = await as('maya', 'GET', '/v1/leads/board');
    expect(closed.statusCode).toBe(503);
    expect((closed.json() as { error: string }).error).toBe(FEATURE_OFF);
    await as('boss', 'PUT', '/v1/admin/cms/switches/publicBoards', { on: true });
    expect((await as('boss', 'POST', '/v1/admin/cms/backups')).statusCode).toBe(200);
    expect((await owner<{ v: boolean }[]>`select app.backup_requested() as v`)[0]?.v).toBe(true);
    const s = (await as('boss', 'GET', '/v1/admin/cms/settings')).json() as { switches: { key: string; on: boolean }[]; backupRequestedAt: string | null };
    expect(s.switches.find((x) => x.key === 'publicBoards')?.on).toBe(true);
    expect(s.backupRequestedAt).not.toBeNull();
  });

  it('a switch under AI pictures is not shown as live while AI pictures is off', async () => {
    type Row = { key: string; name: string; on: boolean; waitsFor: string | null };
    const read = async (key: string): Promise<Row | undefined> =>
      ((await as('boss', 'GET', '/v1/admin/cms/settings')).json() as { switches: Row[] }).switches.find((x) => x.key === key);
    // 0234 starts it off; nothing above it is off, so nothing is waited for.
    expect(await read('aiBoardImages')).toEqual({ key: 'aiBoardImages', name: 'AI pictures from mood-board notes', on: false, waitsFor: null });
    try {
      await as('boss', 'PUT', '/v1/admin/cms/switches/aiBoardImages', { on: true });
      await as('boss', 'PUT', '/v1/admin/cms/switches/aiImages', { on: false });
      expect(await read('aiBoardImages')).toEqual({ key: 'aiBoardImages', name: 'AI pictures from mood-board notes', on: true, waitsFor: 'AI pictures' });
      expect((await read('aiImages'))?.waitsFor).toBeNull();
      await as('boss', 'PUT', '/v1/admin/cms/switches/aiImages', { on: true });
      expect((await read('aiBoardImages'))?.waitsFor).toBeNull();
    } finally {
      await as('boss', 'PUT', '/v1/admin/cms/switches/aiImages', { on: true });
      await as('boss', 'PUT', '/v1/admin/cms/switches/aiBoardImages', { on: false });
    }
  });

  it('the audit log lists every act above with its admin', async () => {
    const a = (await as('boss', 'GET', '/v1/admin/cms/audit')).json() as { entries: { admin: string; action: string }[] };
    expect(a.entries.map((e) => e.action)).toEqual(expect.arrayContaining(['project.stage', 'note_limit.set', 'storage.quota', 'feature.set', 'backup.request']));
    expect(new Set(a.entries.map((e) => e.admin))).toEqual(new Set(['Boss']));
  });
});
