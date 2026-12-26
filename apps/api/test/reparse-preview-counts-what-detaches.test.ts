/**
 * THE RE-PARSE PREVIEW NAMES EVERYTHING THAT WOULD DETACH, AND THE RE-PARSE AGREES.
 *
 * A parser that reads a scene's TEXT differently changes the scene's identity
 * while the scene stays where it was. The re-parse still pairs the two, by
 * heading or by place, so nothing is "dropped" — and the preview used to count
 * only what hung off dropped scenes. It said nothing would be lost while every
 * saved analysis in the script was about to stop showing.
 *
 * So the preview's numbers are held here against what the read path stops
 * showing after the real re-parse, not against another count of the same kind.
 */
import { createHash } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import type { ReparsePreview } from '../src/reparse-preview.js';
import { ensureBucket } from '../src/storage.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';

const ORG = 'd7d7d7d7-dddd-4ddd-8ddd-dddddddddddd';

/** Five scenes, the first with nothing garbled in it; and the same five as a later parser reads them. */
const garble = (s: string): string => s.replaceAll('A', '@');
const FIRST = 'INT. WAR ROOM - DAY\n\nMaps cover the table.\n\nVESNA\nWe leave at noon.\n';
const REST = [
  'INT. RADIO ROOM - NIGHT\n\nA lamp hums over the desk.\n\nVESNA\nNobody answers.\n',
  'EXT. HARBOUR GATE - NIGHT\n\nA truck waits with its lights off.\n\nDRAGUTIN\nGet in.\n',
  'INT. TRUCK - NIGHT\n\nA map slides across the dash.\n\nVESNA\nTurn left here.\n',
  'EXT. MOUNTAIN PASS - DAY\n\nA goat blocks the road.\n\nDRAGUTIN\nWe walk from here.\n',
];
/** The headings and the prose are garbled; the cues are not, so the cast is the same in both. */
const garbled = (scene: string): string =>
  scene.split('\n').map((line) => (/^(?:VESNA|DRAGUTIN)$/.test(line) ? line : garble(line).replaceAll('a', 'ª'))).join('\n');
const BEFORE = [FIRST, ...REST.map(garbled)].join('\n');
const AFTER = [FIRST, ...REST].join('\n');

let app: FastifyInstance;
let owner: postgres.Sql;
let userId = '';
let projectId = '';
let scriptId = '';

const headers = () => ({ authorization: `Bearer ${app.jwt.sign({ sub: userId })}`, 'x-org-id': ORG });
const get = async <T>(path: string): Promise<T> => {
  const response = await app.inject({ method: 'GET', url: `/v1/scripts/${scriptId}/${path}projectId=${projectId}`, headers: headers() });
  expect(response.statusCode, response.body).toBe(200);
  return response.json<T>();
};
const preview = () => get<ReparsePreview>('reparse/preview?');
const reparse = async (): Promise<void> => {
  const response = await app.inject({
    method: 'PATCH', url: `/v1/scripts/${scriptId}/reparse?projectId=${projectId}`, headers: headers(), payload: {},
  });
  expect(response.statusCode, response.body).toBe(200);
};

interface SceneView { id: string; slug: string; fingerprint: string; metadata: unknown; headingCorrection: unknown }
const scenes = async (): Promise<SceneView[]> => (await get<{ scenes: SceneView[] }>('scenes?limit=100&')).scenes;
const sceneOf = async (slug: string): Promise<SceneView> => {
  const found = (await scenes()).find((s) => s.slug.includes(slug));
  if (found === undefined) throw new Error(`no scene reads ${slug}`);
  return found;
};
interface CostumeView { id: string; changeKey: string; character: string; garments: unknown[] }
const costumes = async (): Promise<CostumeView[]> => (await get<{ costumes: CostumeView[] }>('budget?')).costumes;

