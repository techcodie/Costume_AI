/**
 * SIR'S 10 DECEMBER LOOK STUDIO over HTTP (src/routes/look-studio.ts, 0189): what the page is given from the
 * breakdown, the designer's costume and the scene's analysis; a prompt built, edited, locked; a look drawn by the
 * FAKE image service and tried on over the actor photo; the folder; and who cannot do what — another organisation
 * reaching a picture by its id at the storage tier, a viewer writing, an archived production changing.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';
import { createHash } from 'node:crypto';

import { migrate, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import { swatchPng } from '../src/images/swatch.js';
import { createS3Storage, ensureBucket, storageKeyFor } from '../src/storage.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const ORG = 'a1a10189-a1a1-4a1a-8a1a-a1a1a1a1a1a1';
const OTHER = 'a2a20189-a2a2-4a2a-8a2a-a2a2a2a2a2a2';
const KEYS = [`p:${'4d'.repeat(16)}`, `p:${'5e'.repeat(16)}`];
const PROVIDER_VARS = ['IMAGE_PROVIDER', 'IMAGE_API_KEY', 'OPENAI_API_KEY'] as const;
const previous = Object.fromEntries(PROVIDER_VARS.map((k) => [k, process.env[k]]));

let app: FastifyInstance;
let owner: postgres.Sql;
const storage = createS3Storage(TEST_STORAGE);
const who: Record<'designer' | 'viewer' | 'outsider', string> = { designer: '', viewer: '', outsider: '' };
let project = '';
let shelved = '';
let script = '';
let vesna = '';
let drag = '';

type Who = keyof typeof who;
const call = (method: 'GET' | 'POST' | 'PATCH', url: string, payload?: unknown, as: Who = 'designer') => app.inject({
  method, url,
  headers: { authorization: `Bearer ${app.jwt.sign({ sub: who[as] })}`, 'x-org-id': as === 'outsider' ? OTHER : ORG },
  ...(payload === undefined ? {} : { payload: payload as Record<string, unknown> }),
});
/** A small solid PNG for an actor photo. `swatchPng` answers null only for a malformed hex, which would be this test's own mistake. */
const photoPng = (hex: string): Buffer => {
  const png = swatchPng(hex, 16);
  if (png === null) throw new Error(`not a hex colour: ${hex}`);
  return png;
};
const at = (path: string, p = project): string => `/v1/look-studio${path}${path.includes('?') ? '&' : '?'}projectId=${p}`;

interface Body {
  script: { id: string; filename: string } | null; title: string;
  scenes: { key: string; number: string | null; position: number; slug: string; timeOfDay: string | null;
    mood: { label: string | null; declined: boolean } | null; brief: { text: string | null; fake: boolean } | null;
    excerpt: { type: string; text: string }[];
    cast: { characterId: string; name: string; changeKey: string | null;
      look: { label: string; costumeId: string | null; rows: Record<string, string | null>; colours: string[]; garments: string[] } }[] }[];
  characters: { id: string; name: string; photo: boolean }[];
  prompts: { id: string; sceneKey: string; characterId: string; lookNumber: number; body: string; edited: boolean; locked: boolean;
    referenceLabel: string; render: { id: string; source: string; modelLabel: string | null; fileId: string; triedOn: boolean; onCurrentPhoto: boolean | null } | null }[];
  board: { id: string; renderId: string; variant: string; sceneKey: string; lookNumber: number }[];
}

