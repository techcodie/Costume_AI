/**
 * WRITE YOUR OWN SCENES (0154): scenes written in the app, compiled to
 * Fountain, and sent to Scene Studio as a new draft through the parser.
 *
 * The parser is the product, so the tests ask THE PARSER what the compiled
 * file holds — scenes and speaking characters — rather than trusting the
 * compiler's own idea of it. Every write is read back from the rows; every
 * refusal is checked to have written nothing; another organisation sees none
 * of it. Script text is the corpus vocabulary only.
 */
import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';
import { parseScreenplay } from '@costume/screenplay-parser';

import { buildServer } from '../src/app.js';
import { ensureBucket } from '../src/storage.js';
import { compileFountain, misread, type WrittenScene } from '../src/written-scenes/fountain.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const ORG = 'c5c5c5c5-c5c5-4c5c-8c5c-c5c5c5c5c5c5';
const OTHER = 'c6c6c6c6-c6c6-4c6c-8c6c-c6c6c6c6c6c6';
const ARCHIVED = 'This production is archived — restore it to change it.';

let app: FastifyInstance;
let owner: postgres.Sql;
let me = '';
let them = '';
let viewer = '';
let project = '';
let archived = '';

const h = (who: 'me' | 'them' | 'viewer') => ({
  authorization: `Bearer ${app.jwt.sign({ sub: who === 'me' ? me : who === 'viewer' ? viewer : them })}`,
  'x-org-id': who === 'them' ? OTHER : ORG,
});
const call = (method: 'GET' | 'POST' | 'PUT' | 'DELETE', url: string, payload?: unknown, who: 'me' | 'them' | 'viewer' = 'me') =>
  app.inject({ method, url, headers: h(who), ...(payload === undefined ? {} : { payload: payload as Record<string, unknown> }) });
const count = async (table: string): Promise<number> =>
  (await owner.unsafe<{ n: number }[]>(`select count(*)::int as n from ${table} where org_id = '${ORG}'`))[0]?.n ?? -1;

const el = (kind: WrittenScene['elements'][number]['kind'], text: string, extension: string | null = null) => ({ id: randomUUID(), kind, text, extension });

/** Two scenes in the corpus vocabulary: a heading, action, a cue with an extension, a parenthetical, dialogue, a transition. */
const WAR_ROOM = {
  intExt: 'INT', location: 'war room', timeOfDay: 'night',
  elements: [
    el('action', 'VESNA studies the map. A clock reads NOVEMBER 3, 1991.'),
    el('character', 'Vesna'),
    el('parenthetical', 'quietly'),
    el('dialogue', 'The line will not hold past dawn.'),
    el('character', 'DRAGUTIN MILOSAVLJEVIC', 'V.O.'),
    el('dialogue', 'Then we move the line.'),
    el('transition', 'cut to:'),
  ],
};
const CORRIDOR = {
  intExt: 'EXT', location: 'Corridor', timeOfDay: null,
  elements: [el('action', 'Rain on the glass.'), el('character', 'VESNA'), el('dialogue', 'Again.')],
};

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  await ensureBucket(TEST_STORAGE);
  owner = postgres(OWNER_URL, { max: 2, onnotice: () => {} });
  for (const org of [ORG, OTHER]) await owner`insert into orgs (id, org_id, name) values (${org}, ${org}, 'Written Co')`;
  const user = async (email: string) => (await owner<{ id: string }[]>`insert into users (email, display_name) values (${email}, ${email}) returning id`)[0]?.id ?? '';
  me = await user('ws-me@test');
  them = await user('ws-them@test');
  viewer = await user('ws-viewer@test');
  await owner`insert into memberships (org_id, user_id, role) values (${ORG}, ${me}::uuid, 'designer'), (${OTHER}, ${them}::uuid, 'designer'), (${ORG}, ${viewer}::uuid, 'viewer')`;
  project = (await owner<{ id: string }[]>`insert into projects (org_id, title) values (${ORG}, 'Winter Letters') returning id`)[0]?.id ?? '';
  archived = (await owner<{ id: string }[]>`insert into projects (org_id, title) values (${ORG}, 'Cold Meridian') returning id`)[0]?.id ?? '';
  app = await buildServer({ databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 2, storage: TEST_STORAGE });
  await app.ready();
}, 60_000);

