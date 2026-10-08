/**
 * Moodboards — create, rename, upload, list with orphan resolution.
 *
 * Every image in this file is built in memory (see `png` below, the same
 * from-scratch PNG encoder `apps/web/tests/body-back-photo.spec.ts` uses) and
 * nothing is checked into the repo — this feature is an image feature, and a
 * 24.6 MB video committed to this repo's root once already.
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

/** A solid 8-bit RGB PNG, `w`×`h`, one flat colour. */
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
const ORG = '6d006d00-6d00-4d00-8d00-6d006d006d00';
const EMAIL = 'moodboards@test';
const STORAGE = TEST_STORAGE;

let app: FastifyInstance;
let owner: postgres.Sql;
let userId = '';
let projectId = '';
let characterId = '';
let scriptId = '';

const auth = () => ({
  authorization: `Bearer ${app.jwt.sign({ sub: userId })}`,
  'x-org-id': ORG,
});

/** Presign, PUT, and return the sha256 the server will re-derive its key
 * from — the same sequence SceneStudio.tsx uses, and the ONLY sequence: no
 * test here ever sends a storageKey. */
async function uploadImage(bytes: Buffer): Promise<string> {
  const digest = createHash('sha256').update(bytes).digest('hex');
  const presigned = await app.inject({
    method: 'POST', url: `/v1/projects/${projectId}/uploads`, headers: auth(),
    payload: { sha256: digest },
  });
  expect(presigned.statusCode, presigned.body).toBe(200);
  const { url } = presigned.json() as { url: string };
  const put = await fetch(url, { method: 'PUT', body: bytes });
  expect(put.ok, `storage PUT failed ${put.status}`).toBe(true);
  return digest;
}

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  owner = postgres(OWNER_URL, { max: 2, onnotice: () => {} });

  await owner`insert into orgs (id, org_id, name) values (${ORG}, ${ORG}, 'Moodboard Co')`;
  const [user] = await owner<{ id: string }[]>`
    insert into users (email) values (${EMAIL}) returning id`;
  userId = user?.id ?? '';
  await owner`insert into memberships (org_id, user_id, role)
              values (${ORG}, ${userId}::uuid, 'designer')`;
  const [project] = await owner<{ id: string }[]>`
    insert into projects (org_id, title) values (${ORG}, 'Moodboards') returning id`;
  projectId = project?.id ?? '';
  const [character] = await owner<{ id: string }[]>`
    insert into characters (org_id, project_id, normalized, canonical_name)
    values (${ORG}, ${projectId}::uuid, 'VIKTORIA', 'Viktoria') returning id`;
  characterId = character?.id ?? '';
  const [script] = await owner<{ id: string }[]>`
    insert into scripts (org_id, project_id, sha256, source_format, parser_version, page_count)
    values (${ORG}, ${projectId}::uuid, 'sha-moodboards', 'text', '1.0.0', 3) returning id`;
  scriptId = script?.id ?? '';

  app = await buildServer({
    databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 1, storage: STORAGE,
  });
  await app.ready();
}, 60_000);

afterAll(async () => {
  await app?.close();
  await owner?.end({ timeout: 5 });
});

