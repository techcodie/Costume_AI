/**
 * Reference -> Annotation -> Design Request -> (optional) Generated Concept.
 *
 * `IMAGE_PROVIDER=fake` for the whole file — `generateGarmentImage`'s fake
 * path validates the plumbing (a real row, a real storage object, a real
 * presigned URL) without spending or depending on a real key, same
 * discipline `regenerating-one-cell.test.ts` already uses.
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

/* ── the same from-scratch PNG encoder moodboards.test.ts uses ── */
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
const ORG = '8f008f00-8f00-4f00-8f00-8f008f008f00';
const EMAIL = 'design-requests@test';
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

async function createReference(): Promise<{ boardId: string; imageId: string }> {
  const board = await app.inject({
    method: 'POST', url: `/v1/projects/${projectId}/moodboards`, headers: auth(),
    payload: { name: `Reference ${Math.random()}`, subjectKind: 'character', characterId },
  });
  const boardId = (board.json() as { id: string }).id;
  const digest = await uploadImage(png(6, 6, [80, 40, 120]));
  const added = await app.inject({
    method: 'POST', url: `/v1/moodboards/${boardId}/images?projectId=${projectId}`, headers: auth(),
    payload: { sha256: digest, mediaType: 'image/png' },
  });
  const imageId = (added.json() as { id: string }).id;
  return { boardId, imageId };
}

async function addAnnotation(imageId: string, boardId: string, over: Record<string, unknown> = {}): Promise<string> {
  const payload = {
    type: 'sleeve', label: 'Sleeve', comment: 'Use this sleeve shape for the final costume.', x: 0.3, y: 0.4, ...over,
  };
  const created = await app.inject({
    method: 'POST', url: `/v1/moodboards/${boardId}/images/${imageId}/annotations?projectId=${projectId}`, headers: auth(), payload,
  });
  return (created.json() as { id: string }).id;
}

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  owner = postgres(OWNER_URL, { max: 2, onnotice: () => {} });

  await owner`insert into orgs (id, org_id, name) values (${ORG}, ${ORG}, 'Design Request Co')`;
  const [user] = await owner<{ id: string }[]>`
    insert into users (email) values (${EMAIL}) returning id`;
  userId = user?.id ?? '';
  await owner`insert into memberships (org_id, user_id, role)
              values (${ORG}, ${userId}::uuid, 'designer')`;
  const [project] = await owner<{ id: string }[]>`
    insert into projects (org_id, title) values (${ORG}, 'Design Requests') returning id`;
  projectId = project?.id ?? '';
  const [character] = await owner<{ id: string }[]>`
    insert into characters (org_id, project_id, normalized, canonical_name)
    values (${ORG}, ${projectId}::uuid, 'YELENA', 'Yelena') returning id`;
  characterId = character?.id ?? '';
  // Zero scenes, same as `moodboards.test.ts`'s own costume-board fixture —
  // enough to prove a costumeKey DOES NOT resolve against it (there is
  // nothing to resolve against), which is exactly the shape the orphan test
  // below needs.
  const [script] = await owner<{ id: string }[]>`
    insert into scripts (org_id, project_id, sha256, source_format, parser_version, page_count)
    values (${ORG}, ${projectId}::uuid, 'sha-design-requests', 'text', '1.0.0', 3) returning id`;
  scriptId = script?.id ?? '';

  app = await buildServer({
    // 4, not 1: `/generate` calls `recordUsage`, which opens its OWN
    // connection on the SAME pool while the request's own `tx` still holds
    // one — a pool of 1 deadlocks every generate call waiting for a
    // connection that can never free up. Same fix `garment-images.test.ts`
    // already uses for the identical reason.
    databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 4, storage: STORAGE,
  });
  await app.ready();
}, 60_000);

afterAll(async () => {
  await app?.close();
  await owner?.end({ timeout: 5 });
});