afterAll(async () => {
  await app?.close();
  await owner?.end({ timeout: 5 });
});

describe('the Fountain the parser reads', () => {
  const scene = (over: Partial<WrittenScene> & { elements: WrittenScene['elements'] }): WrittenScene =>
    ({ id: randomUUID(), intExt: 'INT', location: 'WAR ROOM', timeOfDay: 'NIGHT', ...over });

  it('writes a title page, headings, cues with extensions, parentheticals, dialogue and forced transitions', () => {
    const c = compileFountain([scene({ ...WAR_ROOM, intExt: 'INT', location: 'war room', timeOfDay: 'night' })], { title: 'Winter Letters', date: '2026-12-03' });
    expect(c.problems).toEqual([]);
    expect(c.text).toBe([
      'Title: Winter Letters', 'Source: Written in CostumeAI Studio', 'Draft date: 2026-12-03', '',
      'INT. WAR ROOM - NIGHT', '',
      'VESNA studies the map. A clock reads NOVEMBER 3, 1991.', '',
      'VESNA', '(quietly)', 'The line will not hold past dawn.', '',
      'DRAGUTIN MILOSAVLJEVIC (V.O.)', 'Then we move the line.', '',
      '> CUT TO:',
    ].join('\n') + '\n');
  });

  it('is read by the parser as written: its scenes, its headings and its speaking characters', async () => {
    const scenes = [scene({ ...WAR_ROOM, intExt: 'INT' }), scene({ ...CORRIDOR, intExt: 'EXT', location: 'Corridor', timeOfDay: null })];
    const c = compileFountain(scenes, { title: 'Winter Letters', date: '2026-12-03' });
    expect(c.problems).toEqual([]);
    const r = await parseScreenplay(new TextEncoder().encode(c.text), { diagnostics: false });
    expect(r.sourceFormat).toBe('fountain');
    expect(r.scenes.map((s) => s.slug)).toEqual(['INT. WAR ROOM - NIGHT', 'EXT. CORRIDOR']);
    expect(r.scenes[0]?.characters.filter((x) => x.speaking).map((x) => x.normalized).sort()).toEqual(['DRAGUTIN MILOSAVLJEVIC', 'VESNA']);
    expect(r.scenes[1]?.characters.filter((x) => x.speaking).map((x) => x.normalized)).toEqual(['VESNA']);
  });

  it('forces a cue whose letters have no capitals, so the parser still reads a name', async () => {
    const c = compileFountain([scene({ elements: [el('character', 'वेस्ना'), el('dialogue', 'Again.')] })], { title: 'T', date: '2026-12-03' });
    expect(c.text).toContain('\n@वेस्ना\n');
    const r = await parseScreenplay(new TextEncoder().encode(c.text), { diagnostics: false });
    expect(r.scenes[0]?.characters.filter((x) => x.speaking)).toHaveLength(1);
  });

  it('names, by scene and line, what the parser would misread — and a scene with no heading', () => {
    const noHeading = scene({ intExt: null, location: null, timeOfDay: null, elements: [el('action', 'VESNA waits.')] });
    const c = compileFountain([
      noHeading,
      scene({ elements: [el('dialogue', 'Who is there?')] }),
      scene({ elements: [el('character', 'VESNA'), el('action', 'She turns.')] }),
      scene({ elements: [el('action', 'INT. CORRIDOR - DAY is where she runs.')] }),
      scene({ elements: [el('character', 'VESNA'), el('dialogue', 'CUT TO:')] }),
    ], { title: 'T', date: '2026-12-03' });
    expect(c.problems.map((p) => p.message)).toEqual([
      'Scene 1: it has no heading yet — choose INT or EXT and write the place.',
      'Scene 2: dialogue needs a character’s name above it.',
      'Scene 3: VESNA has no dialogue under the name.',
      'Scene 4: the action line “INT. CORRIDOR - DAY is where she runs.” would be read as a scene heading. Reword it.',
      'Scene 5: the dialogue line “CUT TO:” would be read as a transition. Reword it.',
    ]);
    expect(c.problems[0]?.sceneId).toBe(noHeading.id);
    expect(c.sceneIds).not.toContain(noHeading.id);
    expect(misread('The rain stops.', 'action')).toBeNull();
  });
});

