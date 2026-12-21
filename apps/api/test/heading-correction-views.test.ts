/**
 * A HEADING CORRECTION IS CARRIED BY EVERY VIEW THAT NAMES A SCENE BY ITS
 * HEADING — on the scene it names, by key, and on no other.
 *
 * The scenes route carried `headingCorrection` from the day it existed. The
 * views below build their own scene rows (a call sheet, a character's
 * appearances, Scene research, the budget, the tailor's breakdown, the
 * summary, search), and until this file each of them printed the script's
 * heading with no mark — a partially applied marker. Each is asked here.
 *
 * The fixture has two scenes under ONE heading, so a view that matched a
 * correction by heading or by position would mark both, or the wrong one. The
 * last test re-parses different bytes so the corrected scene's key goes away:
 * the correction must then be on NO scene of any view, never moved to another.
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
const ORG = 'e2e2e2e2-e2e2-4e2e-8e2e-e2e2e2e2e2e2';
const EMAIL = 'heading-views@test';

/** Two scenes, both `INT. WAR ROOM - NIGHT`, both with ALEXEI. */
const FIRST = 'text-short-excerpt.txt';
/** A revision that rewrites the second scene, so its key goes away. */
const REVISED = 'text-standard.txt';

let app: FastifyInstance;
let owner: postgres.Sql;
let userId = '';
let projectId = '';
let scriptId = '';
let correctedKey = '';
let otherKey = '';

const auth = () => ({ authorization: `Bearer ${app.jwt.sign({ sub: userId })}`, 'x-org-id': ORG });

async function get<T>(url: string): Promise<T> {
  const response = await app.inject({ method: 'GET', url, headers: auth() });
  expect(response.statusCode, `${url}: ${response.body}`).toBe(200);
  return response.json() as T;
}

interface Correction { heading: string; scriptHeading: string; location: { corrected: string } | null; timeOfDay: { corrected: string } | null }
interface ParsedScene { id: string; fingerprint: string; slug: string; headingCorrection: Correction | null }

async function parsedScenes(): Promise<ParsedScene[]> {
  return (await get<{ scenes: ParsedScene[] }>(`/v1/scripts/${scriptId}/scenes?limit=500&projectId=${projectId}`)).scenes;
}

/** A scene's correction, by KEY. A view whose key set does not cover both scenes fails here, not silently. */
function byKey<T extends { headingCorrection?: Correction | null }>(rows: readonly T[], keyOf: (r: T) => string): Map<string, Correction | null> {
  return new Map(rows.map((r) => [keyOf(r), r.headingCorrection ?? null]));
}

function expectOnlyCorrected(found: Map<string, Correction | null>, view: string): void {
  expect(found.has(correctedKey), `${view} lists the corrected scene`).toBe(true);
  expect(found.has(otherKey), `${view} lists the other scene under the same heading`).toBe(true);
  expect(found.get(correctedKey)?.heading, `${view}: the corrected scene carries the correction`).toBe('INT. RADIO ROOM - DAY');
  expect(found.get(otherKey) ?? null, `${view}: the other WAR ROOM scene carries none`).toBeNull();
}