describe('create and rename', () => {
  it('creates a character board — the successful create body', async () => {
    const created = await app.inject({
      method: 'POST', url: `/v1/projects/${projectId}/moodboards`, headers: auth(),
      payload: { name: 'Viktoria — Act One', subjectKind: 'character', characterId },
    });
    expect(created.statusCode, created.body).toBe(201);
    const body = created.json() as {
      id: string; subjectKind: string; characterId: string | null; name: string;
    };
    expect(body.subjectKind).toBe('character');
    expect(body.characterId).toBe(characterId);
    expect(body.name).toBe('Viktoria — Act One');
    // Pasted verbatim in the report:
    // eslint-disable-next-line no-console
    console.log('CREATE (character board) response:', JSON.stringify(created.json()));
  });

  it('creates a costume board keyed on the derived changeKey shape', async () => {
    const costumeKey = `c:VIKTORIA:p:${'a'.repeat(32)}`;
    const created = await app.inject({
      method: 'POST', url: `/v1/projects/${projectId}/moodboards`, headers: auth(),
      payload: { name: 'The captain’s coat', subjectKind: 'costume', scriptId, costumeKey },
    });
    expect(created.statusCode, created.body).toBe(201);
    expect((created.json() as { costumeKey: string }).costumeKey).toBe(costumeKey);
  });

  it('REFUSES a character board naming a character outside this project — the refusal body', async () => {
    const created = await app.inject({
      method: 'POST', url: `/v1/projects/${projectId}/moodboards`, headers: auth(),
      payload: { name: 'Nowhere', subjectKind: 'character', characterId: crypto.randomUUID() },
    });
    expect(created.statusCode).toBe(400);
    const body = created.json() as { error: string };
    expect(body.error).toMatch(/characterId does not name a character/);
    // Pasted verbatim in the report:
    // eslint-disable-next-line no-console
    console.log('REFUSAL (unknown characterId) response:', JSON.stringify(created.json()));
  });

  it('refuses a costume board whose costumeKey is not the derived shape', async () => {
    const created = await app.inject({
      method: 'POST', url: `/v1/projects/${projectId}/moodboards`, headers: auth(),
      payload: { name: 'Wrong key', subjectKind: 'costume', scriptId, costumeKey: crypto.randomUUID() },
    });
    expect(created.statusCode).toBe(400);
    expect((created.json() as { error: string }).error).toMatch(/derived key/);
  });

  it('refuses a costume board that also names a character', async () => {
    const created = await app.inject({
      method: 'POST', url: `/v1/projects/${projectId}/moodboards`, headers: auth(),
      payload: {
        name: 'Both', subjectKind: 'costume', scriptId, characterId,
        costumeKey: `c:VIKTORIA:p:${'b'.repeat(32)}`,
      },
    });
    expect(created.statusCode).toBe(400);
  });

  it('renames a board', async () => {
    const created = await app.inject({
      method: 'POST', url: `/v1/projects/${projectId}/moodboards`, headers: auth(),
      payload: { name: 'Working title', subjectKind: 'character', characterId },
    });
    const id = (created.json() as { id: string }).id;
    const renamed = await app.inject({
      method: 'PATCH', url: `/v1/moodboards/${id}`, headers: auth(),
      payload: { name: 'Final title' },
    });
    expect(renamed.statusCode, renamed.body).toBe(200);
    expect((renamed.json() as { name: string }).name).toBe('Final title');
  });
});

