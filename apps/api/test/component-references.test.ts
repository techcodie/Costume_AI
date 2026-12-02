/**
 * The teacher's Components encyclopedia (0150): his vocabulary, a picture of
 * one of his types, and "Save to board" with every list it offers read from the
 * studio's own rows. Each write is read back from the rows; each refusal is
 * checked to have written nothing; another organisation sees none of it.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import { COMPONENT_SUBJECTS, isComponentType } from '../src/component-taxonomy.js';
import { createS3Storage, ensureBucket, storageKeyFor } from '../src/storage.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const ORG = 'c0c0c0c0-c0c0-4c0c-8c0c-c0c0c0c0c0c0';
const OTHER = 'c1c1c1c1-c1c1-4c1c-8c1c-c1c1c1c1c1c1';
const ARCHIVED = 'This production is archived — restore it to change it.';
const storage = createS3Storage(TEST_STORAGE);

let app: FastifyInstance;
let owner: postgres.Sql;
let me = '';
let friend = '';
let them = '';
let project = '';
let second = '';
let character = '';
let board = '';
let secondBoard = '';
let scriptId = '';
const SCENE_KEYS = [`p:${'1a'.repeat(16)}`, `p:${'2b'.repeat(16)}`];

type Who = 'me' | 'friend' | 'them';
const h = (who: Who) => ({
  authorization: `Bearer ${app.jwt.sign({ sub: who === 'me' ? me : who === 'friend' ? friend : them })}`,
  'x-org-id': who === 'them' ? OTHER : ORG,
});
const call = (method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE', url: string, payload?: unknown, who: Who = 'me') =>
  app.inject({ method, url, headers: h(who), ...(payload === undefined ? {} : { payload: payload as Record<string, unknown> }) });

const ANARKALI = { category: 'Fashion Ethnic', tab: 'Women ethnic', type: 'Anarkali' };

/** A real object in storage, where the presigned upload would have put it. */
async function uploaded(label: string, inProject = project): Promise<{ sha256: string; mediaType: string; bytes: Uint8Array }> {
  const bytes = new TextEncoder().encode(`${label}-${Math.random()}`);
  const sha = Buffer.from(await crypto.subtle.digest('SHA-256', bytes)).toString('hex');
  await storage.put(storageKeyFor(ORG, inProject, sha), bytes, 'image/png');
  return { sha256: sha, mediaType: 'image/png', bytes };
}