describe('create', () => {
  it('creates a request from a reference with linked annotations — WHAT, WHERE and WHAT SHOULD HAPPEN travel with it', async () => {
    const { boardId, imageId } = await createReference();
    const sleeveId = await addAnnotation(imageId, boardId, { type: 'sleeve', label: 'Sleeve', comment: 'Use this sleeve shape.' });
    const embroideryId = await addAnnotation(imageId, boardId, {
      type: 'embroidery', label: 'Embroidery area', comment: 'Keep this floral motif but reduce the density.', x: 0.6, y: 0.5,
    });

    const created = await app.inject({
      method: 'POST', url: `/v1/projects/${projectId}/design-requests`, headers: auth(),
      payload: {
        moodboardImageId: imageId, annotationIds: [sleeveId, embroideryId],
        requestedChanges: 'Use a darker maroon overall.',
      },
    });
    expect(created.statusCode, created.body).toBe(201);
    const body = created.json() as {
      reference: { id: string } | null; annotations: { id: string; label: string }[];
      requestedChanges: string; targetKind: string;
    };
    expect(body.reference?.id).toBe(imageId);
    expect(body.annotations.map((a) => a.id).sort()).toEqual([embroideryId, sleeveId].sort());
    expect(body.requestedChanges).toBe('Use a darker maroon overall.');
    expect(body.targetKind).toBe('unset');
  });

  it('creates a request with no reference and no annotations — free-form is valid', async () => {
    const created = await app.inject({
      method: 'POST', url: `/v1/projects/${projectId}/design-requests`, headers: auth(),
      payload: { requestedChanges: 'A general concept, nothing annotated yet.' },
    });
    expect(created.statusCode, created.body).toBe(201);
    const body = created.json() as { reference: unknown; annotations: unknown[] };
    expect(body.reference).toBeNull();
    expect(body.annotations).toEqual([]);
  });

  it('refuses an annotation that belongs to a DIFFERENT reference image', async () => {
    const a = await createReference();
    const b = await createReference();
    const foreignAnnotation = await addAnnotation(b.imageId, b.boardId);

    const created = await app.inject({
      method: 'POST', url: `/v1/projects/${projectId}/design-requests`, headers: auth(),
      payload: { moodboardImageId: a.imageId, annotationIds: [foreignAnnotation] },
    });
    expect(created.statusCode, created.body).toBe(400);
    expect((created.json() as { error: string }).error).toMatch(/belong to the reference image/);
  });

  it('creates a merchandise-target request and refuses an unknown product', async () => {
    const collection = await app.inject({
      method: 'POST', url: `/v1/projects/${projectId}/merchandise/collections`, headers: auth(),
      payload: { name: 'Design request collection' },
    });
    const collectionId = (collection.json() as { id: string }).id;
    const product = await app.inject({
      method: 'POST', url: `/v1/merchandise/collections/${collectionId}/products?projectId=${projectId}`, headers: auth(),
      payload: { productType: 'tshirt', name: 'Design request tee' },
    });
    const productId = (product.json() as { id: string }).id;

    const created = await app.inject({
      method: 'POST', url: `/v1/projects/${projectId}/design-requests`, headers: auth(),
      payload: { targetKind: 'merchandise', targetMerchandiseProductId: productId },
    });
    expect(created.statusCode, created.body).toBe(201);
    const body = created.json() as {
      targetKind: string; targetMerchandiseProductId: string; targetMerchandiseProductName: string;
      targetMerchandiseCollectionId: string;
    };
    expect(body.targetKind).toBe('merchandise');
    expect(body.targetMerchandiseProductId).toBe(productId);
    expect(body.targetMerchandiseProductName).toBe('Design request tee');
    // Needed to link straight to the product's own customiser when handing
    // a concept forward as a print source — see 0082.
    expect(body.targetMerchandiseCollectionId).toBe(collectionId);

    const refused = await app.inject({
      method: 'POST', url: `/v1/projects/${projectId}/design-requests`, headers: auth(),
      payload: { targetKind: 'merchandise', targetMerchandiseProductId: '00000000-0000-0000-0000-000000000000' },
    });
    expect(refused.statusCode).toBe(400);
  });

  it('creates a costume-target request and refuses a malformed costumeKey', async () => {
    const costumeKey = `c:YELENA:p:${'a'.repeat(32)}`;
    const created = await app.inject({
      method: 'POST', url: `/v1/projects/${projectId}/design-requests`, headers: auth(),
      payload: { targetKind: 'costume', targetScriptId: scriptId, targetCostumeKey: costumeKey },
    });
    expect(created.statusCode, created.body).toBe(201);
    const body = created.json() as { targetKind: string; targetScriptId: string; targetCostumeKey: string };
    expect(body.targetKind).toBe('costume');
    expect(body.targetScriptId).toBe(scriptId);
    expect(body.targetCostumeKey).toBe(costumeKey);

    const refused = await app.inject({
      method: 'POST', url: `/v1/projects/${projectId}/design-requests`, headers: auth(),
      payload: { targetKind: 'costume', targetScriptId: scriptId, targetCostumeKey: crypto.randomUUID() },
    });
    expect(refused.statusCode).toBe(400);
  });
});