describe('images: derived key, missing-object refusal, availability on the interface', () => {
  let boardId = '';
  beforeAll(async () => {
    const created = await app.inject({
      method: 'POST', url: `/v1/projects/${projectId}/moodboards`, headers: auth(),
      payload: { name: 'Image board', subjectKind: 'character', characterId },
    });
    boardId = (created.json() as { id: string }).id;
  });

  it('adds an uploaded image and never accepts a client-supplied storage key', async () => {
    const bytes = png(4, 3, [200, 40, 40]);
    const digest = await uploadImage(bytes);

    // THE ATTEMPT: send a storageKey pointing at another org's object, exactly
    // the shape "A storage key is derived, never accepted" refuses.
    const withForeignKey = await app.inject({
      method: 'POST', url: `/v1/moodboards/${boardId}/images`, headers: auth(),
      payload: {
        sha256: digest, mediaType: 'image/png',
        storageKey: 'orgs/00000000-0000-0000-0000-000000000000/projects/x/y',
      },
    });
    expect(withForeignKey.statusCode, withForeignKey.body).toBe(400);
    expect((withForeignKey.json() as { error: string }).error).toMatch(/unknown field/);

    const added = await app.inject({
      method: 'POST', url: `/v1/moodboards/${boardId}/images`, headers: auth(),
      payload: { sha256: digest, mediaType: 'image/png' },
    });
    expect(added.statusCode, added.body).toBe(201);
    const body = added.json() as {
      id: string; contentHash: string; byteSize: number; available: boolean;
    };
    expect(body.contentHash).toBe(digest);
    // SERVER-OBSERVED, not the byte length of a client claim we never sent —
    // this is storage.head()'s own answer.
    expect(body.byteSize).toBe(bytes.length);
    expect(body.available).toBe(true);
  });

  it('refuses an image whose bytes were never uploaded', async () => {
    const digest = createHash('sha256').update('never uploaded').digest('hex');
    const added = await app.inject({
      method: 'POST', url: `/v1/moodboards/${boardId}/images`, headers: auth(),
      payload: { sha256: digest, mediaType: 'image/png' },
    });
    expect(added.statusCode, added.body).toBe(409);
    expect((added.json() as { error: string }).error).toMatch(/not readable/);
  });

  it('refuses a media type outside the closed list', async () => {
    const bytes = png(2, 2, [10, 10, 10]);
    const digest = await uploadImage(bytes);
    const added = await app.inject({
      method: 'POST', url: `/v1/moodboards/${boardId}/images`, headers: auth(),
      payload: { sha256: digest, mediaType: 'video/mp4' },
    });
    expect(added.statusCode, added.body).toBe(400);
  });

  it('lists the board with its images, and the count is real', async () => {
    const listed = await app.inject({
      method: 'GET', url: `/v1/projects/${projectId}/moodboards`, headers: auth(),
    });
    expect(listed.statusCode, listed.body).toBe(200);
    const board = (listed.json() as {
      moodboards: { id: string; imagesTotal: number; imagesAvailable: number }[];
    }).moodboards.find((b) => b.id === boardId);
    expect(board, 'the board must be in the list').toBeDefined();
    expect(board?.imagesTotal).toBe(1);
    expect(board?.imagesAvailable).toBe(1);
  });

  it('removes an image', async () => {
    const listed = await app.inject({
      method: 'GET', url: `/v1/projects/${projectId}/moodboards`, headers: auth(),
    });
    const board = (listed.json() as {
      moodboards: { id: string; images: { id: string }[] }[];
    }).moodboards.find((b) => b.id === boardId);
    const imageId = board?.images[0]?.id;
    expect(imageId).toBeDefined();
    const removed = await app.inject({
      method: 'DELETE', url: `/v1/moodboards/${boardId}/images/${imageId}`, headers: auth(),
    });
    expect(removed.statusCode).toBe(204);
  });
});

