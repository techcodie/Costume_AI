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

import { ARCHIVED_SENTENCE, buildServer } from '../src/app.js';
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
  numbersScenes: boolean;
  scenes: { key: string; number: string | null; position: number; slug: string; timeOfDay: string | null;
    mood: { label: string | null; declined: boolean } | null; brief: { text: string | null; fake: boolean } | null;
    excerpt: { type: string; text: string }[];
    cast: { characterId: string; name: string; changeKey: string | null; costumeKey: string | null;
      look: { label: string; costumeId: string | null; rows: Record<string, string | null>; colours: string[]; garments: string[];
        wardrobe: { item: string | null; label: string; picture: { id: string; model: string; createdAt: string } | null }[] } }[] }[];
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
    // The fixture prints '7' and leaves the first scene unnumbered: the script numbers its scenes, so the web says
    // "no number" for the first rather than #1, which would read as a printed number.
    expect(b.numbersScenes).toBe(true);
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

describe('the garments a costume’s look lists, each with its newest picture', () => {
  it('lists the current look’s garments under the costume key, in every scene the costume is worn, with the newest garment picture of each', async () => {
    const before = await get();
    const costumeKey = before.scenes[0]?.cast.find((c) => c.characterId === vesna)?.costumeKey ?? null;
    expect(costumeKey, 'VESNA has a costume in the first scene').not.toBeNull();
    /* The SPAN's id, the key the looks run writes (budget/costumes.ts costumeKey: character and a hash of the scenes),
       never the change key (`c:VESNA:p:…`), which no look or garment picture is stored under. A look seeded under
       the change key made this test pass while every real look went unlisted. */
    expect(costumeKey).toMatch(/^c:VESNA:[0-9a-f]{12}$/);
    expect(costumeKey).not.toBe(before.scenes[0]?.cast.find((c) => c.characterId === vesna)?.changeKey);
    // No look extracted yet: nothing is listed.
    expect(before.scenes[0]?.cast.find((c) => c.characterId === vesna)?.look.wardrobe).toEqual([]);

    await owner`
      insert into costume_looks (org_id, script_id, costume_key, "character", scene_keys, provider, model, prompt_version, items, status)
      values (${ORG}, ${script}, ${costumeKey ?? ''}, 'VESNA', ${owner.array([KEYS[0] ?? '', KEYS[1] ?? ''])}, 'openai', 'gpt-5-nano', 'look-v4',
              ${owner.json([{ item: 'long oilskin coat', layer: 'outer' }, { item: 'purse or clutch' }, { item: 'long oilskin coat' }, { item: 'rubber boots' }] as never)},
              'ok')`;
    const picture = async (item: string, at: string, stateName: string | null = null): Promise<string> => {
      const [r] = await owner<{ id: string }[]>`
        insert into costume_images (org_id, project_id, script_id, costume_key, item, storage_key, width, height, provider, model, prompt, created_by, created_at, state_name)
        values (${ORG}, ${project}, ${script}, ${costumeKey ?? ''}, ${item}, ${`orgs/${ORG}/scripts/${script}/garments/${createHash('sha256').update(`${item}${at}`).digest('hex')}.png`},
                1024, 1024, 'openai', 'gpt-image-2', ${`A ${item}.`}, ${who.designer}::uuid, ${at}::timestamptz, ${stateName})
        returning id`;
      return r?.id ?? '';
    };
    await picture('long oilskin coat', '2026-12-01T10:00:00Z');
    const newest = await picture('long oilskin coat', '2026-12-02T10:00:00Z');
    // A condition state is a different garment: never shown as the coat itself.
    await picture('long oilskin coat', '2026-12-03T10:00:00Z', 'soaked');
    // The costume page may store a picture under the entry as written; it is the purse's picture all the same.
    const purse = await picture('purse or clutch', '2026-12-02T11:00:00Z');

    const after = await get();
    for (const key of [KEYS[0], KEYS[1]]) {
      const w = after.scenes.find((s) => s.key === key)?.cast.find((c) => c.characterId === vesna)?.look.wardrobe;
      expect(w?.map((g) => [g.item, g.label, g.picture?.id ?? null, g.picture?.model ?? null]), `VESNA in ${key}`).toEqual([
        ['long oilskin coat', 'long oilskin coat', newest, 'gpt-image-2'],
        ['purse', 'purse or clutch', purse, 'gpt-image-2'],
        ['rubber boots', 'rubber boots', null, null],
      ]);
    }
    // No costume, so no look and nothing listed.
    expect(after.scenes[0]?.cast.find((c) => c.characterId === drag)?.look.wardrobe).toEqual([]);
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

  /*
   * A LOCKED PROMPT IN A PRODUCTION ARCHIVED AFTERWARDS. The fake draws in this file, so without the route's own check
   * the picture is drawn and its spend recorded on its own connection before the trigger on org_files refuses it with
   * this same sentence: the spend is what tells the two orders apart.
   */
  it('an archived production draws nothing, even from a locked prompt, and is charged nothing', async () => {
    const before = new Set((await get()).prompts.map((p) => p.id));
    const made = await call('POST', at('/prompts'), { sceneKey: KEYS[0], characterId: drag });
    expect(made.statusCode, made.body).toBe(201);
    const fresh = (made.json() as Body).prompts.find((p) => !before.has(p.id));
    expect(fresh, 'the new prompt is not in the answer').toBeDefined();
    const id = fresh?.id ?? '';
    expect((await call('PATCH', at(`/prompts/${id}`), { locked: true })).statusCode).toBe(200);
    const spent = async (): Promise<number> => (await owner<{ n: number }[]>`
      select count(*)::int as n from usage_events where org_id = ${ORG} and kind = 'image'`)[0]?.n ?? -1;
    const spentBefore = await spent();
    expect(spentBefore, 'the spend read nothing').toBeGreaterThanOrEqual(0);
    let status = 0;
    let body: unknown = null;
    await owner`update projects set archived_at = now() where id = ${project}`;
    try {
      const r = await call('POST', at(`/prompts/${id}/generate`));
      status = r.statusCode;
      body = r.json();
    } finally {
      await owner`update projects set archived_at = null where id = ${project}`;
    }
    expect(status).toBe(409);
    expect(body).toEqual({ error: ARCHIVED_SENTENCE });
    expect(await spent(), 'an archived production was charged for a look').toBe(spentBefore);
    expect((await get()).prompts.find((p) => p.id === id)?.render ?? null).toBeNull();
  });
});

/*
 * A GARMENT PICTURE FROM ITS POINTS (sir, 20 December; 0239): the costume page's route shows a garment's prompt as
 * points (garment, what the script says, our choice, the condition), takes a person's words for some of them by key,
 * builds the prompt through the same template, and records which points were changed. Drawn by the FAKE; every
 * refusal comes before anything is spent.
 */
describe('a garment picture drawn from its points, one of them changed', () => {
  const spent = async (): Promise<number> => (await owner<{ n: number }[]>`
    select count(*)::int as n from usage_events where org_id = ${ORG} and kind = 'image'`)[0]?.n ?? -1;
  const costumeKeyNow = async (): Promise<string> => {
    const key = (await get()).scenes[0]?.cast.find((c) => c.characterId === vesna)?.costumeKey ?? null;
    expect(key, 'VESNA has no costume in the first scene').not.toBeNull();
    return key ?? '';
  };
  const draw = (payload: Record<string, unknown>) => app.inject({
    method: 'POST', url: `/v1/scripts/${script}/images?projectId=${project}`,
    headers: { authorization: `Bearer ${app.jwt.sign({ sub: who.designer })}`, 'x-org-id': ORG }, payload,
  });

  it('the points come from the record, and the prompt they make is the one that would be sent', async () => {
    const costumeKey = await costumeKeyNow();
    const r = await app.inject({
      method: 'GET', url: `/v1/scripts/${script}/images/prompt?projectId=${project}&costumeKey=${encodeURIComponent(costumeKey)}&item=${encodeURIComponent('rubber boots')}`,
      headers: { authorization: `Bearer ${app.jwt.sign({ sub: who.designer })}`, 'x-org-id': ORG },
    });
    expect(r.statusCode, r.body).toBe(200);
    const body = r.json() as { prompt: string; points: { key: string; label: string; suggested: string }[]; pointMax: number; proposesFirst: boolean; swatch: boolean };
    expect(body.points[0]).toEqual({ key: 'garment', label: 'Garment', suggested: 'rubber boots' });
    expect(body.points.map((p) => p.key)).not.toContain('state');
    expect(body.prompt.startsWith('A single rubber boots, photographed alone')).toBe(true);
    expect(body.pointMax).toBe(300);
    expect(typeof body.proposesFirst).toBe('boolean');
  });

  it('a changed garment point is drawn, kept as the prompt, marked edited, and recorded as the point changed', async () => {
    const costumeKey = await costumeKeyNow();
    const before = await spent();
    const words = 'knee-high rubber boots with a ridged sole';
    const r = await draw({ costumeKey, item: 'rubber boots', points: [{ key: 'garment', text: words }] });
    expect(r.statusCode, r.body).toBe(201);
    const made = r.json() as { id: string; prompt: string; promptSource: string; pointsChanged: string[] };
    expect(made.pointsChanged).toEqual(['garment']);
    expect(made.promptSource).toBe('user_edited');
    expect(made.prompt.startsWith(`A single ${words}, photographed alone as a product shot`)).toBe(true);
    expect(made.prompt).toContain('no person, no model, no mannequin');
    const [row] = await owner<{ prompt: string; prompt_source: string; points_changed: string[] }[]>`
      select prompt, prompt_source, points_changed from costume_images where id = ${made.id}::uuid`;
    expect(row).toEqual({ prompt: made.prompt, prompt_source: 'user_edited', points_changed: ['garment'] });
    expect(await spent()).toBe(before + 1);
    // The costume page's list and the Look studio's wardrobe both say it.
    const listed = await app.inject({
      method: 'GET', url: `/v1/scripts/${script}/images?projectId=${project}`,
      headers: { authorization: `Bearer ${app.jwt.sign({ sub: who.designer })}`, 'x-org-id': ORG },
    });
    const images = (listed.json() as { images: { id: string; pointsChanged: string[] }[] }).images;
    expect(images.find((i) => i.id === made.id)?.pointsChanged).toEqual(['garment']);
    const boots = (await get()).scenes[0]?.cast.find((c) => c.characterId === vesna)?.look.wardrobe
      .find((g) => g.item === 'rubber boots') as { picture: { id: string; pointsChanged: string[] } | null } | undefined;
    expect(boots?.picture).toMatchObject({ id: made.id, pointsChanged: ['garment'] });
  });

  it('a draw with no changed point records none, and is the record\'s own prompt', async () => {
    const costumeKey = await costumeKeyNow();
    const r = await draw({ costumeKey, item: 'rubber boots' });
    expect(r.statusCode, r.body).toBe(201);
    const made = r.json() as { id: string; promptSource: string; pointsChanged: string[]; prompt: string };
    expect(made.pointsChanged).toEqual([]);
    expect(made.promptSource).toBe('generated');
    expect(made.prompt.startsWith('A single rubber boots, photographed alone')).toBe(true);
    const [row] = await owner<{ points_changed: string[] }[]>`select points_changed from costume_images where id = ${made.id}::uuid`;
    expect(row?.points_changed).toEqual([]);
  });

  it('every bad set of points is refused in plain words, naming the point, before anything is spent', async () => {
    const costumeKey = await costumeKeyNow();
    const before = await spent();
    const kept = async (): Promise<number> => (await owner<{ n: number }[]>`
      select count(*)::int as n from costume_images where script_id = ${script}::uuid`)[0]?.n ?? -1;
    const keptBefore = await kept();
    expect(keptBefore, 'the count read nothing').toBeGreaterThan(0);

    const empty = await draw({ costumeKey, item: 'rubber boots', points: [{ key: 'garment', text: ' \n ' }] });
    expect(empty.statusCode).toBe(400);
    expect(empty.json()).toEqual({
      error: 'point_empty', point: 'garment', message: 'The “Garment” point is empty. Write what you want in it, or put back the suggested words.',
    });
    const long = await draw({ costumeKey, item: 'rubber boots', points: [{ key: 'garment', text: 'b'.repeat(301) }] });
    expect(long.statusCode).toBe(400);
    expect(long.json()).toMatchObject({ error: 'point_too_long', point: 'garment' });
    const unknownKey = await draw({ costumeKey, item: 'rubber boots', points: [{ key: 'sleeves', text: 'long' }] });
    expect(unknownKey.statusCode).toBe(400);
    expect(unknownKey.json()).toMatchObject({ error: 'points_malformed' });
    /*
     * A point the garment does not have. Read first rather than assumed: `rubber boots` HAS a script point (rubber is
     * a material the script names), and the purse names nothing, so its points carry no script point to change.
     */
    const keysOf = async (item: string): Promise<string[]> => {
      const r = await app.inject({
        method: 'GET', url: `/v1/scripts/${script}/images/prompt?projectId=${project}&costumeKey=${encodeURIComponent(costumeKey)}&item=${encodeURIComponent(item)}`,
        headers: { authorization: `Bearer ${app.jwt.sign({ sub: who.designer })}`, 'x-org-id': ORG },
      });
      expect(r.statusCode, r.body).toBe(200);
      return (r.json() as { points: { key: string }[] }).points.map((p) => p.key);
    };
    expect(await keysOf('rubber boots')).toContain('script');
    const purse = await keysOf('purse');
    expect(purse).toContain('garment');
    expect(purse).not.toContain('script');
    const script409 = await draw({ costumeKey, item: 'purse', points: [{ key: 'script', text: 'colour: black' }] });
    expect(script409.statusCode).toBe(409);
    expect(script409.json()).toMatchObject({ error: 'point_not_on_garment', point: 'script' });
    // And this is no picture of a state, so there is no condition point.
    const state409 = await draw({ costumeKey, item: 'rubber boots', points: [{ key: 'state', text: 'muddy' }] });
    expect(state409.statusCode).toBe(409);
    expect(state409.json()).toMatchObject({ error: 'point_not_on_garment', point: 'state' });
    const both = await draw({ costumeKey, item: 'rubber boots', prompt: 'A whole prompt', points: [{ key: 'garment', text: 'boots' }] });
    expect(both.statusCode).toBe(400);
    expect(both.json()).toEqual({ error: 'points and a prompt', message: 'Send changed points or a whole prompt, not both.' });
    const plate = await draw({ costumeKey, scope: 'costume', points: [{ key: 'garment', text: 'boots' }] });
    expect(plate.statusCode).toBe(400);
    expect(plate.json()).toMatchObject({ error: 'a costume plate has no points' });

    expect(await spent()).toBe(before);
    expect(await kept()).toBe(keptBefore);
  });
});
