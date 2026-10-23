/**
 * Study boards (0085) — the Students workspace's own moodboard.
 *
 * What is proved here, in the order a reviewer would ask:
 *   - a study board is created, edited and deleted through its own routes, and
 *     every refusal arrives as a sentence, not a constraint violation;
 *   - its pins go through the EXISTING moodboard image and annotation routes,
 *     unchanged;
 *   - the Designer's list never shows a study board, and these routes can never
 *     reach a character or costume board, even when handed its id;
 *   - another project, and another org, cannot read, edit or delete one.
 *
 * Images are built in memory, as in moodboards.test.ts. Nothing is committed.
 */
import { deflateSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';

/* ── A solid-colour PNG, built here rather than committed ── */

const CRC_TABLE = ((): Uint32Array => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (const byte of buf) c = (CRC_TABLE[(c ^ byte) & 0xff] ?? 0) ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Buffer): Buffer {
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

function png(w: number, h: number, rgb: readonly [number, number, number]): Buffer {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(w, 0);
  header.writeUInt32BE(h, 4);
  header[8] = 8;
  header[9] = 2;
  const row = Buffer.alloc(1 + w * 3);
  for (let x = 0; x < w; x += 1) {
    row[1 + x * 3] = rgb[0];
    row[2 + x * 3] = rgb[1];
    row[3 + x * 3] = rgb[2];
  }
  const raw = Buffer.concat(Array.from({ length: h }, () => row));
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0)),
  ]);
}

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const ORG = '5b005b00-5b00-4b00-8b00-5b005b005b00';
const OTHER_ORG = '5c005c00-5c00-4c00-8c00-5c005c005c00';

let app: FastifyInstance;
let owner: postgres.Sql;
let userId = '';
let otherUserId = '';
let projectId = '';
let secondProjectId = '';
let otherOrgProjectId = '';
let characterId = '';

const auth = () => ({ authorization: `Bearer ${app.jwt.sign({ sub: userId })}`, 'x-org-id': ORG });
const otherAuth = () => ({ authorization: `Bearer ${app.jwt.sign({ sub: otherUserId })}`, 'x-org-id': OTHER_ORG });

interface Board {
  id: string; name: string; brief: string | null; keywords: string[]; palette: string[];
  sources: string | null; createdAt: string; updatedAt: string;
}
interface BoardWithImages extends Board {
  images: {
    id: string; category: string; note: string | null; available: boolean; url: string | null;
    annotations: { id: string; label: string; comment: string }[];
  }[];
  imagesTotal: number;
  imagesAvailable: number;
}

async function createBoard(payload: Record<string, unknown>): Promise<Board> {
  const created = await app.inject({
    method: 'POST', url: `/v1/projects/${projectId}/study-boards`, headers: auth(), payload,
  });
  expect(created.statusCode, created.body).toBe(201);
  return created.json() as Board;
}

async function listStudy(): Promise<BoardWithImages[]> {
  const listed = await app.inject({ method: 'GET', url: `/v1/projects/${projectId}/study-boards`, headers: auth() });
  expect(listed.statusCode, listed.body).toBe(200);
  return (listed.json() as { studyBoards: BoardWithImages[] }).studyBoards;
}