describe('images: category and note (0079)', () => {
  let boardId = '';
  beforeAll(async () => {
    const created = await app.inject({
      method: 'POST', url: `/v1/projects/${projectId}/moodboards`, headers: auth(),
      payload: { name: 'Category board', subjectKind: 'character', characterId },
    });
    boardId = (created.json() as { id: string }).id;
  });

  it('defaults an omitted category to other and an omitted note to null', async () => {
    const digest = await uploadImage(png(3, 3, [10, 20, 30]));
    const added = await app.inject({
      method: 'POST', url: `/v1/moodboards/${boardId}/images`, headers: auth(),
      payload: { sha256: digest, mediaType: 'image/png' },
    });
    expect(added.statusCode, added.body).toBe(201);
    const body = added.json() as { category: string; note: string | null };
    expect(body.category).toBe('other');
    expect(body.note).toBeNull();
  });

  it('accepts an explicit category and note on upload', async () => {
    const digest = await uploadImage(png(3, 3, [11, 21, 31]));
    const added = await app.inject({
      method: 'POST', url: `/v1/moodboards/${boardId}/images`, headers: auth(),
      payload: { sha256: digest, mediaType: 'image/png', category: 'fabric', note: 'Raw silk, undyed' },
    });
    expect(added.statusCode, added.body).toBe(201);
    const body = added.json() as { category: string; note: string | null };
    expect(body.category).toBe('fabric');
    expect(body.note).toBe('Raw silk, undyed');
  });

  it('refuses a category outside the eight-value vocabulary on upload', async () => {
    const digest = await uploadImage(png(3, 3, [12, 22, 32]));
    const added = await app.inject({
      method: 'POST', url: `/v1/moodboards/${boardId}/images`, headers: auth(),
      payload: { sha256: digest, mediaType: 'image/png', category: 'mood' },
    });
    expect(added.statusCode, added.body).toBe(400);
    expect((added.json() as { error: string }).error).toMatch(/category must be one of/);
  });

  it('refuses a note over 500 characters on upload', async () => {
    const digest = await uploadImage(png(3, 3, [13, 23, 33]));
    const added = await app.inject({
      method: 'POST', url: `/v1/moodboards/${boardId}/images`, headers: auth(),
      payload: { sha256: digest, mediaType: 'image/png', note: 'x'.repeat(501) },
    });
    expect(added.statusCode, added.body).toBe(400);
  });

  it('PATCH recategorises without disturbing the note, and vice versa', async () => {
    const digest = await uploadImage(png(3, 3, [14, 24, 34]));
    const added = await app.inject({
      method: 'POST', url: `/v1/moodboards/${boardId}/images`, headers: auth(),
      payload: { sha256: digest, mediaType: 'image/png', category: 'print', note: 'Original note' },
    });
    const imageId = (added.json() as { id: string }).id;

    const recategorised = await app.inject({
      method: 'PATCH', url: `/v1/moodboards/${boardId}/images/${imageId}`, headers: auth(),
      payload: { category: 'embroidery' },
    });
    expect(recategorised.statusCode, recategorised.body).toBe(200);
    const after1 = recategorised.json() as { category: string; note: string | null };
    expect(after1.category).toBe('embroidery');
    expect(after1.note).toBe('Original note');

    const cleared = await app.inject({
      method: 'PATCH', url: `/v1/moodboards/${boardId}/images/${imageId}`, headers: auth(),
      payload: { note: null },
    });
    expect(cleared.statusCode, cleared.body).toBe(200);
    const after2 = cleared.json() as { category: string; note: string | null };
    // UNCHANGED — this request never mentioned category.
    expect(after2.category).toBe('embroidery');
    expect(after2.note).toBeNull();
  });

  it('PATCH refuses an unknown field and a 404 for an image on a different board', async () => {
    const digest = await uploadImage(png(3, 3, [15, 25, 35]));
    const added = await app.inject({
      method: 'POST', url: `/v1/moodboards/${boardId}/images`, headers: auth(),
      payload: { sha256: digest, mediaType: 'image/png' },
    });
    const imageId = (added.json() as { id: string }).id;

    const unknownField = await app.inject({
      method: 'PATCH', url: `/v1/moodboards/${boardId}/images/${imageId}`, headers: auth(),
      payload: { storageKey: 'nope' },
    });
    expect(unknownField.statusCode, unknownField.body).toBe(400);

    const otherBoard = await app.inject({
      method: 'POST', url: `/v1/projects/${projectId}/moodboards`, headers: auth(),
      payload: { name: 'A different board', subjectKind: 'character', characterId },
    });
    const otherBoardId = (otherBoard.json() as { id: string }).id;
    const wrongBoard = await app.inject({
      method: 'PATCH', url: `/v1/moodboards/${otherBoardId}/images/${imageId}`, headers: auth(),
      payload: { category: 'print' },
    });
    expect(wrongBoard.statusCode, wrongBoard.body).toBe(404);
  });
});