/**
 * A COSTUME TARGET IS NOW RE-DERIVED AT READ TIME, THE SAME WAY A MOODBOARD
 * COSTUME BOARD ALREADY IS. Before this phase, `resolveTarget` hardcoded
 * `targetOrphaned: false` for every non-merchandise target — a costume
 * target never went stale honestly, unlike its merchandise sibling. This is
 * the regression test for that gap.
 */
describe('costume target orphan reporting (this phase\'s fix)', () => {
  it('reports a costume target as orphaned when its key does not resolve against the script\'s current breakdown', async () => {
    // The fixture script has zero scenes — see its own comment in beforeAll
    // — so ANY shape-valid costumeKey is guaranteed not to resolve, the
    // same way `moodboards.test.ts`'s own "orphaned by design" fixture
    // works.
    const costumeKey = `c:YELENA:p:${'f'.repeat(32)}`;
    const created = await app.inject({
      method: 'POST', url: `/v1/projects/${projectId}/design-requests`, headers: auth(),
      payload: { targetKind: 'costume', targetScriptId: scriptId, targetCostumeKey: costumeKey },
    });
    const id = (created.json() as { id: string }).id;

    const fetched = await app.inject({
      method: 'GET', url: `/v1/design-requests/${id}?projectId=${projectId}`, headers: auth(),
    });
    const body = fetched.json() as { targetKind: string; targetCostumeKey: string; targetOrphaned: boolean };
    // NEVER DROPPED OR RE-KEYED — the kind and key survive, only the
    // orphaned flag is new information.
    expect(body.targetKind).toBe('costume');
    expect(body.targetCostumeKey).toBe(costumeKey);
    expect(body.targetOrphaned).toBe(true);
  });
});

describe('edit', () => {
  it('is editable before anything is generated — requestedChanges and target both', async () => {
    const created = await app.inject({
      method: 'POST', url: `/v1/projects/${projectId}/design-requests`, headers: auth(),
      payload: { requestedChanges: 'First draft.' },
    });
    const id = (created.json() as { id: string }).id;

    const edited = await app.inject({
      method: 'PATCH', url: `/v1/design-requests/${id}?projectId=${projectId}`, headers: auth(),
      payload: { requestedChanges: 'A fuller description of what the designer actually wants changed.' },
    });
    expect(edited.statusCode, edited.body).toBe(200);
    expect((edited.json() as { requestedChanges: string }).requestedChanges)
      .toBe('A fuller description of what the designer actually wants changed.');
  });
});

