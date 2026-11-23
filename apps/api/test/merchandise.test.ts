/**
 * Movie Merchandise — collections, products, designs, and the one real link
 * into Moodboards: a design's print source is an existing moodboard image,
 * resolved by id, never a second upload path.
 */
import { createHash } from 'node:crypto';
import { deflateSync } from 'node:zlib';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';

/* Same from-scratch PNG encoder moodboards.test.ts uses — nothing checked in. */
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
const ORG = '7e007e00-7e00-4e00-8e00-7e007e007e00';
const EMAIL = 'merchandise@test';
const STORAGE = TEST_STORAGE;

let app: FastifyInstance;
let owner: postgres.Sql;
let userId = '';
let projectId = '';
let characterId = '';

const auth = () => ({
  authorization: `Bearer ${app.jwt.sign({ sub: userId })}`,
  'x-org-id': ORG,
});

async function createMoodboardImage(): Promise<string> {
  const bytes = png(3, 3, [50, 60, 70]);
  const digest = createHash('sha256').update(bytes).digest('hex');
  const board = await app.inject({
    method: 'POST', url: `/v1/projects/${projectId}/moodboards`, headers: auth(),
    payload: { name: 'Print source board', subjectKind: 'character', characterId },
  });
  const boardId = (board.json() as { id: string }).id;
  const presigned = await app.inject({
    method: 'POST', url: `/v1/projects/${projectId}/uploads`, headers: auth(),
    payload: { sha256: digest },
  });
  const { url } = presigned.json() as { url: string };
  const put = await fetch(url, { method: 'PUT', body: bytes });
  expect(put.ok, `storage PUT failed ${put.status}`).toBe(true);
  const added = await app.inject({
    method: 'POST', url: `/v1/moodboards/${boardId}/images?projectId=${projectId}`, headers: auth(),
    payload: { sha256: digest, mediaType: 'image/png', category: 'merchandise' },
  });
  expect(added.statusCode, added.body).toBe(201);
  return (added.json() as { id: string }).id;
}

/** A real file, actually in storage, through the real presign-then-PUT
 * path — the same one `EmbroideryStudio.tsx`'s own save flow uses. Returns
 * the sha256 a `config.embroidery.<view>.sourceSha256` would carry. */
async function uploadArtwork(bytes: Buffer): Promise<string> {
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

/** A real generated concept, through the real route — `IMAGE_PROVIDER=fake`
 * for the duration, so nothing is spent and nothing is a placeholder passed
 * off as a real result. */
async function createDesignRequestConcept(): Promise<{ requestId: string; conceptId: string }> {
  const imageId = await createMoodboardImage();
  const created = await app.inject({
    method: 'POST', url: `/v1/projects/${projectId}/design-requests`, headers: auth(),
    payload: { moodboardImageId: imageId, requestedChanges: 'A print-ready concept for merchandise.' },
  });
  const requestId = (created.json() as { id: string }).id;
  const previousProvider = process.env['IMAGE_PROVIDER'];
  process.env['IMAGE_PROVIDER'] = 'fake';
  try {
    const generated = await app.inject({
      method: 'POST', url: `/v1/design-requests/${requestId}/generate?projectId=${projectId}`, headers: auth(),
    });
    expect(generated.statusCode, generated.body).toBe(201);
    return { requestId, conceptId: (generated.json() as { id: string }).id };
  } finally {
    if (previousProvider === undefined) delete process.env['IMAGE_PROVIDER'];
    else process.env['IMAGE_PROVIDER'] = previousProvider;
  }
}

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  owner = postgres(OWNER_URL, { max: 2, onnotice: () => {} });

  await owner`insert into orgs (id, org_id, name) values (${ORG}, ${ORG}, 'Merch Co')`;
  const [user] = await owner<{ id: string }[]>`
    insert into users (email) values (${EMAIL}) returning id`;
  userId = user?.id ?? '';
  await owner`insert into memberships (org_id, user_id, role)
              values (${ORG}, ${userId}::uuid, 'designer')`;
  const [project] = await owner<{ id: string }[]>`
    insert into projects (org_id, title) values (${ORG}, 'The Long Winter') returning id`;
  projectId = project?.id ?? '';
  const [character] = await owner<{ id: string }[]>`
    insert into characters (org_id, project_id, normalized, canonical_name)
    values (${ORG}, ${projectId}::uuid, 'VIKTORIA', 'Viktoria') returning id`;
  characterId = character?.id ?? '';

  // 4, not 1: the concept-print-source tests call
  // `/v1/design-requests/:id/generate`, which calls `recordUsage` — a SECOND
  // connection on the SAME pool while the request's own transaction still
  // holds one. A pool of 1 deadlocks every such call. Same fix
  // `design-requests.test.ts`/`garment-images.test.ts` already use for the
  // identical reason.
  app = await buildServer({
    databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 4, storage: STORAGE,
  });
  await app.ready();
}, 60_000);

afterAll(async () => {
  await app?.close();
  await owner?.end({ timeout: 5 });
});

describe('collections', () => {
  it('creates a collection and lists it with a zero product count', async () => {
    const created = await app.inject({
      method: 'POST', url: `/v1/projects/${projectId}/merchandise/collections`, headers: auth(),
      payload: { name: 'Launch Collection', description: 'Opening-weekend merch' },
    });
    expect(created.statusCode, created.body).toBe(201);
    const body = created.json() as { id: string; name: string; description: string | null };
    expect(body.name).toBe('Launch Collection');
    expect(body.description).toBe('Opening-weekend merch');

    const listed = await app.inject({
      method: 'GET', url: `/v1/projects/${projectId}/merchandise/collections`, headers: auth(),
    });
    expect(listed.statusCode, listed.body).toBe(200);
    const match = (listed.json() as {
      collections: { id: string; productCount: number }[];
    }).collections.find((c) => c.id === body.id);
    expect(match?.productCount).toBe(0);
  });

  it('refuses a blank name', async () => {
    const created = await app.inject({
      method: 'POST', url: `/v1/projects/${projectId}/merchandise/collections`, headers: auth(),
      payload: { name: '  ' },
    });
    expect(created.statusCode).toBe(400);
  });

  it('404s a collection list for an unknown project', async () => {
    const listed = await app.inject({
      method: 'GET',
      url: '/v1/projects/00000000-0000-0000-0000-000000000000/merchandise/collections',
      headers: auth(),
    });
    expect(listed.statusCode).toBe(404);
  });
});

describe('products: the catalogue, pack size', () => {
  let collectionId = '';
  beforeAll(async () => {
    const created = await app.inject({
      method: 'POST', url: `/v1/projects/${projectId}/merchandise/collections`, headers: auth(),
      payload: { name: 'Product rig' },
    });
    collectionId = (created.json() as { id: string }).id;
  });

  it('creates a product with the default pack size of 1', async () => {
    const created = await app.inject({
      method: 'POST', url: `/v1/merchandise/collections/${collectionId}/products?projectId=${projectId}`, headers: auth(),
      payload: { productType: 'tshirt', name: 'Classic Tee' },
    });
    expect(created.statusCode, created.body).toBe(201);
    const body = created.json() as { packSize: number; productType: string };
    expect(body.packSize).toBe(1);
    expect(body.productType).toBe('tshirt');
  });

  it('creates a pack of 3', async () => {
    const created = await app.inject({
      method: 'POST', url: `/v1/merchandise/collections/${collectionId}/products?projectId=${projectId}`, headers: auth(),
      payload: { productType: 'hoodie', name: 'Hoodie 3-pack', packSize: 3 },
    });
    expect(created.statusCode, created.body).toBe(201);
    expect((created.json() as { packSize: number }).packSize).toBe(3);
  });

  // 'cap' was this test's refused example until 0135 made caps real.
  it('refuses a product type outside the catalogue', async () => {
    const created = await app.inject({
      method: 'POST', url: `/v1/merchandise/collections/${collectionId}/products?projectId=${projectId}`, headers: auth(),
      payload: { productType: 'jacket', name: 'Jacket' },
    });
    expect(created.statusCode).toBe(400);
  });

  it('lists products for the collection', async () => {
    const listed = await app.inject({
      method: 'GET', url: `/v1/merchandise/collections/${collectionId}/products?projectId=${projectId}`, headers: auth(),
    });
    expect(listed.statusCode, listed.body).toBe(200);
    expect((listed.json() as { products: unknown[] }).products.length).toBe(2);
  });

  it('404s a product create against an unknown collection', async () => {
    const created = await app.inject({
      method: 'POST',
      url: `/v1/merchandise/collections/00000000-0000-0000-0000-000000000000/products?projectId=${projectId}`,
      headers: auth(),
      payload: { productType: 'tshirt', name: 'Nope' },
    });
    expect(created.statusCode).toBe(404);
  });
});

describe('a product with its collection and project context', () => {
  it('returns the full breadcrumb', async () => {
    const collection = await app.inject({
      method: 'POST', url: `/v1/projects/${projectId}/merchandise/collections`, headers: auth(),
      payload: { name: 'Breadcrumb rig' },
    });
    const collectionId = (collection.json() as { id: string }).id;
    const product = await app.inject({
      method: 'POST', url: `/v1/merchandise/collections/${collectionId}/products?projectId=${projectId}`, headers: auth(),
      payload: { productType: 'bag', name: 'Tote' },
    });
    const productId = (product.json() as { id: string }).id;

    const fetched = await app.inject({
      method: 'GET', url: `/v1/merchandise/products/${productId}?projectId=${projectId}`, headers: auth(),
    });
    expect(fetched.statusCode, fetched.body).toBe(200);
    const body = fetched.json() as {
      product: { id: string }; collection: { id: string }; project: { title: string } | null;
    };
    expect(body.product.id).toBe(productId);
    expect(body.collection.id).toBe(collectionId);
    expect(body.project?.title).toBe('The Long Winter');
  });
});

describe('designs: the moodboard print-source link', () => {
  let productId = '';
  beforeAll(async () => {
    const collection = await app.inject({
      method: 'POST', url: `/v1/projects/${projectId}/merchandise/collections`, headers: auth(),
      payload: { name: 'Design rig' },
    });
    const collectionId = (collection.json() as { id: string }).id;
    const product = await app.inject({
      method: 'POST', url: `/v1/merchandise/collections/${collectionId}/products?projectId=${projectId}`, headers: auth(),
      payload: { productType: 'sweatshirt', name: 'Design rig sweatshirt' },
    });
    productId = (product.json() as { id: string }).id;
  });

  it('saves a design with no print source, default colour and defaulted per-view config', async () => {
    const saved = await app.inject({
      method: 'POST', url: `/v1/merchandise/products/${productId}/designs?projectId=${projectId}`, headers: auth(),
      payload: { name: 'First pass' },
    });
    expect(saved.statusCode, saved.body).toBe(201);
    const body = saved.json() as {
      garmentColorHex: string; printSourceMoodboardImageId: string | null;
      view: string; sleeve: string; legacyEmbroideryApplied: boolean;
      print: { front: { x: number }; back: { x: number } };
      embroidery: { front: unknown; back: unknown };
    };
    expect(body.garmentColorHex).toBe('#f6f2ea');
    expect(body.printSourceMoodboardImageId).toBeNull();
    expect(body.view).toBe('front');
    expect(body.sleeve).toBe('Short');
    expect(body.legacyEmbroideryApplied).toBe(false);
    expect(body.print.front.x).toBeCloseTo(0.5);
    expect(body.print.back.x).toBeCloseTo(0.5);
    expect(body.embroidery.front).toBeNull();
    expect(body.embroidery.back).toBeNull();
  });

  it('saves a design naming a real moodboard image as its print source', async () => {
    const imageId = await createMoodboardImage();
    const saved = await app.inject({
      method: 'POST', url: `/v1/merchandise/products/${productId}/designs?projectId=${projectId}`, headers: auth(),
      payload: {
        name: 'Printed from a reference', garmentColorHex: '#1c1814',
        printSourceMoodboardImageId: imageId,
        config: { view: 'front', print: { front: { x: 0.5, y: 0.4, scale: 0.35 } } },
      },
    });
    expect(saved.statusCode, saved.body).toBe(201);
    const body = saved.json() as { printSourceMoodboardImageId: string; view: string; print: { front: { x: number } } };
    expect(body.printSourceMoodboardImageId).toBe(imageId);
    expect(body.view).toBe('front');
    expect(body.print.front.x).toBeCloseTo(0.5);
  });

  it('refuses a printSourceMoodboardImageId that does not name a real reference image', async () => {
    const saved = await app.inject({
      method: 'POST', url: `/v1/merchandise/products/${productId}/designs?projectId=${projectId}`, headers: auth(),
      payload: { name: 'Dangling', printSourceMoodboardImageId: '00000000-0000-0000-0000-000000000000' },
    });
    expect(saved.statusCode, saved.body).toBe(400);
    expect((saved.json() as { error: string }).error).toMatch(/does not name a reference image/);
  });

  it('refuses a malformed colour and a non-object config', async () => {
    const badColor = await app.inject({
      method: 'POST', url: `/v1/merchandise/products/${productId}/designs?projectId=${projectId}`, headers: auth(),
      payload: { name: 'Bad colour', garmentColorHex: 'oxblood' },
    });
    expect(badColor.statusCode).toBe(400);

    const badConfig = await app.inject({
      method: 'POST', url: `/v1/merchandise/products/${productId}/designs?projectId=${projectId}`, headers: auth(),
      payload: { name: 'Bad config', config: [] },
    });
    expect(badConfig.statusCode).toBe(400);
  });

  it('lists saved designs for the product, newest first', async () => {
    const listed = await app.inject({
      method: 'GET', url: `/v1/merchandise/products/${productId}/designs?projectId=${projectId}`, headers: auth(),
    });
    expect(listed.statusCode, listed.body).toBe(200);
    const designs = (listed.json() as { designs: { name: string }[] }).designs;
    expect(designs.length).toBe(2);
    expect(designs[0]?.name).toBe('Printed from a reference');
  });
});

/**
 * A generated Design Request concept as a design's print source — the
 * actual fix for "a concept is viewable only on its own request page", not
 * a real reusable asset. Everything here runs through the real `/generate`
 * route and the real `design_request_concepts` table; nothing is seeded by
 * hand to look like a concept.
 */
