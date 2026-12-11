/**
 * SIR'S 10 DECEMBER VIDEO ANALYSIS — what a person keeps (routes/video-analysis-curation.ts, table 0188).
 *
 * Pinned here:
 *   - a new analysis opens with his Favourites folder and nothing else;
 *   - a name is kept against the transcript's own label, replaced, and cleared by a blank;
 *   - a scene is marked where a person says it starts, once per place, renamed, given a board (one or all)
 *     and deleted; scenes come back in the order they start;
 *   - a frame is one of the studio's pictures named by its id (never a storage path): another studio's picture
 *     reads as absent, a document is refused; its speaker, look, garments, era, remark and mood board place are
 *     a person's, kept as sent — a blank word is absent, never an empty string — and a bad garment is refused
 *     in words; deleting the frame deletes its picture, row and stored object;
 *   - a scene or a frame has one place in the wish list: saving it again moves it; a folder name is kept once
 *     whatever its case;
 *   - deleting the analysis deletes its frames' pictures;
 *   - another studio reads and changes none of it, at the database tier and at the storage tier; a viewer
 *     changes none of it.
 */
import { createHash } from 'node:crypto';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import { createS3Storage, ensureBucket } from '../src/storage.js';
import type { VaCuration } from '../src/routes/video-analysis-curation.js';
import { VISION_UNAVAILABLE, type VideoAnalysisDto } from '../src/routes/video-analyses.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const ORG = 'c7c7c7c7-c7c7-4c7c-8c7c-c7c7c7c7c7c7';
const OTHER = 'd7d7d7d7-d7d7-4d7d-8d7d-d7d7d7d7d7d7';
const storage = createS3Storage(TEST_STORAGE);

const TRANSCRIPT = [
  '[00:03] VESNA: The grey coat again.',
  '[00:09] DRAGUTIN MILOSAVLJEVIC: It is the one I was issued.',
].join('\n');

let app: FastifyInstance;
let owner: postgres.Sql;
const users: Record<'designer' | 'viewer' | 'other', string> = { designer: '', viewer: '', other: '' };
type Who = keyof typeof users;

const call = (who: Who, method: 'GET' | 'POST' | 'PUT' | 'DELETE', url: string, payload?: unknown) => app.inject({
  method, url,
  headers: { authorization: `Bearer ${app.jwt.sign({ sub: users[who] })}`, 'x-org-id': who === 'other' ? OTHER : ORG },
  ...(payload === undefined ? {} : { payload: payload as Record<string, unknown> }),
});
const curationOf = (r: { json: () => unknown }): VaCuration => (r.json() as { curation: VaCuration }).curation;

const analysis = async (): Promise<string> => {
  const r = await call('designer', 'POST', '/v1/video-analyses', { title: 'Fitting walk', transcript: TRANSCRIPT });
  expect(r.statusCode, r.body).toBe(201);
  return (r.json() as { analysis: VideoAnalysisDto }).analysis.id;
};

let n = 0;
/** A captured frame's picture, uploaded the way the browser uploads it: presign, PUT the bytes, confirm. */
async function picture(who: Who, kind: 'picture' | 'document' = 'picture'): Promise<{ id: string; key: string }> {
  n += 1;
  const bytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, n, n + 1, n + 2, 0x10, 0x20, 0x30]);
  const claim = {
    kind, sha256: createHash('sha256').update(bytes).digest('hex'), byteSize: bytes.length, contentType: 'image/jpeg', name: `frame-${n}.jpg`,
  };
  const pre = await call(who, 'POST', '/v1/files/presign', claim);
  expect(pre.statusCode, pre.body).toBe(200);
  const put = await fetch(pre.json().uploadUrl as string, { method: 'PUT', body: bytes.slice().buffer });
  expect(put.ok).toBe(true);
  const ok = await call(who, 'POST', '/v1/files/confirm', claim);
  expect(ok.statusCode, ok.body).toBe(201);
  return { id: (ok.json() as { file: { id: string } }).file.id, key: pre.json().storageKey as string };
}