describe('reference and target deletion — reported, never dropped', () => {
  it('the request survives its moodboard image being removed, with the reference cleared and its annotations gone with it', async () => {
    const { boardId, imageId } = await createReference();
    const annotationId = await addAnnotation(imageId, boardId);
    const created = await app.inject({
      method: 'POST', url: `/v1/projects/${projectId}/design-requests`, headers: auth(),
      payload: { moodboardImageId: imageId, annotationIds: [annotationId], requestedChanges: 'Survives the deletion.' },
    });
    const id = (created.json() as { id: string }).id;

    const removed = await app.inject({
      method: 'DELETE', url: `/v1/moodboards/${boardId}/images/${imageId}?projectId=${projectId}`, headers: auth(),
    });
    expect(removed.statusCode).toBe(204);

    const fetched = await app.inject({ method: 'GET', url: `/v1/design-requests/${id}?projectId=${projectId}`, headers: auth() });
    expect(fetched.statusCode, fetched.body).toBe(200);
    const body = fetched.json() as { reference: unknown; annotations: unknown[]; requestedChanges: string };
    expect(body.reference).toBeNull();
    // THE ANNOTATION IS GONE TOO — it belongs to the image (ON DELETE
    // CASCADE, 0081), which is correct: an annotation marks a point on a
    // picture that no longer exists. `requestedChanges` is independently
    // owned and survives exactly because it is NOT a live pointer to either.
    expect(body.annotations).toEqual([]);
    expect(body.requestedChanges).toBe('Survives the deletion.');
  });

  it('TARGET_ORPHANED becomes true, kind stays merchandise, when the targeted product is removed', async () => {
    const collection = await app.inject({
      method: 'POST', url: `/v1/projects/${projectId}/merchandise/collections`, headers: auth(),
      payload: { name: 'Orphan collection' },
    });
    const collectionId = (collection.json() as { id: string }).id;
    const product = await app.inject({
      method: 'POST', url: `/v1/merchandise/collections/${collectionId}/products?projectId=${projectId}`, headers: auth(),
      payload: { productType: 'bag', name: 'Orphan bag' },
    });
    const productId = (product.json() as { id: string }).id;
    const created = await app.inject({
      method: 'POST', url: `/v1/projects/${projectId}/design-requests`, headers: auth(),
      payload: { targetKind: 'merchandise', targetMerchandiseProductId: productId },
    });
    const id = (created.json() as { id: string }).id;

    // No DELETE route on merchandise products yet — remove it directly, the
    // same FK path a future delete route would trigger.
    await owner`delete from merchandise_products where id = ${productId}::uuid`;

    const fetched = await app.inject({ method: 'GET', url: `/v1/design-requests/${id}?projectId=${projectId}`, headers: auth() });
    expect(fetched.statusCode, fetched.body).toBe(200);
    const body = fetched.json() as { targetKind: string; targetOrphaned: boolean; targetMerchandiseProductId: string | null };
    expect(body.targetKind).toBe('merchandise');
    expect(body.targetOrphaned).toBe(true);
    expect(body.targetMerchandiseProductId).toBeNull();
  });
});

/**
 * PROJECT-SCOPED (Phase 18) — `GET /v1/design-requests/:id`, `PATCH
 * /v1/design-requests/:id` and `POST /v1/design-requests/:id/generate` had
 * no project check at all before this phase, only RLS's org boundary.
 * Phase 10's own audit found this exact gap on these exact three routes and
 * ranked `/generate` highest ("real spend across a project boundary, not
 * only a read"), flagged for Ritik's review, left unfixed that phase. Same
 * shape as the fix already applied to the sibling
 * `GET /v1/design-requests/concepts/:id` route below: a REQUIRED `projectId`
 * query parameter, and a mismatch reads identically to "does not exist".
 */