describe('designs: a generated concept as the print source (0082)', () => {
  let productId = '';
  beforeAll(async () => {
    const collection = await app.inject({
      method: 'POST', url: `/v1/projects/${projectId}/merchandise/collections`, headers: auth(),
      payload: { name: 'Concept print rig' },
    });
    const collectionId = (collection.json() as { id: string }).id;
    const product = await app.inject({
      method: 'POST', url: `/v1/merchandise/collections/${collectionId}/products?projectId=${projectId}`, headers: auth(),
      payload: { productType: 'tshirt', name: 'Concept print rig tee' },
    });
    productId = (product.json() as { id: string }).id;
  });

  it('saves a design naming a real generated concept as its print source', async () => {
    const { conceptId } = await createDesignRequestConcept();
    const saved = await app.inject({
      method: 'POST', url: `/v1/merchandise/products/${productId}/designs?projectId=${projectId}`, headers: auth(),
      payload: { name: 'Printed from a concept', printSourceDesignRequestConceptId: conceptId },
    });
    expect(saved.statusCode, saved.body).toBe(201);
    const body = saved.json() as {
      printSourceDesignRequestConceptId: string;
      printSource: { kind: string; available: boolean; url: string | null; orphaned: boolean } | null;
    };
    expect(body.printSourceDesignRequestConceptId).toBe(conceptId);
    expect(body.printSource?.kind).toBe('design_request_concept');
    expect(body.printSource?.available).toBe(true);
    expect(body.printSource?.url).not.toBeNull();
    expect(body.printSource?.orphaned).toBe(false);
  });

  /**
   * PHASE 7 — THE BACKWARD PROVENANCE LINK, the P1 gap Phase 6's own
   * workflow audit found: `design_request_concepts.design_request_id`
   * already existed and was already readable one hop further out
   * (`GET /v1/design-requests/concepts/:id`); it just was never selected
   * HERE. No schema change — this proves the existing identifier is now
   * actually read, for both print sources and both views.
   */
  it('surfaces the originating design request id on a concept print source, for both views', async () => {
    const front = await createDesignRequestConcept();
    const back = await createDesignRequestConcept();
    const saved = await app.inject({
      method: 'POST', url: `/v1/merchandise/products/${productId}/designs?projectId=${projectId}`, headers: auth(),
      payload: {
        name: 'Traceable to its request',
        printSourceDesignRequestConceptId: front.conceptId,
        backPrintSourceDesignRequestConceptId: back.conceptId,
      },
    });
    expect(saved.statusCode, saved.body).toBe(201);
    const body = saved.json() as {
      printSource: { designRequestId: string | null } | null;
      backPrintSource: { designRequestId: string | null } | null;
    };
    expect(body.printSource?.designRequestId).toBe(front.requestId);
    expect(body.backPrintSource?.designRequestId).toBe(back.requestId);
    // THE TWO VIEWS TRACE TO DIFFERENT REQUESTS — never collapsed to one.
    expect(body.printSource?.designRequestId).not.toBe(body.backPrintSource?.designRequestId);
  });

  it('reports designRequestId as null once the concept itself is deleted — nothing left to trace it from', async () => {
    const { conceptId } = await createDesignRequestConcept();
    const saved = await app.inject({
      method: 'POST', url: `/v1/merchandise/products/${productId}/designs?projectId=${projectId}`, headers: auth(),
      payload: { name: 'Will lose its concept', printSourceDesignRequestConceptId: conceptId },
    });
    const id = (saved.json() as { id: string }).id;

    await owner`delete from design_request_concepts where id = ${conceptId}::uuid`;

    const fetched = await app.inject({ method: 'GET', url: `/v1/merchandise/designs/${id}?projectId=${projectId}`, headers: auth() });
    const body = fetched.json() as { printSource: { orphaned: boolean; designRequestId: string | null } | null };
    expect(body.printSource?.orphaned).toBe(true);
    expect(body.printSource?.designRequestId).toBeNull();
  });

  it('refuses a printSourceDesignRequestConceptId that does not name a real concept', async () => {
    const saved = await app.inject({
      method: 'POST', url: `/v1/merchandise/products/${productId}/designs?projectId=${projectId}`, headers: auth(),
      payload: { name: 'Dangling concept', printSourceDesignRequestConceptId: '00000000-0000-0000-0000-000000000000' },
    });
    expect(saved.statusCode, saved.body).toBe(400);
    expect((saved.json() as { error: string }).error).toMatch(/does not name a generated concept/);
  });

  it('refuses both a moodboard image and a concept named as print source at once', async () => {
    const imageId = await createMoodboardImage();
    const { conceptId } = await createDesignRequestConcept();
    const saved = await app.inject({
      method: 'POST', url: `/v1/merchandise/products/${productId}/designs?projectId=${projectId}`, headers: auth(),
      payload: {
        name: 'Two sources', printSourceMoodboardImageId: imageId, printSourceDesignRequestConceptId: conceptId,
      },
    });
    expect(saved.statusCode, saved.body).toBe(400);
    expect((saved.json() as { error: string }).error).toMatch(/mutually exclusive/);
  });

  /**
   * THE SOURCE CONCEPT ITSELF IS NEVER TOUCHED. Saving a design from it must
   * be a pure read — `design_request_concepts` stays exactly as `/generate`
   * left it, provable by its row being byte-for-byte unchanged afterward.
   */
  it('does not mutate the source concept row when a design is saved from it', async () => {
    const { requestId, conceptId } = await createDesignRequestConcept();
    const before = await owner<{ storage_key: string; prompt: string; created_at: Date }[]>`
      select storage_key, prompt, created_at from design_request_concepts where id = ${conceptId}::uuid`;
    await app.inject({
      method: 'POST', url: `/v1/merchandise/products/${productId}/designs?projectId=${projectId}`, headers: auth(),
      payload: { name: 'Read-only use', printSourceDesignRequestConceptId: conceptId },
    });
    const after = await owner<{ storage_key: string; prompt: string; created_at: Date }[]>`
      select storage_key, prompt, created_at from design_request_concepts where id = ${conceptId}::uuid`;
    expect(after[0]).toEqual(before[0]);

    // And the request's own concept history still shows exactly one concept
    // — saving a design never creates a second, silently duplicated one.
    const detail = await app.inject({
      method: 'GET', url: `/v1/design-requests/${requestId}?projectId=${projectId}`, headers: auth(),
    });
    expect((detail.json() as { concepts: unknown[] }).concepts.length).toBe(1);
  });

  it('reports the print source honestly after the concept is deleted — orphaned, never silently "no print"', async () => {
    const { conceptId } = await createDesignRequestConcept();
    const saved = await app.inject({
      method: 'POST', url: `/v1/merchandise/products/${productId}/designs?projectId=${projectId}`, headers: auth(),
      payload: { name: 'Soon-orphaned concept print', printSourceDesignRequestConceptId: conceptId },
    });
    const designId = (saved.json() as { id: string }).id;

    await owner`delete from design_request_concepts where id = ${conceptId}::uuid`;

    const listed = await app.inject({
      method: 'GET', url: `/v1/merchandise/products/${productId}/designs?projectId=${projectId}`, headers: auth(),
    });
    const design = (listed.json() as {
      designs: {
        id: string; printSourceDesignRequestConceptId: string | null;
        printSource: { available: boolean; orphaned: boolean } | null;
      }[];
    }).designs.find((d) => d.id === designId);
    expect(design?.printSourceDesignRequestConceptId).toBeNull();
    expect(design?.printSource?.orphaned).toBe(true);
    expect(design?.printSource?.available).toBe(false);
  });

  it('a design with no print source still round-trips with a null printSource, same as before', async () => {
    const saved = await app.inject({
      method: 'POST', url: `/v1/merchandise/products/${productId}/designs?projectId=${projectId}`, headers: auth(),
      payload: { name: 'Still no print' },
    });
    expect((saved.json() as { printSource: unknown }).printSource).toBeNull();
  });
});

/**
 * Independent front/back print sources (0083). Everything here saves
 * through the real route; nothing is seeded by hand.
 */
describe('designs: independent front and back print sources', () => {
  let productId = '';
  beforeAll(async () => {
    const collection = await app.inject({
      method: 'POST', url: `/v1/projects/${projectId}/merchandise/collections`, headers: auth(),
      payload: { name: 'Front/back rig' },
    });
    const collectionId = (collection.json() as { id: string }).id;
    const product = await app.inject({
      method: 'POST', url: `/v1/merchandise/collections/${collectionId}/products?projectId=${projectId}`, headers: auth(),
      payload: { productType: 'hoodie', name: 'Front/back rig hoodie' },
    });
    productId = (product.json() as { id: string }).id;
  });

  it('saves a different moodboard image on the front and the back', async () => {
    const frontImage = await createMoodboardImage();
    const backImage = await createMoodboardImage();
    const saved = await app.inject({
      method: 'POST', url: `/v1/merchandise/products/${productId}/designs?projectId=${projectId}`, headers: auth(),
      payload: {
        name: 'Two sides', printSourceMoodboardImageId: frontImage, backPrintSourceMoodboardImageId: backImage,
      },
    });
    expect(saved.statusCode, saved.body).toBe(201);
    const body = saved.json() as {
      printSourceMoodboardImageId: string; backPrintSourceMoodboardImageId: string;
    };
    expect(body.printSourceMoodboardImageId).toBe(frontImage);
    expect(body.backPrintSourceMoodboardImageId).toBe(backImage);
  });

  it('saves a concept on the back while the front has a moodboard image', async () => {
    const frontImage = await createMoodboardImage();
    const { conceptId } = await createDesignRequestConcept();
    const saved = await app.inject({
      method: 'POST', url: `/v1/merchandise/products/${productId}/designs?projectId=${projectId}`, headers: auth(),
      payload: {
        name: 'Mixed sources', printSourceMoodboardImageId: frontImage,
        backPrintSourceDesignRequestConceptId: conceptId,
      },
    });
    expect(saved.statusCode, saved.body).toBe(201);
    const body = saved.json() as {
      printSourceMoodboardImageId: string; backPrintSource: { kind: string } | null;
    };
    expect(body.printSourceMoodboardImageId).toBe(frontImage);
    expect(body.backPrintSource?.kind).toBe('design_request_concept');
  });

  it('refuses both a back moodboard image and a back concept at once', async () => {
    const image = await createMoodboardImage();
    const { conceptId } = await createDesignRequestConcept();
    const saved = await app.inject({
      method: 'POST', url: `/v1/merchandise/products/${productId}/designs?projectId=${projectId}`, headers: auth(),
      payload: {
        name: 'Two back sources', backPrintSourceMoodboardImageId: image,
        backPrintSourceDesignRequestConceptId: conceptId,
      },
    });
    expect(saved.statusCode, saved.body).toBe(400);
    expect((saved.json() as { error: string }).error).toMatch(/mutually exclusive/);
  });

  it('independently reports an orphaned back source while the front stays valid', async () => {
    const frontImage = await createMoodboardImage();
    const { conceptId } = await createDesignRequestConcept();
    const saved = await app.inject({
      method: 'POST', url: `/v1/merchandise/products/${productId}/designs?projectId=${projectId}`, headers: auth(),
      payload: {
        name: 'Back goes stale', printSourceMoodboardImageId: frontImage,
        backPrintSourceDesignRequestConceptId: conceptId,
      },
    });
    const designId = (saved.json() as { id: string }).id;
    await owner`delete from design_request_concepts where id = ${conceptId}::uuid`;

    const fetched = await app.inject({ method: 'GET', url: `/v1/merchandise/designs/${designId}?projectId=${projectId}`, headers: auth() });
    const body = fetched.json() as {
      printSourceMoodboardImageId: string;
      backPrintSource: { orphaned: boolean; available: boolean } | null;
    };
    expect(body.printSourceMoodboardImageId).toBe(frontImage);
    expect(body.backPrintSource?.orphaned).toBe(true);
    expect(body.backPrintSource?.available).toBe(false);
  });
});

/**
 * Embroidery persistence — the headline fix. A real file, through the real
 * upload path, saved onto a design, and read back with the same
 * availability/url resolution the print-source concept already proved out.
 */