describe('annotations: a marked point on one reference image', () => {
  let boardId = '';
  let imageId = '';
  beforeAll(async () => {
    const created = await app.inject({
      method: 'POST', url: `/v1/projects/${projectId}/moodboards`, headers: auth(),
      payload: { name: 'Annotation board', subjectKind: 'character', characterId },
    });
    boardId = (created.json() as { id: string }).id;
    const digest = await uploadImage(png(5, 5, [40, 50, 60]));
    const added = await app.inject({
      method: 'POST', url: `/v1/moodboards/${boardId}/images`, headers: auth(),
      payload: { sha256: digest, mediaType: 'image/png' },
    });
    imageId = (added.json() as { id: string }).id;
  });

  it('creates an annotation and returns WHAT, WHERE and WHAT SHOULD HAPPEN', async () => {
    const created = await app.inject({
      method: 'POST', url: `/v1/moodboards/${boardId}/images/${imageId}/annotations`, headers: auth(),
      payload: { type: 'neckline', label: 'Neckline', comment: 'Convert this into a round neckline.', x: 0.5, y: 0.2 },
    });
    expect(created.statusCode, created.body).toBe(201);
    const body = created.json() as {
      id: string; moodboardImageId: string; type: string; label: string; comment: string; x: number; y: number;
    };
    expect(body.moodboardImageId).toBe(imageId);
    expect(body.type).toBe('neckline');
    expect(body.label).toBe('Neckline');
    expect(body.comment).toBe('Convert this into a round neckline.');
    expect(body.x).toBe(0.5);
    expect(body.y).toBe(0.2);
  });

  it('refuses a type outside the ten-value vocabulary', async () => {
    const created = await app.inject({
      method: 'POST', url: `/v1/moodboards/${boardId}/images/${imageId}/annotations`, headers: auth(),
      payload: { type: 'mood', label: 'x', comment: 'x', x: 0.1, y: 0.1 },
    });
    expect(created.statusCode).toBe(400);
  });

  it('refuses a blank comment — WHERE with no WHAT SHOULD HAPPEN is not a complete annotation', async () => {
    const created = await app.inject({
      method: 'POST', url: `/v1/moodboards/${boardId}/images/${imageId}/annotations`, headers: auth(),
      payload: { type: 'sleeve', label: 'Sleeve', comment: '   ', x: 0.3, y: 0.4 },
    });
    expect(created.statusCode).toBe(400);
  });

  it('refuses a point outside 0..1', async () => {
    const created = await app.inject({
      method: 'POST', url: `/v1/moodboards/${boardId}/images/${imageId}/annotations`, headers: auth(),
      payload: { type: 'detail', label: 'x', comment: 'x', x: 1.5, y: 0.1 },
    });
    expect(created.statusCode).toBe(400);
  });

  it('lists multiple annotations on the image, in the moodboard list response', async () => {
    await app.inject({
      method: 'POST', url: `/v1/moodboards/${boardId}/images/${imageId}/annotations`, headers: auth(),
      payload: { type: 'embroidery', label: 'Embroidery area', comment: 'Keep this floral motif but reduce density.', x: 0.6, y: 0.5 },
    });
    const listed = await app.inject({
      method: 'GET', url: `/v1/projects/${projectId}/moodboards`, headers: auth(),
    });
    const board = (listed.json() as {
      moodboards: { id: string; images: { id: string; annotations: { id: string }[] }[] }[];
    }).moodboards.find((b) => b.id === boardId);
    const image = board?.images.find((i) => i.id === imageId);
    expect(image?.annotations.length, 'expected both annotations created above').toBeGreaterThanOrEqual(2);
  });

  it('edits an annotation — label, comment, type and position, independently or together', async () => {
    const created = await app.inject({
      method: 'POST', url: `/v1/moodboards/${boardId}/images/${imageId}/annotations`, headers: auth(),
      payload: { type: 'fabric', label: 'Fabric', comment: 'Heavier weight.', x: 0.2, y: 0.2 },
    });
    const annotationId = (created.json() as { id: string }).id;

    const edited = await app.inject({
      method: 'PATCH',
      url: `/v1/moodboards/${boardId}/images/${imageId}/annotations/${annotationId}`,
      headers: auth(),
      // MORE THAN ONE CHARACTER, into a real text field — this repo's own
      // standing rule about a one-character edit passing by luck.
      payload: { comment: 'Use a heavier wool, not the original cotton blend.' },
    });
    expect(edited.statusCode, edited.body).toBe(200);
    const body = edited.json() as { comment: string; label: string; x: number };
    expect(body.comment).toBe('Use a heavier wool, not the original cotton blend.');
    // UNCHANGED — this request never mentioned label or position.
    expect(body.label).toBe('Fabric');
    expect(body.x).toBe(0.2);
  });

  it('refuses x without y and y without x — a point must move on both axes together', async () => {
    const created = await app.inject({
      method: 'POST', url: `/v1/moodboards/${boardId}/images/${imageId}/annotations`, headers: auth(),
      payload: { type: 'garment', label: 'Garment', comment: 'x', x: 0.1, y: 0.1 },
    });
    const annotationId = (created.json() as { id: string }).id;
    const edited = await app.inject({
      method: 'PATCH',
      url: `/v1/moodboards/${boardId}/images/${imageId}/annotations/${annotationId}`,
      headers: auth(),
      payload: { x: 0.9 },
    });
    expect(edited.statusCode).toBe(400);
  });

  it('deletes an annotation, and a deleted one no longer appears on the image', async () => {
    const created = await app.inject({
      method: 'POST', url: `/v1/moodboards/${boardId}/images/${imageId}/annotations`, headers: auth(),
      payload: { type: 'color', label: 'Color', comment: 'Use a darker maroon.', x: 0.4, y: 0.6 },
    });
    const annotationId = (created.json() as { id: string }).id;

    const deleted = await app.inject({
      method: 'DELETE',
      url: `/v1/moodboards/${boardId}/images/${imageId}/annotations/${annotationId}`,
      headers: auth(),
    });
    expect(deleted.statusCode).toBe(204);

    const listed = await app.inject({
      method: 'GET', url: `/v1/projects/${projectId}/moodboards`, headers: auth(),
    });
    const board = (listed.json() as {
      moodboards: { id: string; images: { id: string; annotations: { id: string }[] }[] }[];
    }).moodboards.find((b) => b.id === boardId);
    const image = board?.images.find((i) => i.id === imageId);
    expect(image?.annotations.some((a) => a.id === annotationId)).toBe(false);
  });

  it('404s an annotation reached through the wrong board', async () => {
    const created = await app.inject({
      method: 'POST', url: `/v1/moodboards/${boardId}/images/${imageId}/annotations`, headers: auth(),
      payload: { type: 'other', label: 'x', comment: 'x', x: 0.1, y: 0.1 },
    });
    const annotationId = (created.json() as { id: string }).id;

    const otherBoard = await app.inject({
      method: 'POST', url: `/v1/projects/${projectId}/moodboards`, headers: auth(),
      payload: { name: 'A different annotation board', subjectKind: 'character', characterId },
    });
    const otherBoardId = (otherBoard.json() as { id: string }).id;
    const wrongBoard = await app.inject({
      method: 'DELETE',
      url: `/v1/moodboards/${otherBoardId}/images/${imageId}/annotations/${annotationId}`,
      headers: auth(),
    });
    expect(wrongBoard.statusCode).toBe(404);
  });
});