beforeAll(async () => {
  process.env['IMAGE_PROVIDER'] = 'fake';
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  await ensureBucket(TEST_STORAGE);
  owner = postgres(OWNER_URL, { max: 2, onnotice: () => {} });
  for (const org of [ORG, OTHER]) await owner`insert into orgs (id, org_id, name) values (${org}, ${org}, 'Look Co')`;
  for (const [k, org, role] of [['designer', ORG, 'designer'], ['viewer', ORG, 'viewer'], ['outsider', OTHER, 'designer']] as const) {
    const [u] = await owner<{ id: string }[]>`insert into users (email) values (${`${k}@look.test`}) returning id`;
    who[k] = u?.id ?? '';
    await owner`insert into memberships (org_id, user_id, role) values (${org}, ${who[k]}::uuid, ${role})`;
  }
  const prod = async (title: string) => (await owner<{ id: string }[]>`insert into projects (org_id, title) values (${ORG}, ${title}) returning id`)[0]?.id ?? '';
  project = await prod('Harbour Letters');
  shelved = await prod('Shelved Letters');
  const ch = async (p: string, name: string) => (await owner<{ id: string }[]>`
    insert into characters (org_id, project_id, canonical_name, normalized) values (${ORG}, ${p}, ${name}, ${name}) returning id`)[0]?.id ?? '';
  vesna = await ch(project, 'VESNA');
  drag = await ch(project, 'DRAGUTIN MILOSAVLJEVIC');
  const [s] = await owner<{ id: string }[]>`
    insert into scripts (org_id, project_id, filename, sha256, source_format, parser_version, page_count, scene_count, parse_profile, warnings, status)
    values (${ORG}, ${project}, 'harbour-letters.pdf', ${'f'.repeat(64)}, 'pdf', '0.1.0', 2, 2, ${owner.json({ style: 'intext' } as never)}, ${owner.json([] as never)}, 'ready')
    returning id`;
  script = s?.id ?? '';
  // Scene 1, unnumbered: VESNA and DRAGUTIN on screen. Scene 2, numbered 7, the same night: VESNA alone, so her costume
  // continues — no time break, no wardrobe line.
  const scenes: { slug: string; num: string | null; cast: [string, string][] }[] = [
    { slug: 'INT. HARBOUR OFFICE - NIGHT', num: null, cast: [[vesna, 'VESNA'], [drag, 'DRAGUTIN MILOSAVLJEVIC']] },
    { slug: 'EXT. QUAYSIDE - NIGHT', num: '7', cast: [[vesna, 'VESNA']] },
  ];
  for (let i = 0; i < scenes.length; i += 1) {
    const sc = scenes[i];
    if (sc === undefined) continue;
    const [row] = await owner<{ id: string }[]>`insert into scenes (org_id, project_id, script_id, scene_index, order_key, fingerprint, slug_fingerprint, slug_occurrence, slug,
        int_ext, location_parts, time_of_day, body, body_elements, boundary_rule_id, eighths, eighths_source, page_start, page_end, display_number)
      values (${ORG}, ${project}, ${script}, ${i}, ${(i + 1) * 1000}, ${(KEYS[i] ?? '').slice(2)}, ${`sfp${i}`}, ${i}, ${sc.slug},
        ${sc.slug.startsWith('INT') ? 'INT' : 'EXT'}, ${owner.array(['PLACE'])}, ${sc.slug.endsWith('NIGHT') ? 'NIGHT' : 'DAY'}, ${`body ${i}`},
        ${owner.json([{ type: 'action', text: `Rain on the glass ${i}.` }, { type: 'character', text: 'VESNA' }, { type: 'dialogue', text: 'Not tonight.' }] as never)},
        'slug.intext.v1', 8, 'measured', ${i + 1}, ${i + 1}, ${sc.num})
      returning id`;
    for (const [cid, cue] of sc.cast) {
      await owner`insert into scene_characters (org_id, scene_id, character_id, cue, speaking, physically_present, line_count)
        values (${ORG}, ${row?.id ?? ''}, ${cid}, ${cue}, true, true, 2)`;
    }
  }
  // The scene's analysis: a mood, its own brief, and garments named per character.
  await owner`
    insert into scene_analyses (org_id, script_id, breakdown_key, provider, model, prompt_version, input_hash, mood_tag, mood_label, costume_brief, garments)
    values (${ORG}, ${script}, ${KEYS[0] ?? ''}, 'fake', 'fake-1', 'v1', 'hash-1', 'tense', 'Tense', 'Dark wool against wet light.',
      ${owner.json([{ character: 'VESNA', item: 'oilskin coat', complexity: 'standard', sourcing: 'rent' },
        { character: 'DRAGUTIN MILOSAVLJEVIC', item: 'harbour master cap', complexity: 'simple', sourcing: 'rent' }] as never)})`;
  // The designer's costume for VESNA, anchored at the scene her costume begins in.
  await owner`
    insert into costumes (org_id, project_id, character_id, scene_key, name, status, config)
    values (${ORG}, ${project}, ${vesna}, ${KEYS[0] ?? ''}, 'Oilskin and knit', 'approved', ${owner.json({
      colors: { primary: '#2f3a4a', secondary: null, accent: '#b9822a' }, fabric: { material: 'waxed cotton', custom: null },
      components: { top: 'grey rib knit', bottom: 'wool trousers', outerwear: 'long oilskin coat', footwear: 'rubber boots' }, accessories: ['brass whistle'],
    } as never)})`;
  await owner`update projects set archived_at = now() where id = ${shelved}`;
  app = await buildServer({ databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 2, storage: TEST_STORAGE });
  await app.ready();
}, 60_000);

afterAll(async () => {
  for (const k of PROVIDER_VARS) { if (previous[k] === undefined) delete process.env[k]; else process.env[k] = previous[k]; }
  await app?.close();
  await owner?.end({ timeout: 5 });
});