describe('designs: embroidery artwork is persisted and restored, independently per view', () => {
  let productId = '';
  beforeAll(async () => {
    const collection = await app.inject({
      method: 'POST', url: `/v1/projects/${projectId}/merchandise/collections`, headers: auth(),
      payload: { name: 'Embroidery rig' },
    });
    const collectionId = (collection.json() as { id: string }).id;
    const product = await app.inject({
      method: 'POST', url: `/v1/merchandise/collections/${collectionId}/products?projectId=${projectId}`, headers: auth(),
      payload: { productType: 'tshirt', name: 'Embroidery rig tee' },
    });
    productId = (product.json() as { id: string }).id;
  });

  it('saves a real uploaded artwork and reads it back as available, with a working url', async () => {
    const bytes = png(8, 8, [20, 90, 40]);
    const sha = await uploadArtwork(bytes);

    const saved = await app.inject({
      method: 'POST', url: `/v1/merchandise/products/${productId}/designs?projectId=${projectId}`, headers: auth(),
      payload: {
        name: 'Stitched front',
        config: {
          embroidery: {
            front: { sourceSha256: sha, sourceName: 'crest.png', style: 'puff', density: 'high', threadKeys: ['gold'] },
          },
        },
      },
    });
    expect(saved.statusCode, saved.body).toBe(201);
    const body = saved.json() as {
      id: string;
      embroidery: {
        front: { available: boolean; sourceUrl: string | null; design: { style: string; sourceName: string } } | null;
        back: unknown;
      };
    };
    expect(body.embroidery.front?.available).toBe(true);
    expect(body.embroidery.front?.design.style).toBe('puff');
    expect(body.embroidery.front?.design.sourceName).toBe('crest.png');
    expect(body.embroidery.back).toBeNull();
    const url = body.embroidery.front?.sourceUrl;
    expect(url).not.toBeNull();

    // THE SAME BYTES COME BACK — not merely "a url exists".
    const fetched = await fetch(url as string);
    expect(fetched.ok).toBe(true);
    const fetchedBytes = Buffer.from(await fetched.arrayBuffer());
    expect(fetchedBytes.equals(bytes)).toBe(true);

    // AND IT SURVIVES A SEPARATE READ — reload, in effect: a fresh GET,
    // not the same response object the POST returned.
    const reread = await app.inject({ method: 'GET', url: `/v1/merchandise/designs/${body.id}?projectId=${projectId}`, headers: auth() });
    const rereadBody = reread.json() as { embroidery: { front: { available: boolean } | null } };
    expect(rereadBody.embroidery.front?.available).toBe(true);
  });

  it('never exposes the raw storage key to the client', async () => {
    const sha = await uploadArtwork(png(4, 4, [10, 10, 10]));
    const saved = await app.inject({
      method: 'POST', url: `/v1/merchandise/products/${productId}/designs?projectId=${projectId}`, headers: auth(),
      payload: { name: 'No raw key', config: { embroidery: { front: { sourceSha256: sha } } } },
    });
    expect(JSON.stringify(saved.json())).not.toContain('sourceKey');
  });

  it('refuses a client-named storage key, by its old field name, never accepting it silently', async () => {
    const named = { sourceKey: 'orgs/someone-else/projects/theirs/deadbeef', style: 'satin' };
    const saved = await app.inject({
      method: 'POST', url: `/v1/merchandise/products/${productId}/designs?projectId=${projectId}`, headers: auth(),
      payload: { name: 'Named key', config: { embroidery: { front: named } } },
    });
    expect(saved.statusCode, saved.body).toBe(400);
    expect((saved.json() as { error: string }).error).toMatch(/sourceKey no longer accepted/);
  });

  it('reports settings-saved-but-no-artwork honestly when no sha256 is given', async () => {
    const saved = await app.inject({
      method: 'POST', url: `/v1/merchandise/products/${productId}/designs?projectId=${projectId}`, headers: auth(),
      payload: { name: 'Settings only', config: { embroidery: { front: { style: 'flat' } } } },
    });
    const body = saved.json() as { embroidery: { front: { available: boolean; design: { style: string } } | null } };
    // A design object exists (settings were saved) but there is no artwork
    // to be available — a real, distinct state from "no embroidery at all".
    expect(body.embroidery.front?.design.style).toBe('flat');
    expect(body.embroidery.front?.available).toBe(false);
  });

  it('independent front and back embroidery, each with its own artwork', async () => {
    const frontSha = await uploadArtwork(png(5, 5, [200, 0, 0]));
    const backSha = await uploadArtwork(png(5, 5, [0, 0, 200]));
    const saved = await app.inject({
      method: 'POST', url: `/v1/merchandise/products/${productId}/designs?projectId=${projectId}`, headers: auth(),
      payload: {
        name: 'Both sides stitched',
        config: {
          embroidery: {
            front: { sourceSha256: frontSha, style: 'satin' },
            back: { sourceSha256: backSha, style: 'puff' },
          },
        },
      },
    });
    const body = saved.json() as {
      embroidery: {
        front: { available: boolean; design: { style: string } } | null;
        back: { available: boolean; design: { style: string } } | null;
      };
    };
    expect(body.embroidery.front?.design.style).toBe('satin');
    expect(body.embroidery.back?.design.style).toBe('puff');
    expect(body.embroidery.front?.available).toBe(true);
    expect(body.embroidery.back?.available).toBe(true);
  });

  /**
   * THE REGRESSION THIS PHASE'S OWN TEST ALREADY CAUGHT ONCE, GUARDED
   * AGAINST THE SIBLING WAY IT COULD COME BACK: a client editing a design
   * does not keep the original file around — only the `sourceSha256` this
   * route itself handed back. Resending THAT must keep the SAME artwork,
   * not require a re-upload, and OMITTING it on a field-only edit must not
   * silently drop the artwork either.
   */
  it('PATCH resending the same sourceSha256 keeps the artwork; a field-only edit without it drops nothing it should not', async () => {
    const sha = await uploadArtwork(png(6, 6, [40, 40, 120]));
    const created = await app.inject({
      method: 'POST', url: `/v1/merchandise/products/${productId}/designs?projectId=${projectId}`, headers: auth(),
      payload: { name: 'Edited later', config: { embroidery: { front: { sourceSha256: sha, style: 'flat' } } } },
    });
    const body = created.json() as { id: string; embroidery: { front: { design: { sourceSha256: string | null } } | null } };
    const returnedSha = body.embroidery.front?.design.sourceSha256;
    expect(returnedSha).toBe(sha);

    // A real edit: change the colour, resend the SAME digest the create
    // response just handed back, change nothing about the embroidery
    // settings either.
    const patched = await app.inject({
      method: 'PATCH', url: `/v1/merchandise/designs/${body.id}?projectId=${projectId}`, headers: auth(),
      payload: {
        name: 'Edited later', garmentColorHex: '#334455',
        config: { embroidery: { front: { sourceSha256: returnedSha, style: 'flat' } } },
      },
    });
    const patchedBody = patched.json() as {
      garmentColorHex: string; embroidery: { front: { available: boolean; design: { sourceSha256: string | null } } | null };
    };
    expect(patchedBody.garmentColorHex).toBe('#334455');
    expect(patchedBody.embroidery.front?.available).toBe(true);
    expect(patchedBody.embroidery.front?.design.sourceSha256).toBe(sha);
  });

  /**
   * A reference that names a real digest but was never actually uploaded
   * (or has since disappeared from storage — this codebase has no delete
   * path for these objects, so "never arrived" and "later removed" are the
   * same observable state) must read as unavailable, never as a broken
   * `<img>`/fetch.
   */
  it('an artwork reference with no matching object in storage is reported unavailable, not as a broken url', async () => {
    const neverUploadedSha = 'ab'.repeat(32);
    const saved = await app.inject({
      method: 'POST', url: `/v1/merchandise/products/${productId}/designs?projectId=${projectId}`, headers: auth(),
      payload: { name: 'Nothing ever arrived', config: { embroidery: { front: { sourceSha256: neverUploadedSha } } } },
    });
    const id = (saved.json() as { id: string }).id;

    const fetched = await app.inject({ method: 'GET', url: `/v1/merchandise/designs/${id}?projectId=${projectId}`, headers: auth() });
    const body = fetched.json() as { embroidery: { front: { available: boolean; sourceUrl: string | null } | null } };
    expect(body.embroidery.front?.available).toBe(false);
    expect(body.embroidery.front?.sourceUrl).toBeNull();
  });
});

describe('designs: editing and removing a saved design in place', () => {
  let productId = '';
  beforeAll(async () => {
    const collection = await app.inject({
      method: 'POST', url: `/v1/projects/${projectId}/merchandise/collections`, headers: auth(),
      payload: { name: 'Edit rig' },
    });
    const collectionId = (collection.json() as { id: string }).id;
    const product = await app.inject({
      method: 'POST', url: `/v1/merchandise/collections/${collectionId}/products?projectId=${projectId}`, headers: auth(),
      payload: { productType: 'sweatshirt', name: 'Edit rig sweatshirt' },
    });
    productId = (product.json() as { id: string }).id;
  });

  it('PATCH updates the SAME row — the id does not change, and the new values are read back', async () => {
    const created = await app.inject({
      method: 'POST', url: `/v1/merchandise/products/${productId}/designs?projectId=${projectId}`, headers: auth(),
      payload: { name: 'First pass', garmentColorHex: '#111111' },
    });
    const id = (created.json() as { id: string }).id;

    const image = await createMoodboardImage();
    const patched = await app.inject({
      method: 'PATCH', url: `/v1/merchandise/designs/${id}?projectId=${projectId}`, headers: auth(),
      payload: {
        name: 'Second pass', garmentColorHex: '#222222', printSourceMoodboardImageId: image,
        config: { view: 'back', sleeve: 'Long' },
      },
    });
    expect(patched.statusCode, patched.body).toBe(200);
    const body = patched.json() as {
      id: string; name: string; garmentColorHex: string; printSourceMoodboardImageId: string;
      view: string; sleeve: string;
    };
    expect(body.id).toBe(id);
    expect(body.name).toBe('Second pass');
    expect(body.garmentColorHex).toBe('#222222');
    expect(body.printSourceMoodboardImageId).toBe(image);
    expect(body.view).toBe('back');
    expect(body.sleeve).toBe('Long');

    const listed = await app.inject({
      method: 'GET', url: `/v1/merchandise/products/${productId}/designs?projectId=${projectId}`, headers: auth(),
    });
    const designs = (listed.json() as { designs: { id: string }[] }).designs;
    // STILL ONE ROW — editing never silently forked a second design.
    expect(designs.filter((d) => d.id === id).length).toBe(1);
  });

  /**
   * TRUE PARTIAL-UPDATE SEMANTICS — the actual fix this phase made. A
   * field ABSENT from a PATCH body is UNCHANGED, matching
   * `PATCH /v1/costumes/:id`'s own real convention; only an EXPLICIT
   * `null` clears a print source. A prior version of this route
   * defaulted every omitted field instead (its own comment claimed the
   * costumes.ts convention while not actually matching it) — a plain
   * rename would have silently wiped the print source and all embroidery
   * back to empty, which is the regression this test and its sibling
   * below both guard against.
   */
  it('PATCH omitting the print source fields PRESERVES the existing print source', async () => {
    const image = await createMoodboardImage();
    const created = await app.inject({
      method: 'POST', url: `/v1/merchandise/products/${productId}/designs?projectId=${projectId}`, headers: auth(),
      payload: { name: 'Has a print', printSourceMoodboardImageId: image },
    });
    const id = (created.json() as { id: string }).id;

    const patched = await app.inject({
      method: 'PATCH', url: `/v1/merchandise/designs/${id}?projectId=${projectId}`, headers: auth(),
      payload: { name: 'Just a rename' },
    });
    expect(patched.statusCode, patched.body).toBe(200);
    expect((patched.json() as { printSourceMoodboardImageId: string | null }).printSourceMoodboardImageId).toBe(image);
  });

  it('PATCH with an EXPLICIT null print source actually clears it', async () => {
    const image = await createMoodboardImage();
    const created = await app.inject({
      method: 'POST', url: `/v1/merchandise/products/${productId}/designs?projectId=${projectId}`, headers: auth(),
      payload: { name: 'Has a print', printSourceMoodboardImageId: image },
    });
    const id = (created.json() as { id: string }).id;

    const patched = await app.inject({
      method: 'PATCH', url: `/v1/merchandise/designs/${id}?projectId=${projectId}`, headers: auth(),
      payload: { name: 'Print removed', printSourceMoodboardImageId: null },
    });
    expect(patched.statusCode, patched.body).toBe(200);
    expect((patched.json() as { printSourceMoodboardImageId: string | null }).printSourceMoodboardImageId).toBeNull();
  });

  it('PATCH omitting config PRESERVES the existing embroidery and placement, rather than wiping them', async () => {
    const sha = await uploadArtwork(png(5, 5, [9, 9, 9]));
    const created = await app.inject({
      method: 'POST', url: `/v1/merchandise/products/${productId}/designs?projectId=${projectId}`, headers: auth(),
      payload: {
        name: 'Has embroidery',
        config: { sleeve: 'Raglan', embroidery: { front: { sourceSha256: sha, style: 'puff' } } },
      },
    });
    const id = (created.json() as { id: string }).id;

    const patched = await app.inject({
      method: 'PATCH', url: `/v1/merchandise/designs/${id}?projectId=${projectId}`, headers: auth(),
      payload: { name: 'Renamed only' },
    });
    expect(patched.statusCode, patched.body).toBe(200);
    const body = patched.json() as {
      name: string; sleeve: string; embroidery: { front: { available: boolean; design: { style: string } } | null };
    };
    expect(body.name).toBe('Renamed only');
    expect(body.sleeve).toBe('Raglan');
    expect(body.embroidery.front?.design.style).toBe('puff');
    expect(body.embroidery.front?.available).toBe(true);
  });

  it('PATCH omitting garmentColorHex PRESERVES the existing colour, rather than resetting it to the default', async () => {
    const created = await app.inject({
      method: 'POST', url: `/v1/merchandise/products/${productId}/designs?projectId=${projectId}`, headers: auth(),
      payload: { name: 'A real colour', garmentColorHex: '#335577' },
    });
    const id = (created.json() as { id: string }).id;

    const patched = await app.inject({
      method: 'PATCH', url: `/v1/merchandise/designs/${id}?projectId=${projectId}`, headers: auth(),
      payload: { name: 'Renamed only' },
    });
    expect((patched.json() as { garmentColorHex: string }).garmentColorHex).toBe('#335577');
  });

  it('404s a PATCH against an unknown design', async () => {
    const patched = await app.inject({
      method: 'PATCH', url: `/v1/merchandise/designs/00000000-0000-0000-0000-000000000000?projectId=${projectId}`, headers: auth(),
      payload: { name: 'Nope' },
    });
    expect(patched.statusCode).toBe(404);
  });

  it('DELETE removes a saved design, and it is gone from the list', async () => {
    const created = await app.inject({
      method: 'POST', url: `/v1/merchandise/products/${productId}/designs?projectId=${projectId}`, headers: auth(),
      payload: { name: 'To be removed' },
    });
    const id = (created.json() as { id: string }).id;

    const deleted = await app.inject({ method: 'DELETE', url: `/v1/merchandise/designs/${id}?projectId=${projectId}`, headers: auth() });
    expect(deleted.statusCode).toBe(204);

    const listed = await app.inject({
      method: 'GET', url: `/v1/merchandise/products/${productId}/designs?projectId=${projectId}`, headers: auth(),
    });
    const designs = (listed.json() as { designs: { id: string }[] }).designs;
    expect(designs.some((d) => d.id === id)).toBe(false);
  });

  it('404s a DELETE against an unknown design, and a second DELETE of the same design', async () => {
    const missing = await app.inject({
      method: 'DELETE', url: `/v1/merchandise/designs/00000000-0000-0000-0000-000000000000?projectId=${projectId}`, headers: auth(),
    });
    expect(missing.statusCode).toBe(404);

    const created = await app.inject({
      method: 'POST', url: `/v1/merchandise/products/${productId}/designs?projectId=${projectId}`, headers: auth(),
      payload: { name: 'Delete me twice' },
    });
    const id = (created.json() as { id: string }).id;
    const first = await app.inject({ method: 'DELETE', url: `/v1/merchandise/designs/${id}?projectId=${projectId}`, headers: auth() });
    expect(first.statusCode).toBe(204);
    const second = await app.inject({ method: 'DELETE', url: `/v1/merchandise/designs/${id}?projectId=${projectId}`, headers: auth() });
    expect(second.statusCode).toBe(404);
  });

  it('GET /v1/merchandise/designs/:id returns one design on its own', async () => {
    const created = await app.inject({
      method: 'POST', url: `/v1/merchandise/products/${productId}/designs?projectId=${projectId}`, headers: auth(),
      payload: { name: 'Fetched alone' },
    });
    const id = (created.json() as { id: string }).id;
    const fetched = await app.inject({ method: 'GET', url: `/v1/merchandise/designs/${id}?projectId=${projectId}`, headers: auth() });
    expect(fetched.statusCode, fetched.body).toBe(200);
    expect((fetched.json() as { id: string; name: string }).name).toBe('Fetched alone');
  });
});