async function store(text: string): Promise<{ storageKey: string; sha256: string }> {
  const bytes = new TextEncoder().encode(text);
  const sha256 = createHash('sha256').update(bytes).digest('hex');
  const presigned = await app.inject({ method: 'POST', url: `/v1/projects/${projectId}/uploads`, headers: headers(), payload: { sha256 } });
  const { url, storageKey } = presigned.json<{ url: string; storageKey: string }>();
  expect((await fetch(url, { method: 'PUT', body: bytes })).ok).toBe(true);
  return { storageKey, sha256 };
}

async function edit(payload: Record<string, unknown>): Promise<void> {
  const response = await app.inject({
    method: 'POST', url: `/v1/scripts/${scriptId}/operations?projectId=${projectId}`, headers: headers(), payload,
  });
  expect(response.statusCode, response.body).toBeLessThan(300);
}

const analyse = async (key: string): Promise<unknown> => owner`
  insert into scene_analyses (
    org_id, script_id, breakdown_key, provider, model, prompt_version, parser_version, input_hash, costume_brief, cost_usd, is_current, status
  ) values (${ORG}, ${scriptId}::uuid, ${key}, 'fake', 'fake-1', 'v6', '0.7.0', ${key}, 'a coat', 0.0002, true, 'ok')`;

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  await ensureBucket(TEST_STORAGE);
  owner = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
  await owner`insert into orgs (id, org_id, name) values (${ORG}, ${ORG}, 'Delta')`;
  const [user] = await owner<{ id: string }[]>`insert into users (email) values ('detach@delta.test') returning id`;
  userId = user?.id ?? '';
  await owner`insert into memberships (org_id, user_id, role) values (${ORG}, ${userId}, 'designer')`;
  const [project] = await owner<{ id: string }[]>`insert into projects (org_id, title) values (${ORG}, 'Delta Feature') returning id`;
  projectId = project?.id ?? '';
  app = await buildServer({
    databaseUrl: APP_URL, jwtSecret: 'test-secret-that-is-at-least-32-characters-long', poolSize: 2, storage: TEST_STORAGE,
  });
  await app.ready();

  const { sha256 } = await store(BEFORE);
  const created = await app.inject({
    method: 'POST', url: `/v1/projects/${projectId}/scripts`,
    headers: { ...headers(), 'idempotency-key': 'detach-1' }, payload: { sha256, filename: 'script.txt' },
  });
  expect(created.json(), created.body).toMatchObject({ sceneCount: 5 });
  scriptId = created.json<{ scriptId: string }>().scriptId;

  // Analysed first, all five; then two of them are merged and the merged scene is analysed too.
  for (const scene of await scenes()) await analyse(`p:${scene.fingerprint}`);
  const [, radio, gate, truck, pass] = await scenes();
  await edit({ kind: 'tag', category: 'props', text: 'Maps', sceneId: (await sceneOf('WAR ROOM')).id });
  await edit({ kind: 'tag', category: 'props', text: 'lamp', sceneId: radio?.id });
  await edit({ kind: 'approve', sceneId: radio?.id });
  await edit({ kind: 'merge', sceneIds: [gate?.id, truck?.id] });
  await edit({ kind: 'correct_heading', sceneId: pass?.id, intExt: 'EXT', location: 'HIGH ROAD', timeOfDay: 'DAY' });
  await edit({ kind: 'tag', category: 'props', text: 'goat', sceneId: pass?.id });
  await edit({ kind: 'undo', undoes: 6 });
  const merged = (await scenes()).find((s) => s.id.startsWith('m:'));
  await analyse(merged?.id ?? '');

  // An outfit and a garment choice on every costume, the choice once as a row and once as an edit.
  const all = await costumes();
  for (const costume of all) {
    await owner`
      insert into costume_looks (org_id, script_id, costume_key, "character", scene_keys, items, provider, model, prompt_version, status, is_current)
      values (${ORG}, ${scriptId}::uuid, ${costume.id}, ${costume.character}, '{}',
        ${owner.json([{ item: 'coat', layer: 'outer', worn: true, alternatives: ['cape'] }])}, 'seeded', 'seeded-1', 'look-v5', 'ok', true)`;
    await owner`
      insert into garment_choices (org_id, script_id, aggregation_key, change_key, chosen, chosen_source)
      values (${ORG}, ${scriptId}::uuid, 'coat', ${costume.changeKey}, ${owner.json(['wool'])}, 'user_edited')`;
  }
  await edit({ kind: 'choose_garment', costumeKey: all.find((c) => c.character === 'DRAGUTIN')?.id, item: 'coat', chosen: 'cape' });
  // Keyed on a scene by a table with no script of its own.
  await owner`insert into scene_research_scenes (org_id, project_id, scene_key, light) values (${ORG}, ${projectId}, ${`p:${pass?.fingerprint ?? ''}`}, 'cold')`;
}, 180_000);