/** The same presign → PUT → register sequence the browser uses. */
async function addPin(boardId: string, rgb: readonly [number, number, number]): Promise<string> {
  const bytes = png(6, 4, rgb);
  const digest = createHash('sha256').update(bytes).digest('hex');
  const presigned = await app.inject({
    method: 'POST', url: `/v1/projects/${projectId}/uploads`, headers: auth(), payload: { sha256: digest },
  });
  expect(presigned.statusCode, presigned.body).toBe(200);
  const put = await fetch((presigned.json() as { url: string }).url, { method: 'PUT', body: bytes });
  expect(put.ok, `storage PUT failed ${put.status}`).toBe(true);
  const added = await app.inject({
    method: 'POST', url: `/v1/moodboards/${boardId}/images?projectId=${projectId}`, headers: auth(),
    payload: { sha256: digest, mediaType: 'image/png', category: 'fabric' },
  });
  expect(added.statusCode, added.body).toBe(201);
  return (added.json() as { id: string }).id;
}

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  owner = postgres(OWNER_URL, { max: 2, onnotice: () => {} });

  await owner`insert into orgs (id, org_id, name) values (${ORG}, ${ORG}, 'Study Co')`;
  const [user] = await owner<{ id: string }[]>`insert into users (email) values ('study@test') returning id`;
  userId = user?.id ?? '';
  await owner`insert into memberships (org_id, user_id, role) values (${ORG}, ${userId}::uuid, 'designer')`;
  const [project] = await owner<{ id: string }[]>`
    insert into projects (org_id, title) values (${ORG}, 'Coursework') returning id`;
  projectId = project?.id ?? '';
  const [second] = await owner<{ id: string }[]>`
    insert into projects (org_id, title) values (${ORG}, 'Another production') returning id`;
  secondProjectId = second?.id ?? '';
  const [character] = await owner<{ id: string }[]>`
    insert into characters (org_id, project_id, normalized, canonical_name)
    values (${ORG}, ${projectId}::uuid, 'VESNA', 'Vesna') returning id`;
  characterId = character?.id ?? '';

  // A SECOND ORG, with its own member and production. RLS is forced, so the
  // owner connection needs the org context to write its rows.
  await owner.begin(async (tx) => {
    await tx`select set_config('app.current_org', ${OTHER_ORG}, true)`;
    await tx`insert into orgs (id, org_id, name) values (${OTHER_ORG}, ${OTHER_ORG}, 'Elsewhere Co')`;
  });
  const [otherUser] = await owner<{ id: string }[]>`insert into users (email) values ('elsewhere@test') returning id`;
  otherUserId = otherUser?.id ?? '';
  await owner.begin(async (tx) => {
    await tx`select set_config('app.current_org', ${OTHER_ORG}, true)`;
    await tx`insert into memberships (org_id, user_id, role) values (${OTHER_ORG}, ${otherUserId}::uuid, 'designer')`;
    const [p] = await tx<{ id: string }[]>`
      insert into projects (org_id, title) values (${OTHER_ORG}, 'Their coursework') returning id`;
    otherOrgProjectId = p?.id ?? '';
  });

  app = await buildServer({ databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 1, storage: TEST_STORAGE });
  await app.ready();
}, 60_000);

afterAll(async () => {
  await app?.close();
  await owner?.end({ timeout: 5 });
});

describe('create', () => {
  it('creates a study board with a brief and keywords, and no palette or sources yet', async () => {
    const board = await createBoard({
      name: '  Bengal 1920s — silhouettes  ',
      brief: 'Research for a character sheet: blouse cuts, drape and jewellery.',
      keywords: ['faded', 'Opulent', 'monsoon light'],
    });
    expect(board.name).toBe('Bengal 1920s — silhouettes');
    expect(board.brief).toBe('Research for a character sheet: blouse cuts, drape and jewellery.');
    expect(board.keywords).toEqual(['faded', 'Opulent', 'monsoon light']);
    expect(board.palette).toEqual([]);
    expect(board.sources).toBeNull();
  });

  it('creates a bare board from a name alone', async () => {
    const board = await createBoard({ name: 'Surreal editorial' });
    expect(board.brief).toBeNull();
    expect(board.keywords).toEqual([]);
  });

  it.each([
    ['no name', {}, /name is required/],
    ['a blank name', { name: '   ' }, /name is required/],
    ['a name past 120 characters — refused, never truncated', { name: 'n'.repeat(121) }, /at most 120/],
    ['a blank brief', { name: 'B', brief: '  ' }, /brief must not be blank/],
    ['a brief past 1000 characters', { name: 'B', brief: 'b'.repeat(1001) }, /at most 1000/],
    ['keywords that are not a list', { name: 'B', keywords: 'faded' }, /list of words/],
    ['a thirteenth keyword', { name: 'B', keywords: Array.from({ length: 13 }, (_, i) => `w${i}`) }, /at most 12/],
    ['the same keyword twice, in two cases', { name: 'B', keywords: ['Faded', 'faded'] }, /listed twice/],
    ['a keyword past 32 characters', { name: 'B', keywords: ['k'.repeat(33)] }, /at most 32/],
    ['a keyword with a line break in it', { name: 'B', keywords: ['faded\nopulent'] }, /single line/],
    ['a production subject', { name: 'B', subjectKind: 'character' }, /unknown field\(s\): subjectKind/],
    ['a character', { name: 'B', characterId: crypto.randomUUID() }, /unknown field\(s\): characterId/],
  ])('refuses %s', async (_label, payload, message) => {
    const refused = await app.inject({
      method: 'POST', url: `/v1/projects/${projectId}/study-boards`, headers: auth(), payload,
    });
    expect(refused.statusCode, refused.body).toBe(400);
    expect((refused.json() as { error: string }).error).toMatch(message);
  });

  it('refuses a project that does not exist', async () => {
    const refused = await app.inject({
      method: 'POST', url: `/v1/projects/${crypto.randomUUID()}/study-boards`, headers: auth(),
      payload: { name: 'Nowhere' },
    });
    expect(refused.statusCode).toBe(404);
  });
});