async function frame(a: string, at = 9_000, speakerLabel: string | null = 'VESNA'): Promise<{ frameId: string; file: { id: string; key: string } }> {
  const file = await picture('designer');
  const r = await call('designer', 'POST', `/v1/video-analyses/${a}/frames`, { fileId: file.id, atMs: at, speakerLabel });
  expect(r.statusCode, r.body).toBe(201);
  return { frameId: (r.json() as { frameId: string }).frameId, file };
}

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  await ensureBucket(TEST_STORAGE);
  owner = postgres(OWNER_URL, { max: 2, onnotice: () => {} });
  for (const [org, name] of [[ORG, 'Frame Co'], [OTHER, 'Other Frames']] as const) {
    await owner`insert into orgs (id, org_id, name) values (${org}, ${org}, ${name})`;
  }
  for (const [who, org, role] of [['designer', ORG, 'designer'], ['viewer', ORG, 'viewer'], ['other', OTHER, 'designer']] as const) {
    const [u] = await owner<{ id: string }[]>`insert into users (email) values (${`${who}@frames.test`}) returning id`;
    users[who] = u?.id ?? '';
    await owner`insert into memberships (org_id, user_id, role) values (${org}, ${users[who]}::uuid, ${role})`;
  }
  app = await buildServer({ databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 2, storage: TEST_STORAGE });
  await app.ready();
}, 60_000);

afterAll(async () => {
  await app.close();
  await owner.end();
});

describe('a new analysis', () => {
  it('opens with his Favourites folder and nothing else', async () => {
    const a = await analysis();
    const r = await call('designer', 'GET', `/v1/video-analyses/${a}/curation`);
    expect(r.statusCode, r.body).toBe(200);
    const c = curationOf(r);
    expect(c.folders.map((f) => f.name)).toEqual(['Favourites']);
    expect([c.names, c.scenes, c.frames, c.wish]).toEqual([[], [], [], []]);
  });
});

describe('names', () => {
  it('a name is kept against the label as written, replaced, and cleared by a blank', async () => {
    const a = await analysis();
    let r = await call('designer', 'PUT', `/v1/video-analyses/${a}/names`, { label: 'DRAGUTIN MILOSAVLJEVIC', name: '  The quartermaster ' });
    expect(r.statusCode, r.body).toBe(200);
    expect(curationOf(r).names).toEqual([{ label: 'DRAGUTIN MILOSAVLJEVIC', name: 'The quartermaster' }]);
    r = await call('designer', 'PUT', `/v1/video-analyses/${a}/names`, { label: 'DRAGUTIN MILOSAVLJEVIC', name: 'Dragutin' });
    expect(curationOf(r).names).toEqual([{ label: 'DRAGUTIN MILOSAVLJEVIC', name: 'Dragutin' }]);
    r = await call('designer', 'PUT', `/v1/video-analyses/${a}/names`, { label: 'DRAGUTIN MILOSAVLJEVIC', name: '   ' });
    expect(curationOf(r).names).toEqual([]);
  });

  it('a label or a name that cannot be kept is refused in words', async () => {
    const a = await analysis();
    const long = await call('designer', 'PUT', `/v1/video-analyses/${a}/names`, { label: 'VESNA', name: 'n'.repeat(81) });
    expect(long.statusCode).toBe(400);
    expect(long.json().error).toBe('A name is 80 characters at most.');
    const none = await call('designer', 'PUT', `/v1/video-analyses/${a}/names`, { name: 'Vesna' });
    expect(none.statusCode).toBe(400);
    expect(none.json().error).toMatch(/^Name the speaker label/);
    const extra = await call('designer', 'PUT', `/v1/video-analyses/${a}/names`, { label: 'VESNA', name: 'Vesna', colour: 'red' });
    expect(extra.json().error).toBe('unknown field(s): colour');
  });
});