async function store(filename: string): Promise<{ storageKey: string; sha256: string }> {
  const bytes = new Uint8Array(await readFile(path.join(CORPUS, filename)));
  const sha256 = createHash('sha256').update(bytes).digest('hex');
  const presigned = await app.inject({ method: 'POST', url: `/v1/projects/${projectId}/uploads`, headers: auth(), payload: { sha256 } });
  expect(presigned.statusCode, presigned.body).toBe(200);
  const { url, storageKey } = presigned.json() as { url: string; storageKey: string };
  const put = await fetch(url, { method: 'PUT', body: bytes });
  expect(put.ok, `storage PUT failed ${put.status}`).toBe(true);
  return { storageKey, sha256 };
}

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  owner = postgres(OWNER_URL, { max: 2, onnotice: () => {} });
  await owner`insert into orgs (id, org_id, name) values (${ORG}, ${ORG}, 'Heading Views Co')`;
  const [user] = await owner<{ id: string }[]>`insert into users (email) values (${EMAIL}) returning id`;
  userId = user?.id ?? '';
  await owner`insert into memberships (org_id, user_id, role) values (${ORG}, ${userId}::uuid, 'designer')`;
  const [project] = await owner<{ id: string }[]>`insert into projects (org_id, title) values (${ORG}, 'Heading Views') returning id`;
  projectId = project?.id ?? '';

  app = await buildServer({ databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 1, storage: TEST_STORAGE });
  await app.ready();

  const { sha256 } = await store(FIRST);
  const created = await app.inject({
    method: 'POST', url: `/v1/projects/${projectId}/scripts`,
    headers: { ...auth(), 'idempotency-key': 'heading-views-1' }, payload: { sha256, filename: 'SCRIPT-A.txt' },
  });
  expect(created.statusCode, created.body).toBe(202);
  scriptId = created.json().scriptId as string;

  const all = await parsedScenes();
  expect(all.length, `${FIRST} must have two scenes for anything below to mean something`).toBe(2);
  expect(all[0]?.slug, 'both scenes share one heading').toBe(all[1]?.slug);
  // Correct one of them by its row, and from then on name both by KEY.
  const target = all[1];
  const response = await app.inject({
    method: 'POST', url: `/v1/scripts/${scriptId}/operations?projectId=${projectId}`, headers: auth(),
    payload: { kind: 'correct_heading', sceneId: target?.id, intExt: 'INT', location: 'radio room', timeOfDay: 'DAY' },
  });
  expect(response.statusCode, response.body).toBe(201);
  correctedKey = (response.json() as { operation: { body: { sceneKey: string } } }).operation.body.sceneKey;
  const other = all.find((s) => `p:${s.fingerprint}` !== correctedKey);
  otherKey = other === undefined ? '' : `p:${other.fingerprint}`;
  expect(otherKey).not.toBe('');
}, 180_000);

afterAll(async () => {
  await app?.close();
  await owner?.end({ timeout: 5 });
});