afterAll(async () => {
  await app?.close();
  await owner?.end({ timeout: 5 });
});

describe('the re-parse preview', () => {
  it('reports nothing lost when the same file is read the same way', async () => {
    const body = await preview();
    expect(body.matched).toEqual({ byFingerprint: 5, bySlug: 0, byPosition: 0, unmatched: 0 });
    expect(body.attached.analyses, 'nothing is saved, so nothing could be lost').toBe(6);
    expect([body.analysesLosingTheirScene, body.recordsLosingTheirScene, body.operationsLosingTheirScene]).toEqual([0, [], []]);
  });

  it('names every analysis, outfit and edit that changed scenes would detach, and the re-parse detaches exactly those', async () => {
    const analysedBefore = (await scenes()).filter((s) => s.metadata !== null).length;
    const dressed = async (): Promise<CostumeView[]> => (await costumes()).filter((c) => c.garments.length > 0);
    const dressedBefore = await dressed();
    expect([analysedBefore, dressedBefore.length > 1]).toEqual([4, true]);

    const { storageKey } = await store(AFTER);
    await owner`update scripts set storage_key = ${storageKey} where id = ${scriptId}::uuid`;
    const body = await preview();

    // Every scene is paired with one, so none is "dropped". This is the shape that read as nothing lost.
    expect(body).toMatchObject({ sceneCountNow: 5, sceneCountAfter: 5, dropped: 0, matched: { byFingerprint: 1, unmatched: 0 } });
    // Four parsed scenes' analyses and the merged scene's. The untouched scene keeps its own.
    expect(body.analysesLosingTheirScene).toBe(5);

    // Edits, in log order: not the tag on the untouched scene, and not the one taken back.
    expect(body.operationsLosingTheirScene.map((o) => o.kind)).toEqual(['tag', 'approve', 'merge', 'correct_heading', 'choose_garment']);
    for (const operation of body.operationsLosingTheirScene) {
      expect([operation.says, operation.pointsAt, operation.named].every((s) => s !== ''), operation.kind).toBe(true);
    }

    const rows = new Map(body.recordsLosingTheirScene.map((r) => [r.table, r.rows]));
    expect([...rows.keys()].sort()).toEqual(['costume_looks', 'garment_choices', 'scene_analyses', 'scene_research_scenes']);

    await reparse();
    const scenesAfter = await scenes();
    expect(scenesAfter.filter((s) => s.metadata !== null).map((s) => s.slug)).toEqual(['INT. WAR ROOM - DAY']);
    expect(scenesAfter.some((s) => s.id.startsWith('m:') || s.headingCorrection !== null)).toBe(false);
    const costumesAfter = await costumes();
    expect(rows.get('costume_looks')).toBe(dressedBefore.length - (await dressed()).length);
    const begins = new Set(costumesAfter.map((c) => c.changeKey));
    expect(rows.get('garment_choices')).toBe(dressedBefore.filter((c) => !begins.has(c.changeKey)).length);
    expect(rows.get('scene_research_scenes')).toBe(1);

    // Already detached, so another re-parse of the same file is not what loses them.
    expect(await preview()).toMatchObject({ analysesLosingTheirScene: 0, recordsLosingTheirScene: [], operationsLosingTheirScene: [] });
  }, 60_000);
});
