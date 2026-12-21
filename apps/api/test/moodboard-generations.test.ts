/**
 * PICTURES FROM A MOOD BOARD'S NOTES (0234), with IMAGE_PROVIDER=fake: real PNG bytes that say SAMPLE in their own
 * pixels, priced through the same table as the real call. No key, no spend.
 *
 * Pinned:
 *   - the prompt is built on the server from the board's notes, in identity order, and names no character;
 *   - two clicks in two framings keep two pictures, each with its receipt (model `fake-image`, the exact prompt),
 *     its record on the board, a receipt in the spend ledger, and its bytes marked reference-only;
 *   - the board list carries them apart from the board's uploads, and counts them on their own;
 *   - either switch off answers 503 naming itself (the broader first); a viewer is refused; another studio and
 *     another project see no board; a board with no notes is refused before anything is spent.
 *
 * Pictures are matched by their generation id, never by their place in a list. The notes are invented for the test.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';

import { FEATURE_OFF } from '../src/admin/features.js';
import { readPng } from '../src/images/png.js';
import { noPictureSentence } from '../src/images/provider.js';
import { isSampleInk, sampleLayout } from '../src/images/sample-image.js';
import { IMAGE_WORKSPACE_NOT_SET_UP } from '../src/routes/image-generations.js';
import { CHOSEN_BY_THE_SERVICE, NOTHING_TO_DRAW } from '../src/routes/moodboard-generations.js';
import { ARCHIVED_SENTENCE, buildServer } from '../src/app.js';
import { createS3Storage } from '../src/storage.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const ORG = 'b5b5b5b5-b5b5-4b5b-8b5b-b5b5b5b5b5b5';
const OTHER = 'b6b6b6b6-b6b6-4b6b-8b6b-b6b6b6b6b6b6';

let app: FastifyInstance;
let owner: postgres.Sql;
const users: Record<string, string> = {};
const storage = createS3Storage(TEST_STORAGE);
const previousProvider = process.env['IMAGE_PROVIDER'];
let projectId = '';
let otherProjectId = '';
let boardId = '';
let emptyBoardId = '';
const pictures = { first: '', second: '' };

const h = (who: string, org = ORG) => ({ authorization: `Bearer ${app.jwt.sign({ sub: users[who] ?? '' })}`, 'x-org-id': org });
const generate = (board: string, framing: unknown, who = 'designer', org = ORG, project = projectId) => app.inject({
  method: 'POST', url: `/v1/moodboards/${board}/generations?projectId=${project}`, headers: h(who, org), payload: { framing } as Record<string, unknown>,
});
const imageSpend = async (): Promise<number> => {
  const [row] = await owner<{ n: number }[]>`select count(*)::int as n from usage_events where org_id = ${ORG} and kind = 'image'`;
  return row?.n ?? 0;
};
const setSwitch = async (key: string, on: boolean) => {
  await owner`update platform_settings set value = ${owner.json(on)} where key = ${`feature.${key}`}`;
};

interface Generated {
  generation: { generationId: string; fileId: string; model: string; modelLabel: string; framing: string; prompt: string; notesUsed: number; notesOmitted: number };
  /** The board's count as the picture's own transaction left it. */
  generatedTotal: number;
  caption: string;
}