describe('scenes', () => {
  it('are marked once per place, come back in the order they start, are renamed, boarded and deleted', async () => {
    const a = await analysis();
    const late = await call('designer', 'POST', `/v1/video-analyses/${a}/scenes`, { startMs: 60_000, title: 'Courtyard' });
    expect(late.statusCode, late.body).toBe(201);
    const early = await call('designer', 'POST', `/v1/video-analyses/${a}/scenes`, { startMs: 0, title: 'Market' });
    expect(curationOf(early).scenes.map((s) => s.title)).toEqual(['Market', 'Courtyard']);
    const again = await call('designer', 'POST', `/v1/video-analyses/${a}/scenes`, { startMs: 60_000, title: 'Courtyard again' });
    expect(again.statusCode).toBe(409);
    expect(again.json().error).toBe('A scene already starts there.');
    const fraction = await call('designer', 'POST', `/v1/video-analyses/${a}/scenes`, { startMs: 1.5, title: 'Half' });
    expect(fraction.statusCode).toBe(400);

    const courtyard = curationOf(early).scenes.find((s) => s.title === 'Courtyard');
    expect(courtyard?.boardAt).toBeNull();
    let r = await call('designer', 'PUT', `/v1/video-analyses/${a}/scenes/${courtyard?.id ?? ''}`, { title: 'Back courtyard', board: true });
    expect(r.statusCode, r.body).toBe(200);
    const boarded = curationOf(r).scenes.find((s) => s.id === courtyard?.id);
    expect(boarded).toMatchObject({ title: 'Back courtyard', startMs: 60_000 });
    expect(boarded?.boardAt).not.toBeNull();
    expect(curationOf(r).scenes.find((s) => s.title === 'Market')?.boardAt).toBeNull();

    r = await call('designer', 'POST', `/v1/video-analyses/${a}/boards`, {});
    expect(curationOf(r).scenes.every((s) => s.boardAt !== null)).toBe(true);
    expect(curationOf(r).scenes).toHaveLength(2);
    r = await call('designer', 'PUT', `/v1/video-analyses/${a}/scenes/${courtyard?.id ?? ''}`, { board: false });
    expect(curationOf(r).scenes.find((s) => s.id === courtyard?.id)?.boardAt).toBeNull();

    r = await call('designer', 'DELETE', `/v1/video-analyses/${a}/scenes/${courtyard?.id ?? ''}`);
    expect(curationOf(r).scenes.map((s) => s.title)).toEqual(['Market']);
  });

  it('boards need a scene first', async () => {
    const a = await analysis();
    const r = await call('designer', 'POST', `/v1/video-analyses/${a}/boards`, {});
    expect(r.statusCode).toBe(400);
    expect(r.json().error).toMatch(/^Mark a scene in the Script tab first/);
  });
});