describe('two lists, never one', () => {
  it('the study list holds study boards only, and the Designer list holds production boards only', async () => {
    const designer = await app.inject({
      method: 'POST', url: `/v1/projects/${projectId}/moodboards`, headers: auth(),
      payload: { name: 'Vesna — Act One', subjectKind: 'character', characterId },
    });
    expect(designer.statusCode, designer.body).toBe(201);
    const designerId = (designer.json() as { id: string }).id;
    const study = await createBoard({ name: 'Lists apart' });

    const studyIds = (await listStudy()).map((b) => b.id);
    expect(studyIds).toContain(study.id);
    expect(studyIds).not.toContain(designerId);

    const designerList = await app.inject({ method: 'GET', url: `/v1/projects/${projectId}/moodboards`, headers: auth() });
    expect(designerList.statusCode).toBe(200);
    const body = designerList.json() as { moodboards: { id: string }[]; orphanedCount: number };
    const designerIds = body.moodboards.map((b) => b.id);
    expect(designerIds).toContain(designerId);
    expect(designerIds).not.toContain(study.id);
    // The defect the filter prevents: a study board falling through to the
    // costume branch and being counted as an orphaned costume.
    expect(body.orphanedCount).toBe(0);
  });

  it('lists boards in creation order, so editing one does not move it', async () => {
    const first = await createBoard({ name: 'Order one' });
    const second = await createBoard({ name: 'Order two' });
    const edited = await app.inject({
      method: 'PATCH', url: `/v1/study-boards/${first.id}?projectId=${projectId}`, headers: auth(),
      payload: { brief: 'Edited after the second board was made.' },
    });
    expect(edited.statusCode, edited.body).toBe(200);
    const ids = (await listStudy()).map((b) => b.id);
    expect(ids.indexOf(first.id)).toBeGreaterThanOrEqual(0);
    expect(ids.indexOf(first.id)).toBeLessThan(ids.indexOf(second.id));
  });
});

describe('pins reuse the moodboard image and annotation routes, unchanged', () => {
  it('uploads a pin, notes it, marks it, and lists it on the study board', async () => {
    const board = await createBoard({ name: 'Pinned' });
    const imageId = await addPin(board.id, [184, 60, 38]);

    const noted = await app.inject({
      method: 'PATCH', url: `/v1/moodboards/${board.id}/images/${imageId}?projectId=${projectId}`, headers: auth(),
      payload: { note: 'The border weave repeats every two fingers.' },
    });
    expect(noted.statusCode, noted.body).toBe(200);
    const marked = await app.inject({
      method: 'POST', url: `/v1/moodboards/${board.id}/images/${imageId}/annotations?projectId=${projectId}`,
      headers: auth(),
      payload: { type: 'neckline', label: 'Neckline', comment: 'High and close — typical of the period.', x: 0.5, y: 0.2 },
    });
    expect(marked.statusCode, marked.body).toBe(201);

    const listed = (await listStudy()).find((b) => b.id === board.id);
    expect(listed, 'the board is missing from the list').toBeDefined();
    expect(listed?.imagesTotal).toBe(1);
    expect(listed?.imagesAvailable).toBe(1);
    expect(listed?.images).toHaveLength(1);
    const pin = listed?.images[0];
    expect(pin?.id).toBe(imageId);
    expect(pin?.category).toBe('fabric');
    expect(pin?.note).toBe('The border weave repeats every two fingers.');
    expect(pin?.available).toBe(true);
    expect(typeof pin?.url).toBe('string');
    expect(pin?.annotations.map((a) => a.label)).toEqual(['Neckline']);
  });
});