beforeAll(async () => {
  process.env['IMAGE_PROVIDER'] = 'fake';
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  owner = postgres(OWNER_URL, { max: 2, onnotice: () => {} });
  for (const org of [ORG, OTHER]) await owner`insert into orgs (id, org_id, name) values (${org}, ${org}, 'Board Pictures Co')`;
  for (const [who, org, role] of [['designer', ORG, 'designer'], ['viewer', ORG, 'viewer'], ['outsider', OTHER, 'designer']] as const) {
    const [u] = await owner<{ id: string }[]>`insert into users (email) values (${`${who}@board-pictures.test`}) returning id`;
    users[who] = u?.id ?? '';
    await owner`insert into memberships (org_id, user_id, role) values (${org}, ${users[who] ?? ''}::uuid, ${role})`;
  }
  const by = users['designer'] ?? '';
  await owner`select set_config('app.current_org', ${ORG}, false)`;
  projectId = (await owner<{ id: string }[]>`insert into projects (org_id, title) values (${ORG}, 'Board Pictures Test') returning id`)[0]?.id ?? '';
  otherProjectId = (await owner<{ id: string }[]>`insert into projects (org_id, title) values (${ORG}, 'Another production') returning id`)[0]?.id ?? '';
  const [c] = await owner<{ id: string }[]>`
    insert into characters (org_id, project_id, normalized, canonical_name) values (${ORG}, ${projectId}, 'VESNA', 'Vesna') returning id`;
  boardId = (await owner<{ id: string }[]>`
    insert into moodboards (org_id, project_id, subject_kind, character_id, name, created_by)
    values (${ORG}, ${projectId}, 'character', ${c?.id ?? ''}::uuid, 'Vesna — act one', ${by}::uuid) returning id`)[0]?.id ?? '';
  emptyBoardId = (await owner<{ id: string }[]>`
    insert into moodboards (org_id, project_id, subject_kind, character_id, name, created_by)
    values (${ORG}, ${projectId}, 'character', ${c?.id ?? ''}::uuid, 'Nothing written yet', ${by}::uuid) returning id`)[0]?.id ?? '';
  // Two pictures, the SECOND inserted first in time order reversed by their timestamps, so row order is not identity order.
  const shaA = 'a1'.repeat(32);
  const shaB = 'b2'.repeat(32);
  pictures.second = (await owner<{ id: string }[]>`
    insert into moodboard_images (org_id, moodboard_id, storage_key, content_hash, byte_size, media_type, note, change_note, created_by, created_at)
    values (${ORG}, ${boardId}::uuid, ${`orgs/${ORG}/projects/${projectId}/${shaB}`}, ${shaB}, 1000, 'image/png',
            'Dupatta ka border zari wala chahiye', 'Higher collar', ${by}::uuid, '2026-12-01T10:05:00Z') returning id`)[0]?.id ?? '';
  pictures.first = (await owner<{ id: string }[]>`
    insert into moodboard_images (org_id, moodboard_id, storage_key, content_hash, byte_size, media_type, note, created_by, created_at)
    values (${ORG}, ${boardId}::uuid, ${`orgs/${ORG}/projects/${projectId}/${shaA}`}, ${shaA}, 1000, 'image/png',
            'For the wedding night', ${by}::uuid, '2026-12-01T10:00:00Z') returning id`)[0]?.id ?? '';
  await owner`
    insert into moodboard_image_annotations (org_id, moodboard_image_id, type, label, comment, x, y, created_by)
    values (${ORG}, ${pictures.first}::uuid, 'detail', 'Sleeve', 'Add a cuff with three buttons', 0.5, 0.5, ${by}::uuid)`;
  // 0234 starts the switch off: this file turns it on, and turns each off to check its refusal.
  await setSwitch('aiBoardImages', true);
  app = await buildServer({ databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 2, storage: TEST_STORAGE });
  await app.ready();
}, 120_000);

afterAll(async () => {
  await app?.close();
  await owner?.end({ timeout: 5 });
  if (previousProvider === undefined) delete process.env['IMAGE_PROVIDER'];
  else process.env['IMAGE_PROVIDER'] = previousProvider;
});

describe('the prompt, before anything is spent', () => {
  it('is built on the server from the notes, oldest first, and names no character', async () => {
    const before = await imageSpend();
    const r = await app.inject({ method: 'GET', url: `/v1/moodboards/${boardId}/generations/prompt?projectId=${projectId}&framing=whole`, headers: h('designer') });
    expect(r.statusCode, r.body).toBe(200);
    const body = r.json() as { prompt: string; lines: { pictureId: string; source: string; sourceId: string; text: string }[]; omitted: number; imageService: { ready: boolean; fake: boolean } };
    expect(body.lines.map((l) => [l.pictureId, l.source, l.text])).toEqual([
      [pictures.first, 'note', 'For the wedding night'],
      [pictures.first, 'pin', 'Sleeve: Add a cuff with three buttons'],
      [pictures.second, 'note', 'Dupatta ka border zari wala chahiye'],
      [pictures.second, 'change', 'Higher collar'],
    ]);
    for (const l of body.lines) expect(body.prompt).toContain(`- ${l.text}`);
    expect(body.prompt).not.toMatch(/vesna/i);
    expect(body.omitted).toBe(0);
    expect(body.imageService).toMatchObject({ ready: true, fake: true });
    expect(await imageSpend()).toBe(before);
  });

  it('a board nobody has written on says so', async () => {
    const r = await app.inject({ method: 'GET', url: `/v1/moodboards/${emptyBoardId}/generations/prompt?projectId=${projectId}`, headers: h('designer') });
    expect(r.statusCode).toBe(200);
    expect(r.json()).toMatchObject({ prompt: null, reason: 'nothing_to_draw', message: NOTHING_TO_DRAW });
  });
});

