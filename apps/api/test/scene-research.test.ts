/**
 * SCENE RESEARCH over HTTP (src/routes/scene-research.ts): what the GET composes from the breakdown, the
 * parser's line counts and the costume derivation; each PUT validated whole and read back from its row; an
 * archived production refused with 409; another organisation's production not found.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const ORG = 'e7e7e7e7-e7e7-4e7e-8e7e-e7e7e7e7e7e7';
const OTHER = 'e8e8e8e8-e8e8-4e8e-8e8e-e8e8e8e8e8e8';
const ARCHIVED = 'This production is archived — restore it to change it.';
const KEYS = [`p:${'1a'.repeat(16)}`, `p:${'2b'.repeat(16)}`, `p:${'3c'.repeat(16)}`];

let app: FastifyInstance;
let owner: postgres.Sql;
let me = '';
let them = '';
let project = '';
let shelved = '';
let vesna = '';
let drag = '';
let narrator = '';

type Who = 'me' | 'them';
const call = (method: 'GET' | 'PUT' | 'POST', url: string, payload?: unknown, who: Who = 'me') => app.inject({
  method, url,
  headers: { authorization: `Bearer ${app.jwt.sign({ sub: who === 'me' ? me : them })}`, 'x-org-id': who === 'them' ? OTHER : ORG },
  ...(payload === undefined ? {} : { payload: payload as Record<string, unknown> }),
});
const at = (path: string, p = project): string => `/v1/scene-research${path}${path.includes('?') ? '&' : '?'}projectId=${p}`;

interface Body {
  script: { id: string; filename: string } | null;
  archived: boolean;
  characters: { id: string; name: string; skinTone: number | null }[];
  costumes: { id: string; characterId: string; name: string; attrs: Record<string, unknown> }[];
  scenes: { key: string; label: string; characters: { id: string; name: string; lines: number }[]; looks: { characterId: string; costumeId: string | null }[];
    dialogueLines: number; dialogueFromScript: string | null; input: Record<string, unknown> }[];
  story: { hingeKey: string | null; endingKey: string | null; shape: string | null; system: { answers: unknown[]; notes: unknown[] }; culture: string };
  analysis: { scenes: Record<string, { brain: Record<string, number | null>; needs: Record<string, string[]>; focalContrastToSet: number | null; notChecked: { id: string }[] }>;
    film: { clues: unknown[] | null } };
  design: { answers: Record<string, Record<string, string>>; process: string[];
    anatomy: { genre: string; segment: number; name: string | null; note: string | null; weight: number | null; colour: string | null }[] };
}

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  owner = postgres(OWNER_URL, { max: 2, onnotice: () => {} });
  for (const org of [ORG, OTHER]) await owner`insert into orgs (id, org_id, name) values (${org}, ${org}, 'Research Co')`;
  const user = async (email: string) => (await owner<{ id: string }[]>`insert into users (email) values (${email}) returning id`)[0]?.id ?? '';
  me = await user('sr-me@test');
  them = await user('sr-them@test');
  await owner`insert into memberships (org_id, user_id, role) values (${ORG}, ${me}::uuid, 'designer'), (${OTHER}, ${them}::uuid, 'designer')`;
  const prod = async (title: string) => (await owner<{ id: string }[]>`insert into projects (org_id, title) values (${ORG}, ${title}) returning id`)[0]?.id ?? '';
  project = await prod('Winter Letters');
  shelved = await prod('Cold Meridian');
  const ch = async (p: string, name: string) => (await owner<{ id: string }[]>`
    insert into characters (org_id, project_id, canonical_name, normalized) values (${ORG}, ${p}, ${name}, ${name}) returning id`)[0]?.id ?? '';
  vesna = await ch(project, 'VESNA');
  drag = await ch(project, 'DRAGUTIN MILOSAVLJEVIC');
  narrator = await ch(project, 'NARRATOR');
  const [s] = await owner<{ id: string }[]>`
    insert into scripts (org_id, project_id, filename, sha256, source_format, parser_version, page_count, scene_count, parse_profile, warnings, status)
    values (${ORG}, ${project}, 'winter-letters.pdf', ${'e'.repeat(64)}, 'pdf', '0.1.0', 3, 3, ${owner.json({ style: 'intext' } as never)}, ${owner.json([] as never)}, 'ready')
    returning id`;
  // Scene 1: VESNA (12 lines) and DRAGUTIN (16) on screen, the NARRATOR heard (4) — 32 lines, heavy.
  // Scene 2: VESNA alone, 3 lines — light. Scene 3, numbered 14: DRAGUTIN, silent.
  const scenes: { slug: string; num: string | null; cast: [string, string, boolean, number][] }[] = [
    { slug: 'INT. WAR ROOM - NIGHT', num: null, cast: [[vesna, 'VESNA', true, 12], [drag, 'DRAGUTIN MILOSAVLJEVIC', true, 16], [narrator, 'NARRATOR', false, 4]] },
    { slug: 'INT. WAR ROOM - NIGHT', num: null, cast: [[vesna, 'VESNA', true, 3]] },
    { slug: 'EXT. HARBOUR - DAY', num: '14', cast: [[drag, 'DRAGUTIN MILOSAVLJEVIC', true, 0]] },
  ];
  for (let i = 0; i < scenes.length; i += 1) {
    const sc = scenes[i];
    if (sc === undefined) continue;
    const [row] = await owner<{ id: string }[]>`insert into scenes (org_id, project_id, script_id, scene_index, order_key, fingerprint, slug_fingerprint, slug_occurrence, slug,
        int_ext, location_parts, time_of_day, body, boundary_rule_id, eighths, eighths_source, page_start, page_end, display_number)
      values (${ORG}, ${project}, ${s?.id ?? ''}, ${i}, ${(i + 1) * 1000}, ${(KEYS[i] ?? '').slice(2)}, ${`sfp${i}`}, ${i}, ${sc.slug},
        ${sc.slug.startsWith('INT') ? 'INT' : 'EXT'}, ${owner.array(['PLACE'])}, ${sc.slug.endsWith('NIGHT') ? 'NIGHT' : 'DAY'}, ${`body ${i}`}, 'slug.intext.v1', ${6 + i}, 'measured', ${i + 1}, ${i + 1}, ${sc.num})
      returning id`;
    for (const [cid, cue, present, lines] of sc.cast) {
      await owner`insert into scene_characters (org_id, scene_id, character_id, cue, speaking, physically_present, line_count)
        values (${ORG}, ${row?.id ?? ''}, ${cid}, ${cue}, ${lines > 0}, ${present}, ${lines})`;
    }
  }
  await owner`update projects set archived_at = now() where id = ${shelved}`;
  app = await buildServer({ databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 2, storage: TEST_STORAGE });
  await app.ready();
}, 60_000);

afterAll(async () => {
  await app?.close();
  await owner?.end({ timeout: 5 });
});

const get = async (): Promise<Body> => {
  const r = await call('GET', at(''));
  expect(r.statusCode, r.body).toBe(200);
  return r.json() as Body;
};

describe('what the page is given', () => {
  it('is the newest draft\'s scenes by key, labelled without positions, with the parser\'s line counts and who is on screen', async () => {
    const b = await get();
    expect(b.script?.filename).toBe('winter-letters.pdf');
    expect(b.scenes.map((s) => [s.key, s.label])).toEqual([
      [KEYS[0], 'INT. WAR ROOM - NIGHT · page 1'],
      [KEYS[1], 'INT. WAR ROOM - NIGHT · page 2'],
      [KEYS[2], 'Sc 14 · EXT. HARBOUR - DAY'],
    ]);
    const first = b.scenes[0];
    // The NARRATOR is heard, not seen: not on screen, but his lines count toward the scene's dialogue.
    expect(first?.characters.map((c) => [c.name, c.lines]).sort()).toEqual([['DRAGUTIN MILOSAVLJEVIC', 16], ['VESNA', 12]]);
    expect(first?.dialogueLines).toBe(32);
    expect(b.scenes.map((s) => s.dialogueFromScript)).toEqual(['heavy', 'light', 'silent']);
    expect(b.characters.map((c) => c.name).sort()).toEqual(['DRAGUTIN MILOSAVLJEVIC', 'VESNA']);
  });
  it('carries each on-screen character\'s costume by change key, and exactly the costumes worn on screen — none for a voice', async () => {
    const b = await get();
    const worn = b.scenes.flatMap((s) => s.looks.map((l) => l.costumeId)).filter((x): x is string => x !== null);
    expect(worn.length).toBeGreaterThan(0);
    for (const k of worn) expect(k).toMatch(/^c:[^:]+:p:[0-9a-f]{32}$/);
    expect(new Set(worn)).toEqual(new Set(b.costumes.map((c) => c.id)));
    const hers = b.costumes.filter((c) => c.characterId === vesna);
    expect(hers.length).toBeGreaterThan(0);
    expect(hers[0]?.name).toMatch(/^VESNA · costume 1 of \d+$/);
  });
  it('sets nothing the designer has not: every input null, and figures that need one null with their needs', async () => {
    const b = await get();
    for (const s of b.scenes) expect(Object.values(s.input).filter((v) => v !== null && typeof v !== 'object')).toEqual([]);
    const a = b.analysis.scenes[KEYS[0] ?? ''];
    expect(a?.brain['amyg']).toBeNull();
    expect(a?.needs['amyg']).toEqual(expect.arrayContaining(['tension', 'the focal character']));
    expect(a?.brain['lang']).not.toBeNull();
    expect(b.analysis.film.clues).toBeNull();
  });
  it('is not another organisation\'s', async () => {
    expect((await call('GET', at(''), undefined, 'them')).statusCode).toBe(404);
  });
});

describe('a scene', () => {
  it('keeps what the designer says, read back from the row, and the figures follow', async () => {
    const r = await call('PUT', at(`/scenes/${KEYS[0]}`), { tension: 8, setColour: '#2A2D33', focalCharacterId: vesna, emotion: 'betrayal', light: 'Low-key lamp light' });
    expect(r.statusCode, r.body).toBe(200);
    const [row] = await owner`select tension, set_colour, focal_character_id, emotion, light, dialogue from scene_research_scenes where scene_key = ${KEYS[0] ?? ''}`;
    expect(row).toEqual({ tension: 8, set_colour: '#2a2d33', focal_character_id: vesna, emotion: 'betrayal', light: 'Low-key lamp light', dialogue: null });
    const b = r.json() as Body;
    expect(b.scenes[0]?.input).toMatchObject({ tension: 8, setColour: '#2a2d33', focalCharacterId: vesna });
    // Still no costume colour, so the contrast is still not a figure — it says what it needs.
    expect(b.analysis.scenes[KEYS[0] ?? '']?.focalContrastToSet).toBeNull();
  });
  it('changes only what is sent, and clears a field sent as null', async () => {
    await call('PUT', at(`/scenes/${KEYS[0]}`), { light: null, statement: { who: 'VESNA, principal' } });
    const [row] = await owner`select tension, light, statement_who from scene_research_scenes where scene_key = ${KEYS[0] ?? ''}`;
    expect(row).toEqual({ tension: 8, light: null, statement_who: 'VESNA, principal' });
  });
  it('refuses a value off his scales, a focal character not on screen, an unknown field and a row id, and writes nothing', async () => {
    const before = await owner`select * from scene_research_scenes`;
    for (const b of [{ tension: 11 }, { setColour: 'charcoal' }, { emotion: 'joy' }, { focalCharacterId: narrator }, { colour: '#000000' }, { pixarStage: 0 }]) {
      expect((await call('PUT', at(`/scenes/${KEYS[0]}`), b)).statusCode, JSON.stringify(b)).toBe(400);
    }
    expect((await call('PUT', at('/scenes/f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1'), { tension: 3 })).statusCode).toBe(400);
    expect((await call('PUT', at(`/scenes/p:${'9'.repeat(32)}`), { tension: 3 })).statusCode).toBe(404);
    expect(await owner`select * from scene_research_scenes`).toEqual(before);
  });
});

describe('a costume, a character and the story', () => {
  it('keeps a costume\'s colour and cut by its change key, and the scene\'s contrast becomes a figure', async () => {
    const b = await get();
    const hers = b.scenes[0]?.looks.find((l) => l.characterId === vesna)?.costumeId ?? '';
    const r = await call('PUT', at(`/costumes/${encodeURIComponent(hers)}`), { colour: '#3B4A3A', silhouette: 'structured', texture: 5, motif: 'brass button' });
    expect(r.statusCode, r.body).toBe(200);
    const [row] = await owner`select colour, silhouette, texture, motif from scene_research_looks where change_key = ${hers}`;
    expect(row).toEqual({ colour: '#3b4a3a', silhouette: 'structured', texture: 5, motif: 'brass button' });
    expect((r.json() as Body).analysis.scenes[KEYS[0] ?? '']?.focalContrastToSet).toBeGreaterThan(1);
    expect((await call('PUT', at(`/costumes/${encodeURIComponent(hers)}`), { silhouette: 'boxy' })).statusCode).toBe(400);
    expect((await call('PUT', at(`/costumes/${encodeURIComponent(`c:VESNA:p:${'9'.repeat(32)}`)}`), { colour: '#000000' })).statusCode).toBe(404);
  });
  it('keeps a skin tone on his scale and refuses a seventh', async () => {
    expect((await call('PUT', at(`/characters/${vesna}`), { skinTone: 3 })).statusCode).toBe(200);
    expect(await owner`select skin_tone from scene_research_characters where character_id = ${vesna}`).toEqual([{ skin_tone: 3 }]);
    expect((await call('PUT', at(`/characters/${vesna}`), { skinTone: 7 })).statusCode).toBe(400);
    expect((await call('PUT', at(`/characters/${narrator}`), { skinTone: 2 })).statusCode).toBe(404);
  });
  it('keeps the hinge, ending, shape and the seven answers, and refuses a hinge the draft does not have', async () => {
    const r = await call('PUT', at('/story'), {
      hingeKey: KEYS[1], endingKey: KEYS[2], shape: 'descent', culture: 'india',
      system: { answers: ['yes', 'yes', 'no', null, null, null, null], notes: [null, null, 'Who wants what', null, null, null, null] },
    });
    expect(r.statusCode, r.body).toBe(200);
    expect(await owner`select hinge_key, ending_key, shape, culture from scene_research_story where project_id = ${project}`)
      .toEqual([{ hinge_key: KEYS[1], ending_key: KEYS[2], shape: 'descent', culture: 'india' }]);
    expect(await owner`select step, answer, note from scene_research_system where project_id = ${project} order by step`).toHaveLength(7);
    const story = (r.json() as Body).story;
    expect(story.system.answers.slice(0, 3)).toEqual(['yes', 'yes', 'no']);
    expect(story.system.notes[2]).toBe('Who wants what');
    expect((r.json() as Body).analysis.film.clues).not.toBeNull();
    expect((await call('PUT', at('/story'), { hingeKey: `p:${'9'.repeat(32)}` })).statusCode).toBe(400);
    expect((await call('PUT', at('/story'), { system: { answers: ['yes'] } })).statusCode).toBe(400);
  });
  it('suggests a palette once the scene\'s mood, set, tension and the character\'s skin are known, and says what is missing before', async () => {
    const before = await call('GET', at(`/suggest?scene=${KEYS[1]}&character=${vesna}`));
    expect((before.json() as { needs: string[] }).needs).toEqual(expect.arrayContaining(['the emotion', 'the set colour', 'tension']));
    const after = await call('GET', at(`/suggest?scene=${KEYS[0]}&character=${vesna}`));
    const s = after.json() as { suggestions: { role: string }[] | null; needs: string[] };
    expect(s.needs).toEqual([]);
    expect(s.suggestions?.[0]?.role).toBe('Base');
  });
});

describe('an archived production', () => {
  it('is read, and refuses every change with 409', async () => {
    expect((await call('GET', at('', shelved))).statusCode).toBe(200);
    const r = await call('PUT', at('/story', shelved), { shape: 'mystery' });
    expect(r.statusCode).toBe(409);
    expect(r.json()).toEqual({ error: ARCHIVED });
    expect(await owner`select 1 from scene_research_story where project_id = ${shelved}`).toHaveLength(0);
  });
});

/*
 * HIS DESIGN MAPPING (0163): the seven questions per scene, the design-thinking activities, and the genre segments
 * a production rewrites. Every write answers with the whole fresh page, as the rest of Scene Research does.
 */