const count = async (table: string): Promise<number> =>
  (await owner.unsafe<{ n: number }[]>(`select count(*)::int as n from ${table} where org_id = '${ORG}'`))[0]?.n ?? -1;

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  await ensureBucket(TEST_STORAGE);
  owner = postgres(OWNER_URL, { max: 2, onnotice: () => {} });
  for (const org of [ORG, OTHER]) await owner`insert into orgs (id, org_id, name) values (${org}, ${org}, 'Components Co')`;
  const user = async (email: string, name: string | null) =>
    (await owner<{ id: string }[]>`insert into users (email, display_name) values (${email}, ${name}) returning id`)[0]?.id ?? '';
  me = await user('cm-me@test', 'Meera Iyer');
  friend = await user('cm-friend@test', 'Rhea Das');
  them = await user('cm-them@test', null);
  await owner`insert into memberships (org_id, user_id, role) values
    (${ORG}, ${me}::uuid, 'designer'), (${ORG}, ${friend}::uuid, 'designer'), (${OTHER}, ${them}::uuid, 'designer')`;
  const [p] = await owner<{ id: string }[]>`insert into projects (org_id, title) values (${ORG}, 'Winter Letters') returning id`;
  project = p?.id ?? '';
  const [p2] = await owner<{ id: string }[]>`insert into projects (org_id, title) values (${ORG}, 'Cold Meridian') returning id`;
  second = p2?.id ?? '';
  const [c] = await owner<{ id: string }[]>`
    insert into characters (org_id, project_id, canonical_name, normalized, scene_count) values (${ORG}, ${project}, 'VESNA', 'VESNA', 2) returning id`;
  character = c?.id ?? '';
  const [c2] = await owner<{ id: string }[]>`
    insert into characters (org_id, project_id, canonical_name, normalized) values (${ORG}, ${second}, 'DRAGUTIN MILOSAVLJEVIC', 'DRAGUTIN MILOSAVLJEVIC') returning id`;
  const [b] = await owner<{ id: string }[]>`insert into moodboards (org_id, project_id, subject_kind, character_id, name, created_by)
    values (${ORG}, ${project}, 'character', ${character}, 'Night looks', ${me}) returning id`;
  board = b?.id ?? '';
  const [b2] = await owner<{ id: string }[]>`insert into moodboards (org_id, project_id, subject_kind, character_id, name, created_by)
    values (${ORG}, ${second}, 'character', ${c2?.id ?? ''}, 'Station looks', ${me}) returning id`;
  secondBoard = b2?.id ?? '';
  await owner`insert into project_star_cast (org_id, project_id, client_id, actor, character_name, billing, created_by)
    values (${ORG}, ${project}, 'c1', 'Anika Rao', 'VESNA', 'Lead', ${me})`;
  const [s] = await owner<{ id: string }[]>`
    insert into scripts (org_id, project_id, filename, sha256, source_format, parser_version, page_count, scene_count, parse_profile, warnings, status)
    values (${ORG}, ${project}, 'winter-letters.pdf', ${'e'.repeat(64)}, 'pdf', '0.1.0', 2, 2, ${owner.json({ style: 'intext' } as never)}, ${owner.json([] as never)}, 'ready')
    returning id`;
  scriptId = s?.id ?? '';
  // The same slug twice, unnumbered: the label must tell the two apart by page, never by position.
  for (let i = 0; i < 2; i += 1) {
    await owner`insert into scenes (org_id, project_id, script_id, scene_index, order_key, fingerprint, slug_fingerprint, slug_occurrence, slug,
        int_ext, location_parts, time_of_day, body, boundary_rule_id, eighths, eighths_source, page_start, page_end)
      values (${ORG}, ${project}, ${scriptId}, ${i}, ${(i + 1) * 1000}, ${(SCENE_KEYS[i] ?? '').slice(2)}, 'sfp', ${i}, 'INT. WAR ROOM - NIGHT',
        'INT', ${owner.array(['WAR ROOM'])}, 'NIGHT', ${`body ${i}`}, 'slug.intext.v1', 8, 'measured', ${i + 1}, ${i + 1})`;
  }
  app = await buildServer({ databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 2, storage: TEST_STORAGE });
  await app.ready();
}, 60_000);

afterAll(async () => {
  await app?.close();
  await owner?.end({ timeout: 5 });
});

describe('his vocabulary', () => {
  it('is his ten subjects, each type named once on its own path', () => {
    expect(COMPONENT_SUBJECTS.map((s) => s.name)).toEqual([
      'Types of garments', 'Types of embroideries', 'Types of prints', 'Accessories', 'Types of fabrics',
      'Footwear & headwear', 'Jewellery & ornaments', 'Colours & dyes', 'Trims & closures', 'Period & regional dress',
    ]);
    const paths = COMPONENT_SUBJECTS.flatMap((s) => s.categories.flatMap((c) => c.tabs.flatMap((t) => t.types.map((ty) => `${s.slug}|${c.name}|${t.name}|${ty}`))));
    expect(paths.length).toBeGreaterThan(0);
    expect(new Set(paths).size).toBe(paths.length);
    // His names repeat across tabs, which is why a type is its whole path.
    expect(isComponentType('garments', 'Fashion Casuals', "Men's", 'T-Shirts')).toBe(true);
    expect(isComponentType('garments', 'Fashion Casuals', "Women's", 'T-Shirts')).toBe(true);
    expect(isComponentType('garments', 'Fashion Casuals', "Men's", 'Anarkali')).toBe(false);
  });

  it('lists his subjects with the studio\'s picture counts, which start at none', async () => {
    const r = await call('GET', '/v1/components');
    expect(r.statusCode, r.body).toBe(200);
    const body = r.json() as { subjects: { slug: string; pictures: number }[]; savedTotal: number };
    expect(body.subjects).toHaveLength(10);
    expect(body.subjects.every((s) => s.pictures === 0)).toBe(true);
    expect(body.savedTotal).toBe(0);
    expect((await call('GET', '/v1/components/hats')).statusCode).toBe(404);
  });
});