/**
 * PHASE 13 — region-colour overrides (`config.regionColors`). The server
 * does not know which keys are meaningful for a given product type (that
 * vocabulary lives in `apps/web/lib/merch-garments.ts`); it only enforces
 * the SHAPE — a slug key, a real `#rrggbb` value, a bounded count — the
 * same trust boundary this file's own header draws for `print`/`embroidery`
 * placement numbers.
 */
describe('designs: per-region garment-colour overrides (config.regionColors)', () => {
  let productId = '';
  beforeAll(async () => {
    const collection = await app.inject({
      method: 'POST', url: `/v1/projects/${projectId}/merchandise/collections`, headers: auth(),
      payload: { name: 'Region colour rig' },
    });
    const collectionId = (collection.json() as { id: string }).id;
    const product = await app.inject({
      method: 'POST', url: `/v1/merchandise/collections/${collectionId}/products?projectId=${projectId}`, headers: auth(),
      payload: { productType: 'hoodie', name: 'Region colour hoodie' },
    });
    productId = (product.json() as { id: string }).id;
  });

  it('round-trips a region colour through POST, GET, and PATCH', async () => {
    const created = await app.inject({
      method: 'POST', url: `/v1/merchandise/products/${productId}/designs?projectId=${projectId}`, headers: auth(),
      payload: { name: 'Two-tone hoodie', config: { regionColors: { hood: '#1b1b1b', cuffs: '#1b1b1b' } } },
    });
    expect(created.statusCode, created.body).toBe(201);
    const id = (created.json() as { id: string }).id;
    expect((created.json() as { regionColors: Record<string, string> }).regionColors)
      .toEqual({ hood: '#1b1b1b', cuffs: '#1b1b1b' });

    const fetched = await app.inject({ method: 'GET', url: `/v1/merchandise/designs/${id}?projectId=${projectId}`, headers: auth() });
    expect((fetched.json() as { regionColors: Record<string, string> }).regionColors)
      .toEqual({ hood: '#1b1b1b', cuffs: '#1b1b1b' });

    const patched = await app.inject({
      method: 'PATCH', url: `/v1/merchandise/designs/${id}?projectId=${projectId}`, headers: auth(),
      payload: { config: { regionColors: { hood: '#ffffff' } } },
    });
    expect(patched.statusCode, patched.body).toBe(200);
    expect((patched.json() as { regionColors: Record<string, string> }).regionColors).toEqual({ hood: '#ffffff' });
  });

  it('a design saved before this field existed reads back an empty map, not an error', async () => {
    const created = await app.inject({
      method: 'POST', url: `/v1/merchandise/products/${productId}/designs?projectId=${projectId}`, headers: auth(),
      payload: { name: 'No region colours' },
    });
    expect((created.json() as { regionColors: Record<string, string> }).regionColors).toEqual({});
  });

  it('PATCH omitting regionColors PRESERVES the existing overrides, rather than wiping them', async () => {
    const created = await app.inject({
      method: 'POST', url: `/v1/merchandise/products/${productId}/designs?projectId=${projectId}`, headers: auth(),
      payload: { name: 'Keeps its colours', config: { regionColors: { hood: '#223344' } } },
    });
    const id = (created.json() as { id: string }).id;

    const patched = await app.inject({
      method: 'PATCH', url: `/v1/merchandise/designs/${id}?projectId=${projectId}`, headers: auth(),
      payload: { name: 'Renamed only' },
    });
    expect(patched.statusCode, patched.body).toBe(200);
    expect((patched.json() as { regionColors: Record<string, string> }).regionColors).toEqual({ hood: '#223344' });
  });

  it('a malformed entry (bad key, bad value, wrong type) is dropped rather than rejecting the whole save', async () => {
    const created = await app.inject({
      method: 'POST', url: `/v1/merchandise/products/${productId}/designs?projectId=${projectId}`, headers: auth(),
      payload: {
        name: 'Mixed bag',
        config: {
          regionColors: {
            hood: '#112233', 'Not-A-Slug': '#445566', pocket: 'oxblood', cuffs: 42,
          },
        },
      },
    });
    expect(created.statusCode, created.body).toBe(201);
    expect((created.json() as { regionColors: Record<string, string> }).regionColors).toEqual({ hood: '#112233' });
  });

  it('refuses to store more than the bounded number of region-colour entries, dropping the rest', async () => {
    const many: Record<string, string> = {};
    for (let i = 0; i < 20; i += 1) many[`region${i}`] = '#010101';
    const created = await app.inject({
      method: 'POST', url: `/v1/merchandise/products/${productId}/designs?projectId=${projectId}`, headers: auth(),
      payload: { name: 'Too many regions', config: { regionColors: many } },
    });
    expect(created.statusCode, created.body).toBe(201);
    expect(Object.keys((created.json() as { regionColors: Record<string, string> }).regionColors).length)
      .toBeLessThanOrEqual(8);
  });

  it('a non-object regionColors is treated as none, not a 400', async () => {
    const created = await app.inject({
      method: 'POST', url: `/v1/merchandise/products/${productId}/designs?projectId=${projectId}`, headers: auth(),
      payload: { name: 'Array instead of object', config: { regionColors: ['#112233'] } },
    });
    expect(created.statusCode, created.body).toBe(201);
    expect((created.json() as { regionColors: Record<string, string> }).regionColors).toEqual({});
  });
});

/**
 * THE SERVER'S OWN BAG/SLEEVE CHECK — Phase 6's audit finding: the UI
 * already hid the 'sleeve' preset for a bag, but nothing stopped a direct
 * API call from saving one anyway. A hidden button is not a boundary.
 */
describe('designs: a bag refuses a sleeve placement server-side, not only in the UI', () => {
  let bagProductId = '';
  let teeProductId = '';
  beforeAll(async () => {
    const collection = await app.inject({
      method: 'POST', url: `/v1/projects/${projectId}/merchandise/collections`, headers: auth(),
      payload: { name: 'Sleeve enforcement rig' },
    });
    const collectionId = (collection.json() as { id: string }).id;
    const bag = await app.inject({
      method: 'POST', url: `/v1/merchandise/collections/${collectionId}/products?projectId=${projectId}`, headers: auth(),
      payload: { productType: 'bag', name: 'Enforcement rig tote' },
    });
    bagProductId = (bag.json() as { id: string }).id;
    const tee = await app.inject({
      method: 'POST', url: `/v1/merchandise/collections/${collectionId}/products?projectId=${projectId}`, headers: auth(),
      payload: { productType: 'tshirt', name: 'Enforcement rig tee' },
    });
    teeProductId = (tee.json() as { id: string }).id;
  });

  it('refuses a sleeve print placement on a bag, on create', async () => {
    const saved = await app.inject({
      method: 'POST', url: `/v1/merchandise/products/${bagProductId}/designs?projectId=${projectId}`, headers: auth(),
      payload: { name: 'Sleeve on a bag', config: { print: { front: { preset: 'sleeve', x: 0.2, y: 0.3, scale: 0.1, rotation: 0 } } } },
    });
    expect(saved.statusCode, saved.body).toBe(400);
    expect((saved.json() as { error: string }).error).toMatch(/sleeve.*not valid on a bag/);
  });

  it('refuses a sleeve embroidery placement on the BACK of a bag too', async () => {
    const saved = await app.inject({
      method: 'POST', url: `/v1/merchandise/products/${bagProductId}/designs?projectId=${projectId}`, headers: auth(),
      payload: {
        name: 'Sleeve embroidery on a bag',
        config: { embroidery: { back: { placement: { preset: 'sleeve', x: 0.2, y: 0.3, scale: 0.1, rotation: 0 } } } },
      },
    });
    expect(saved.statusCode, saved.body).toBe(400);
    expect((saved.json() as { error: string }).error).toMatch(/embroidery\.back/);
  });

  it('refuses a sleeve placement on a bag via PATCH too, not only create', async () => {
    const created = await app.inject({
      method: 'POST', url: `/v1/merchandise/products/${bagProductId}/designs?projectId=${projectId}`, headers: auth(),
      payload: { name: 'Starts fine' },
    });
    const id = (created.json() as { id: string }).id;
    const patched = await app.inject({
      method: 'PATCH', url: `/v1/merchandise/designs/${id}?projectId=${projectId}`, headers: auth(),
      payload: { config: { print: { front: { preset: 'sleeve', x: 0.2, y: 0.3, scale: 0.1, rotation: 0 } } } },
    });
    expect(patched.statusCode, patched.body).toBe(400);
  });

  it('accepts a sleeve placement on a tshirt — the restriction is product-type-specific, not universal', async () => {
    const saved = await app.inject({
      method: 'POST', url: `/v1/merchandise/products/${teeProductId}/designs?projectId=${projectId}`, headers: auth(),
      payload: { name: 'Sleeve on a tee', config: { print: { front: { preset: 'sleeve', x: 0.2, y: 0.3, scale: 0.1, rotation: 0 } } } },
    });
    expect(saved.statusCode, saved.body).toBe(201);
  });
});

/**
 * ORPHAN REPORTING FOR THE MOODBOARD-IMAGE PRINT SOURCE — Phase 6's audit
 * finding: only the generated-concept kind reported `orphaned`; a deleted
 * moodboard image read identically to "never had a print source", which
 * is the same silently-dropped-reference class this codebase otherwise
 * refuses everywhere else.
 */
describe('designs: a deleted moodboard-image print source is reported orphaned, not silently absent', () => {
  let productId = '';
  beforeAll(async () => {
    const collection = await app.inject({
      method: 'POST', url: `/v1/projects/${projectId}/merchandise/collections`, headers: auth(),
      payload: { name: 'Moodboard orphan rig' },
    });
    const collectionId = (collection.json() as { id: string }).id;
    const product = await app.inject({
      method: 'POST', url: `/v1/merchandise/collections/${collectionId}/products?projectId=${projectId}`, headers: auth(),
      payload: { productType: 'tshirt', name: 'Moodboard orphan rig tee' },
    });
    productId = (product.json() as { id: string }).id;
  });

  it('reports printSourceOrphaned honestly, before and after the image is deleted', async () => {
    const image = await createMoodboardImage();
    const saved = await app.inject({
      method: 'POST', url: `/v1/merchandise/products/${productId}/designs?projectId=${projectId}`, headers: auth(),
      payload: { name: 'Front from a moodboard image', printSourceMoodboardImageId: image },
    });
    const id = (saved.json() as { id: string }).id;
    expect((saved.json() as { printSourceOrphaned: boolean }).printSourceOrphaned).toBe(false);

    await owner`delete from moodboard_images where id = ${image}::uuid`;

    const fetched = await app.inject({ method: 'GET', url: `/v1/merchandise/designs/${id}?projectId=${projectId}`, headers: auth() });
    const body = fetched.json() as { printSourceMoodboardImageId: string | null; printSourceOrphaned: boolean };
    expect(body.printSourceMoodboardImageId).toBeNull();
    expect(body.printSourceOrphaned).toBe(true);
  });

  it('reports backPrintSourceOrphaned independently of the front', async () => {
    const frontImage = await createMoodboardImage();
    const backImage = await createMoodboardImage();
    const saved = await app.inject({
      method: 'POST', url: `/v1/merchandise/products/${productId}/designs?projectId=${projectId}`, headers: auth(),
      payload: {
        name: 'Both sides from moodboard images',
        printSourceMoodboardImageId: frontImage, backPrintSourceMoodboardImageId: backImage,
      },
    });
    const id = (saved.json() as { id: string }).id;

    await owner`delete from moodboard_images where id = ${backImage}::uuid`;

    const fetched = await app.inject({ method: 'GET', url: `/v1/merchandise/designs/${id}?projectId=${projectId}`, headers: auth() });
    const body = fetched.json() as { printSourceOrphaned: boolean; backPrintSourceOrphaned: boolean };
    expect(body.printSourceOrphaned).toBe(false);
    expect(body.backPrintSourceOrphaned).toBe(true);
  });

  it('a design with no print source at all reports orphaned: false, not true', async () => {
    const saved = await app.inject({
      method: 'POST', url: `/v1/merchandise/products/${productId}/designs?projectId=${projectId}`, headers: auth(),
      payload: { name: 'No print at all' },
    });
    const body = saved.json() as { printSourceOrphaned: boolean; backPrintSourceOrphaned: boolean };
    expect(body.printSourceOrphaned).toBe(false);
    expect(body.backPrintSourceOrphaned).toBe(false);
  });
});

/**
 * A DESIGN SAVED BEFORE THIS PHASE STILL READS — the old flat config shape
 * (no per-view split, a boolean instead of a real artwork reference) is
 * read as the front view's, and the once-applied fact is not silently
 * dropped. Seeded directly at the database, since the API itself has never
 * produced this shape (it predates this test file's own route).
 */