const get = async (as: Who = 'designer'): Promise<Body> => {
  const r = await call('GET', at(''), undefined, as);
  expect(r.statusCode, r.body).toBe(200);
  return r.json() as Body;
};
const make = async (sceneKey: string, characterId: string): Promise<Body> => {
  const r = await call('POST', at('/prompts'), { sceneKey, characterId });
  expect(r.statusCode, r.body).toBe(201);
  return r.json() as Body;
};
const promptOf = (b: Body, sceneKey: string, characterId: string, n: number) =>
  b.prompts.find((p) => p.sceneKey === sceneKey && p.characterId === characterId && p.lookNumber === n);

describe('what the page is given', () => {
  it('is the draft’s scenes by key, the printed number or none, the parser’s time of day and who is on screen', async () => {
    const b = await get();
    expect(b.title).toBe('Harbour Letters');
    expect(b.scenes.map((s) => [s.key, s.number, s.position, s.timeOfDay])).toEqual([[KEYS[0], null, 1, 'NIGHT'], [KEYS[1], '7', 2, 'NIGHT']]);
    expect(b.scenes[0]?.cast.map((c) => c.name).sort()).toEqual(['DRAGUTIN MILOSAVLJEVIC', 'VESNA']);
    expect(b.scenes[0]?.excerpt.map((e) => e.type)).toEqual(['action', 'character', 'dialogue']);
    expect(b.scenes[0]?.mood).toEqual({ label: 'Tense', declined: false });
    expect(b.scenes[0]?.brief).toMatchObject({ text: 'Dark wool against wet light.', fake: true });
    // Never analysed is null — not an empty brief.
    expect(b.scenes[1]?.brief).toBeNull();
  });

  it('reads the brief by category from the designer’s costume, in the scene it begins in and the scenes it continues into', async () => {
    const b = await get();
    for (const key of [KEYS[0], KEYS[1]]) {
      const v = b.scenes.find((s) => s.key === key)?.cast.find((c) => c.characterId === vesna);
      expect(v?.look.label, `VESNA in ${key}`).toBe('Oilskin and knit');
      expect(v?.look.rows).toEqual({
        outerwear: 'long oilskin coat', top: 'grey rib knit', bottom: 'wool trousers', footwear: 'rubber boots',
        accessories: 'brass whistle', colour: '#2f3a4a · #b9822a',
      });
    }
    // The analysis's garments belong to the character the model named, and only in the scene it analysed.
    expect(b.scenes[0]?.cast.find((c) => c.characterId === vesna)?.look.garments).toEqual(['oilskin coat']);
    expect(b.scenes[1]?.cast.find((c) => c.characterId === vesna)?.look.garments).toEqual([]);
    const d = b.scenes[0]?.cast.find((c) => c.characterId === drag);
    expect(d?.look.costumeId).toBeNull();
    expect(Object.values(d?.look.rows ?? {}).every((v) => v === null), 'no costume, so no row is filled').toBe(true);
    expect(d?.look.garments).toEqual(['harbour master cap']);
  });
});