describe('edit', () => {
  it('edits every study field, and leaves an absent field alone', async () => {
    const board = await createBoard({ name: 'Editable', brief: 'Kept as it was.', keywords: ['kept'] });
    const edited = await app.inject({
      method: 'PATCH', url: `/v1/study-boards/${board.id}?projectId=${projectId}`, headers: auth(),
      payload: {
        name: 'Edited name',
        palette: ['#B83C26', '#2a6f97'],
        sources: 'Museum archive photographs; the studio library.',
      },
    });
    expect(edited.statusCode, edited.body).toBe(200);
    const body = edited.json() as Board;
    expect(body.name).toBe('Edited name');
    // Lowercased on the way in, so one colour has one spelling.
    expect(body.palette).toEqual(['#b83c26', '#2a6f97']);
    expect(body.sources).toBe('Museum archive photographs; the studio library.');
    // Absent from the request, so untouched.
    expect(body.brief).toBe('Kept as it was.');
    expect(body.keywords).toEqual(['kept']);
  });

  it('null clears the brief and the sources; an empty list clears keywords and palette', async () => {
    const board = await createBoard({ name: 'Clearable', brief: 'Soon gone.', keywords: ['gone'] });
    const cleared = await app.inject({
      method: 'PATCH', url: `/v1/study-boards/${board.id}?projectId=${projectId}`, headers: auth(),
      payload: { brief: null, sources: null, keywords: [], palette: [] },
    });
    expect(cleared.statusCode, cleared.body).toBe(200);
    const body = cleared.json() as Board;
    expect(body.brief).toBeNull();
    expect(body.sources).toBeNull();
    expect(body.keywords).toEqual([]);
    expect(body.palette).toEqual([]);
  });

  it.each([
    ['an empty request', {}, /send at least one/],
    ['an unknown field', { subjectKind: 'study' }, /unknown field\(s\): subjectKind/],
    ['a colour word instead of a hex', { palette: ['red'] }, /#rrggbb/],
    ['a malformed hex', { palette: ['#abcdeg'] }, /#rrggbb/],
    ['a thirteenth colour', { palette: Array.from({ length: 13 }, (_, i) => `#${i.toString(16).padStart(6, '0')}`) }, /at most 12/],
    ['the same colour twice, in two cases', { palette: ['#aa0000', '#AA0000'] }, /listed twice/],
    ['blank sources', { sources: ' ' }, /sources must not be blank/],
    ['sources past 2000 characters', { sources: 's'.repeat(2001) }, /at most 2000/],
    ['a blank name', { name: '' }, /name is required/],
  ])('refuses %s', async (_label, payload, message) => {
    const board = await createBoard({ name: 'Refusals' });
    const refused = await app.inject({
      method: 'PATCH', url: `/v1/study-boards/${board.id}?projectId=${projectId}`, headers: auth(), payload,
    });
    expect(refused.statusCode, refused.body).toBe(400);
    expect((refused.json() as { error: string }).error).toMatch(message);
  });

  it('cannot reach a character board, even when handed its id', async () => {
    const designer = await app.inject({
      method: 'POST', url: `/v1/projects/${projectId}/moodboards`, headers: auth(),
      payload: { name: 'Untouchable', subjectKind: 'character', characterId },
    });
    const designerId = (designer.json() as { id: string }).id;
    const attempt = await app.inject({
      method: 'PATCH', url: `/v1/study-boards/${designerId}?projectId=${projectId}`, headers: auth(),
      payload: { name: 'Taken over' },
    });
    expect(attempt.statusCode).toBe(404);
    const [row] = await owner<{ name: string }[]>`
      select name from moodboards where id = ${designerId}::uuid`;
    expect(row?.name).toBe('Untouchable');
  });
});

describe('read one', () => {
  it('returns the board with its pins', async () => {
    const board = await createBoard({ name: 'Readable' });
    await addPin(board.id, [42, 111, 151]);
    const read = await app.inject({
      method: 'GET', url: `/v1/study-boards/${board.id}?projectId=${projectId}`, headers: auth(),
    });
    expect(read.statusCode, read.body).toBe(200);
    const body = read.json() as BoardWithImages;
    expect(body.name).toBe('Readable');
    expect(body.imagesTotal).toBe(1);
    expect(body.images).toHaveLength(1);
  });

  it('requires projectId', async () => {
    const board = await createBoard({ name: 'Needs a project' });
    const read = await app.inject({ method: 'GET', url: `/v1/study-boards/${board.id}`, headers: auth() });
    expect(read.statusCode).toBe(400);
    expect((read.json() as { error: string }).error).toMatch(/projectId query parameter is required/);
  });
});

describe('delete', () => {
  it('removes the board with its pins and their marks, and says how many', async () => {
    const board = await createBoard({ name: 'Going' });
    const imageId = await addPin(board.id, [10, 20, 30]);
    await addPin(board.id, [30, 20, 10]);
    const marked = await app.inject({
      method: 'POST', url: `/v1/moodboards/${board.id}/images/${imageId}/annotations?projectId=${projectId}`,
      headers: auth(), payload: { type: 'detail', label: 'Hem', comment: 'Scalloped edge.', x: 0.4, y: 0.9 },
    });
    expect(marked.statusCode, marked.body).toBe(201);

    const removed = await app.inject({
      method: 'DELETE', url: `/v1/study-boards/${board.id}?projectId=${projectId}`, headers: auth(),
    });
    expect(removed.statusCode, removed.body).toBe(200);
    expect(removed.json()).toEqual({ id: board.id, removedImages: 2, removedAnnotations: 1 });

    const again = await app.inject({
      method: 'GET', url: `/v1/study-boards/${board.id}?projectId=${projectId}`, headers: auth(),
    });
    expect(again.statusCode).toBe(404);
    await owner.begin(async (tx) => {
      await tx`select set_config('app.current_org', ${ORG}, true)`;
      const [left] = await tx<{ n: number }[]>`
        select count(*)::int as n from moodboard_images where moodboard_id = ${board.id}::uuid`;
      expect(left?.n).toBe(0);
    });
  });

  it('cannot delete a character board', async () => {
    const designer = await app.inject({
      method: 'POST', url: `/v1/projects/${projectId}/moodboards`, headers: auth(),
      payload: { name: 'Still here', subjectKind: 'character', characterId },
    });
    const designerId = (designer.json() as { id: string }).id;
    const attempt = await app.inject({
      method: 'DELETE', url: `/v1/study-boards/${designerId}?projectId=${projectId}`, headers: auth(),
    });
    expect(attempt.statusCode).toBe(404);
    const [row] = await owner<{ n: number }[]>`select count(*)::int as n from moodboards where id = ${designerId}::uuid`;
    expect(row?.n).toBe(1);
  });
});

describe('isolation', () => {
  it('another project in the same org cannot read, edit or delete a study board', async () => {
    const board = await createBoard({ name: 'This production only' });
    const read = await app.inject({
      method: 'GET', url: `/v1/study-boards/${board.id}?projectId=${secondProjectId}`, headers: auth(),
    });
    expect(read.statusCode).toBe(404);
    const edit = await app.inject({
      method: 'PATCH', url: `/v1/study-boards/${board.id}?projectId=${secondProjectId}`, headers: auth(),
      payload: { name: 'Moved' },
    });
    expect(edit.statusCode).toBe(404);
    const remove = await app.inject({
      method: 'DELETE', url: `/v1/study-boards/${board.id}?projectId=${secondProjectId}`, headers: auth(),
    });
    expect(remove.statusCode).toBe(404);
    const secondList = await app.inject({
      method: 'GET', url: `/v1/projects/${secondProjectId}/study-boards`, headers: auth(),
    });
    expect(secondList.statusCode).toBe(200);
    expect((secondList.json() as { studyBoards: Board[] }).studyBoards.map((b) => b.id)).not.toContain(board.id);
  });

  it('another org sees nothing of it, by id or by project', async () => {
    const board = await createBoard({ name: 'Ours alone' });
    const byId = await app.inject({
      method: 'GET', url: `/v1/study-boards/${board.id}?projectId=${projectId}`, headers: otherAuth(),
    });
    expect(byId.statusCode).toBe(404);
    const byProject = await app.inject({
      method: 'GET', url: `/v1/projects/${projectId}/study-boards`, headers: otherAuth(),
    });
    expect(byProject.statusCode).toBe(404);
    const theirs = await app.inject({
      method: 'GET', url: `/v1/projects/${otherOrgProjectId}/study-boards`, headers: otherAuth(),
    });
    expect(theirs.statusCode, theirs.body).toBe(200);
    expect((theirs.json() as { studyBoards: Board[] }).studyBoards).toEqual([]);
  });
});