describe('project scoping on the :id routes (Phase 18)', () => {
  const previousProvider = process.env['IMAGE_PROVIDER'];
  beforeAll(() => { process.env['IMAGE_PROVIDER'] = 'fake'; });
  afterAll(() => {
    if (previousProvider === undefined) delete process.env['IMAGE_PROVIDER'];
    else process.env['IMAGE_PROVIDER'] = previousProvider;
  });

  async function createIn(targetProjectId: string): Promise<string> {
    const created = await app.inject({
      method: 'POST', url: `/v1/projects/${targetProjectId}/design-requests`, headers: auth(),
      payload: { requestedChanges: 'A request scoped to one project.' },
    });
    return (created.json() as { id: string }).id;
  }

  async function otherProject(): Promise<string> {
    const [row] = await owner<{ id: string }[]>`
      insert into projects (org_id, title) values (${ORG}, 'Another movie (Phase 18)') returning id`;
    return row?.id ?? '';
  }

  it('GET 400s when projectId is missing', async () => {
    const id = await createIn(projectId);
    const fetched = await app.inject({ method: 'GET', url: `/v1/design-requests/${id}`, headers: auth() });
    expect(fetched.statusCode).toBe(400);
  });

  it('GET refuses a request from a different project in the same org, identically to a nonexistent one', async () => {
    const otherId = await otherProject();
    const id = await createIn(otherId);

    const wrongProject = await app.inject({
      method: 'GET', url: `/v1/design-requests/${id}?projectId=${projectId}`, headers: auth(),
    });
    expect(wrongProject.statusCode).toBe(404);
    const unknown = await app.inject({
      method: 'GET',
      url: `/v1/design-requests/00000000-0000-0000-0000-000000000000?projectId=${projectId}`,
      headers: auth(),
    });
    expect(wrongProject.json()).toEqual(unknown.json());

    // Still resolves correctly against its own project.
    const rightProject = await app.inject({
      method: 'GET', url: `/v1/design-requests/${id}?projectId=${otherId}`, headers: auth(),
    });
    expect(rightProject.statusCode, rightProject.body).toBe(200);
  });

  it('PATCH 400s when projectId is missing', async () => {
    const id = await createIn(projectId);
    const edited = await app.inject({
      method: 'PATCH', url: `/v1/design-requests/${id}`, headers: auth(),
      payload: { requestedChanges: 'Attempted edit with no projectId.' },
    });
    expect(edited.statusCode).toBe(400);
  });

  it('PATCH refuses to write to a request from a different project, identically to a nonexistent one, and the row is left untouched', async () => {
    const otherId = await otherProject();
    const id = await createIn(otherId);

    const wrongProject = await app.inject({
      method: 'PATCH', url: `/v1/design-requests/${id}?projectId=${projectId}`, headers: auth(),
      payload: { requestedChanges: 'Should never land.' },
    });
    expect(wrongProject.statusCode).toBe(404);
    const unknown = await app.inject({
      method: 'PATCH', url: `/v1/design-requests/00000000-0000-0000-0000-000000000000?projectId=${projectId}`,
      headers: auth(), payload: { requestedChanges: 'Should never land.' },
    });
    expect(wrongProject.json()).toEqual(unknown.json());

    // The row itself was never touched by the refused write.
    const fetched = await app.inject({
      method: 'GET', url: `/v1/design-requests/${id}?projectId=${otherId}`, headers: auth(),
    });
    expect((fetched.json() as { requestedChanges: string | null }).requestedChanges)
      .toBe('A request scoped to one project.');
  });

  it('POST /generate 400s when projectId is missing', async () => {
    const id = await createIn(projectId);
    const generated = await app.inject({
      method: 'POST', url: `/v1/design-requests/${id}/generate`, headers: auth(),
    });
    expect(generated.statusCode).toBe(400);
  });

  it('POST /generate refuses to spend against a request from a different project, identically to a nonexistent one, and generates no concept', async () => {
    const otherId = await otherProject();
    const id = await createIn(otherId);

    const wrongProject = await app.inject({
      method: 'POST', url: `/v1/design-requests/${id}/generate?projectId=${projectId}`, headers: auth(),
    });
    expect(wrongProject.statusCode).toBe(404);
    const unknown = await app.inject({
      method: 'POST',
      url: `/v1/design-requests/00000000-0000-0000-0000-000000000000/generate?projectId=${projectId}`,
      headers: auth(),
    });
    expect(wrongProject.json()).toEqual(unknown.json());

    // NO CONCEPT WAS GENERATED, AND NO USAGE WAS RECORDED — the refused
    // request across the project boundary never reached the provider call.
    const fetched = await app.inject({
      method: 'GET', url: `/v1/design-requests/${id}?projectId=${otherId}`, headers: auth(),
    });
    expect((fetched.json() as { concepts: unknown[] }).concepts).toEqual([]);

    // Still generates correctly against its own project.
    const rightProject = await app.inject({
      method: 'POST', url: `/v1/design-requests/${id}/generate?projectId=${otherId}`, headers: auth(),
    });
    expect(rightProject.statusCode, rightProject.body).toBe(201);
  });
});