describe('two pictures in two framings', () => {
  const kept: Generated[] = [];

  it('each is kept with its receipt, its record, its spend and its reference-only mark', async () => {
    const before = await imageSpend();
    for (const framing of ['whole', 'detail']) {
      const r = await generate(boardId, framing);
      expect(r.statusCode, r.body).toBe(201);
      kept.push(r.json() as Generated);
    }
    expect(kept.map((k) => k.generation.framing)).toEqual(['whole', 'detail']);
    // Each answer counts the board as its own transaction left it, so the board never has to add a picture to a
    // list that may already count it.
    expect(kept.map((k) => k.generatedTotal)).toEqual([1, 2]);
    expect(kept[0]?.generation.prompt).not.toBe(kept[1]?.generation.prompt);
    for (const k of kept) {
      expect(k.caption).toBe(CHOSEN_BY_THE_SERVICE);
      expect(k.generation.model).toBe('fake-image');
      expect(k.generation.modelLabel).toMatch(/no model ran/);
      expect(k.generation.notesUsed).toBe(4);
      const [receipt] = await owner<{ model: string; prompt: string; size: string; sha256: string; storage_key: string }[]>`
        select g.model, g.prompt, g.size, f.sha256, f.storage_key from image_generations g join org_files f on f.id = g.file_id
        where g.id = ${k.generation.generationId}::uuid`;
      expect(receipt).toMatchObject({ model: 'fake-image', prompt: k.generation.prompt, size: '1024' });
      const [record] = await owner<{ moodboard_id: string; framing: string }[]>`
        select moodboard_id, framing from moodboard_generations where generation_id = ${k.generation.generationId}::uuid`;
      expect(record).toEqual({ moodboard_id: boardId, framing: k.generation.framing });
      const [mark] = await owner<{ origin: string }[]>`select origin from reference_only_pictures where sha256 = ${receipt?.sha256 ?? ''}`;
      expect(mark?.origin).toBe('moodboard_generated');
      // The stored bytes are the SAMPLE picture: the word is inked where the glyph table says.
      const png = readPng(await storage.get(receipt?.storage_key ?? ''));
      expect([png.width, png.height]).toEqual([1024, 1024]);
      const { cell, x, y } = sampleLayout(1024);
      let inked = 0;
      for (let cx = 0; cx < 35; cx += 1) {
        const px = x + cx * cell + Math.floor(cell / 2);
        const py = y + Math.floor(cell / 2);
        if (isSampleInk(1024, px, py)) { expect(png.data[(py * 1024 + px) * 4]).toBe(17); inked += 1; }
      }
      expect(inked).toBeGreaterThan(5);
    }
    expect(await imageSpend()).toBe(before + 2);
  });

  it('the board list carries them apart from the uploads, newest first, and counts them on their own', async () => {
    expect(kept).toHaveLength(2);
    const r = await app.inject({ method: 'GET', url: `/v1/projects/${projectId}/moodboards`, headers: h('designer') });
    expect(r.statusCode, r.body).toBe(200);
    const boards = (r.json() as { moodboards: { id: string; imagesTotal: number; generated: { generationId: string }[]; generatedTotal: number }[] }).moodboards;
    const board = boards.find((b) => b.id === boardId);
    expect(board).toBeDefined();
    expect(board?.imagesTotal).toBe(2);
    expect(board?.generatedTotal).toBe(2);
    expect(board?.generated.map((g) => g.generationId)).toEqual([kept[1]?.generation.generationId, kept[0]?.generation.generationId]);
    expect(boards.find((b) => b.id === emptyBoardId)?.generatedTotal).toBe(0);
    // Whether a picture can be drawn at all is said with the list, before anybody clicks: here, the fake.
    expect((r.json() as { imageService: unknown }).imageService).toEqual({
      ready: true, fake: true, model: 'fake-image', label: 'Sample pictures — no model runs', message: null,
    });
  });
});