describe('his design mapping', () => {
  const design = async (method: 'PUT' | 'POST', path: string, payload?: unknown): Promise<Body['design']> => {
    const r = await call(method, at(path), payload);
    expect(r.statusCode, r.body).toBe(200);
    return (r.json() as Body).design;
  };
  const refused = async (method: 'PUT' | 'POST', path: string, payload: unknown, code = 400): Promise<string> => {
    const r = await call(method, at(path), payload);
    expect(r.statusCode, r.body).toBe(code);
    return (r.json() as { error: string }).error;
  };

  it('keeps an answer per scene by its key, clears a blank one, and refuses an eighth question or a scene by row id', async () => {
    const key = encodeURIComponent(KEYS[0] ?? '');
    let d = await design('PUT', `/design/answers/${key}`, { question: 'purpose', answer: '  Show that she is alone in uniform.  ' });
    expect(d.answers[KEYS[0] ?? '']).toEqual({ purpose: 'Show that she is alone in uniform.' });
    // The other scenes have nothing: an answer is that scene's.
    expect(d.answers[KEYS[1] ?? '']).toBeUndefined();
    d = await design('PUT', `/design/answers/${key}`, { question: 'purpose', answer: '   ' });
    expect(d.answers[KEYS[0] ?? '']).toBeUndefined();
    expect(await refused('PUT', `/design/answers/${key}`, { question: 'budget', answer: 'x' })).toMatch(/question must be one of/);
    expect(await refused('PUT', `/design/answers/${key}`, { question: null, answer: 'x' })).toMatch(/question must be one of/);
    expect(await refused('PUT', `/design/answers/${key}`, { question: 'purpose', answer: 'x', extra: 1 })).toMatch(/unknown field/);
    expect(await refused('PUT', '/design/answers/scene-1', { question: 'purpose', answer: 'x' })).toMatch(/named by its key/);
    expect(await refused('PUT', `/design/answers/${encodeURIComponent(`p:${'f'.repeat(32)}`)}`, { question: 'purpose', answer: 'x' }, 404)).toMatch(/not in this draft/);
  });

  it('drafts only the empty answers, only from what the scene sheet says, and never constraints', async () => {
    const raw = KEYS[1] ?? '';
    const key = encodeURIComponent(raw);
    // The team set three things on the scene sheet; intent and drama stay unset.
    const r = await call('PUT', at(`/scenes/${key}`), { emotion: 'grief', focalCharacterId: vesna, light: 'one lamp' });
    expect(r.statusCode, r.body).toBe(200);
    // And wrote the message by hand.
    await design('PUT', `/design/answers/${key}`, { question: 'message', answer: 'Written by hand.' });
    const d = await design('POST', `/design/answers/${key}/draft`, {});
    expect(d.answers[raw]).toEqual({
      // Three lines: light dialogue.
      audience: 'Viewers of this scene; they read the whole frame.',
      message: 'Written by hand.',
      context: 'INT. WAR ROOM - NIGHT, one lamp.',
      success: 'A viewer reads "grief" from the garment within three seconds.',
    });
    // No intent, no drama: no purpose, no problem. Constraints are never drafted.
    expect(Object.keys(d.answers[raw] ?? {})).not.toContain('purpose');
    // Drafting again changes nothing that is written.
    expect((await design('POST', `/design/answers/${key}/draft`, {})).answers[raw]).toEqual(d.answers[raw]);
  });

  it('ticks and unticks his activities, in his order, and refuses one he does not list', async () => {
    await design('PUT', '/design/process', { activity: 'def1', done: true });
    let d = await design('PUT', '/design/process', { activity: 'emp0', done: true });
    expect(d.process).toEqual(['emp0', 'def1']);
    d = await design('PUT', '/design/process', { activity: 'emp0', done: false });
    expect(d.process).toEqual(['def1']);
    expect(await refused('PUT', '/design/process', { activity: 'emp9', done: true })).toMatch(/activity must be one of his/);
    expect(await refused('PUT', '/design/process', { activity: 'emp1', done: 'yes' })).toMatch(/done must be true or false/);
  });

  it('keeps a segment\'s name and note apart, goes back to his when both are cleared, and refuses his limits', async () => {
    let d = await design('PUT', '/design/anatomy', { genre: 'Action', segment: 0, note: 'Our baseline: the greatcoat.' });
    expect(d.anatomy).toEqual([{ genre: 'Action', segment: 0, name: null, note: 'Our baseline: the greatcoat.', weight: null, colour: null }]);
    // A name sent alone leaves the note as it was; so do a share and a colour.
    d = await design('PUT', '/design/anatomy', { genre: 'Action', segment: 0, name: 'Her look' });
    d = await design('PUT', '/design/anatomy', { genre: 'Action', segment: 0, weight: 20, colour: '#A5D1A0' });
    expect(d.anatomy).toEqual([{ genre: 'Action', segment: 0, name: 'Her look', note: 'Our baseline: the greatcoat.', weight: 20, colour: '#a5d1a0' }]);
    d = await design('PUT', '/design/anatomy', { genre: 'Action', segment: 0, name: null, note: '', weight: null, colour: null });
    expect(d.anatomy).toEqual([]);
    expect(await refused('PUT', '/design/anatomy', { genre: 'Action', segment: 0, weight: 1 })).toMatch(/weight must be a whole number from 2 to 41/);
    expect(await refused('PUT', '/design/anatomy', { genre: 'Action', segment: 0, colour: 'green' })).toMatch(/colour must be a colour/);
    expect(await refused('PUT', '/design/anatomy', { genre: 'Western', segment: 0, note: 'x' })).toMatch(/genre must be one of/);
    // Rom-com has six segments: 0 to 5.
    expect(await refused('PUT', '/design/anatomy', { genre: 'Rom-com', segment: 6, note: 'x' })).toMatch(/segment must be a whole number from 0 to 5/);
    expect(await refused('PUT', '/design/anatomy', { genre: 'Rom-com', segment: 1 })).toMatch(/nothing to change/);
  });

  it('is refused for an archived production, and writes nothing', async () => {
    const r = await call('PUT', at('/design/process', shelved), { activity: 'emp0', done: true });
    expect(r.statusCode).toBe(409);
    expect(r.json()).toEqual({ error: ARCHIVED });
    expect(await owner`select 1 from design_process where project_id = ${shelved}`).toHaveLength(0);
  });
});