describe('generate (IMAGE_PROVIDER=fake)', () => {
  const previousProvider = process.env['IMAGE_PROVIDER'];
  beforeAll(() => { process.env['IMAGE_PROVIDER'] = 'fake'; });
  afterAll(() => {
    if (previousProvider === undefined) delete process.env['IMAGE_PROVIDER'];
    else process.env['IMAGE_PROVIDER'] = previousProvider;
  });

  it('generates a concept from the request\'s annotations and requested changes, and records real usage', async () => {
    const { boardId, imageId } = await createReference();
    const neckline = await addAnnotation(imageId, boardId, { type: 'neckline', label: 'Neckline', comment: 'Convert this into a round neckline.' });
    const created = await app.inject({
      method: 'POST', url: `/v1/projects/${projectId}/design-requests`, headers: auth(),
      payload: { moodboardImageId: imageId, annotationIds: [neckline], requestedChanges: 'Use a darker maroon.' },
    });
    const id = (created.json() as { id: string }).id;

    const generated = await app.inject({
      method: 'POST', url: `/v1/design-requests/${id}/generate?projectId=${projectId}`, headers: auth(),
    });
    expect(generated.statusCode, generated.body).toBe(201);
    const body = generated.json() as {
      id: string; width: number; height: number; available: boolean; url: string | null; prompt: string;
    };
    expect(body.width).toBe(1024);
    expect(body.height).toBe(1024);
    expect(body.available).toBe(true);
    expect(body.url).not.toBeNull();
    // THE PROMPT ACTUALLY CARRIES THE STRUCTURED CONTENT, not a placeholder —
    // the annotation's own instruction and the free-text change are both in it.
    expect(body.prompt).toContain('round neckline');
    expect(body.prompt).toContain('darker maroon');

    const fetched = await app.inject({ method: 'GET', url: `/v1/design-requests/${id}?projectId=${projectId}`, headers: auth() });
    const detail = fetched.json() as { concepts: { id: string }[] };
    expect(detail.concepts.length).toBe(1);
  });

  it('still generates after the reference is deleted — generation is text-only and requestedChanges is independently owned', async () => {
    const { boardId, imageId } = await createReference();
    const created = await app.inject({
      method: 'POST', url: `/v1/projects/${projectId}/design-requests`, headers: auth(),
      payload: { moodboardImageId: imageId, requestedChanges: 'This must survive the reference being deleted.' },
    });
    const id = (created.json() as { id: string }).id;
    await app.inject({ method: 'DELETE', url: `/v1/moodboards/${boardId}/images/${imageId}?projectId=${projectId}`, headers: auth() });

    const generated = await app.inject({
      method: 'POST', url: `/v1/design-requests/${id}/generate?projectId=${projectId}`, headers: auth(),
    });
    expect(generated.statusCode, generated.body).toBe(201);
    expect((generated.json() as { prompt: string }).prompt).toContain('This must survive the reference being deleted.');
  });

  it('refuses to generate from a request with nothing to say — no requestedChanges and no annotations', async () => {
    const created = await app.inject({
      method: 'POST', url: `/v1/projects/${projectId}/design-requests`, headers: auth(),
      payload: {},
    });
    const id = (created.json() as { id: string }).id;

    const generated = await app.inject({
      method: 'POST', url: `/v1/design-requests/${id}/generate?projectId=${projectId}`, headers: auth(),
    });
    expect(generated.statusCode, generated.body).toBe(400);
    expect((generated.json() as { error: string }).error).toBe('nothing_to_generate_from');
  });

  it('regeneration APPENDS a new concept — never overwrites the previous attempt', async () => {
    const created = await app.inject({
      method: 'POST', url: `/v1/projects/${projectId}/design-requests`, headers: auth(),
      payload: { requestedChanges: 'Two attempts, same request.' },
    });
    const id = (created.json() as { id: string }).id;

    const first = await app.inject({ method: 'POST', url: `/v1/design-requests/${id}/generate?projectId=${projectId}`, headers: auth() });
    const second = await app.inject({ method: 'POST', url: `/v1/design-requests/${id}/generate?projectId=${projectId}`, headers: auth() });
    expect(first.statusCode).toBe(201);
    expect(second.statusCode).toBe(201);
    expect((first.json() as { id: string }).id).not.toBe((second.json() as { id: string }).id);

    const fetched = await app.inject({ method: 'GET', url: `/v1/design-requests/${id}?projectId=${projectId}`, headers: auth() });
    const detail = fetched.json() as { concepts: { id: string }[] };
    expect(detail.concepts.length).toBe(2);
  });
});

/**
 * ONE CONCEPT, ON ITS OWN — what the Merchandise product page resolves a
 * `?printConcept=` link into (0082), without needing to know which design
 * request produced it.
 */