describe('refusals', () => {
  it('pictures from notes off: 503 naming itself; AI pictures off: 503 naming the broader switch', async () => {
    await setSwitch('aiBoardImages', false);
    const off = await generate(boardId, 'whole');
    expect(off.statusCode).toBe(503);
    expect(off.json()).toEqual({ error: FEATURE_OFF, feature: 'aiBoardImages' });
    await setSwitch('aiBoardImages', true);
    await setSwitch('aiImages', false);
    const parent = await generate(boardId, 'whole');
    expect(parent.statusCode).toBe(503);
    expect(parent.json()).toEqual({ error: FEATURE_OFF, feature: 'aiImages' });
    await setSwitch('aiImages', true);
  });

  it('a viewer is refused; another studio and another project see no board; nothing is spent', async () => {
    const before = await imageSpend();
    expect((await generate(boardId, 'whole', 'viewer')).statusCode).toBe(403);
    expect((await generate(boardId, 'whole', 'outsider', OTHER)).statusCode).toBe(404);
    expect((await generate(boardId, 'whole', 'designer', ORG, otherProjectId)).statusCode).toBe(404);
    expect(await imageSpend()).toBe(before);
  });

  it('a board with no notes, an unknown framing and an unknown field are refused before anything is spent', async () => {
    const before = await imageSpend();
    const empty = await generate(emptyBoardId, 'whole');
    expect(empty.statusCode).toBe(400);
    expect(empty.json()).toMatchObject({ error: 'nothing_to_draw', message: NOTHING_TO_DRAW });
    expect((await generate(boardId, 'sideways')).statusCode).toBe(400);
    const extra = await app.inject({
      method: 'POST', url: `/v1/moodboards/${boardId}/generations?projectId=${projectId}`, headers: h('designer'),
      payload: { framing: 'whole', prompt: 'words from the browser' },
    });
    expect(extra.statusCode).toBe(400);
    expect(await imageSpend()).toBe(before);
  });

  it('an archived production is refused in the words every archived write gets, before anything is spent or kept', async () => {
    const kept = async (): Promise<number> => (await owner<{ n: number }[]>`
      select count(*)::int as n from moodboard_generations where moodboard_id = ${boardId}::uuid`)[0]?.n ?? -1;
    const spentBefore = await imageSpend();
    const keptBefore = await kept();
    expect(keptBefore, 'the count read nothing').toBeGreaterThanOrEqual(0);
    let status = 0;
    let body: unknown = null;
    await owner`update projects set archived_at = now() where id = ${projectId}::uuid`;
    try {
      const r = await generate(boardId, 'whole');
      status = r.statusCode;
      body = r.json();
    } finally {
      await owner`update projects set archived_at = null where id = ${projectId}::uuid`;
    }
    expect(status).toBe(409);
    expect(body).toEqual({ error: ARCHIVED_SENTENCE });
    expect(await imageSpend()).toBe(spentBefore);
    expect(await kept()).toBe(keptBefore);
    // Restored, the same board draws again: the refusal was the archive and nothing else.
    expect((await generate(boardId, 'whole')).statusCode).toBe(201);
  });
});

/*
 * THE SERVICE'S OWN WORDS ARE THE PLATFORM'S. Its key, its organisation id, its limits and billing, and the
 * platform's variable names are none of a studio's business and nothing a studio can act on. So a failed picture
 * answers a fixed sentence from the status alone, and the service's words go to the server's log. The service is
 * stood in for by a stubbed `fetch`: nothing leaves the machine.
 */