describe('frames', () => {
  it('are a picture of this studio named by its id; a storage path, another studio’s picture and a document are refused', async () => {
    const a = await analysis();
    const mine = await picture('designer');
    const path = await call('designer', 'POST', `/v1/video-analyses/${a}/frames`, { storageKey: mine.key, atMs: 0 });
    expect(path.statusCode).toBe(400);
    expect(path.json().error).toMatch(/^storageKey is not accepted/);
    const theirs = await picture('other');
    const cross = await call('designer', 'POST', `/v1/video-analyses/${a}/frames`, { fileId: theirs.id, atMs: 0 });
    expect(cross.statusCode).toBe(404);
    expect(cross.json().error).toBe('That picture is not one of this studio’s uploads.');
    const doc = await picture('designer', 'document');
    const notPicture = await call('designer', 'POST', `/v1/video-analyses/${a}/frames`, { fileId: doc.id, atMs: 0 });
    expect(notPicture.statusCode).toBe(400);
    // Another studio's picture is untouched by the attempt: its row and its bytes are still there.
    const [row] = await owner<{ n: number }[]>`select count(*)::int as n from org_files where id = ${theirs.id}::uuid`;
    expect(row?.n).toBe(1);
    expect(await storage.head(theirs.key)).not.toBeNull();
  });

  it('keep what a person tags, as sent; a blank word is absent; a bad garment is refused in words', async () => {
    const a = await analysis();
    const { frameId } = await frame(a, 9_400);
    const r = await call('designer', 'PUT', `/v1/video-analyses/${a}/frames/${frameId}`, {
      look: 2, era: ' 1950s ', remark: 'The coat reads too new.', mood: true,
      garments: [{ category: 'Outerwear', type: 'coat', colour: 'navy', pattern: '', fabric: 'wool' }, { category: 'Footwear' }],
    });
    expect(r.statusCode, r.body).toBe(200);
    const f = curationOf(r).frames.find((x) => x.id === frameId);
    expect(f).toMatchObject({
      atMs: 9_400, speakerLabel: 'VESNA', look: 2, era: '1950s', remark: 'The coat reads too new.',
      garments: [
        { category: 'Outerwear', type: 'coat', colour: 'navy', pattern: null, fabric: 'wool' },
        { category: 'Footwear', type: null, colour: null, pattern: null, fabric: null },
      ],
    });
    expect(f?.pushedAt).not.toBeNull();
    const [stored] = await owner<{ g: unknown }[]>`select garments as g from video_analysis_frames where id = ${frameId}::uuid`;
    expect(stored?.g).toEqual([{ category: 'Outerwear', type: 'coat', colour: 'navy', fabric: 'wool' }, { category: 'Footwear' }]);

    const off = await call('designer', 'PUT', `/v1/video-analyses/${a}/frames/${frameId}`, { mood: false, speakerLabel: null, look: null });
    expect(curationOf(off).frames.find((x) => x.id === frameId)).toMatchObject({ pushedAt: null, speakerLabel: null, look: null, era: '1950s' });

    const hat = await call('designer', 'PUT', `/v1/video-analyses/${a}/frames/${frameId}`, { garments: [{ category: 'Hat' }] });
    expect(hat.statusCode).toBe(400);
    expect(hat.json().error).toBe("A garment's category is one of Top, Bottom, Outerwear, Footwear, Accessory.");
    const look = await call('designer', 'PUT', `/v1/video-analyses/${a}/frames/${frameId}`, { look: 13 });
    expect(look.json().error).toBe('A look is numbered 1 to 12.');
  });

  it('deleting a frame deletes its picture: the row and the stored object', async () => {
    const a = await analysis();
    const { frameId, file } = await frame(a);
    expect(await storage.head(file.key)).not.toBeNull();
    const r = await call('designer', 'DELETE', `/v1/video-analyses/${a}/frames/${frameId}`);
    expect(r.statusCode, r.body).toBe(200);
    expect(curationOf(r).frames).toEqual([]);
    const [row] = await owner<{ n: number }[]>`select count(*)::int as n from org_files where id = ${file.id}::uuid`;
    expect(row?.n).toBe(0);
    expect(await storage.head(file.key)).toBeNull();
  });
});

describe('the wish list', () => {
  it('gives a scene or a frame one place: saving it again moves it; a folder name is kept once whatever its case', async () => {
    const a = await analysis();
    const sc = curationOf(await call('designer', 'POST', `/v1/video-analyses/${a}/scenes`, { startMs: 0, title: 'Market' })).scenes[0];
    const { frameId } = await frame(a);
    let r = await call('designer', 'PUT', `/v1/video-analyses/${a}/wish`, { folder: 'Favourites', sceneId: sc?.id });
    expect(r.statusCode, r.body).toBe(200);
    r = await call('designer', 'PUT', `/v1/video-analyses/${a}/wish`, { folder: 'Favourites', frameId });
    const fav = curationOf(r).folders.find((f) => f.name === 'Favourites');
    expect(curationOf(r).wish.filter((w) => w.folderId === fav?.id)).toHaveLength(2);

    const made = await call('designer', 'POST', `/v1/video-analyses/${a}/wish-folders`, { name: 'Night looks' });
    expect(made.statusCode, made.body).toBe(201);
    const twice = await call('designer', 'POST', `/v1/video-analyses/${a}/wish-folders`, { name: ' night LOOKS ' });
    expect(twice.statusCode).toBe(409);
    expect(twice.json().error).toBe('That folder already exists.');

    r = await call('designer', 'PUT', `/v1/video-analyses/${a}/wish`, { folder: 'Night looks', frameId });
    const c = curationOf(r);
    const night = c.folders.find((f) => f.name === 'Night looks');
    expect(c.wish.filter((w) => w.frameId === frameId)).toEqual([expect.objectContaining({ folderId: night?.id })]);
    expect(c.wish).toHaveLength(2);

    const item = c.wish.find((w) => w.sceneId === sc?.id);
    r = await call('designer', 'DELETE', `/v1/video-analyses/${a}/wish/${item?.id ?? ''}`);
    expect(curationOf(r).wish.map((w) => w.frameId)).toEqual([frameId]);
  });

  it('refuses a frame of another analysis, and a body naming both or neither', async () => {
    const a = await analysis();
    const b = await analysis();
    const { frameId } = await frame(b);
    const r = await call('designer', 'PUT', `/v1/video-analyses/${a}/wish`, { folder: 'Favourites', frameId });
    expect(r.statusCode).toBe(404);
    const both = await call('designer', 'PUT', `/v1/video-analyses/${a}/wish`, { folder: 'Favourites', frameId, sceneId: frameId });
    expect(both.statusCode).toBe(400);
    const neither = await call('designer', 'PUT', `/v1/video-analyses/${a}/wish`, { folder: 'Favourites' });
    expect(neither.statusCode).toBe(400);
  });
});