describe('designs: a pre-0083 config still reads honestly', () => {
  let productId = '';
  beforeAll(async () => {
    const collection = await app.inject({
      method: 'POST', url: `/v1/projects/${projectId}/merchandise/collections`, headers: auth(),
      payload: { name: 'Legacy rig' },
    });
    const collectionId = (collection.json() as { id: string }).id;
    const product = await app.inject({
      method: 'POST', url: `/v1/merchandise/collections/${collectionId}/products?projectId=${projectId}`, headers: auth(),
      payload: { productType: 'tshirt', name: 'Legacy rig tee' },
    });
    productId = (product.json() as { id: string }).id;
  });

  it('reads an old flat printPlacement as the front view\'s, and reports a legacy embroidery flag honestly', async () => {
    const [row] = await owner<{ id: string }[]>`
      insert into merchandise_designs (org_id, product_id, name, config, created_by)
      values (${ORG}, ${productId}::uuid, 'Pre-0083 design',
              ${owner.json({
                view: 'front',
                printPlacement: { x: 0.33, y: 0.5, scale: 0.2 },
                embroideryPlacement: { preset: 'left-chest', x: 0.375, y: 0.335, scale: 0.16, rotation: 0 },
                embroideryApplied: true,
              })},
              ${userId}::uuid)
      returning id`;

    const fetched = await app.inject({
      method: 'GET', url: `/v1/merchandise/designs/${row?.id}?projectId=${projectId}`, headers: auth(),
    });
    expect(fetched.statusCode, fetched.body).toBe(200);
    const body = fetched.json() as {
      print: { front: { x: number; y: number; scale: number } };
      legacyEmbroideryApplied: boolean;
      embroidery: { front: unknown; back: unknown };
    };
    expect(body.print.front.x).toBeCloseTo(0.33);
    expect(body.print.front.y).toBeCloseTo(0.5);
    expect(body.print.front.scale).toBeCloseTo(0.2);
    // THE FACT SURVIVES, EVEN THOUGH THE ARTWORK CANNOT — that capability
    // did not exist when this row was written.
    expect(body.legacyEmbroideryApplied).toBe(true);
    expect(body.embroidery.front).toBeNull();
  });
});

/**
 * ORGANISATION ISOLATION on the new single-design routes — GET/PATCH/DELETE
 * all resolve through RLS (`resolveDesign`'s own `tx` query), so a design
 * belonging to a DIFFERENT organisation must not be found, patchable or
 * deletable, and must read as 404 (not found), never 403 (which would
 * confirm the row exists) or 200 (which would be the actual breach).
 */
describe('organisation isolation on GET/PATCH/DELETE /v1/merchandise/designs/:id', () => {
  const ORG_B = '7e007e00-7e00-4e00-8e00-7e007e00bbbb';
  let userBId = '';
  let productId = '';
  let designId = '';

  let foreignImageId = '';
  let foreignConceptId = '';

  beforeAll(async () => {
    await owner`insert into orgs (id, org_id, name) values (${ORG_B}, ${ORG_B}, 'Merch Co B')`;
    const [userB] = await owner<{ id: string }[]>`
      insert into users (email) values ('merchandise-b@test') returning id`;
    userBId = userB?.id ?? '';
    await owner`insert into memberships (org_id, user_id, role)
                values (${ORG_B}, ${userBId}::uuid, 'designer')`;
    const [projectB] = await owner<{ id: string }[]>`
      insert into projects (org_id, title) values (${ORG_B}, 'Org B Project') returning id`;
    const projectBId = projectB?.id ?? '';
    const [characterB] = await owner<{ id: string }[]>`
      insert into characters (org_id, project_id, normalized, canonical_name)
      values (${ORG_B}, ${projectBId}::uuid, 'ORGBCHARACTER', 'Org B Character') returning id`;
    const characterBId = characterB?.id ?? '';
    const [boardB] = await owner<{ id: string }[]>`
      insert into moodboards (org_id, project_id, subject_kind, character_id, name, created_by)
      values (${ORG_B}, ${projectBId}::uuid, 'character', ${characterBId}::uuid, 'Org B board', ${userBId}::uuid)
      returning id`;
    const boardBId = boardB?.id ?? '';
    const hash = 'f0'.repeat(32);
    const [imageB] = await owner<{ id: string }[]>`
      insert into moodboard_images (org_id, moodboard_id, storage_key, content_hash, byte_size, media_type, created_by)
      values (${ORG_B}, ${boardBId}::uuid, ${`orgs/${ORG_B}/projects/${projectBId}/${hash}`}, ${hash}, 40000,
              'image/png', ${userBId}::uuid)
      returning id`;
    foreignImageId = imageB?.id ?? '';

    // A REAL generated concept, in the SAME other organisation — same
    // reasoning as the image above: RLS, not a nonexistent uuid, is what
    // this test exercises.
    const [requestB] = await owner<{ id: string }[]>`
      insert into design_requests (org_id, project_id, moodboard_image_id, requested_changes, created_by)
      values (${ORG_B}, ${projectBId}::uuid, ${foreignImageId}::uuid, 'Org B request', ${userBId}::uuid)
      returning id`;
    const requestBId = requestB?.id ?? '';
    const conceptHash = 'e1'.repeat(32);
    const [conceptB] = await owner<{ id: string }[]>`
      insert into design_request_concepts
        (org_id, design_request_id, storage_key, width, height, provider, model, prompt, created_by)
      values (${ORG_B}, ${requestBId}::uuid,
              ${`orgs/${ORG_B}/projects/${projectBId}/design-requests/${requestBId}/${conceptHash}.png`},
              512, 512, 'fake', 'fake-model', 'Org B prompt', ${userBId}::uuid)
      returning id`;
    foreignConceptId = conceptB?.id ?? '';

    const collection = await app.inject({
      method: 'POST', url: `/v1/projects/${projectId}/merchandise/collections`, headers: auth(),
      payload: { name: 'Isolation rig' },
    });
    const collectionId = (collection.json() as { id: string }).id;
    const product = await app.inject({
      method: 'POST', url: `/v1/merchandise/collections/${collectionId}/products?projectId=${projectId}`, headers: auth(),
      payload: { productType: 'tshirt', name: 'Isolation rig tee' },
    });
    productId = (product.json() as { id: string }).id;
    const created = await app.inject({
      method: 'POST', url: `/v1/merchandise/products/${productId}/designs?projectId=${projectId}`, headers: auth(),
      payload: { name: 'Org A\'s design' },
    });
    designId = (created.json() as { id: string }).id;
  });

  const authB = () => ({
    authorization: `Bearer ${app.jwt.sign({ sub: userBId })}`,
    'x-org-id': ORG_B,
  });

  it('404s a GET of another org\'s design — never 200, never a 403 confirming it exists', async () => {
    const asA = await app.inject({ method: 'GET', url: `/v1/merchandise/designs/${designId}?projectId=${projectId}`, headers: auth() });
    expect(asA.statusCode, asA.body).toBe(200);
    const asB = await app.inject({ method: 'GET', url: `/v1/merchandise/designs/${designId}?projectId=${projectId}`, headers: authB() });
    expect(asB.statusCode, asB.body).toBe(404);
  });

  it('404s a PATCH of another org\'s design, and the design is unchanged', async () => {
    const asB = await app.inject({
      method: 'PATCH', url: `/v1/merchandise/designs/${designId}?projectId=${projectId}`, headers: authB(),
      payload: { name: 'Stolen' },
    });
    expect(asB.statusCode).toBe(404);
    const stillA = await app.inject({ method: 'GET', url: `/v1/merchandise/designs/${designId}?projectId=${projectId}`, headers: auth() });
    expect((stillA.json() as { name: string }).name).toBe('Org A\'s design');
  });

  it('404s a DELETE of another org\'s design, and the design still exists afterward', async () => {
    const asB = await app.inject({ method: 'DELETE', url: `/v1/merchandise/designs/${designId}?projectId=${projectId}`, headers: authB() });
    expect(asB.statusCode).toBe(404);
    const stillA = await app.inject({ method: 'GET', url: `/v1/merchandise/designs/${designId}?projectId=${projectId}`, headers: auth() });
    expect(stillA.statusCode).toBe(200);
  });

  /**
   * A REAL image, in a REAL other organisation — not merely a nonexistent
   * uuid. RLS on `moodboard_images` is what makes this invisible to Org
   * A's own `tx`; this is the test that actually exercises that boundary
   * rather than the shape-only "dangling id" case already covered for the
   * front column.
   */
  it('refuses a real moodboard image belonging to another org as either view\'s print source', async () => {
    const front = await app.inject({
      method: 'POST', url: `/v1/merchandise/products/${productId}/designs?projectId=${projectId}`, headers: auth(),
      payload: { name: 'Front from org B', printSourceMoodboardImageId: foreignImageId },
    });
    expect(front.statusCode, front.body).toBe(400);
    expect((front.json() as { error: string }).error).toMatch(/does not name a reference image/);

    const back = await app.inject({
      method: 'POST', url: `/v1/merchandise/products/${productId}/designs?projectId=${projectId}`, headers: auth(),
      payload: { name: 'Back from org B', backPrintSourceMoodboardImageId: foreignImageId },
    });
    expect(back.statusCode, back.body).toBe(400);
    expect((back.json() as { error: string }).error).toMatch(/does not name a reference image/);
  });

  /** The identical boundary, for the OTHER source kind — concepts had no
   * cross-org test before this phase, only the moodboard-image one above. */
  it('refuses a real design-request concept belonging to another org as either view\'s print source', async () => {
    const front = await app.inject({
      method: 'POST', url: `/v1/merchandise/products/${productId}/designs?projectId=${projectId}`, headers: auth(),
      payload: { name: 'Front concept from org B', printSourceDesignRequestConceptId: foreignConceptId },
    });
    expect(front.statusCode, front.body).toBe(400);
    expect((front.json() as { error: string }).error).toMatch(/does not name a generated concept/);

    const back = await app.inject({
      method: 'POST', url: `/v1/merchandise/products/${productId}/designs?projectId=${projectId}`, headers: auth(),
      payload: { name: 'Back concept from org B', backPrintSourceDesignRequestConceptId: foreignConceptId },
    });
    expect(back.statusCode, back.body).toBe(400);
    expect((back.json() as { error: string }).error).toMatch(/does not name a generated concept/);
  });
});

/**
 * PROJECT-SCOPED (Phase 19), NOT ONLY ORG-SCOPED. Before this phase,
 * `GET`/`PATCH`/`DELETE /v1/merchandise/designs/:id` resolved the row by id
 * alone, trusting RLS's org boundary only — the identical gap Phase 10/18
 * found and closed on `design-requests.ts`'s own sibling routes, unaudited
 * on this file until now. The "organisation isolation" describe block
 * above already proved the ORG boundary; this proves the narrower PROJECT
 * boundary within the SAME org, which RLS alone cannot enforce.
 */
describe('designs: project isolation on GET/PATCH/DELETE /v1/merchandise/designs/:id', () => {
  let otherProjectId = '';
  let designId = '';

  beforeAll(async () => {
    const [otherProject] = await owner<{ id: string }[]>`
      insert into projects (org_id, title) values (${ORG}, 'A different movie (Phase 19)') returning id`;
    otherProjectId = otherProject?.id ?? '';

    const collection = await app.inject({
      method: 'POST', url: `/v1/projects/${otherProjectId}/merchandise/collections`, headers: auth(),
      payload: { name: 'Project-isolation rig' },
    });
    const collectionId = (collection.json() as { id: string }).id;
    const product = await app.inject({
      method: 'POST', url: `/v1/merchandise/collections/${collectionId}/products?projectId=${otherProjectId}`, headers: auth(),
      payload: { productType: 'tshirt', name: 'Other project\'s tee' },
    });
    const productId = (product.json() as { id: string }).id;
    const created = await app.inject({
      method: 'POST', url: `/v1/merchandise/products/${productId}/designs?projectId=${otherProjectId}`, headers: auth(),
      payload: { name: 'The other project\'s own design' },
    });
    designId = (created.json() as { id: string }).id;
  });

  it('GET 400s when projectId is missing — an optional check would not be a boundary', async () => {
    const fetched = await app.inject({ method: 'GET', url: `/v1/merchandise/designs/${designId}`, headers: auth() });
    expect(fetched.statusCode).toBe(400);
  });

  it('refuses a GET from a different project in the same org, identically to a nonexistent design', async () => {
    const wrongProject = await app.inject({
      method: 'GET', url: `/v1/merchandise/designs/${designId}?projectId=${projectId}`, headers: auth(),
    });
    expect(wrongProject.statusCode).toBe(404);
    const unknown = await app.inject({
      method: 'GET',
      url: `/v1/merchandise/designs/00000000-0000-0000-0000-000000000000?projectId=${projectId}`,
      headers: auth(),
    });
    expect(wrongProject.json()).toEqual(unknown.json());

    // Still resolves correctly against its own project.
    const rightProject = await app.inject({
      method: 'GET', url: `/v1/merchandise/designs/${designId}?projectId=${otherProjectId}`, headers: auth(),
    });
    expect(rightProject.statusCode, rightProject.body).toBe(200);
  });

  it('refuses a PATCH from a different project, identically to a nonexistent design, and the row is left untouched', async () => {
    const wrongProject = await app.inject({
      method: 'PATCH', url: `/v1/merchandise/designs/${designId}?projectId=${projectId}`, headers: auth(),
      payload: { name: 'Should never land' },
    });
    expect(wrongProject.statusCode).toBe(404);
    const unknown = await app.inject({
      method: 'PATCH', url: `/v1/merchandise/designs/00000000-0000-0000-0000-000000000000?projectId=${projectId}`,
      headers: auth(), payload: { name: 'Should never land' },
    });
    expect(wrongProject.json()).toEqual(unknown.json());

    const stillRight = await app.inject({
      method: 'GET', url: `/v1/merchandise/designs/${designId}?projectId=${otherProjectId}`, headers: auth(),
    });
    expect((stillRight.json() as { name: string }).name).toBe('The other project\'s own design');
  });

  it('refuses a DELETE from a different project, identically to a nonexistent design, and the design still exists afterward', async () => {
    const wrongProject = await app.inject({
      method: 'DELETE', url: `/v1/merchandise/designs/${designId}?projectId=${projectId}`, headers: auth(),
    });
    expect(wrongProject.statusCode).toBe(404);
    const unknown = await app.inject({
      method: 'DELETE', url: `/v1/merchandise/designs/00000000-0000-0000-0000-000000000000?projectId=${projectId}`,
      headers: auth(),
    });
    expect(wrongProject.json()).toEqual(unknown.json());

    const stillThere = await app.inject({
      method: 'GET', url: `/v1/merchandise/designs/${designId}?projectId=${otherProjectId}`, headers: auth(),
    });
    expect(stillThere.statusCode, stillThere.body).toBe(200);
  });
});