describe('every view that names a scene by its heading carries the correction on its own scene', () => {
  it('a character\'s appearances — read from scene rows, matched by the key each derives', async () => {
    const roster = await get<{ characters: { id: string; canonicalName: string }[] }>(`/v1/projects/${projectId}/characters`);
    const alexei = roster.characters.find((c) => c.canonicalName === 'ALEXEI');
    expect(alexei, 'ALEXEI is in both scenes').toBeDefined();
    const detail = await get<{ appearances: { sceneKey: string; slug: string; headingCorrection?: Correction | null }[] }>(
      `/v1/characters/${alexei?.id ?? ''}?projectId=${projectId}`);
    expectOnlyCorrected(byKey(detail.appearances, (a) => a.sceneKey), 'appearances');
    expect(detail.appearances.every((a) => a.slug === 'INT. WAR ROOM - NIGHT'), 'the script heading is left as the slug').toBe(true);
  });

  it('a schedule\'s labels and a call sheet: the label says corrected, the sheet carries the correction', async () => {
    const options = await get<{ scenes: { key: string; label: string }[] }>(`/v1/schedule/options?projectId=${projectId}`);
    const label = new Map(options.scenes.map((s) => [s.key, s.label]));
    expect(label.get(correctedKey)).toBe('INT. RADIO ROOM - DAY (corrected)');
    expect(label.get(otherKey) ?? '', 'the other scene is labelled by the script, unmarked').not.toContain('corrected');

    const day = await app.inject({
      method: 'POST', url: '/v1/schedule/events', headers: auth(),
      payload: { projectId, kind: 'shoot', date: '2027-01-07', scenes: [otherKey, correctedKey] },
    });
    expect(day.statusCode, day.body).toBe(201);
    const sheet = await get<{ scenes: { key: string; label: string; intExt: string | null; timeOfDay: string | null; headingCorrection?: Correction | null }[] }>(
      `/v1/call-sheets/${(day.json() as { id: string }).id}`);
    expectOnlyCorrected(byKey(sheet.scenes, (s) => s.key), 'call sheet');
    const mine = sheet.scenes.find((s) => s.key === correctedKey);
    expect(mine?.timeOfDay, 'the script\'s time is left beside the correction').toBe('NIGHT');
    expect(mine?.label).toBe('INT. RADIO ROOM - DAY (corrected)');
  });

  it('Scene research and the Look studio', async () => {
    const sr = await get<{ scenes: { key: string; label: string; headingCorrection?: Correction | null }[] }>(
      `/v1/scene-research?projectId=${projectId}&script=${scriptId}`);
    expectOnlyCorrected(byKey(sr.scenes, (s) => s.key), 'scene research');
    expect(sr.scenes.find((s) => s.key === correctedKey)?.label).toBe('INT. RADIO ROOM - DAY (corrected)');

    const ls = await get<{ scenes: { key: string; headingCorrection?: Correction | null }[] }>(
      `/v1/look-studio?projectId=${projectId}&script=${scriptId}`);
    expectOnlyCorrected(byKey(ls.scenes, (s) => s.key), 'look studio');
  });

  it('the budget workspace, and the split control\'s scenes', async () => {
    const ws = await get<{ scenes: { key: string; headingCorrection?: Correction | null }[] }>(`/v1/projects/${projectId}/budget-workspace`);
    expectOnlyCorrected(byKey(ws.scenes, (s) => s.key), 'budget workspace');

    const budget = await get<{ costumes: { scenes: { key: string; headingCorrection?: Correction | null }[] }[] }>(
      `/v1/scripts/${scriptId}/budget?projectId=${projectId}`);
    const spanning = budget.costumes.flatMap((c) => c.scenes);
    expect(spanning.length, 'some costume is worn in these scenes').toBeGreaterThan(0);
    // A costume's scenes are keyed by row id here (`sceneRowIds`), so only the correction's VALUE is asserted.
    const marked = spanning.filter((s) => (s.headingCorrection ?? null) !== null);
    expect(marked.length, 'a costume worn in the corrected scene carries its correction').toBeGreaterThan(0);
    expect(marked.every((s) => s.headingCorrection?.heading === 'INT. RADIO ROOM - DAY')).toBe(true);
    expect(spanning.length - marked.length, 'and the other scene stays unmarked').toBeGreaterThan(0);
  });

  it('the tailor tabs\' breakdown', async () => {
    const tb = await get<{ scenes: { key: string; headingCorrection?: Correction | null }[] }>(`/v1/projects/${projectId}/tailor-breakdown`);
    expectOnlyCorrected(byKey(tb.scenes, (s) => s.key), 'tailor breakdown');
  });

  it('the summary: per-scene shoot time, and a count of the headings its tallies read as the script does', async () => {
    // The route answers `{ summary }`, as it always has.
    const { summary } = await get<{ summary: { breakdown: { headingsCorrected: number }; shootTime: { scenes: { headingCorrection?: Correction | null }[] } } }>(
      `/v1/scripts/${scriptId}/summary?projectId=${projectId}`);
    expect(summary.breakdown.headingsCorrected).toBe(1);
    const marked = summary.shootTime.scenes.filter((s) => (s.headingCorrection ?? null) !== null);
    expect(summary.shootTime.scenes.length).toBe(2);
    expect(marked.length).toBe(1);
    expect(marked[0]?.headingCorrection?.heading).toBe('INT. RADIO ROOM - DAY');
  });

  it('search names the corrected scene as corrected, by its key', async () => {
    const found = await get<{ groups: { kind: string; items: { id: string; label: string }[] }[] }>(
      `/v1/search?q=WAR%20ROOM&kinds=scene&projectId=${projectId}`);
    const items = found.groups.find((g) => g.kind === 'scene')?.items ?? [];
    const label = new Map(items.map((i) => [i.id, i.label]));
    expect(label.get(correctedKey) ?? '').toContain('INT. RADIO ROOM - DAY (corrected)');
    expect(label.get(otherKey) ?? '').toContain('INT. WAR ROOM - NIGHT');
    expect(label.get(otherKey) ?? '').not.toContain('corrected');
  });

  it('a correction on a MERGED scene reaches the row whose heading it is, in appearances and search — and no other row', async () => {
    const post = async (payload: Record<string, unknown>): Promise<number> => {
      const response = await app.inject({ method: 'POST', url: `/v1/scripts/${scriptId}/operations?projectId=${projectId}`, headers: auth(), payload });
      expect(response.statusCode, response.body).toBe(201);
      return (response.json() as { operation: { seq: number } }).operation.seq;
    };
    const [first, second] = await parsedScenes();
    const firstKey = `p:${first?.fingerprint ?? ''}`;
    const secondKey = `p:${second?.fingerprint ?? ''}`;
    expect(secondKey, 'the second WAR ROOM scene is the one corrected above').toBe(correctedKey);
    // Merged, the scene's heading is the FIRST one's; then a person corrects the merged scene (an m: key).
    const merged = await post({ kind: 'merge', sceneIds: [first?.id, second?.id] });
    const mergedScene = (await parsedScenes()).find((s) => s.id.startsWith('m:'));
    expect(mergedScene, 'the breakdown holds the merged scene').toBeDefined();
    const fixed = await post({ kind: 'correct_heading', sceneId: mergedScene?.id, intExt: 'INT', location: 'signal room', timeOfDay: 'DUSK' });
    try {
      const roster = await get<{ characters: { id: string; canonicalName: string }[] }>(`/v1/projects/${projectId}/characters`);
      const alexei = roster.characters.find((c) => c.canonicalName === 'ALEXEI');
      const detail = await get<{ appearances: { sceneKey: string; headingCorrection?: Correction | null }[] }>(
        `/v1/characters/${alexei?.id ?? ''}?projectId=${projectId}`);
      const rows = byKey(detail.appearances, (a) => a.sceneKey);
      expect(rows.get(firstKey)?.heading, 'the row whose heading the merged scene carries shows its correction').toBe('INT. SIGNAL ROOM - DUSK');
      expect(rows.get(firstKey)?.scriptHeading, 'and the script heading beside it is that row\'s own').toBe('INT. WAR ROOM - NIGHT');
      expect(rows.has(secondKey), 'the later part is still listed').toBe(true);
      expect(rows.get(secondKey) ?? null, 'the later part\'s heading is text inside the merged scene: unmarked').toBeNull();

      const found = await get<{ groups: { kind: string; items: { id: string; label: string }[] }[] }>(
        `/v1/search?q=WAR%20ROOM&kinds=scene&projectId=${projectId}`);
      const label = new Map((found.groups.find((g) => g.kind === 'scene')?.items ?? []).map((i) => [i.id, i.label]));
      expect(label.get(firstKey) ?? '').toContain('INT. SIGNAL ROOM - DUSK (corrected)');
      expect(label.get(secondKey) ?? '').toContain('INT. WAR ROOM - NIGHT');
      expect(label.get(secondKey) ?? '').not.toContain('corrected');
    } finally {
      // Taken back in reverse, so the tests below see the one correction they were written for.
      await post({ kind: 'undo', undoes: fixed });
      await post({ kind: 'undo', undoes: merged });
    }
  });

  it('ORPHANED by a revision: on no scene of any view — never moved to the scene beside it', async () => {
    const { storageKey } = await store(REVISED);
    await owner`update scripts set storage_key = ${storageKey} where id = ${scriptId}::uuid`;
    const reparse = await app.inject({
      method: 'PATCH', url: `/v1/scripts/${scriptId}/reparse?projectId=${projectId}`, headers: auth(), payload: {},
    });
    expect(reparse.statusCode, reparse.body).toBe(200);
    const all = await parsedScenes();
    expect(all.some((s) => `p:${s.fingerprint}` === correctedKey), 'the revision rewrote the corrected scene').toBe(false);
    expect(all.length, 'the revision has scenes to move a correction onto').toBeGreaterThan(2);

    const none = (rows: readonly { headingCorrection?: Correction | null }[], view: string): void => {
      expect(rows.length, `${view} lists scenes`).toBeGreaterThan(0);
      expect(rows.filter((r) => (r.headingCorrection ?? null) !== null), `${view}: no scene carries the orphaned correction`).toEqual([]);
    };
    none((await get<{ scenes: { headingCorrection?: Correction | null }[] }>(`/v1/scene-research?projectId=${projectId}&script=${scriptId}`)).scenes, 'scene research');
    none((await get<{ scenes: { headingCorrection?: Correction | null }[] }>(`/v1/projects/${projectId}/budget-workspace`)).scenes, 'budget workspace');
    none((await get<{ scenes: { headingCorrection?: Correction | null }[] }>(`/v1/projects/${projectId}/tailor-breakdown`)).scenes, 'tailor breakdown');
    const options = await get<{ scenes: { label: string }[] }>(`/v1/schedule/options?projectId=${projectId}`);
    expect(options.scenes.filter((s) => s.label.includes('corrected')), 'no schedule label says corrected').toEqual([]);
    const roster = await get<{ characters: { id: string; canonicalName: string }[] }>(`/v1/projects/${projectId}/characters`);
    for (const c of roster.characters) {
      const detail = await get<{ appearances: { headingCorrection?: Correction | null }[] }>(`/v1/characters/${c.id}?projectId=${projectId}`);
      expect(detail.appearances.filter((a) => (a.headingCorrection ?? null) !== null), `${c.canonicalName}'s appearances carry none`).toEqual([]);
    }
  }, 180_000);
});