describe('deleting the analysis', () => {
  it('deletes its frames and their pictures', async () => {
    const a = await analysis();
    const one = await frame(a, 1_000);
    const two = await frame(a, 2_000);
    const r = await call('designer', 'DELETE', `/v1/video-analyses/${a}`);
    expect(r.statusCode, r.body).toBe(204);
    const [row] = await owner<{ n: number }[]>`select count(*)::int as n from org_files where id in (${one.file.id}::uuid, ${two.file.id}::uuid)`;
    expect(row?.n).toBe(0);
    expect(await storage.head(one.file.key)).toBeNull();
    expect(await storage.head(two.file.key)).toBeNull();
  });
});

describe('another studio, and a viewer', () => {
  it('another studio reads and changes none of it; a viewer changes none of it', async () => {
    const a = await analysis();
    const { frameId } = await frame(a);
    await call('designer', 'PUT', `/v1/video-analyses/${a}/names`, { label: 'VESNA', name: 'Vesna' });
    for (const [method, url, body] of [
      ['GET', `/v1/video-analyses/${a}/curation`, undefined],
      ['PUT', `/v1/video-analyses/${a}/names`, { label: 'VESNA', name: 'Somebody else' }],
      ['POST', `/v1/video-analyses/${a}/scenes`, { startMs: 0, title: 'Theirs' }],
      ['PUT', `/v1/video-analyses/${a}/frames/${frameId}`, { remark: 'Theirs' }],
      ['DELETE', `/v1/video-analyses/${a}/frames/${frameId}`, undefined],
      ['PUT', `/v1/video-analyses/${a}/wish`, { folder: 'Favourites', frameId }],
    ] as const) {
      const r = await call('other', method, url, body);
      expect(r.statusCode, `${method} ${url}`).toBe(404);
      const v = await call('viewer', method, url, body);
      expect(v.statusCode, `viewer ${method} ${url}`).toBe(method === 'GET' ? 200 : 403);
    }
    const c = curationOf(await call('designer', 'GET', `/v1/video-analyses/${a}/curation`));
    expect(c.names).toEqual([{ label: 'VESNA', name: 'Vesna' }]);
    expect(c.scenes).toEqual([]);
    expect(c.frames.map((f) => [f.id, f.remark])).toEqual([[frameId, null]]);
    expect(c.wish).toEqual([]);
  });
});