describe('the routes', () => {
  let war = '';
  let corridor = '';
  let firstDraft = '';

  it('creates scenes, saves one whole, and reads them back in their order', async () => {
    const a = await call('POST', `/v1/projects/${project}/written-scenes`, {});
    expect(a.statusCode).toBe(201);
    war = a.json().id;
    const b = await call('POST', `/v1/projects/${project}/written-scenes`, { after: war });
    expect(b.statusCode).toBe(201);
    corridor = b.json().id;
    const put = await call('PUT', `/v1/written-scenes/${war}`, WAR_ROOM);
    expect(put.statusCode).toBe(200);
    expect(put.json().heading).toBe('INT. WAR ROOM - NIGHT');
    expect((await call('PUT', `/v1/written-scenes/${corridor}`, CORRIDOR)).statusCode).toBe(200);

    const rows = await owner<{ id: string; int_ext: string; location: string; time_of_day: string | null }[]>`
      select id, int_ext, location, time_of_day from written_scenes where project_id = ${project} order by order_key`;
    expect(rows).toEqual([
      { id: war, int_ext: 'INT', location: 'war room', time_of_day: 'night' },
      { id: corridor, int_ext: 'EXT', location: 'Corridor', time_of_day: null },
    ]);
    const els = await owner<{ id: string; kind: string; text: string; extension: string | null }[]>`
      select id, kind, text, extension from written_scene_elements where scene_id = ${war} order by position`;
    expect(els).toEqual(WAR_ROOM.elements.map((e) => ({ id: e.id, kind: e.kind, text: e.text, extension: e.extension })));
    const read = await call('GET', `/v1/projects/${project}/written-scenes`);
    expect(read.json().scenes.map((s: { id: string }) => s.id)).toEqual([war, corridor]);
  });

  it('moves scenes by identity, and refuses an order that is not every scene once', async () => {
    expect((await call('PUT', `/v1/projects/${project}/written-scenes/order`, { ids: [corridor, war] })).statusCode).toBe(200);
    expect((await call('GET', `/v1/projects/${project}/written-scenes`)).json().scenes.map((s: { id: string }) => s.id)).toEqual([corridor, war]);
    expect((await call('PUT', `/v1/projects/${project}/written-scenes/order`, { ids: [corridor] })).statusCode).toBe(409);
    expect((await call('PUT', `/v1/projects/${project}/written-scenes/order`, { ids: [corridor, corridor] })).statusCode).toBe(409);
    expect((await call('PUT', `/v1/projects/${project}/written-scenes/order`, { ids: [war, corridor] })).statusCode).toBe(200);
  });

  it('refuses a scene that is half a heading, a line of no kind, an empty line, a misplaced extension, or another scene’s line — and writes nothing', async () => {
    const before = await owner`select int_ext, location from written_scenes where id = ${corridor}`;
    const bad = [
      { ...CORRIDOR, location: '' },
      { ...CORRIDOR, intExt: 'EST' },
      { ...CORRIDOR, elements: [el('shot' as never, 'WIDE')] },
      { ...CORRIDOR, elements: [el('action', '   ')] },
      { ...CORRIDOR, elements: [el('dialogue', 'Again.', 'V.O.')] },
      { ...CORRIDOR, elements: [{ ...WAR_ROOM.elements[0], text: 'taken' }] },
      { ...CORRIDOR, storageKey: 'x' },
    ];
    for (const body of bad) expect((await call('PUT', `/v1/written-scenes/${corridor}`, body)).statusCode).toBe(400);
    expect(await owner`select int_ext, location from written_scenes where id = ${corridor}`).toEqual(before);
    expect(await owner`select count(*)::int as n from written_scene_elements where scene_id = ${corridor}`).toEqual([{ n: CORRIDOR.elements.length }]);
  });

  it('previews the file a send would make, and refuses to send while the parser would misread it — writing nothing', async () => {
    const preview = await call('GET', `/v1/projects/${project}/written-scenes/fountain`);
    expect(preview.json().problems).toEqual([]);
    expect(preview.json().text).toContain('INT. WAR ROOM - NIGHT');
    expect(preview.json().scenes).toBe(2);

    const empty = (await call('POST', `/v1/projects/${project}/written-scenes`, {})).json().id as string;
    const scripts = await count('scripts');
    const refused = await call('POST', `/v1/projects/${project}/written-scenes/send`, {});
    expect(refused.statusCode).toBe(400);
    expect(refused.json().problems.map((p: { sceneId: string }) => p.sceneId)).toEqual([empty]);
    expect(await count('scripts')).toBe(scripts);
    expect(await count('written_scene_sends')).toBe(0);
    expect((await call('DELETE', `/v1/written-scenes/${empty}`)).statusCode).toBe(204);
  });

  it('sends the scenes as a new draft the parser reads: its scenes, its characters, the send recorded', async () => {
    const r = await call('POST', `/v1/projects/${project}/written-scenes/send`, {});
    expect(r.statusCode).toBe(201);
    firstDraft = r.json().scriptId;
    expect(r.json().parsed).toEqual({ scenes: 2, characters: 2 });
    const [s] = await owner<{ source_format: string; scene_count: number; filename: string; mime: string }[]>`
      select source_format, scene_count, filename, mime from scripts where id = ${firstDraft}`;
    expect(s).toMatchObject({ source_format: 'fountain', scene_count: 2, mime: 'text/plain' });
    expect(s?.filename).toMatch(/^winter-letters-written-scenes-\d{4}-\d{2}-\d{2}-\d{4}\.fountain$/);
    // The characters are the parser's, made when it read the draft — not the cues typed in the editor.
    expect((await owner<{ canonical_name: string }[]>`select canonical_name from characters where project_id = ${project} order by 1`).map((c) => c.canonical_name))
      .toEqual(['DRAGUTIN MILOSAVLJEVIC', 'VESNA']);
    expect(await owner`select script_id, scene_ids from written_scene_sends where project_id = ${project}`)
      .toEqual([{ script_id: firstDraft, scene_ids: [war, corridor] }]);
    const sends = (await call('GET', `/v1/projects/${project}/written-scenes`)).json().sends;
    expect(sends).toHaveLength(1);
    expect(sends[0]).toMatchObject({ scriptId: firstDraft, scenesSent: 2, draft: { scenes: 2 } });
  });

  it('a send of the same file is that draft: nothing parsed or recorded twice', async () => {
    const scripts = await count('scripts');
    const r = await call('POST', `/v1/projects/${project}/written-scenes/send`, {});
    expect(r.statusCode).toBe(200);
    expect(r.json()).toMatchObject({ unchanged: true, scriptId: firstDraft });
    expect(await count('scripts')).toBe(scripts);
    expect(await count('written_scene_sends')).toBe(1);
  });

  it('a changed scene sent again is another draft, and the first is untouched', async () => {
    const before = await owner`select scene_count, sha256 from scripts where id = ${firstDraft}`;
    await call('PUT', `/v1/written-scenes/${corridor}`, { ...CORRIDOR, elements: [...CORRIDOR.elements, el('action', 'The lights fail.')] });
    const r = await call('POST', `/v1/projects/${project}/written-scenes/send`, { ids: [corridor] });
    expect(r.statusCode).toBe(201);
    expect(r.json().scriptId).not.toBe(firstDraft);
    expect(r.json().parsed.scenes).toBe(1);
    expect(await owner`select scene_count, sha256 from scripts where id = ${firstDraft}`).toEqual(before);
    expect(await count('written_scene_sends')).toBe(2);
  });

  it('copies a scene, with its lines under new ids, right after it', async () => {
    const r = await call('POST', `/v1/projects/${project}/written-scenes`, { copyOf: war });
    expect(r.statusCode).toBe(201);
    const copy = r.json();
    expect(copy.id).not.toBe(war);
    expect(copy.heading).toBe('INT. WAR ROOM - NIGHT');
    expect(copy.elements.map((e: { kind: string }) => e.kind)).toEqual(WAR_ROOM.elements.map((e) => e.kind));
    expect(copy.elements.map((e: { id: string }) => e.id).some((id: string) => WAR_ROOM.elements.some((e) => e.id === id))).toBe(false);
    const order = (await call('GET', `/v1/projects/${project}/written-scenes`)).json().scenes.map((s: { id: string }) => s.id);
    expect(order).toEqual([war, copy.id, corridor]);
  });

  it('an archived production refuses every write with the usual sentence, and writes nothing', async () => {
    const s = (await call('POST', `/v1/projects/${archived}/written-scenes`, {})).json().id as string;
    await call('PUT', `/v1/written-scenes/${s}`, CORRIDOR);
    await owner`update projects set archived_at = now() where id = ${archived}`;
    const scenes = await count('written_scenes');
    for (const r of [
      await call('POST', `/v1/projects/${archived}/written-scenes`, {}),
      await call('PUT', `/v1/written-scenes/${s}`, WAR_ROOM),
      await call('DELETE', `/v1/written-scenes/${s}`),
      await call('POST', `/v1/projects/${archived}/written-scenes/send`, {}),
    ]) {
      expect(r.statusCode).toBe(409);
      expect(r.json().error).toBe(ARCHIVED);
    }
    expect(await count('written_scenes')).toBe(scenes);
    expect((await call('GET', `/v1/projects/${archived}/written-scenes`)).json().production.archived).toBe(true);
  });

  it('a viewer reads the scenes and writes none of them', async () => {
    const scenes = await count('written_scenes');
    const elements = await count('written_scene_elements');
    const sends = await count('written_scene_sends');
    expect((await call('GET', `/v1/projects/${project}/written-scenes`, undefined, 'viewer')).statusCode).toBe(200);
    const ids = (await call('GET', `/v1/projects/${project}/written-scenes`)).json().scenes.map((x: { id: string }) => x.id) as string[];
    expect(ids.length).toBeGreaterThan(0);
    for (const r of [
      await call('POST', `/v1/projects/${project}/written-scenes`, {}, 'viewer'),
      await call('PUT', `/v1/written-scenes/${war}`, CORRIDOR, 'viewer'),
      await call('PUT', `/v1/projects/${project}/written-scenes/order`, { ids: [...ids].reverse() }, 'viewer'),
      await call('DELETE', `/v1/written-scenes/${war}`, undefined, 'viewer'),
      await call('POST', `/v1/projects/${project}/written-scenes/send`, {}, 'viewer'),
    ]) {
      expect([r.statusCode, r.json().error]).toEqual([403, 'Only the studio’s team writes scenes.']);
    }
    expect([await count('written_scenes'), await count('written_scene_elements'), await count('written_scene_sends')]).toEqual([scenes, elements, sends]);
    expect((await call('GET', `/v1/projects/${project}/written-scenes`)).json().scenes.map((x: { id: string }) => x.id)).toEqual(ids);
  });

  it('saves a notebook sheet whole, which replaces its lines, and sends the typed text through the parser (0259)', async () => {
    const s = (await call('POST', `/v1/projects/${project}/written-scenes`, {})).json().id as string;
    await call('PUT', `/v1/written-scenes/${s}`, CORRIDOR);
    const body = 'INT. MAP ROOM - DAY\n\nVESNA\nHold the line.';
    expect((await call('PUT', `/v1/written-scenes/${s}/sheet`, { title: 'Map room', body, notes: 'Grey coat.' })).statusCode).toBe(200);
    expect(await owner`select title, body, notes, int_ext, location from written_scenes where id = ${s}`)
      .toEqual([{ title: 'Map room', body, notes: 'Grey coat.', int_ext: null, location: null }]);
    // The same words as an action line, which is what a version of the app from before the notebook reads.
    expect(await owner`select kind, text from written_scene_elements where scene_id = ${s} order by position`).toEqual([{ kind: 'action', text: body }]);
    const sent = await call('POST', `/v1/projects/${project}/written-scenes/send`, { ids: [s] });
    expect(sent.statusCode).toBe(201);
    expect(sent.json().parsed).toEqual({ scenes: 1, characters: 1 });
  });

  it('keeps a sheet\'s words where the version before the notebook reads them, and reads that version\'s edits as the newer words', async () => {
    const s = (await call('POST', `/v1/projects/${project}/written-scenes`, {})).json().id as string;
    const sheet = async (): Promise<string> => ((await call('GET', `/v1/projects/${project}/written-scenes`)).json().scenes as { id: string; body: string }[]).find((x) => x.id === s)?.body ?? '(gone)';
    const lines = async () => owner<{ id: string; kind: string; text: string }[]>`select id, kind, text from written_scene_elements where scene_id = ${s} order by position`;

    // Unedited, a sheet comes back exactly as typed: odd spacing, Hindi, and one long enough to be kept as several lines.
    const long = Array.from({ length: 60 }, (_, i) => `VESNA waits by window ${i}. ${'Rain. '.repeat(20)}`).join('\n\n');
    for (const body of ['\n\n  INT. MAP ROOM - DAY\n\n\n\nVESNA\nHold the line.  \n', 'अंदर. युद्ध कक्ष - रात\n\nवेस्ना नक्शा देखती है।', long, '']) {
      expect((await call('PUT', `/v1/written-scenes/${s}/sheet`, { title: '', body, notes: '' })).statusCode).toBe(200);
      expect(await sheet()).toBe(body);
      const kept = await lines();
      expect(kept.every((l) => l.kind === 'action' && l.text.length <= 4000)).toBe(true);
      expect(kept.map((l) => l.text).join('').replace(/\s/g, '')).toBe(body.replace(/\s/g, ''));
    }

    // The older version saves whole lines (PUT /v1/written-scenes/:id) and knows nothing of the sheet beside them.
    await call('PUT', `/v1/written-scenes/${s}/sheet`, { title: 'Map room', body: 'INT. MAP ROOM - DAY\n\nVESNA\nHold the line.', notes: 'Grey coat.' });
    const [first] = await lines();
    await owner`update written_scene_elements set text = 'INT. MAP ROOM - DAY\n\nVESNA\nLet it go.' where id = ${first?.id ?? ''}::uuid`;
    expect(await sheet()).toBe('INT. MAP ROOM - DAY\n\nVESNA\nLet it go.');
    const sent = await call('POST', `/v1/projects/${project}/written-scenes/send`, { ids: [s] });
    expect(sent.json().parsed).toEqual({ scenes: 1, characters: 1 });
    // Every line removed there is an emptied scene, not the old words back.
    await owner`delete from written_scene_elements where scene_id = ${s}`;
    expect(await sheet()).toBe('');
  });

  it('refuses a sheet that is too long or badly titled, for a viewer and another organisation, and by the database itself', async () => {
    const s = (await call('POST', `/v1/projects/${project}/written-scenes`, {})).json().id as string;
    for (const bad of [{ title: 'x'.repeat(61), body: '' }, { body: 'x'.repeat(40001) }, { body: 'a', notes: 'x'.repeat(8001) }, {}]) {
      expect((await call('PUT', `/v1/written-scenes/${s}/sheet`, bad)).statusCode).toBe(400);
    }
    expect((await call('PUT', `/v1/written-scenes/${s}/sheet`, { body: 'a' }, 'viewer')).statusCode).toBe(403);
    expect((await call('PUT', `/v1/written-scenes/${s}/sheet`, { body: 'a' }, 'them')).statusCode).toBe(404);
    expect(await owner`select body from written_scenes where id = ${s}`).toEqual([{ body: null }]);
    await expect(owner`update written_scenes set title = ' ' where id = ${s}`).rejects.toThrow(/written_scenes_title_usable/);
    await expect(owner`update written_scenes set body = repeat('a', 40001) where id = ${s}`).rejects.toThrow(/written_scenes_body_bounded/);
    await expect(owner`update written_scenes set notes = repeat('a', 8001) where id = ${s}`).rejects.toThrow(/written_scenes_notes_bounded/);
  });

  it('reads places and speaking characters with the parser, storing nothing', async () => {
    const before = await count('written_scenes');
    const r = await call('POST', `/v1/projects/${project}/written-scenes/analyse`, { text: 'INT. MAP ROOM - DAY\n\nVESNA\nHold.\n\nEXT. YARD - NIGHT\n\nVESNA\nGo.' });
    expect(r.json()).toEqual({ places: ['INT. MAP ROOM - DAY', 'EXT. YARD - NIGHT'], characters: [{ name: 'VESNA', scenes: 2 }] });
    expect((await call('POST', `/v1/projects/${project}/written-scenes/analyse`, { text: 'a line' }, 'them')).statusCode).toBe(404);
    expect(await count('written_scenes')).toBe(before);
  });

  it('another organisation sees none of it', async () => {
    expect((await call('GET', `/v1/projects/${project}/written-scenes`, undefined, 'them')).statusCode).toBe(404);
    expect((await call('PUT', `/v1/written-scenes/${war}`, CORRIDOR, 'them')).statusCode).toBe(404);
    expect((await call('POST', `/v1/projects/${project}/written-scenes/send`, {}, 'them')).statusCode).toBe(404);
  });
});