describe('a prompt: built, edited, locked', () => {
  it('is built from the brief and the setting, names no character or film, and numbers each look once', async () => {
    const b = await make(KEYS[0] ?? '', vesna);
    const p = promptOf(b, KEYS[0] ?? '', vesna, 1);
    expect(p?.locked).toBe(false);
    expect(p?.edited).toBe(false);
    expect(p?.referenceLabel).toBe('Oilskin and knit');
    expect(p?.body).toContain('Outerwear: long oilskin coat.');
    expect(p?.body).toContain('Scene: interior, night. Mood: tense.');
    expect(p?.body).toContain('Garments the scene names: oilskin coat.');
    for (const name of ['VESNA', 'Vesna', 'Harbour Letters', 'HARBOUR OFFICE']) expect(p?.body, name).not.toContain(name);
    const again = await make(KEYS[0] ?? '', vesna);
    expect(promptOf(again, KEYS[0] ?? '', vesna, 2)?.body).toContain('Alternative 2: a lighter, more worn version of the same garments.');
  });

  it('refuses a scene not in the draft, a character not in the scene, and a seventh look', async () => {
    expect((await call('POST', at('/prompts'), { sceneKey: `p:${'9'.repeat(32)}`, characterId: vesna })).statusCode).toBe(404);
    expect((await call('POST', at('/prompts'), { sceneKey: KEYS[1], characterId: drag })).statusCode).toBe(404);
    expect((await call('POST', at('/prompts'), { sceneKey: 'scene-1', characterId: drag })).statusCode).toBe(400);
    for (let i = 0; i < 6; i += 1) await call('POST', at('/prompts'), { sceneKey: KEYS[1], characterId: vesna });
    const seventh = await call('POST', at('/prompts'), { sceneKey: KEYS[1], characterId: vesna });
    expect(seventh.statusCode, seventh.body).toBe(409);
    const b = await get();
    expect(b.prompts.filter((p) => p.sceneKey === KEYS[1]).map((p) => p.lookNumber)).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it('keeps an edit, marks it edited, locks, refuses words while locked, and unlocks before anything is drawn', async () => {
    const id = promptOf(await get(), KEYS[0] ?? '', vesna, 1)?.id ?? '';
    const words = 'A long oilskin coat over a grey rib knit, rubber boots, plain white background.';
    let r = await call('PATCH', at(`/prompts/${id}`), { body: words });
    expect(r.statusCode, r.body).toBe(200);
    expect((r.json() as Body).prompts.find((p) => p.id === id)).toMatchObject({ body: words, edited: true, locked: false });
    r = await call('PATCH', at(`/prompts/${id}`), { locked: true });
    expect((r.json() as Body).prompts.find((p) => p.id === id)?.locked).toBe(true);
    expect((await call('PATCH', at(`/prompts/${id}`), { body: 'something else' })).statusCode).toBe(409);
    r = await call('PATCH', at(`/prompts/${id}`), { locked: false });
    expect((r.json() as Body).prompts.find((p) => p.id === id)?.locked).toBe(false);
    r = await call('PATCH', at(`/prompts/${id}`), { locked: true });
    expect(r.statusCode).toBe(200);
  });
});

describe('a look: drawn, tried on, put in the folder', () => {
  it('is drawn only from a locked prompt, once, by the FAKE image service, and its words then stay', async () => {
    const b = await get();
    const locked = promptOf(b, KEYS[0] ?? '', vesna, 1);
    const open = promptOf(b, KEYS[0] ?? '', vesna, 2);
    expect((await call('POST', at(`/prompts/${open?.id ?? ''}/generate`))).statusCode).toBe(409);
    const r = await call('POST', at(`/prompts/${locked?.id ?? ''}/generate`));
    expect(r.statusCode, r.body).toBe(201);
    const drawn = (r.json() as Body).prompts.find((p) => p.id === locked?.id)?.render;
    expect(drawn?.source).toBe('image_service');
    expect(drawn?.modelLabel).toBe('the FAKE image provider (no model ran)');
    expect((await call('POST', at(`/prompts/${locked?.id ?? ''}/generate`))).statusCode).toBe(409);
    expect((await call('PATCH', at(`/prompts/${locked?.id ?? ''}`), { locked: false })).statusCode).toBe(409);
    const [n] = await owner<{ n: number }[]>`select count(*)::int as n from look_renders r join image_generations g on g.id = r.generation_id where r.org_id = ${ORG}`;
    expect(n?.n).toBe(1);
    // The stored picture by its own id, which is what a message into the discussion room carries.
    const [f] = await owner<{ file_id: string; kind: string }[]>`select r.file_id, f.kind from look_renders r join org_files f on f.id = r.file_id where r.id = ${drawn?.id ?? ''}::uuid`;
    expect(drawn?.fileId).toBe(f?.file_id);
    expect(f?.kind).toBe('picture');
    const pic = await call('GET', at(`/media/render/${drawn?.id ?? ''}`));
    expect(pic.statusCode).toBe(200);
    expect(pic.headers['content-type']).toBe('image/png');
  });

  it('is tried on only over an actor photo, keeps that photo, and the folder takes the box only once tried on', async () => {
    const render = promptOf(await get(), KEYS[0] ?? '', vesna, 1)?.render;
    const renderId = render?.id ?? '';
    const noPhoto = await call('POST', at(`/renders/${renderId}/tryon`));
    expect(noPhoto.statusCode, noPhoto.body).toBe(409);
    expect((await call('POST', at('/board'), { items: [{ renderId, variant: 'box' }] })).statusCode).toBe(409);

    const bytes = photoPng('#d0c4b0');
    const sha = createHash('sha256').update(bytes).digest('hex');
    const key = storageKeyFor(ORG, project, sha);
    await storage.put(key, bytes, 'image/png');
    await owner`insert into character_profiles (character_id, org_id, photo_storage_key, photo_sha256, photo_media_type, photo_byte_size, updated_by)
      values (${vesna}, ${ORG}, ${key}, ${sha}, 'image/png', ${bytes.length}, ${who.designer}::uuid)`;
    let r = await call('POST', at(`/renders/${renderId}/tryon`));
    expect(r.statusCode, r.body).toBe(200);
    expect((r.json() as Body).prompts.find((p) => p.render?.id === renderId)?.render?.triedOn).toBe(true);
    expect((r.json() as Body).prompts.find((p) => p.render?.id === renderId)?.render?.onCurrentPhoto).toBe(true);
    expect((r.json() as Body).characters.find((c) => c.id === vesna)?.photo).toBe(true);
    const [kept] = await owner<{ k: string }[]>`select tryon_photo_key as k from look_renders where id = ${renderId}`;
    expect(kept?.k).toBe(key);
    const box = await call('GET', at(`/media/tryon/${renderId}`));
    expect(box.statusCode).toBe(200);
    expect(Buffer.from(box.rawPayload).equals(Buffer.from(bytes))).toBe(true);

    // A new photo later: the try-on keeps the one it was fitted to, and stops calling it the actor's photo.
    const later = photoPng('#a08870');
    const laterSha = createHash('sha256').update(later).digest('hex');
    const laterKey = storageKeyFor(ORG, project, laterSha);
    await storage.put(laterKey, later, 'image/png');
    await owner`update character_profiles set photo_storage_key = ${laterKey}, photo_sha256 = ${laterSha} where character_id = ${vesna}`;
    const moved = promptOf(await get(), KEYS[0] ?? '', vesna, 1)?.render;
    expect(moved?.triedOn).toBe(true);
    expect(moved?.onCurrentPhoto).toBe(false);
    const still = await call('GET', at(`/media/tryon/${renderId}`));
    expect(Buffer.from(still.rawPayload).equals(Buffer.from(bytes))).toBe(true);
    await owner`update character_profiles set photo_storage_key = ${key}, photo_sha256 = ${sha} where character_id = ${vesna}`;

    r = await call('POST', at('/board'), { items: [{ renderId, variant: 'look' }, { renderId, variant: 'box' }] });
    expect(r.statusCode, r.body).toBe(200);
    r = await call('POST', at('/board'), { items: [{ renderId, variant: 'box' }] });
    const board = (r.json() as Body).board;
    // By identity: both were pushed in one request, so neither came first.
    expect(board).toHaveLength(2);
    for (const variant of ['look', 'box']) {
      expect(board.filter((x) => x.renderId === renderId && x.variant === variant && x.sceneKey === KEYS[0] && x.lookNumber === 1), variant).toHaveLength(1);
    }
  });
});

describe('who cannot do what', () => {
  it('another organisation cannot read the page, a prompt, or a picture by its id — at the database or the storage tier', async () => {
    const render = promptOf(await get(), KEYS[0] ?? '', vesna, 1)?.render;
    expect((await call('GET', at(''), undefined, 'outsider')).statusCode).toBe(404);
    for (const kind of ['render', 'tryon'] as const) {
      const r = await call('GET', at(`/media/${kind}/${render?.id ?? ''}`), undefined, 'outsider');
      expect(r.statusCode, kind).toBe(404);
      expect(r.rawPayload.length < 200, 'no picture bytes in the refusal').toBe(true);
    }
    expect((await call('GET', at(`/media/photo/${vesna}`), undefined, 'outsider')).statusCode).toBe(404);
    expect((await call('POST', at('/prompts'), { sceneKey: KEYS[0], characterId: drag }, 'outsider')).statusCode).toBe(404);
  });

  it('a viewer reads and changes nothing; an archived production changes nothing', async () => {
    const before = (await get('viewer')).prompts.length;
    expect((await call('POST', at('/prompts'), { sceneKey: KEYS[0], characterId: drag }, 'viewer')).statusCode).toBe(403);
    expect((await get()).prompts.length).toBe(before);
    const shelvedRead = await call('GET', at('', shelved));
    expect(shelvedRead.statusCode).toBe(200);
    expect((shelvedRead.json() as Body).script).toBeNull();

    const open = promptOf(await get(), KEYS[0] ?? '', vesna, 2);
    await owner`update projects set archived_at = now() where id = ${project}`;
    try {
      const r = await call('PATCH', at(`/prompts/${open?.id ?? ''}`), { locked: true });
      expect(r.statusCode, r.body).toBe(409);
      expect((await call('POST', at('/prompts'), { sceneKey: KEYS[0], characterId: drag })).statusCode).toBe(409);
    } finally {
      await owner`update projects set archived_at = null where id = ${project}`;
    }
    expect(promptOf(await get(), KEYS[0] ?? '', vesna, 2)?.locked).toBe(false);
  });
});