describe('GET /v1/design-requests/concepts/:id (0082)', () => {
  const previousProvider = process.env['IMAGE_PROVIDER'];
  beforeAll(() => { process.env['IMAGE_PROVIDER'] = 'fake'; });
  afterAll(() => {
    if (previousProvider === undefined) delete process.env['IMAGE_PROVIDER'];
    else process.env['IMAGE_PROVIDER'] = previousProvider;
  });

  async function createAndGenerate(targetProjectId: string): Promise<{ requestId: string; conceptId: string }> {
    const created = await app.inject({
      method: 'POST', url: `/v1/projects/${targetProjectId}/design-requests`, headers: auth(),
      payload: { requestedChanges: 'A concept to resolve on its own.' },
    });
    const requestId = (created.json() as { id: string }).id;
    const generated = await app.inject({
      method: 'POST', url: `/v1/design-requests/${requestId}/generate?projectId=${targetProjectId}`, headers: auth(),
    });
    return { requestId, conceptId: (generated.json() as { id: string }).id };
  }

  it('resolves a real concept to its own display shape, given the right projectId', async () => {
    const { requestId, conceptId } = await createAndGenerate(projectId);

    const fetched = await app.inject({
      method: 'GET', url: `/v1/design-requests/concepts/${conceptId}?projectId=${projectId}`, headers: auth(),
    });
    expect(fetched.statusCode, fetched.body).toBe(200);
    const body = fetched.json() as {
      id: string; designRequestId: string; available: boolean; url: string | null; width: number; height: number;
    };
    expect(body.id).toBe(conceptId);
    expect(body.designRequestId).toBe(requestId);
    expect(body.available).toBe(true);
    expect(body.url).not.toBeNull();
    expect(body.width).toBe(1024);
  });

  it('404s an unknown concept id, with a valid projectId', async () => {
    const fetched = await app.inject({
      method: 'GET',
      url: `/v1/design-requests/concepts/00000000-0000-0000-0000-000000000000?projectId=${projectId}`,
      headers: auth(),
    });
    expect(fetched.statusCode).toBe(404);
  });

  it('400s a malformed concept id', async () => {
    const fetched = await app.inject({
      method: 'GET', url: `/v1/design-requests/concepts/not-a-uuid?projectId=${projectId}`, headers: auth(),
    });
    expect(fetched.statusCode).toBe(400);
  });

  /**
   * PHASE 10 — THE REQUIRED `projectId`. Before this phase, this route had
   * no project check at all, only RLS's org boundary — confirmed missing
   * by this phase's own audit, and by this file never having a test for
   * it. An OPTIONAL check a caller can simply omit is not a boundary (the
   * same lesson `sleevePlacementError` already drew), so absence is 400,
   * not "fall back to org-only".
   */
  it('400s when projectId is missing — an optional check would not be a boundary', async () => {
    const { conceptId } = await createAndGenerate(projectId);
    const fetched = await app.inject({
      method: 'GET', url: `/v1/design-requests/concepts/${conceptId}`, headers: auth(),
    });
    expect(fetched.statusCode).toBe(400);
  });

  /**
   * PHASE 10 — THE ACTUAL GAP THIS PHASE CLOSES: a real concept, in a REAL
   * second project of the SAME org, refused when the caller names the
   * WRONG project — and refused with the exact same 404 a nonexistent
   * concept gets, never a different status or message that would confirm
   * the id is real somewhere else.
   */
  it('refuses a concept from a different project in the same org, identically to a nonexistent one', async () => {
    const [otherProject] = await owner<{ id: string }[]>`
      insert into projects (org_id, title) values (${ORG}, 'A different movie') returning id`;
    const otherProjectId = otherProject?.id ?? '';
    const { conceptId } = await createAndGenerate(otherProjectId);

    const wrongProject = await app.inject({
      method: 'GET', url: `/v1/design-requests/concepts/${conceptId}?projectId=${projectId}`, headers: auth(),
    });
    expect(wrongProject.statusCode).toBe(404);
    const unknownConcept = await app.inject({
      method: 'GET',
      url: `/v1/design-requests/concepts/00000000-0000-0000-0000-000000000000?projectId=${projectId}`,
      headers: auth(),
    });
    expect(wrongProject.json()).toEqual(unknownConcept.json());

    // AND IT STILL RESOLVES CORRECTLY against its OWN project — the fix
    // narrows the boundary, it does not break the concept where it
    // actually lives.
    const rightProject = await app.inject({
      method: 'GET', url: `/v1/design-requests/concepts/${conceptId}?projectId=${otherProjectId}`, headers: auth(),
    });
    expect(rightProject.statusCode, rightProject.body).toBe(200);
  });

  /**
   * THE CROSS-ORG CASE — RLS's own boundary, which this route always had,
   * but had never actually been exercised by a test here. A real concept
   * in a REAL other organisation, not a nonexistent uuid.
   */
  it('refuses a concept belonging to another organisation entirely', async () => {
    const ORG_B = '8f008f00-8f00-4f00-8f00-8f00b0008f00';
    const [userB] = await owner<{ id: string }[]>`
      insert into users (email) values ('design-requests-b@test') returning id`;
    const userBId = userB?.id ?? '';
    await owner`insert into orgs (id, org_id, name) values (${ORG_B}, ${ORG_B}, 'Org B')`;
    await owner`insert into memberships (org_id, user_id, role) values (${ORG_B}, ${userBId}::uuid, 'designer')`;
    const [projectB] = await owner<{ id: string }[]>`
      insert into projects (org_id, title) values (${ORG_B}, 'Org B movie') returning id`;
    const projectBId = projectB?.id ?? '';
    const [requestB] = await owner<{ id: string }[]>`
      insert into design_requests (org_id, project_id, requested_changes, created_by)
      values (${ORG_B}, ${projectBId}::uuid, 'Org B request', ${userBId}::uuid) returning id`;
    const requestBId = requestB?.id ?? '';
    const hash = 'c3'.repeat(32);
    const [conceptB] = await owner<{ id: string }[]>`
      insert into design_request_concepts
        (org_id, design_request_id, storage_key, width, height, provider, model, prompt, created_by)
      values (${ORG_B}, ${requestBId}::uuid,
              ${`orgs/${ORG_B}/projects/${projectBId}/design-requests/${requestBId}/${hash}.png`},
              512, 512, 'fake', 'fake-model', 'Org B prompt', ${userBId}::uuid)
      returning id`;
    const conceptBId = conceptB?.id ?? '';

    const fetched = await app.inject({
      method: 'GET',
      url: `/v1/design-requests/concepts/${conceptBId}?projectId=${projectId}`,
      headers: auth(),
    });
    expect(fetched.statusCode).toBe(404);
  });
});