describe('the garments a model sees in the kept frames (POST /v1/video-analyses/:id/garments)', () => {
  const usage = async (): Promise<number> => {
    const [row] = await owner<{ n: number }[]>`select count(*)::int as n from usage_events where org_id = ${ORG}`;
    return row?.n ?? 0;
  };

  it('asked with no frames kept, it is refused in words, and nothing is spent', async () => {
    const a = await analysis();
    const before = await usage();
    const r = await call('designer', 'POST', `/v1/video-analyses/${a}/garments`);
    expect(r.statusCode).toBe(400);
    expect((r.json() as { error: string }).error).toMatch(/Keep a frame/);
    expect(await usage()).toBe(before);
  });

  it('reads the frames in time order and files each answer under the frame it is about, by id, apart from the person’s own tags', async () => {
    const a = await analysis();
    // Kept out of order: the second kept is the earlier moment.
    const late = await frame(a, 20_000);
    const early = await frame(a, 4_000);
    const r = await call('designer', 'POST', `/v1/video-analyses/${a}/garments`);
    expect(r.statusCode, r.body).toBe(200);
    const g = (r.json() as { analysis: VideoAnalysisDto }).analysis.garments;
    expect(g).not.toBeNull();
    expect(g?.result.frames.map((f) => [f.frameId, f.atMs])).toEqual([[early.frameId, 4_000], [late.frameId, 20_000]]);
    expect(g?.result.frames[0]?.garments[0]).toEqual({ category: 'Top', type: 'FAKE garment', colour: null, pattern: null, fabric: 'FAKE: no model looked' });
    expect(g?.by).toMatchObject({ model: 'fake', modelLabel: 'the FAKE provider (no model ran)', provider: 'fake', frameIds: [early.frameId, late.frameId], framesKept: 2 });
    // The person's own garment tags on the frame are untouched: the model's reading is kept beside them.
    const c = curationOf(await call('designer', 'GET', `/v1/video-analyses/${a}/curation`));
    expect(c.frames).toHaveLength(2);
    expect(c.frames.every((f) => f.garments.length === 0)).toBe(true);
  });

  it('a frame whose picture has gone from storage is left out and counted, never a failure', async () => {
    const a = await analysis();
    const gone = await frame(a, 1_000);
    const kept = await frame(a, 2_000);
    await storage.delete(gone.file.key);
    const r = await call('designer', 'POST', `/v1/video-analyses/${a}/garments`);
    expect(r.statusCode, r.body).toBe(200);
    const g = (r.json() as { analysis: VideoAnalysisDto }).analysis.garments;
    expect(g?.result.frames.map((f) => f.frameId)).toEqual([kept.frameId]);
    expect(g?.by).toMatchObject({ frameIds: [kept.frameId], framesKept: 2 });
  });

  it('a text model that cannot read pictures says so, and nothing is sent or spent', async () => {
    const vars = ['LLM_PROVIDER', 'LLM_BASE_URL', 'LLM_MODEL', 'LLM_API_KEY', 'LLM_VISION_MODEL'] as const;
    const saved = Object.fromEntries(vars.map((k) => [k, process.env[k]]));
    const a = await analysis();
    await frame(a);
    process.env['LLM_PROVIDER'] = 'compat';
    // Nothing listens here; a request sent would come back as a network failure, not this 503.
    process.env['LLM_BASE_URL'] = 'http://127.0.0.1:9/v1';
    process.env['LLM_MODEL'] = 'some-text-model';
    process.env['LLM_API_KEY'] = 'compat-test-key-NOT-REAL-31';
    delete process.env['LLM_VISION_MODEL'];
    try {
      const before = await usage();
      const r = await call('designer', 'POST', `/v1/video-analyses/${a}/garments`);
      expect(r.statusCode, r.body).toBe(503);
      expect(r.json()).toMatchObject({ error: 'vision_unavailable', message: VISION_UNAVAILABLE });
      expect(r.body).not.toContain('compat-test-key-NOT-REAL-31');
      expect(await usage()).toBe(before);
      const after = await call('designer', 'GET', `/v1/video-analyses/${a}`);
      expect((after.json() as { analysis: VideoAnalysisDto }).analysis.garments).toBeNull();
    } finally {
      for (const k of vars) {
        const was = saved[k];
        if (was === undefined) delete process.env[k];
        else process.env[k] = was;
      }
    }
  });

  it('garments cannot be sent by a person: the reading is the model’s alone', async () => {
    const a = await analysis();
    const r = await call('designer', 'PUT', `/v1/video-analyses/${a}`, { garments: { result: { frames: [] } } });
    expect(r.statusCode).toBe(400);
  });

  it('a viewer cannot run it, and another studio cannot see the analysis', async () => {
    const a = await analysis();
    await frame(a);
    expect((await call('viewer', 'POST', `/v1/video-analyses/${a}/garments`)).statusCode).toBe(403);
    expect((await call('other', 'POST', `/v1/video-analyses/${a}/garments`)).statusCode).toBe(404);
  });
});