/**
 * PROJECT-SCOPED VALIDATION (Phase 8) — Phase 6's own workflow audit's P2:
 * a print source must belong to the SAME project as the target design, not
 * merely the same organisation. Before this phase, `resolvePrintSourceInput`
 * stopped at the org boundary (RLS's own scope) and said so in its own
 * comment; these prove the join-and-filter extension actually narrows it
 * to the right project, for both source kinds, both views, and both
 * POST and PATCH — and that a rejected write changes nothing.
 */
describe('designs: print-source validation is project-scoped, not only org-scoped', () => {
  let otherProjectImageId = '';
  let otherProjectConceptId = '';
  let productId = '';
  let sameProjectImageId = '';

  beforeAll(async () => {
    // A SECOND real project, SAME org — the actual gap: RLS cannot tell
    // these two apart, since both belong to ORG.
    const [otherProject] = await owner<{ id: string }[]>`
      insert into projects (org_id, title) values (${ORG}, 'A Different Movie') returning id`;
    const otherProjectId = otherProject?.id ?? '';
    const [otherCharacter] = await owner<{ id: string }[]>`
      insert into characters (org_id, project_id, normalized, canonical_name)
      values (${ORG}, ${otherProjectId}::uuid, 'OTHERCHARACTER', 'Other Character') returning id`;
    const otherCharacterId = otherCharacter?.id ?? '';

    const board = await app.inject({
      method: 'POST', url: `/v1/projects/${otherProjectId}/moodboards`, headers: auth(),
      payload: { name: 'Other project board', subjectKind: 'character', characterId: otherCharacterId },
    });
    const boardId = (board.json() as { id: string }).id;
    const bytes = png(3, 3, [10, 20, 30]);
    const digest = createHash('sha256').update(bytes).digest('hex');
    const presigned = await app.inject({
      method: 'POST', url: `/v1/projects/${otherProjectId}/uploads`, headers: auth(),
      payload: { sha256: digest },
    });
    const { url } = presigned.json() as { url: string };
    const put = await fetch(url, { method: 'PUT', body: bytes });
    expect(put.ok, `storage PUT failed ${put.status}`).toBe(true);
    const added = await app.inject({
      method: 'POST', url: `/v1/moodboards/${boardId}/images?projectId=${otherProjectId}`, headers: auth(),
      payload: { sha256: digest, mediaType: 'image/png', category: 'merchandise' },
    });
    expect(added.statusCode, added.body).toBe(201);
    otherProjectImageId = (added.json() as { id: string }).id;

    const createdRequest = await app.inject({
      method: 'POST', url: `/v1/projects/${otherProjectId}/design-requests`, headers: auth(),
      payload: { moodboardImageId: otherProjectImageId, requestedChanges: 'A concept in the other project.' },
    });
    const otherRequestId = (createdRequest.json() as { id: string }).id;
    const previousProvider = process.env['IMAGE_PROVIDER'];
    process.env['IMAGE_PROVIDER'] = 'fake';
    try {
      const generated = await app.inject({
        method: 'POST', url: `/v1/design-requests/${otherRequestId}/generate?projectId=${otherProjectId}`, headers: auth(),
      });
      expect(generated.statusCode, generated.body).toBe(201);
      otherProjectConceptId = (generated.json() as { id: string }).id;
    } finally {
      if (previousProvider === undefined) delete process.env['IMAGE_PROVIDER'];
      else process.env['IMAGE_PROVIDER'] = previousProvider;
    }

    // The TARGET design lives in the ORIGINAL project — this is what the
    // other project's sources must be refused against.
    const collection = await app.inject({
      method: 'POST', url: `/v1/projects/${projectId}/merchandise/collections`, headers: auth(),
      payload: { name: 'Project-scope rig' },
    });
    const collectionId = (collection.json() as { id: string }).id;
    const product = await app.inject({
      method: 'POST', url: `/v1/merchandise/collections/${collectionId}/products?projectId=${projectId}`, headers: auth(),
      payload: { productType: 'tshirt', name: 'Project-scope rig tee' },
    });
    productId = (product.json() as { id: string }).id;

    sameProjectImageId = await createMoodboardImage();
  });

  it('accepts a moodboard image belonging to the SAME project (regression guard)', async () => {
    const saved = await app.inject({
      method: 'POST', url: `/v1/merchandise/products/${productId}/designs?projectId=${projectId}`, headers: auth(),
      payload: { name: 'Same project image', printSourceMoodboardImageId: sameProjectImageId },
    });
    expect(saved.statusCode, saved.body).toBe(201);
  });

  it('rejects a moodboard image from a DIFFERENT project in the same org — front', async () => {
    const saved = await app.inject({
      method: 'POST', url: `/v1/merchandise/products/${productId}/designs?projectId=${projectId}`, headers: auth(),
      payload: { name: 'Cross-project image front', printSourceMoodboardImageId: otherProjectImageId },
    });
    expect(saved.statusCode, saved.body).toBe(400);
    expect((saved.json() as { error: string }).error).toMatch(/does not name a reference image in this project/);
  });

  it('rejects the same cross-project moodboard image on the BACK view too', async () => {
    const saved = await app.inject({
      method: 'POST', url: `/v1/merchandise/products/${productId}/designs?projectId=${projectId}`, headers: auth(),
      payload: { name: 'Cross-project image back', backPrintSourceMoodboardImageId: otherProjectImageId },
    });
    expect(saved.statusCode, saved.body).toBe(400);
    expect((saved.json() as { error: string }).error).toMatch(/does not name a reference image in this project/);
  });

  it('rejects a generated concept from a DIFFERENT project in the same org — front', async () => {
    const saved = await app.inject({
      method: 'POST', url: `/v1/merchandise/products/${productId}/designs?projectId=${projectId}`, headers: auth(),
      payload: { name: 'Cross-project concept front', printSourceDesignRequestConceptId: otherProjectConceptId },
    });
    expect(saved.statusCode, saved.body).toBe(400);
    expect((saved.json() as { error: string }).error).toMatch(/does not name a generated concept in this project/);
  });

  it('rejects the same cross-project concept on the BACK view too', async () => {
    const saved = await app.inject({
      method: 'POST', url: `/v1/merchandise/products/${productId}/designs?projectId=${projectId}`, headers: auth(),
      payload: { name: 'Cross-project concept back', backPrintSourceDesignRequestConceptId: otherProjectConceptId },
    });
    expect(saved.statusCode, saved.body).toBe(400);
    expect((saved.json() as { error: string }).error).toMatch(/does not name a generated concept in this project/);
  });

  it('rejects a cross-project source via PATCH too, not only create, and leaves the design unchanged', async () => {
    const created = await app.inject({
      method: 'POST', url: `/v1/merchandise/products/${productId}/designs?projectId=${projectId}`, headers: auth(),
      payload: { name: 'Will not accept a foreign patch' },
    });
    const id = (created.json() as { id: string }).id;
    const patched = await app.inject({
      method: 'PATCH', url: `/v1/merchandise/designs/${id}?projectId=${projectId}`, headers: auth(),
      payload: { printSourceMoodboardImageId: otherProjectImageId },
    });
    expect(patched.statusCode, patched.body).toBe(400);
    expect((patched.json() as { error: string }).error).toMatch(/does not name a reference image in this project/);

    // The rejected PATCH did not half-apply before failing — the design
    // still names no print source at all.
    const stillNone = await app.inject({ method: 'GET', url: `/v1/merchandise/designs/${id}?projectId=${projectId}`, headers: auth() });
    expect((stillNone.json() as { printSourceMoodboardImageId: string | null }).printSourceMoodboardImageId)
      .toBeNull();
  });

  /** Validation runs to completion BEFORE the single UPDATE statement, so a
   * rejection on one field never half-applies another — provable by a name
   * change sent ALONGSIDE the rejected source coming back unapplied too. */
  it('a PATCH rejected for a cross-project source changes no field at all, not even an unrelated one', async () => {
    const created = await app.inject({
      method: 'POST', url: `/v1/merchandise/products/${productId}/designs?projectId=${projectId}`, headers: auth(),
      payload: { name: 'Original name survives a rejected patch', garmentColorHex: '#112233' },
    });
    const id = (created.json() as { id: string }).id;
    const patched = await app.inject({
      method: 'PATCH', url: `/v1/merchandise/designs/${id}?projectId=${projectId}`, headers: auth(),
      payload: { name: 'Attempted rename', printSourceDesignRequestConceptId: otherProjectConceptId },
    });
    expect(patched.statusCode).toBe(400);
    const after = await app.inject({ method: 'GET', url: `/v1/merchandise/designs/${id}?projectId=${projectId}`, headers: auth() });
    const body = after.json() as { name: string; garmentColorHex: string };
    expect(body.name).toBe('Original name survives a rejected patch');
    expect(body.garmentColorHex).toBe('#112233');
  });

  /**
   * PER-REGION PRINT (Phase 25) — the same project-scoped validation this
   * describe block already proves for the top-level print source, now
   * proved for `config.regionPrint`, which carries the identical reference
   * shape (a moodboard-image id) and so needs the identical guard.
   */
  it('accepts a same-project moodboard image assigned to a single garment region, and it round-trips', async () => {
    const saved = await app.inject({
      method: 'POST', url: `/v1/merchandise/products/${productId}/designs?projectId=${projectId}`, headers: auth(),
      payload: {
        name: 'Region print, same project',
        config: {
          regionPrint: {
            front: {
              collar: { moodboardImageId: sameProjectImageId, placement: { x: 0.3, y: 0.2, scale: 0.15, rotation: 10 } },
            },
          },
        },
      },
    });
    expect(saved.statusCode, saved.body).toBe(201);
    const id = (saved.json() as { id: string }).id;

    const fetched = await app.inject({ method: 'GET', url: `/v1/merchandise/designs/${id}?projectId=${projectId}`, headers: auth() });
    const regionPrint = (fetched.json() as { regionPrint: { front: Record<string, { moodboardImageId: string; placement: { x: number } }>; back: Record<string, unknown> } }).regionPrint;
    expect(regionPrint.front['collar']?.moodboardImageId).toBe(sameProjectImageId);
    expect(regionPrint.front['collar']?.placement.x).toBeCloseTo(0.3);
    expect(regionPrint.back).toEqual({});
  });

  it('rejects a cross-project moodboard image named inside config.regionPrint, and saves nothing', async () => {
    const saved = await app.inject({
      method: 'POST', url: `/v1/merchandise/products/${productId}/designs?projectId=${projectId}`, headers: auth(),
      payload: {
        name: 'Region print, cross project',
        config: { regionPrint: { front: { collar: { moodboardImageId: otherProjectImageId } } } },
      },
    });
    expect(saved.statusCode, saved.body).toBe(400);
    expect((saved.json() as { error: string }).error)
      .toBe('config.regionPrint.front.collar.moodboardImageId does not name a reference image in this project');

    const list = await app.inject({ method: 'GET', url: `/v1/merchandise/products/${productId}/designs?projectId=${projectId}`, headers: auth() });
    const names = (list.json() as { designs: { name: string }[] }).designs.map((d) => d.name);
    expect(names).not.toContain('Region print, cross project');
  });

  it('PATCH replaces config.regionPrint wholesale, and a rejected cross-project PATCH leaves the prior assignment intact', async () => {
    const created = await app.inject({
      method: 'POST', url: `/v1/merchandise/products/${productId}/designs?projectId=${projectId}`, headers: auth(),
      payload: { name: 'Region print PATCH rig', config: { regionPrint: { front: { collar: { moodboardImageId: sameProjectImageId } } } } },
    });
    const id = (created.json() as { id: string }).id;

    const rejected = await app.inject({
      method: 'PATCH', url: `/v1/merchandise/designs/${id}?projectId=${projectId}`, headers: auth(),
      payload: { config: { regionPrint: { front: { collar: { moodboardImageId: otherProjectImageId } } } } },
    });
    expect(rejected.statusCode, rejected.body).toBe(400);

    const stillThere = await app.inject({ method: 'GET', url: `/v1/merchandise/designs/${id}?projectId=${projectId}`, headers: auth() });
    const afterRejection = (stillThere.json() as { regionPrint: { front: Record<string, { moodboardImageId: string }> } }).regionPrint;
    expect(afterRejection.front['collar']?.moodboardImageId).toBe(sameProjectImageId);

    // A PATCH that omits a region present before must drop it — this is a
    // REPLACE, matching every other field inside `config`, not a merge.
    const secondImage = await createMoodboardImage();
    const replaced = await app.inject({
      method: 'PATCH', url: `/v1/merchandise/designs/${id}?projectId=${projectId}`, headers: auth(),
      payload: { config: { regionPrint: { front: { collar: { moodboardImageId: secondImage } } } } },
    });
    expect(replaced.statusCode, replaced.body).toBe(200);
    const final = (replaced.json() as { regionPrint: { front: Record<string, { moodboardImageId: string }> } }).regionPrint;
    expect(final.front['collar']?.moodboardImageId).toBe(secondImage);
  });

  /**
   * PER-REGION PRINT, GENERATED-CONCEPT SOURCES (Phase 26) — the second of
   * the two source kinds `resolvePrintSourceInput` already supports for the
   * top-level print, now reachable per region too, with the SAME project
   * -scoped validation at write time and the SAME real resolution
   * (`resolveConceptPrintSource`) at read time.
   */
  it('accepts a same-project generated concept assigned to a region, and it resolves with a real URL', async () => {
    const { conceptId } = await createDesignRequestConcept();
    const saved = await app.inject({
      method: 'POST', url: `/v1/merchandise/products/${productId}/designs?projectId=${projectId}`, headers: auth(),
      payload: { name: 'Region print, same-project concept', config: { regionPrint: { front: { collar: { conceptId } } } } },
    });
    expect(saved.statusCode, saved.body).toBe(201);
    const id = (saved.json() as { id: string }).id;

    const fetched = await app.inject({ method: 'GET', url: `/v1/merchandise/designs/${id}?projectId=${projectId}`, headers: auth() });
    const entry = (fetched.json() as {
      regionPrint: { front: Record<string, {
        kind: string; moodboardImageId: string | null; conceptId: string | null;
        concept: { available: boolean; url: string | null; orphaned: boolean } | null;
      }> };
    }).regionPrint.front['collar'];
    expect(entry?.kind).toBe('design_request_concept');
    expect(entry?.conceptId).toBe(conceptId);
    expect(entry?.moodboardImageId).toBeNull();
    expect(entry?.concept?.available).toBe(true);
    expect(typeof entry?.concept?.url).toBe('string');
    expect(entry?.concept?.orphaned).toBe(false);
  });

  it('rejects a cross-project generated concept named inside config.regionPrint, and saves nothing', async () => {
    const saved = await app.inject({
      method: 'POST', url: `/v1/merchandise/products/${productId}/designs?projectId=${projectId}`, headers: auth(),
      payload: {
        name: 'Region print, cross-project concept',
        config: { regionPrint: { front: { collar: { conceptId: otherProjectConceptId } } } },
      },
    });
    expect(saved.statusCode, saved.body).toBe(400);
    expect((saved.json() as { error: string }).error)
      .toBe('config.regionPrint.front.collar.conceptId does not name a generated concept in this project');

    const list = await app.inject({ method: 'GET', url: `/v1/merchandise/products/${productId}/designs?projectId=${projectId}`, headers: auth() });
    const names = (list.json() as { designs: { name: string }[] }).designs.map((d) => d.name);
    expect(names).not.toContain('Region print, cross-project concept');
  });

  it('rejects a region entry naming both a moodboard image and a concept at once', async () => {
    const { conceptId } = await createDesignRequestConcept();
    const saved = await app.inject({
      method: 'POST', url: `/v1/merchandise/products/${productId}/designs?projectId=${projectId}`, headers: auth(),
      payload: {
        name: 'Region print, both sources at once',
        config: { regionPrint: { front: { collar: { moodboardImageId: sameProjectImageId, conceptId } } } },
      },
    });
    expect(saved.statusCode, saved.body).toBe(400);
    expect((saved.json() as { error: string }).error)
      .toBe('config.regionPrint.front.collar.moodboardImageId and config.regionPrint.front.collar.conceptId are mutually exclusive');
  });

  /**
   * HONEST, NOT SILENT (Phase 26) — the exact "collect, do not apply"
   * behaviour the top-level print source already has for a deleted
   * concept, now proved for a REGION's own concept source too, since both
   * read through the identical `resolveConceptPrintSource`.
   */
  it('reports a region\'s concept source as unavailable once the concept itself is deleted, without dropping the assignment', async () => {
    const { conceptId } = await createDesignRequestConcept();
    const saved = await app.inject({
      method: 'POST', url: `/v1/merchandise/products/${productId}/designs?projectId=${projectId}`, headers: auth(),
      payload: { name: 'Region print, concept later deleted', config: { regionPrint: { front: { collar: { conceptId } } } } },
    });
    const id = (saved.json() as { id: string }).id;

    await owner`delete from design_request_concepts where id = ${conceptId}::uuid`;

    const fetched = await app.inject({ method: 'GET', url: `/v1/merchandise/designs/${id}?projectId=${projectId}`, headers: auth() });
    const entry = (fetched.json() as {
      regionPrint: { front: Record<string, { conceptId: string | null; concept: { available: boolean; orphaned: boolean } | null }> };
    }).regionPrint.front['collar'];
    // THE REFERENCE ITSELF IS KEPT — "this design once pointed at a concept
    // that is now gone" is a different, more honest fact than "this design
    // never had a region print", and only the former is true here.
    expect(entry?.conceptId).toBe(conceptId);
    expect(entry?.concept?.available).toBe(false);
    expect(entry?.concept?.orphaned).toBe(true);
  });
});