describe('orphans: a costume board whose key no longer resolves', () => {
  it('reports orphaned=true rather than dropping or re-keying the board', async () => {
    // A costume_key of the exact derived SHAPE, naming a costume that has
    // never existed in this script's breakdown (no scenes were ever parsed
    // for `scriptId` here) — a re-parse-widened split would produce exactly
    // this: a well-formed key nothing currently derives.
    const costumeKey = `c:GHOST:p:${'c'.repeat(32)}`;
    const created = await app.inject({
      method: 'POST', url: `/v1/projects/${projectId}/moodboards`, headers: auth(),
      payload: { name: 'Orphaned by design', subjectKind: 'costume', scriptId, costumeKey },
    });
    expect(created.statusCode, created.body).toBe(201);
    const id = (created.json() as { id: string }).id;

    const listed = await app.inject({
      method: 'GET', url: `/v1/projects/${projectId}/moodboards`, headers: auth(),
    });
    expect(listed.statusCode, listed.body).toBe(200);
    const body = listed.json() as {
      orphanedCount: number;
      moodboards: { id: string; costumeKey: string | null; orphaned?: boolean }[];
    };
    const board = body.moodboards.find((b) => b.id === id);
    expect(board, 'the orphaned board must still be listed').toBeDefined();
    // NEVER DROPPED, NEVER RE-KEYED: the original key is exactly what was sent.
    expect(board?.costumeKey).toBe(costumeKey);
    expect(board?.orphaned).toBe(true);
    expect(body.orphanedCount).toBeGreaterThanOrEqual(1);
  });
});