describe('a picture that failed tells the studio a fixed sentence, never the platform\'s words', () => {
  /** Not a key: a stand-in long enough to be masked, so a leak would show. */
  const STAND_IN_KEY = 'stand-in-not-a-key-0000-8y8y';
  const PLATFORM_ORG = 'org-StandIn0000';
  const saved: Record<string, string | undefined> = {};

  beforeAll(() => {
    for (const k of ['IMAGE_PROVIDER', 'IMAGE_API_KEY']) saved[k] = process.env[k];
    process.env['IMAGE_PROVIDER'] = 'openai';
    process.env['IMAGE_API_KEY'] = STAND_IN_KEY;
  });

  afterAll(() => {
    vi.unstubAllGlobals();
    for (const [k, v] of Object.entries(saved)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  });

  const CASES: [number, string, number][] = [
    [401, `Incorrect API key provided: ${STAND_IN_KEY}. You can find your API key at the platform's account page.`, 503],
    [429, `Rate limit reached for gpt-image-2 in organization ${PLATFORM_ORG} on images per minute: Limit 5, Used 5.`, 502],
    [403, `Your organization ${PLATFORM_ORG} must be verified to use the model gpt-image-2.`, 502],
    [500, 'The engine is currently overloaded, please try again later.', 502],
  ];

  it.each(CASES)('the service answering HTTP %i', async (status, words, expected) => {
    vi.stubGlobal('fetch', vi.fn(async (): Promise<Response> => new Response(
      JSON.stringify({ error: { message: words, code: null } }), { status, headers: { 'content-type': 'application/json' } })));
    const before = await imageSpend();
    const r = await generate(boardId, 'whole').finally(() => { vi.unstubAllGlobals(); });
    expect(r.statusCode, r.body).toBe(expected);
    expect(r.json()).toEqual(expected === 503
      ? { error: 'image_provider_unavailable', message: IMAGE_WORKSPACE_NOT_SET_UP }
      : { error: 'image_provider_failed', message: noPictureSentence({ reason: words, status, refused: false }) });
    for (const leak of ['IMAGE_API_KEY', 'OPENAI_API_KEY', STAND_IN_KEY.slice(-4), PLATFORM_ORG, words]) {
      expect(r.body, `the answer carried the platform's "${leak}"`).not.toContain(leak);
    }
    expect(await imageSpend(), 'a failed picture was charged').toBe(before);
  });
});

/*
 * POINTS A PERSON CHANGED (sir, 20 December; 0239): "the user changes that point and then the image is generated".
 * Each note line is a point with a key; a changed point is sent by its key, built into the prompt through the same
 * fixed words, and recorded on the board's picture by identity. Every refusal comes before anything is spent.
 */
describe('points a person changes before the picture is drawn', () => {
  interface Point { key: string; pictureId: string; source: string; sourceId: string; suggested: string; text: string }
  const post = (payload: Record<string, unknown>) => app.inject({
    method: 'POST', url: `/v1/moodboards/${boardId}/generations?projectId=${projectId}`, headers: h('designer'), payload,
  });
  const points = async (): Promise<{ prompt: string; lines: Point[]; frame: { before: string; after: string }; pointMax: number }> => {
    const r = await app.inject({ method: 'GET', url: `/v1/moodboards/${boardId}/generations/prompt?projectId=${projectId}&framing=whole`, headers: h('designer') });
    expect(r.statusCode, r.body).toBe(200);
    return r.json() as { prompt: string; lines: Point[]; frame: { before: string; after: string }; pointMax: number };
  };

  it('the points come with their keys, the suggestion, and the fixed words around them — which make the prompt exactly', async () => {
    const read = await points();
    const [pinRow] = await owner<{ id: string }[]>`select id from moodboard_image_annotations where moodboard_image_id = ${pictures.first}::uuid`;
    expect(read.lines.map((l) => l.key)).toEqual([
      `note:${pictures.first}`, `pin:${pinRow?.id ?? ''}`, `note:${pictures.second}`, `change:${pictures.second}`,
    ]);
    for (const l of read.lines) expect(l.suggested).toBe(l.text);
    expect(read.prompt).toBe([read.frame.before, ...read.lines.map((l) => `- ${l.text}`), read.frame.after].join('\n'));
    expect(read.frame.after).toContain('no person');
    expect(read.pointMax).toBe(500);
  });

  it('a changed point is drawn from, kept on the receipt, and recorded by identity; the fixed words stay', async () => {
    const read = await points();
    const change = read.lines.find((l) => l.source === 'change');
    expect(change, 'the board has no change note').toBeDefined();
    const before = await imageSpend();
    const words = 'Mandarin collar, five covered buttons';
    const r = await post({ framing: 'whole', points: [{ key: change?.key ?? '', text: words }] });
    expect(r.statusCode, r.body).toBe(201);
    const kept = r.json() as Generated & { generation: { pointsChanged: number } };
    expect(kept.generation.pointsChanged).toBe(1);
    expect(kept.generation.prompt).toContain(`\n- ${words}\n`);
    expect(kept.generation.prompt).not.toContain(change?.suggested ?? '<none>');
    expect(kept.generation.prompt.startsWith(read.frame.before)).toBe(true);
    expect(kept.generation.prompt.endsWith(read.frame.after)).toBe(true);
    const [row] = await owner<{ points_changed: unknown; notes_used: unknown; prompt: string }[]>`
      select mg.points_changed, mg.notes_used, g.prompt from moodboard_generations mg join image_generations g on g.id = mg.generation_id
      where mg.generation_id = ${kept.generation.generationId}::uuid`;
    expect(row?.points_changed).toEqual([{ pictureId: change?.pictureId, source: 'change', sourceId: change?.sourceId }]);
    expect(row?.notes_used).toHaveLength(4);
    expect(row?.prompt).toBe(kept.generation.prompt);
    expect(await imageSpend()).toBe(before + 1);
    // The board list says it too.
    const list = await app.inject({ method: 'GET', url: `/v1/projects/${projectId}/moodboards`, headers: h('designer') });
    const board = (list.json() as { moodboards: { id: string; generated: { generationId: string; pointsChanged: number }[] }[] }).moodboards.find((b) => b.id === boardId);
    expect(board?.generated.find((g) => g.generationId === kept.generation.generationId)?.pointsChanged).toBe(1);
  });

  it('a click with no changed point records none', async () => {
    const r = await post({ framing: 'cloth' });
    expect(r.statusCode, r.body).toBe(201);
    const kept = r.json() as Generated & { generation: { pointsChanged: number } };
    expect(kept.generation.pointsChanged).toBe(0);
    const [row] = await owner<{ points_changed: unknown }[]>`select points_changed from moodboard_generations where generation_id = ${kept.generation.generationId}::uuid`;
    expect(row?.points_changed).toEqual([]);
  });

  it('every bad set of points is refused in plain words, naming the point by its key, before anything is spent', async () => {
    const read = await points();
    const key = read.lines[0]?.key ?? '';
    const before = await imageSpend();
    const kept = async (): Promise<number> => (await owner<{ n: number }[]>`
      select count(*)::int as n from moodboard_generations where moodboard_id = ${boardId}::uuid`)[0]?.n ?? -1;
    const keptBefore = await kept();
    expect(keptBefore, 'the count read nothing').toBeGreaterThan(0);

    const empty = await post({ framing: 'whole', points: [{ key, text: ' \n ' }] });
    expect(empty.statusCode).toBe(400);
    expect(empty.json()).toEqual({ error: 'point_empty', message: 'A point is empty. Write what you want in it, or put back the suggested words.', point: key });

    const long = await post({ framing: 'whole', points: [{ key, text: 'x'.repeat(501) }] });
    expect(long.statusCode).toBe(400);
    expect(long.json()).toEqual({ error: 'point_too_long', message: 'A point can hold at most 500 characters; this one has 501. Shorten it.', point: key });

    const gone = await post({ framing: 'whole', points: [{ key: 'note:00000000-0000-4000-8000-000000000999', text: 'A different note' }] });
    expect(gone.statusCode).toBe(409);
    expect(gone.json()).toMatchObject({ error: 'point_not_on_board', point: 'note:00000000-0000-4000-8000-000000000999' });

    const twice = await post({ framing: 'whole', points: [{ key, text: 'one' }, { key, text: 'two' }] });
    expect(twice.statusCode).toBe(400);
    expect(twice.json()).toMatchObject({ error: 'point_repeated', point: key });

    const shape = await post({ framing: 'whole', points: 'a whole prompt from the browser' });
    expect(shape.statusCode).toBe(400);
    expect(shape.json()).toEqual({ error: 'points_malformed', message: 'points must be a list of { key, text }.' });

    const many = await post({ framing: 'whole', points: Array.from({ length: 201 }, (_, i) => ({ key: `note:${i}`, text: 'x' })) });
    expect(many.statusCode).toBe(400);
    expect(many.json()).toMatchObject({ error: 'too_many_points' });

    expect(await imageSpend()).toBe(before);
    expect(await kept()).toBe(keptBefore);
  });

  it('a viewer cannot change points either: refused before the points are read', async () => {
    const read = await points();
    const r = await app.inject({
      method: 'POST', url: `/v1/moodboards/${boardId}/generations?projectId=${projectId}`, headers: h('viewer'),
      payload: { framing: 'whole', points: [{ key: read.lines[0]?.key ?? '', text: 'A viewer\'s words' }] },
    });
    expect(r.statusCode).toBe(403);
  });
});