/**
 * THEMED MERCHANDISE BUNDLES (Phase 11). A named grouping of several
 * DIFFERENT products within one collection — see migration 0084's own
 * header for the full reasoning. Membership is a PRODUCT, not a design.
 */
describe('bundles: a named grouping of different products, within one collection', () => {
  let collectionId = '';
  let teeId = '';
  let hoodieId = '';
  let bagId = '';
  let otherCollectionProductId = '';

  beforeAll(async () => {
    const collection = await app.inject({
      method: 'POST', url: `/v1/projects/${projectId}/merchandise/collections`, headers: auth(),
      payload: { name: 'Bundle rig collection' },
    });
    collectionId = (collection.json() as { id: string }).id;

    const tee = await app.inject({
      method: 'POST', url: `/v1/merchandise/collections/${collectionId}/products?projectId=${projectId}`, headers: auth(),
      payload: { productType: 'tshirt', name: 'Bundle rig tee' },
    });
    teeId = (tee.json() as { id: string }).id;
    const hoodie = await app.inject({
      method: 'POST', url: `/v1/merchandise/collections/${collectionId}/products?projectId=${projectId}`, headers: auth(),
      payload: { productType: 'hoodie', name: 'Bundle rig hoodie' },
    });
    hoodieId = (hoodie.json() as { id: string }).id;
    const bag = await app.inject({
      method: 'POST', url: `/v1/merchandise/collections/${collectionId}/products?projectId=${projectId}`, headers: auth(),
      payload: { productType: 'bag', name: 'Bundle rig tote' },
    });
    bagId = (bag.json() as { id: string }).id;

    const otherCollection = await app.inject({
      method: 'POST', url: `/v1/projects/${projectId}/merchandise/collections`, headers: auth(),
      payload: { name: 'A different collection entirely' },
    });
    const otherCollectionId = (otherCollection.json() as { id: string }).id;
    const otherProduct = await app.inject({
      method: 'POST', url: `/v1/merchandise/collections/${otherCollectionId}/products?projectId=${projectId}`, headers: auth(),
      payload: { productType: 'pyjama', name: 'Belongs to the other collection' },
    });
    otherCollectionProductId = (otherProduct.json() as { id: string }).id;
  });

  it('creates a bundle naming its own collection, empty until items are added', async () => {
    const created = await app.inject({
      method: 'POST', url: `/v1/merchandise/collections/${collectionId}/bundles?projectId=${projectId}`, headers: auth(),
      payload: { name: 'Launch Weekend Pack', description: 'Tee, hoodie and tote for the premiere.' },
    });
    expect(created.statusCode, created.body).toBe(201);
    const body = created.json() as {
      id: string; collectionId: string; name: string; description: string | null; items: unknown[];
    };
    expect(body.collectionId).toBe(collectionId);
    expect(body.name).toBe('Launch Weekend Pack');
    expect(body.description).toBe('Tee, hoodie and tote for the premiere.');
    expect(body.items).toEqual([]);
  });

  it('requires a name', async () => {
    const created = await app.inject({
      method: 'POST', url: `/v1/merchandise/collections/${collectionId}/bundles?projectId=${projectId}`, headers: auth(),
      payload: {},
    });
    expect(created.statusCode).toBe(400);
  });

  it('404s a bundle created against an unknown collection', async () => {
    const created = await app.inject({
      method: 'POST',
      url: `/v1/merchandise/collections/00000000-0000-0000-0000-000000000000/bundles?projectId=${projectId}`,
      headers: auth(), payload: { name: 'Nowhere' },
    });
    expect(created.statusCode).toBe(404);
  });

  it('lists bundles for a collection, each with its real item count', async () => {
    const created = await app.inject({
      method: 'POST', url: `/v1/merchandise/collections/${collectionId}/bundles?projectId=${projectId}`, headers: auth(),
      payload: { name: 'Count check bundle' },
    });
    const bundleId = (created.json() as { id: string }).id;
    await app.inject({
      method: 'POST', url: `/v1/merchandise/bundles/${bundleId}/items?projectId=${projectId}`, headers: auth(),
      payload: { productId: teeId },
    });

    const listed = await app.inject({
      method: 'GET', url: `/v1/merchandise/collections/${collectionId}/bundles?projectId=${projectId}`, headers: auth(),
    });
    expect(listed.statusCode, listed.body).toBe(200);
    const body = listed.json() as { bundles: { id: string; itemCount: number }[] };
    const found = body.bundles.find((b) => b.id === bundleId);
    expect(found?.itemCount).toBe(1);
  });

  describe('membership', () => {
    let bundleId = '';
    beforeAll(async () => {
      const created = await app.inject({
        method: 'POST', url: `/v1/merchandise/collections/${collectionId}/bundles?projectId=${projectId}`, headers: auth(),
        payload: { name: 'Membership rig bundle' },
      });
      bundleId = (created.json() as { id: string }).id;
    });

    it('adds a product and resolves its name/type/pack size, with no saved design yet', async () => {
      const added = await app.inject({
        method: 'POST', url: `/v1/merchandise/bundles/${bundleId}/items?projectId=${projectId}`, headers: auth(),
        payload: { productId: teeId },
      });
      expect(added.statusCode, added.body).toBe(201);
      const body = added.json() as {
        items: { productId: string; productName: string; productType: string; design: unknown }[];
      };
      const item = body.items.find((i) => i.productId === teeId);
      expect(item?.productName).toBe('Bundle rig tee');
      expect(item?.productType).toBe('tshirt');
      expect(item?.design).toBeNull();
    });

    it('refuses a product that belongs to a DIFFERENT collection', async () => {
      const added = await app.inject({
        method: 'POST', url: `/v1/merchandise/bundles/${bundleId}/items?projectId=${projectId}`, headers: auth(),
        payload: { productId: otherCollectionProductId },
      });
      expect(added.statusCode, added.body).toBe(400);
      expect((added.json() as { error: string }).error).toMatch(/this bundle's own collection/);
    });

    it('refuses adding the same product twice', async () => {
      await app.inject({
        method: 'POST', url: `/v1/merchandise/bundles/${bundleId}/items?projectId=${projectId}`, headers: auth(),
        payload: { productId: hoodieId },
      });
      const again = await app.inject({
        method: 'POST', url: `/v1/merchandise/bundles/${bundleId}/items?projectId=${projectId}`, headers: auth(),
        payload: { productId: hoodieId },
      });
      expect(again.statusCode, again.body).toBe(400);
      expect((again.json() as { error: string }).error).toMatch(/already in the bundle/);
    });

    it('resolves the product\'s most recently saved design, honestly, where one exists', async () => {
      const design = await app.inject({
        method: 'POST', url: `/v1/merchandise/products/${bagId}/designs?projectId=${projectId}`, headers: auth(),
        payload: { name: 'The tote design', garmentColorHex: '#223344' },
      });
      expect(design.statusCode, design.body).toBe(201);

      const added = await app.inject({
        method: 'POST', url: `/v1/merchandise/bundles/${bundleId}/items?projectId=${projectId}`, headers: auth(),
        payload: { productId: bagId },
      });
      const body = added.json() as {
        items: { productId: string; design: { name: string; garmentColorHex: string } | null }[];
      };
      const item = body.items.find((i) => i.productId === bagId);
      expect(item?.design?.name).toBe('The tote design');
      expect(item?.design?.garmentColorHex).toBe('#223344');
    });

    it('removes a member without deleting the product itself', async () => {
      const removed = await app.inject({
        method: 'DELETE', url: `/v1/merchandise/bundles/${bundleId}/items/${teeId}?projectId=${projectId}`, headers: auth(),
      });
      expect(removed.statusCode, removed.body).toBe(200);
      const body = removed.json() as { items: { productId: string }[] };
      expect(body.items.some((i) => i.productId === teeId)).toBe(false);

      const stillAProduct = await app.inject({ method: 'GET', url: `/v1/merchandise/products/${teeId}?projectId=${projectId}`, headers: auth() });
      expect(stillAProduct.statusCode, stillAProduct.body).toBe(200);
    });

    it('404s removing a product that is not a member', async () => {
      const removed = await app.inject({
        method: 'DELETE', url: `/v1/merchandise/bundles/${bundleId}/items/${teeId}?projectId=${projectId}`, headers: auth(),
      });
      expect(removed.statusCode).toBe(404);
    });
  });

  describe('reordering', () => {
    let bundleId = '';
    let a = ''; let b = ''; let c = '';
    beforeAll(async () => {
      const created = await app.inject({
        method: 'POST', url: `/v1/merchandise/collections/${collectionId}/bundles?projectId=${projectId}`, headers: auth(),
        payload: { name: 'Reorder rig bundle' },
      });
      bundleId = (created.json() as { id: string }).id;
      const names = ['Reorder A', 'Reorder B', 'Reorder C'];
      const ids: string[] = [];
      for (const name of names) {
        const product = await app.inject({
          method: 'POST', url: `/v1/merchandise/collections/${collectionId}/products?projectId=${projectId}`, headers: auth(),
          payload: { productType: 'tshirt', name },
        });
        ids.push((product.json() as { id: string }).id);
      }
      a = ids[0] ?? ''; b = ids[1] ?? ''; c = ids[2] ?? '';
      for (const productId of ids) {
        await app.inject({
          method: 'POST', url: `/v1/merchandise/bundles/${bundleId}/items?projectId=${projectId}`, headers: auth(),
          payload: { productId },
        });
      }
    });

    it('persists a reorder — read back in the exact order written', async () => {
      const reordered = await app.inject({
        method: 'PATCH', url: `/v1/merchandise/bundles/${bundleId}/items/order?projectId=${projectId}`, headers: auth(),
        payload: { productIds: [c, a, b] },
      });
      expect(reordered.statusCode, reordered.body).toBe(200);
      const body = reordered.json() as { items: { productId: string }[] };
      expect(body.items.map((i) => i.productId)).toEqual([c, a, b]);

      // AND IT SURVIVES A FRESH READ, not merely the response of the write
      // that set it.
      const fetched = await app.inject({ method: 'GET', url: `/v1/merchandise/bundles/${bundleId}?projectId=${projectId}`, headers: auth() });
      const fetchedBody = fetched.json() as { items: { productId: string }[] };
      expect(fetchedBody.items.map((i) => i.productId)).toEqual([c, a, b]);
    });

    it('refuses a reorder that drops a member', async () => {
      const reordered = await app.inject({
        method: 'PATCH', url: `/v1/merchandise/bundles/${bundleId}/items/order?projectId=${projectId}`, headers: auth(),
        payload: { productIds: [a, b] },
      });
      expect(reordered.statusCode, reordered.body).toBe(400);
    });

    it('refuses a reorder that adds a stranger', async () => {
      const reordered = await app.inject({
        method: 'PATCH', url: `/v1/merchandise/bundles/${bundleId}/items/order?projectId=${projectId}`, headers: auth(),
        payload: { productIds: [a, b, c, otherCollectionProductId] },
      });
      expect(reordered.statusCode, reordered.body).toBe(400);
    });
  });

  describe('editing and deleting', () => {
    let bundleId = '';
    beforeAll(async () => {
      const created = await app.inject({
        method: 'POST', url: `/v1/merchandise/collections/${collectionId}/bundles?projectId=${projectId}`, headers: auth(),
        payload: { name: 'Edit rig bundle', description: 'Original description.' },
      });
      bundleId = (created.json() as { id: string }).id;
    });

    it('PATCH omitting description PRESERVES it — true partial-update, same convention as designs', async () => {
      const patched = await app.inject({
        method: 'PATCH', url: `/v1/merchandise/bundles/${bundleId}?projectId=${projectId}`, headers: auth(),
        payload: { name: 'Edit rig bundle, renamed' },
      });
      expect(patched.statusCode, patched.body).toBe(200);
      const body = patched.json() as { name: string; description: string | null };
      expect(body.name).toBe('Edit rig bundle, renamed');
      expect(body.description).toBe('Original description.');
    });

    it('PATCH with an explicit null description clears it', async () => {
      const patched = await app.inject({
        method: 'PATCH', url: `/v1/merchandise/bundles/${bundleId}?projectId=${projectId}`, headers: auth(),
        payload: { description: null },
      });
      expect(patched.statusCode, patched.body).toBe(200);
      expect((patched.json() as { description: string | null }).description).toBeNull();
    });

    it('deletes the bundle and its items, without touching the member products', async () => {
      const added = await app.inject({
        method: 'POST', url: `/v1/merchandise/bundles/${bundleId}/items?projectId=${projectId}`, headers: auth(),
        payload: { productId: hoodieId },
      });
      expect(added.statusCode, added.body).toBe(201);

      const deleted = await app.inject({ method: 'DELETE', url: `/v1/merchandise/bundles/${bundleId}?projectId=${projectId}`, headers: auth() });
      expect(deleted.statusCode).toBe(204);

      const fetched = await app.inject({ method: 'GET', url: `/v1/merchandise/bundles/${bundleId}?projectId=${projectId}`, headers: auth() });
      expect(fetched.statusCode).toBe(404);
      const stillAProduct = await app.inject({ method: 'GET', url: `/v1/merchandise/products/${hoodieId}?projectId=${projectId}`, headers: auth() });
      expect(stillAProduct.statusCode, stillAProduct.body).toBe(200);
    });
  });
});

describe('bundles: organisation isolation', () => {
  const ORG_C = '7e007e00-7e00-4e00-8e00-7e007e00cccc';
  let userCId = '';
  let bundleId = '';

  beforeAll(async () => {
    await owner`insert into orgs (id, org_id, name) values (${ORG_C}, ${ORG_C}, 'Bundle isolation org')`;
    const [userC] = await owner<{ id: string }[]>`
      insert into users (email) values ('bundle-isolation@test') returning id`;
    userCId = userC?.id ?? '';
    await owner`insert into memberships (org_id, user_id, role) values (${ORG_C}, ${userCId}::uuid, 'designer')`;

    const collection = await app.inject({
      method: 'POST', url: `/v1/projects/${projectId}/merchandise/collections`, headers: auth(),
      payload: { name: 'Isolation bundle collection' },
    });
    const collectionId = (collection.json() as { id: string }).id;
    const created = await app.inject({
      method: 'POST', url: `/v1/merchandise/collections/${collectionId}/bundles?projectId=${projectId}`, headers: auth(),
      payload: { name: 'Org A\'s bundle' },
    });
    bundleId = (created.json() as { id: string }).id;
  });

  const authC = () => ({
    authorization: `Bearer ${app.jwt.sign({ sub: userCId })}`,
    'x-org-id': ORG_C,
  });

  it('404s a GET of another org\'s bundle', async () => {
    const asC = await app.inject({ method: 'GET', url: `/v1/merchandise/bundles/${bundleId}?projectId=${projectId}`, headers: authC() });
    expect(asC.statusCode).toBe(404);
  });

  it('404s a PATCH of another org\'s bundle, and it is unchanged', async () => {
    const asC = await app.inject({
      method: 'PATCH', url: `/v1/merchandise/bundles/${bundleId}?projectId=${projectId}`, headers: authC(), payload: { name: 'Stolen' },
    });
    expect(asC.statusCode).toBe(404);
    const stillA = await app.inject({ method: 'GET', url: `/v1/merchandise/bundles/${bundleId}?projectId=${projectId}`, headers: auth() });
    expect((stillA.json() as { name: string }).name).toBe('Org A\'s bundle');
  });

  it('404s a DELETE of another org\'s bundle, and it still exists afterward', async () => {
    const asC = await app.inject({ method: 'DELETE', url: `/v1/merchandise/bundles/${bundleId}?projectId=${projectId}`, headers: authC() });
    expect(asC.statusCode).toBe(404);
    const stillA = await app.inject({ method: 'GET', url: `/v1/merchandise/bundles/${bundleId}?projectId=${projectId}`, headers: auth() });
    expect(stillA.statusCode).toBe(200);
  });
});

/**
 * PROJECT ISOLATION ACROSS COLLECTIONS, PRODUCTS AND BUNDLES (Phase 20) —
 * `resolveCollection`/`resolveProduct`/`resolveBundle`, the shared helpers
 * behind every route in this section, resolved by id alone before this
 * phase, trusting RLS's ORG boundary only. The "organisation isolation"
 * and "bundles: organisation isolation" blocks above already prove the
 * ORG boundary; a SECOND project in the SAME org is the only way to
 * exercise the narrower PROJECT boundary those blocks cannot reach.
 */
describe('project isolation across collections, products and bundles (Phase 20)', () => {
  let otherProjectId = '';
  let otherCollectionId = '';
  let otherProductId = '';
  let otherBundleId = '';

  beforeAll(async () => {
    const [otherProject] = await owner<{ id: string }[]>`
      insert into projects (org_id, title) values (${ORG}, 'Yet another movie (Phase 20)') returning id`;
    otherProjectId = otherProject?.id ?? '';

    const collection = await app.inject({
      method: 'POST', url: `/v1/projects/${otherProjectId}/merchandise/collections`, headers: auth(),
      payload: { name: 'The other project\'s own collection' },
    });
    otherCollectionId = (collection.json() as { id: string }).id;
    const product = await app.inject({
      method: 'POST', url: `/v1/merchandise/collections/${otherCollectionId}/products?projectId=${otherProjectId}`,
      headers: auth(), payload: { productType: 'tshirt', name: 'The other project\'s own tee' },
    });
    otherProductId = (product.json() as { id: string }).id;
    const bundle = await app.inject({
      method: 'POST', url: `/v1/merchandise/collections/${otherCollectionId}/bundles?projectId=${otherProjectId}`,
      headers: auth(), payload: { name: 'The other project\'s own bundle' },
    });
    otherBundleId = (bundle.json() as { id: string }).id;
    await app.inject({
      method: 'POST', url: `/v1/merchandise/bundles/${otherBundleId}/items?projectId=${otherProjectId}`,
      headers: auth(), payload: { productId: otherProductId },
    });
  });

  it('GET/POST .../collections/:id/products 400 when projectId is missing', async () => {
    expect((await app.inject({
      method: 'GET', url: `/v1/merchandise/collections/${otherCollectionId}/products`, headers: auth(),
    })).statusCode).toBe(400);
    expect((await app.inject({
      method: 'POST', url: `/v1/merchandise/collections/${otherCollectionId}/products`, headers: auth(),
      payload: { productType: 'tshirt', name: 'x' },
    })).statusCode).toBe(400);
  });

  it("refuses to list or create products against another project's collection, identically to a nonexistent one", async () => {
    const wrongProject = await app.inject({
      method: 'GET', url: `/v1/merchandise/collections/${otherCollectionId}/products?projectId=${projectId}`,
      headers: auth(),
    });
    expect(wrongProject.statusCode).toBe(404);
    const unknown = await app.inject({
      method: 'GET',
      url: `/v1/merchandise/collections/00000000-0000-0000-0000-000000000000/products?projectId=${projectId}`,
      headers: auth(),
    });
    expect(wrongProject.json()).toEqual(unknown.json());

    const wrongCreate = await app.inject({
      method: 'POST', url: `/v1/merchandise/collections/${otherCollectionId}/products?projectId=${projectId}`,
      headers: auth(), payload: { productType: 'tshirt', name: 'Should never land' },
    });
    expect(wrongCreate.statusCode).toBe(404);

    // Still resolves and creates correctly against the collection's own project.
    const rightProject = await app.inject({
      method: 'GET', url: `/v1/merchandise/collections/${otherCollectionId}/products?projectId=${otherProjectId}`,
      headers: auth(),
    });
    expect(rightProject.statusCode, rightProject.body).toBe(200);
  });

  it("refuses GET /v1/merchandise/products/:id and GET/POST .../designs against another project's product, identically to a nonexistent one", async () => {
    const wrongProduct = await app.inject({
      method: 'GET', url: `/v1/merchandise/products/${otherProductId}?projectId=${projectId}`, headers: auth(),
    });
    expect(wrongProduct.statusCode).toBe(404);
    const unknownProduct = await app.inject({
      method: 'GET', url: `/v1/merchandise/products/00000000-0000-0000-0000-000000000000?projectId=${projectId}`,
      headers: auth(),
    });
    expect(wrongProduct.json()).toEqual(unknownProduct.json());

    const wrongDesigns = await app.inject({
      method: 'GET', url: `/v1/merchandise/products/${otherProductId}/designs?projectId=${projectId}`,
      headers: auth(),
    });
    expect(wrongDesigns.statusCode).toBe(404);
    const wrongCreateDesign = await app.inject({
      method: 'POST', url: `/v1/merchandise/products/${otherProductId}/designs?projectId=${projectId}`,
      headers: auth(), payload: { name: 'Should never land' },
    });
    expect(wrongCreateDesign.statusCode).toBe(404);

    // Still resolves correctly against the product's own project.
    const rightProduct = await app.inject({
      method: 'GET', url: `/v1/merchandise/products/${otherProductId}?projectId=${otherProjectId}`, headers: auth(),
    });
    expect(rightProduct.statusCode, rightProduct.body).toBe(200);
  });

  it("refuses GET/PATCH/DELETE on another project's bundle, identically to a nonexistent one, and the bundle is left untouched", async () => {
    const wrongGet = await app.inject({
      method: 'GET', url: `/v1/merchandise/bundles/${otherBundleId}?projectId=${projectId}`, headers: auth(),
    });
    expect(wrongGet.statusCode).toBe(404);
    const unknownBundle = await app.inject({
      method: 'GET', url: `/v1/merchandise/bundles/00000000-0000-0000-0000-000000000000?projectId=${projectId}`,
      headers: auth(),
    });
    expect(wrongGet.json()).toEqual(unknownBundle.json());

    const wrongPatch = await app.inject({
      method: 'PATCH', url: `/v1/merchandise/bundles/${otherBundleId}?projectId=${projectId}`, headers: auth(),
      payload: { name: 'Stolen' },
    });
    expect(wrongPatch.statusCode).toBe(404);
    const wrongDelete = await app.inject({
      method: 'DELETE', url: `/v1/merchandise/bundles/${otherBundleId}?projectId=${projectId}`, headers: auth(),
    });
    expect(wrongDelete.statusCode).toBe(404);

    // Untouched, and still resolves correctly against its own project.
    const stillThere = await app.inject({
      method: 'GET', url: `/v1/merchandise/bundles/${otherBundleId}?projectId=${otherProjectId}`, headers: auth(),
    });
    expect(stillThere.statusCode, stillThere.body).toBe(200);
    expect(stillThere.json().name).toBe('The other project\'s own bundle');
  });

  it("refuses POST/DELETE items and PATCH items/order on another project's bundle, identically to a nonexistent one", async () => {
    const wrongAdd = await app.inject({
      method: 'POST', url: `/v1/merchandise/bundles/${otherBundleId}/items?projectId=${projectId}`, headers: auth(),
      payload: { productId: otherProductId },
    });
    expect(wrongAdd.statusCode).toBe(404);

    const wrongRemove = await app.inject({
      method: 'DELETE',
      url: `/v1/merchandise/bundles/${otherBundleId}/items/${otherProductId}?projectId=${projectId}`,
      headers: auth(),
    });
    expect(wrongRemove.statusCode).toBe(404);

    const wrongOrder = await app.inject({
      method: 'PATCH', url: `/v1/merchandise/bundles/${otherBundleId}/items/order?projectId=${projectId}`,
      headers: auth(), payload: { productIds: [otherProductId] },
    });
    expect(wrongOrder.statusCode).toBe(404);

    // The membership is untouched, and still resolves correctly against its own project.
    const stillThere = await app.inject({
      method: 'GET', url: `/v1/merchandise/bundles/${otherBundleId}?projectId=${otherProjectId}`, headers: auth(),
    });
    expect(stillThere.json().items).toHaveLength(1);
  });
});