describe('pictures', () => {
  let pictureId = '';
  it('keeps a picture of one of his types with its caption and tags, once, and shows it under the subject', async () => {
    const up = await uploaded('anarkali');
    const r = await call('POST', `/v1/components/garments/pictures?projectId=${project}`, { ...ANARKALI, caption: 'Mirror-work yoke', tags: ['festive', ' cotton '], sha256: up.sha256, mediaType: up.mediaType });
    expect(r.statusCode, r.body).toBe(201);
    pictureId = (r.json() as { picture: { id: string } }).picture.id;
    const again = await call('POST', `/v1/components/garments/pictures?projectId=${project}`, { ...ANARKALI, sha256: up.sha256, mediaType: up.mediaType });
    expect(again.statusCode).toBe(200);
    expect(again.json()).toMatchObject({ created: false, picture: { id: pictureId } });
    const rows = await owner<{ caption: string; tags: string[]; storage_key: string }[]>`select caption, tags, storage_key from component_pictures where org_id = ${ORG}`;
    expect(rows).toEqual([{ caption: 'Mirror-work yoke', tags: ['festive', 'cotton'], storage_key: storageKeyFor(ORG, project, up.sha256) }]);
    const g = await call('GET', '/v1/components/garments');
    const body = g.json() as { pictures: { id: string; caption: string; createdBy: { name: string } }[] };
    expect(body.pictures.map((p) => [p.id, p.caption, p.createdBy.name])).toEqual([[pictureId, 'Mirror-work yoke', 'Meera Iyer']]);
    const list = await call('GET', '/v1/components');
    expect((list.json() as { subjects: { slug: string; pictures: number }[] }).subjects.find((s) => s.slug === 'garments')?.pictures).toBe(1);
    // Another studio sees none of it.
    expect((await call('GET', '/v1/components/garments', undefined, 'them')).json()).toMatchObject({ pictures: [] });
    expect((await call('PATCH', `/v1/component-pictures/${pictureId}`, { caption: 'x' }, 'them')).statusCode).toBe(404);
  });

  it('refuses a type he does not have, a blank tag and an unknown field, writing nothing', async () => {
    const before = await count('component_pictures');
    const up = await uploaded('bad');
    const bad = await call('POST', `/v1/components/garments/pictures?projectId=${project}`, { category: 'Fashion Ethnic', tab: 'Women ethnic', type: 'Tuxedo', sha256: up.sha256, mediaType: up.mediaType });
    expect(bad.statusCode).toBe(400);
    expect(bad.json().error).toBe('category, tab and type must name one of the types in Types of garments');
    const tag = await call('POST', `/v1/components/garments/pictures?projectId=${project}`, { ...ANARKALI, tags: ['silk', '  '], sha256: up.sha256, mediaType: up.mediaType });
    expect(tag.json().error).toBe('every item in tags must be non-empty text');
    const unknown = await call('POST', `/v1/components/garments/pictures?projectId=${project}`, { ...ANARKALI, sample: true, sha256: up.sha256, mediaType: up.mediaType });
    expect(unknown.json().error).toBe('unknown field: sample');
    const missing = await call('POST', `/v1/components/garments/pictures?projectId=${project}`, { ...ANARKALI, sha256: 'f'.repeat(64), mediaType: 'image/png' });
    expect(missing.statusCode).toBe(409);
    expect(await count('component_pictures')).toBe(before);
  });

  it('changes a caption and the tags, and hands the picture over as a download', async () => {
    const r = await call('PATCH', `/v1/component-pictures/${pictureId}`, { caption: 'Mirror-work yoke, ivory', tags: ['festive'] });
    expect(r.statusCode, r.body).toBe(200);
    expect(r.json()).toMatchObject({ picture: { caption: 'Mirror-work yoke, ivory', tags: ['festive'] } });
    expect((await call('PATCH', `/v1/component-pictures/${pictureId}`, {})).statusCode).toBe(400);
    const f = await call('GET', `/v1/component-pictures/${pictureId}/file`);
    expect(f.statusCode).toBe(200);
    expect(f.headers['content-disposition']).toBe('attachment; filename="anarkali-mirror-work-yoke-ivory.png"');
    expect(f.rawPayload.toString()).toMatch(/^anarkali-/);
  });
});