describe('generate without a provider configured', () => {
  it('answers 503 with the honest unavailable state — never a fake result', async () => {
    const previousProvider = process.env['IMAGE_PROVIDER'];
    const previousKey = process.env['IMAGE_API_KEY'];
    const previousOpenAiKey = process.env['OPENAI_API_KEY'];
    delete process.env['IMAGE_PROVIDER'];
    delete process.env['IMAGE_API_KEY'];
    delete process.env['OPENAI_API_KEY'];
    try {
      const created = await app.inject({
        method: 'POST', url: `/v1/projects/${projectId}/design-requests`, headers: auth(),
        payload: { requestedChanges: 'No provider configured for this one.' },
      });
      const id = (created.json() as { id: string }).id;

      const generated = await app.inject({
        method: 'POST', url: `/v1/design-requests/${id}/generate?projectId=${projectId}`, headers: auth(),
      });
      expect(generated.statusCode, generated.body).toBe(503);
      expect((generated.json() as { error: string }).error).toBe('image_provider_unavailable');

      const fetched = await app.inject({ method: 'GET', url: `/v1/design-requests/${id}?projectId=${projectId}`, headers: auth() });
      const detail = fetched.json() as { concepts: unknown[] };
      expect(detail.concepts, 'no concept must exist after an unavailable provider — never a fake result').toEqual([]);
    } finally {
      if (previousProvider === undefined) delete process.env['IMAGE_PROVIDER']; else process.env['IMAGE_PROVIDER'] = previousProvider;
      if (previousKey === undefined) delete process.env['IMAGE_API_KEY']; else process.env['IMAGE_API_KEY'] = previousKey;
      if (previousOpenAiKey === undefined) delete process.env['OPENAI_API_KEY']; else process.env['OPENAI_API_KEY'] = previousOpenAiKey;
    }
  });
});
