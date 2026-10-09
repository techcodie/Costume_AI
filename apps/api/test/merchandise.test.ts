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
    method: 'POST', url: `/v1/moodboards/${boardId}/images`, headers: auth(),
    payload: { sha256: digest, mediaType: 'image/png', category: 'merchandise' },
  });
  expect(added.statusCode, added.body).toBe(201);
  return (added.json() as { id: string }).id;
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
      method: 'POST', url: `/v1/design-requests/${requestId}/generate`, headers: auth(),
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

describe('products: the five-type catalogue, pack size', () => {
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
      method: 'POST', url: `/v1/merchandise/collections/${collectionId}/products`, headers: auth(),
      payload: { productType: 'tshirt', name: 'Classic Tee' },
    });
    expect(created.statusCode, created.body).toBe(201);
    const body = created.json() as { packSize: number; productType: string };
    expect(body.packSize).toBe(1);
    expect(body.productType).toBe('tshirt');
  });

  it('creates a pack of 3', async () => {
    const created = await app.inject({
      method: 'POST', url: `/v1/merchandise/collections/${collectionId}/products`, headers: auth(),
      payload: { productType: 'hoodie', name: 'Hoodie 3-pack', packSize: 3 },
    });
    expect(created.statusCode, created.body).toBe(201);
    expect((created.json() as { packSize: number }).packSize).toBe(3);
  });

  it('refuses a product type outside the five-value catalogue', async () => {
    const created = await app.inject({
      method: 'POST', url: `/v1/merchandise/collections/${collectionId}/products`, headers: auth(),
      payload: { productType: 'cap', name: 'Cap' },
    });
    expect(created.statusCode).toBe(400);
  });

  it('lists products for the collection', async () => {
    const listed = await app.inject({
      method: 'GET', url: `/v1/merchandise/collections/${collectionId}/products`, headers: auth(),
    });
    expect(listed.statusCode, listed.body).toBe(200);
    expect((listed.json() as { products: unknown[] }).products.length).toBe(2);
  });

  it('404s a product create against an unknown collection', async () => {
    const created = await app.inject({
      method: 'POST',
      url: '/v1/merchandise/collections/00000000-0000-0000-0000-000000000000/products',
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
      method: 'POST', url: `/v1/merchandise/collections/${collectionId}/products`, headers: auth(),
      payload: { productType: 'bag', name: 'Tote' },
    });
    const productId = (product.json() as { id: string }).id;

    const fetched = await app.inject({
      method: 'GET', url: `/v1/merchandise/products/${productId}`, headers: auth(),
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
      method: 'POST', url: `/v1/merchandise/collections/${collectionId}/products`, headers: auth(),
      payload: { productType: 'sweatshirt', name: 'Design rig sweatshirt' },
    });
    productId = (product.json() as { id: string }).id;
  });

  it('saves a design with no print source, default colour and empty config', async () => {
    const saved = await app.inject({
      method: 'POST', url: `/v1/merchandise/products/${productId}/designs`, headers: auth(),
      payload: { name: 'First pass' },
    });
    expect(saved.statusCode, saved.body).toBe(201);
    const body = saved.json() as {
      garmentColorHex: string; printSourceMoodboardImageId: string | null; config: unknown;
    };
    expect(body.garmentColorHex).toBe('#f6f2ea');
    expect(body.printSourceMoodboardImageId).toBeNull();
    expect(body.config).toEqual({});
  });

  it('saves a design naming a real moodboard image as its print source', async () => {
    const imageId = await createMoodboardImage();
    const saved = await app.inject({
      method: 'POST', url: `/v1/merchandise/products/${productId}/designs`, headers: auth(),
      payload: {
        name: 'Printed from a reference', garmentColorHex: '#1c1814',
        printSourceMoodboardImageId: imageId,
        config: { view: 'front', print: { x: 0.5, y: 0.4, scale: 0.35 } },
      },
    });
    expect(saved.statusCode, saved.body).toBe(201);
    const body = saved.json() as { printSourceMoodboardImageId: string; config: { view: string } };
    expect(body.printSourceMoodboardImageId).toBe(imageId);
    expect(body.config.view).toBe('front');
  });

  it('refuses a printSourceMoodboardImageId that does not name a real reference image', async () => {
    const saved = await app.inject({
      method: 'POST', url: `/v1/merchandise/products/${productId}/designs`, headers: auth(),
      payload: { name: 'Dangling', printSourceMoodboardImageId: '00000000-0000-0000-0000-000000000000' },
    });
    expect(saved.statusCode, saved.body).toBe(400);
    expect((saved.json() as { error: string }).error).toMatch(/does not name a reference image/);
  });

  it('refuses a malformed colour and a non-object config', async () => {
    const badColor = await app.inject({
      method: 'POST', url: `/v1/merchandise/products/${productId}/designs`, headers: auth(),
      payload: { name: 'Bad colour', garmentColorHex: 'oxblood' },
    });
    expect(badColor.statusCode).toBe(400);

    const badConfig = await app.inject({
      method: 'POST', url: `/v1/merchandise/products/${productId}/designs`, headers: auth(),
      payload: { name: 'Bad config', config: [] },
    });
    expect(badConfig.statusCode).toBe(400);
  });

  it('lists saved designs for the product, newest first', async () => {
    const listed = await app.inject({
      method: 'GET', url: `/v1/merchandise/products/${productId}/designs`, headers: auth(),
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
      method: 'POST', url: `/v1/merchandise/collections/${collectionId}/products`, headers: auth(),
      payload: { productType: 'tshirt', name: 'Concept print rig tee' },
    });
    productId = (product.json() as { id: string }).id;
  });

  it('saves a design naming a real generated concept as its print source', async () => {
    const { conceptId } = await createDesignRequestConcept();
    const saved = await app.inject({
      method: 'POST', url: `/v1/merchandise/products/${productId}/designs`, headers: auth(),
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

  it('refuses a printSourceDesignRequestConceptId that does not name a real concept', async () => {
    const saved = await app.inject({
      method: 'POST', url: `/v1/merchandise/products/${productId}/designs`, headers: auth(),
      payload: { name: 'Dangling concept', printSourceDesignRequestConceptId: '00000000-0000-0000-0000-000000000000' },
    });
    expect(saved.statusCode, saved.body).toBe(400);
    expect((saved.json() as { error: string }).error).toMatch(/does not name a generated concept/);
  });

  it('refuses both a moodboard image and a concept named as print source at once', async () => {
    const imageId = await createMoodboardImage();
    const { conceptId } = await createDesignRequestConcept();
    const saved = await app.inject({
      method: 'POST', url: `/v1/merchandise/products/${productId}/designs`, headers: auth(),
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
      method: 'POST', url: `/v1/merchandise/products/${productId}/designs`, headers: auth(),
      payload: { name: 'Read-only use', printSourceDesignRequestConceptId: conceptId },
    });
    const after = await owner<{ storage_key: string; prompt: string; created_at: Date }[]>`
      select storage_key, prompt, created_at from design_request_concepts where id = ${conceptId}::uuid`;
    expect(after[0]).toEqual(before[0]);

    // And the request's own concept history still shows exactly one concept
    // — saving a design never creates a second, silently duplicated one.
    const detail = await app.inject({
      method: 'GET', url: `/v1/design-requests/${requestId}`, headers: auth(),
    });
    expect((detail.json() as { concepts: unknown[] }).concepts.length).toBe(1);
  });

  it('reports the print source honestly after the concept is deleted — orphaned, never silently "no print"', async () => {
    const { conceptId } = await createDesignRequestConcept();
    const saved = await app.inject({
      method: 'POST', url: `/v1/merchandise/products/${productId}/designs`, headers: auth(),
      payload: { name: 'Soon-orphaned concept print', printSourceDesignRequestConceptId: conceptId },
    });
    const designId = (saved.json() as { id: string }).id;

    await owner`delete from design_request_concepts where id = ${conceptId}::uuid`;

    const listed = await app.inject({
      method: 'GET', url: `/v1/merchandise/products/${productId}/designs`, headers: auth(),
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
      method: 'POST', url: `/v1/merchandise/products/${productId}/designs`, headers: auth(),
      payload: { name: 'Still no print' },
    });
    expect((saved.json() as { printSource: unknown }).printSource).toBeNull();
  });
});