describe('save to board', () => {
  let pictureId = '';
  let sha = '';
  beforeAll(async () => {
    const up = await uploaded('kurti');
    sha = up.sha256;
    const r = await call('POST', `/v1/components/garments/pictures?projectId=${project}`, { category: 'Fashion Ethnic', tab: 'Women ethnic', type: 'Kurti', sha256: up.sha256, mediaType: up.mediaType });
    pictureId = (r.json() as { picture: { id: string } }).picture.id;
  });

  it('offers only the studio\'s own lists: productions, the newest script\'s scenes by key, characters, billings, boards, members', async () => {
    const r = await call('GET', `/v1/component-saves/options?projectId=${project}`);
    expect(r.statusCode, r.body).toBe(200);
    const o = r.json() as Record<string, unknown>;
    expect((o['productions'] as { title: string }[]).map((p) => p.title)).toEqual(['Cold Meridian', 'Winter Letters']);
    expect(o['script']).toEqual({ id: scriptId, filename: 'winter-letters.pdf' });
    // Keys, never row ids; the repeated slug told apart by its page.
    expect(o['scenes']).toEqual([
      { key: SCENE_KEYS[0], label: 'INT. WAR ROOM - NIGHT · page 1' },
      { key: SCENE_KEYS[1], label: 'INT. WAR ROOM - NIGHT · page 2' },
    ]);
    expect(o['scenesNotOffered']).toBe(0);
    expect(o['characters']).toEqual([{ id: character, name: 'VESNA' }]);
    expect(o['billings']).toEqual([{ billing: 'Lead', cast: ['Anika Rao as VESNA'] }, { billing: 'Supporting', cast: [] }, { billing: 'Cameo', cast: [] }]);
    expect(o['boards']).toEqual([{ id: board, name: 'Night looks', characterName: 'VESNA' }]);
    expect(o['members']).toEqual([{ id: friend, displayName: 'Rhea Das' }]);
    const other = await call('GET', `/v1/component-saves/options?projectId=${project}&production=${second}`);
    expect(other.json()).toMatchObject({ production: { id: second }, script: null, scenes: [], boards: [{ id: secondBoard }] });
  });

  it('saves a picture for a production, a scene, a character and a billing, pins it to the board with the note, and shares it with one member', async () => {
    const r = await call('PUT', '/v1/component-saves', {
      pictureId, destinations: ['project', 'scene', 'character', 'starcast'], projectId: project, scriptId, sceneKey: SCENE_KEYS[1],
      characterId: character, billing: 'Lead', moodboardId: board, note: 'Use for the night scenes', visibility: 'selected', members: [friend],
    });
    expect(r.statusCode, r.body).toBe(201);
    const save = await owner<Record<string, unknown>[]>`
      select destinations, project_id, scene_key, scene_label, character_id, billing, moodboard_id, note, visibility, members
      from component_saves where picture_id = ${pictureId}`;
    expect(save).toEqual([{
      destinations: ['project', 'scene', 'character', 'starcast'], project_id: project, scene_key: SCENE_KEYS[1],
      scene_label: 'INT. WAR ROOM - NIGHT · page 2', character_id: character, billing: 'Lead', moodboard_id: board,
      note: 'Use for the night scenes', visibility: 'selected', members: [friend],
    }]);
    const pins = await owner<{ note: string; category: string; storage_key: string }[]>`
      select note, category, storage_key from moodboard_images where moodboard_id = ${board}`;
    expect(pins).toEqual([{ note: 'Use for the night scenes', category: 'costume', storage_key: storageKeyFor(ORG, project, sha) }]);
    // Shown to the member it was shared with, and to nobody else.
    const seen = await call('GET', '/v1/components/garments', undefined, 'friend');
    expect((seen.json() as { shared: { pictureId: string; by: string }[] }).shared).toEqual([{ pictureId, category: 'Fashion Ethnic', tab: 'Women ethnic', type: 'Kurti', by: 'Meera Iyer' }]);
    expect((await call('GET', '/v1/components/garments')).json()).toMatchObject({ shared: [], savedTotal: 1 });
  });

  it('saves again by moving the save — to a new board for the character, or a board in another production, copying the bytes there', async () => {
    const r = await call('PUT', '/v1/component-saves', { pictureId, destinations: ['character'], projectId: project, characterId: character, newBoardName: 'Kurti looks' });
    expect(r.statusCode, r.body).toBe(200);
    const [created] = await owner<{ id: string }[]>`select id from moodboards where name = 'Kurti looks' and character_id = ${character}`;
    expect((r.json() as { save: { moodboardId: string; moodboardName: string } }).save).toMatchObject({ moodboardId: created?.id, moodboardName: 'Kurti looks' });
    // The first board keeps its pin: it is the board's now.
    expect(await owner`select id from moodboard_images where moodboard_id = ${board}`).toHaveLength(1);
    expect(await storage.head(storageKeyFor(ORG, second, sha))).toBeNull();
    const moved = await call('PUT', '/v1/component-saves', { pictureId, destinations: ['reference'], projectId: second, moodboardId: secondBoard });
    expect(moved.statusCode, moved.body).toBe(200);
    expect(await storage.head(storageKeyFor(ORG, second, sha))).not.toBeNull();
    expect(await owner`select id from moodboard_images where moodboard_id = ${secondBoard} and storage_key = ${storageKeyFor(ORG, second, sha)}`).toHaveLength(1);
    expect(await owner`select id from component_saves where picture_id = ${pictureId}`).toHaveLength(1);
  });

  it('saves a type nobody has a picture of yet, once, for personal use', async () => {
    const type = { subject: 'embroideries', category: 'Hand embroidery', tab: 'Metal work', type: 'Zardozi' };
    const r = await call('PUT', '/v1/component-saves', { ...type, destinations: ['personal'] });
    expect(r.statusCode, r.body).toBe(201);
    const again = await call('PUT', '/v1/component-saves', { ...type, destinations: ['personal', 'reference'], note: 'For the wedding finale' });
    expect(again.statusCode).toBe(200);
    expect(await owner`select destinations, note from component_saves where type = 'Zardozi'`).toEqual([{ destinations: ['personal', 'reference'], note: 'For the wedding finale' }]);
  });

  it('refuses what is not real or not whole, by name, writing nothing', async () => {
    const before = [await count('component_saves'), await count('moodboards'), await count('moodboard_images')];
    const cases: [Record<string, unknown>, number, string | RegExp][] = [
      [{ pictureId, destinations: [] }, 400, /^choose where to save it/],
      [{ pictureId, destinations: ['wardrobe'] }, 400, /^destinations must be among/],
      [{ pictureId, destinations: ['project'] }, 400, 'choose the production it is for'],
      [{ pictureId, destinations: ['scene'], projectId: project, scriptId, sceneKey: 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1' }, 400, /never a row id$/],
      [{ pictureId, destinations: ['scene'], projectId: project, scriptId, sceneKey: `p:${'9'.repeat(32)}` }, 400, 'that scene is not in the production’s script'],
      [{ pictureId, destinations: ['character'], projectId: project, characterId: '00000000-0000-4000-8000-000000000000' }, 400, 'that character is not in this production'],
      [{ pictureId, destinations: ['starcast'], projectId: project, billing: 'Hero' }, 400, /^billing must be one of/],
      [{ subject: 'garments', ...ANARKALI, destinations: ['reference'], projectId: project, moodboardId: board }, 400, /^a board holds pictures/],
      [{ pictureId, destinations: ['reference'], projectId: project, newBoardName: 'Loose' }, 400, /^a new board belongs to a character/],
      [{ pictureId, destinations: ['reference'], projectId: project, moodboardId: secondBoard }, 400, 'that board is not one of this production’s'],
      [{ pictureId, destinations: ['personal'], visibility: 'selected' }, 400, 'pick at least one team member'],
      [{ pictureId, destinations: ['personal'], visibility: 'selected', members: [them] }, 400, 'every member must be someone in this studio'],
      [{ pictureId, destinations: ['personal'], sample: 'Rajwada' }, 400, 'unknown field: sample'],
      [{ subject: 'garments', category: 'Fashion Ethnic', tab: 'Women ethnic', type: 'Tuxedo', destinations: ['personal'] }, 400, /^subject, category, tab and type/],
    ];
    for (const [payload, status, error] of cases) {
      const r = await call('PUT', '/v1/component-saves', payload);
      expect(r.statusCode, JSON.stringify(payload)).toBe(status);
      if (typeof error === 'string') expect(r.json().error).toBe(error);
      else expect(r.json().error).toMatch(error);
    }
    expect([await count('component_saves'), await count('moodboards'), await count('moodboard_images')]).toEqual(before);
  });

  it('refuses a save for an archived production, in the sentence the app uses', async () => {
    const [p] = await owner<{ id: string }[]>`insert into projects (org_id, title) values (${ORG}, 'Shelved') returning id`;
    await owner`update projects set archived_at = now() where id = ${p?.id ?? ''}`;
    const r = await call('PUT', '/v1/component-saves', { pictureId, destinations: ['project'], projectId: p?.id });
    expect(r.statusCode).toBe(409);
    expect(r.json().error).toBe(ARCHIVED);
  });

  it('lists my saves, unsaves only my own, and leaves the board\'s pin where it is', async () => {
    const mine = (await call('GET', '/v1/component-saves')).json() as { saves: { id: string; pictureId: string | null }[] };
    expect(mine.saves.length).toBeGreaterThan(0);
    const saved = mine.saves.find((s) => s.pictureId === pictureId);
    expect(saved).toBeDefined();
    const id = saved?.id ?? '';
    expect((await call('DELETE', `/v1/component-saves/${id}`, undefined, 'friend')).statusCode).toBe(404);
    expect((await call('DELETE', `/v1/component-saves/${id}`)).statusCode).toBe(204);
    expect(await owner`select id from component_saves where id = ${id}`).toHaveLength(0);
    expect(await owner`select id from moodboard_images where moodboard_id = ${secondBoard}`).toHaveLength(1);
  });

  it('removing a picture removes the saves of it, and nothing on a board', async () => {
    await call('PUT', '/v1/component-saves', { pictureId, destinations: ['personal'] });
    expect(await owner`select id from component_saves where picture_id = ${pictureId}`).toHaveLength(1);
    expect((await call('DELETE', `/v1/component-pictures/${pictureId}`)).statusCode).toBe(204);
    expect(await owner`select id from component_saves where picture_id = ${pictureId}`).toHaveLength(0);
    expect(await owner`select id from moodboard_images where moodboard_id = ${secondBoard}`).toHaveLength(1);
  });
});
