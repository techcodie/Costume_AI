/**
 * Movie Merchandise — collections of products, each customisable and
 * saveable as a design. See packages/db migration 0080 for the full schema
 * reasoning; it is not repeated here. packages/db and apps/api are Ritik's;
 * this is a proposal nobody merges today, not a change made on his behalf
 * without saying so — same discipline moodboards.ts recorded for itself.
 *
 * ── THE PRINT SOURCE IS A MOODBOARD IMAGE, NEVER A NEW UPLOAD PATH ──
 *
 * `POST /v1/merchandise/products/:id/designs` takes an OPTIONAL
 * `printSourceMoodboardImageId`, resolved against `moodboard_images` in THIS
 * org (RLS enforces the tenancy boundary the same way it does everywhere
 * else) — never a fresh file. This is the actual Moodboard <-> Merchandise
 * link the brief asks for: a reference a designer already gathered becomes a
 * print by naming its row, not by uploading it a second time through a
 * second path this codebase would then have to keep in step with the first.
 *
 * ── CONFIG IS OPAQUE HERE TOO, SAME TRADE AS costumes.config ──
 *
 * View, print placement, embroidery placement and settings, sleeve selection:
 * all of it travels in `config`, validated only as "is an object" by the
 * database (0080) and passed through unexamined here. The web layer owns the
 * shape; this route is a save slot, not a second parser for it.
 */
import type { FastifyInstance } from 'fastify';

import type { OrgRouteWrapper } from '../app.js';
import type { OrgTx } from '../org-context.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_NAME = 120;
const MAX_DESCRIPTION = 2000;
const HEX = /^#[0-9a-f]{6}$/i;

const PRODUCT_TYPES = ['tshirt', 'hoodie', 'sweatshirt', 'pyjama', 'bag'] as const;
type ProductType = (typeof PRODUCT_TYPES)[number];

function readString(raw: unknown, max: number): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  return trimmed === '' || trimmed.length > max ? null : trimmed;
}

interface CollectionRow {
  id: string; project_id: string; name: string; description: string | null;
  created_at: Date | string; updated_at: Date | string;
}
interface ProductRow {
  id: string; collection_id: string; product_type: string; name: string;
  pack_size: number; created_at: Date | string;
}
interface DesignRow {
  id: string; product_id: string; name: string; garment_color_hex: string;
  print_source_moodboard_image_id: string | null; config: unknown;
  created_at: Date | string; updated_at: Date | string;
}

function toIso(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : String(value);
}

function toCollectionShape(row: CollectionRow): {
  id: string; projectId: string; name: string; description: string | null;
  createdAt: string; updatedAt: string;
} {
  return {
    id: row.id, projectId: row.project_id, name: row.name, description: row.description,
    createdAt: toIso(row.created_at), updatedAt: toIso(row.updated_at),
  };
}

function toProductShape(row: ProductRow): {
  id: string; collectionId: string; productType: string; name: string;
  packSize: number; createdAt: string;
} {
  return {
    id: row.id, collectionId: row.collection_id, productType: row.product_type,
    name: row.name, packSize: row.pack_size, createdAt: toIso(row.created_at),
  };
}

function toDesignShape(row: DesignRow): {
  id: string; productId: string; name: string; garmentColorHex: string;
  printSourceMoodboardImageId: string | null; config: unknown;
  createdAt: string; updatedAt: string;
} {
  return {
    id: row.id, productId: row.product_id, name: row.name,
    garmentColorHex: row.garment_color_hex,
    printSourceMoodboardImageId: row.print_source_moodboard_image_id,
    config: row.config, createdAt: toIso(row.created_at), updatedAt: toIso(row.updated_at),
  };
}

async function resolveCollection(
  tx: OrgTx, id: string,
): Promise<CollectionRow | null> {
  if (!UUID.test(id)) return null;
  const rows = await tx<CollectionRow[]>`
    select id, project_id, name, description, created_at, updated_at
    from merchandise_collections where id = ${id}::uuid`;
  return rows[0] ?? null;
}

async function resolveProduct(tx: OrgTx, id: string): Promise<ProductRow | null> {
  if (!UUID.test(id)) return null;
  const rows = await tx<ProductRow[]>`
    select id, collection_id, product_type, name, pack_size, created_at
    from merchandise_products where id = ${id}::uuid`;
  return rows[0] ?? null;
}

export function registerMerchandise(app: FastifyInstance, orgRoute: OrgRouteWrapper): void {
  /* ── collections ── */

  app.post('/v1/projects/:id/merchandise/collections', orgRoute(async ({ tx, membership, request, reply }) => {
    const projectId = (request.params as { id: string }).id;
    if (!UUID.test(projectId)) return reply.code(400).send({ error: 'project id must be a uuid' });
    const project = await tx<{ id: string }[]>`select id from projects where id = ${projectId}::uuid`;
    if (project[0] === undefined) return reply.code(404).send({ error: 'project not found' });

    const body = (request.body ?? {}) as Record<string, unknown>;
    const name = readString(body['name'], MAX_NAME);
    if (name === null) return reply.code(400).send({ error: 'name is required' });
    const description = body['description'] === undefined || body['description'] === null
      ? null : readString(body['description'], MAX_DESCRIPTION);
    if (body['description'] !== undefined && body['description'] !== null && description === null) {
      return reply.code(400).send({ error: `description must be 1-${MAX_DESCRIPTION} characters` });
    }

    const [row] = await tx<CollectionRow[]>`
      insert into merchandise_collections (org_id, project_id, name, description, created_by)
      values (${membership.orgId}::uuid, ${projectId}::uuid, ${name}, ${description}, ${membership.userId}::uuid)
      returning id, project_id, name, description, created_at, updated_at`;
    if (row === undefined) throw new Error('merchandise collection insert returned no row');
    return reply.code(201).send(toCollectionShape(row));
  }));

  app.get('/v1/projects/:id/merchandise/collections', orgRoute(async ({ tx, request, reply }) => {
    const projectId = (request.params as { id: string }).id;
    if (!UUID.test(projectId)) return reply.code(400).send({ error: 'project id must be a uuid' });
    const project = await tx<{ id: string }[]>`select id from projects where id = ${projectId}::uuid`;
    if (project[0] === undefined) return reply.code(404).send({ error: 'project not found' });

    const collections = await tx<CollectionRow[]>`
      select id, project_id, name, description, created_at, updated_at
      from merchandise_collections where project_id = ${projectId}::uuid
      order by updated_at desc, id desc`;
    const ids = collections.map((c) => c.id);
    const counts = ids.length === 0 ? [] : await tx<{ collection_id: string; n: number }[]>`
      select collection_id, count(*)::int as n from merchandise_products
      where collection_id = any(${ids}::uuid[]) group by collection_id`;
    const countById = new Map(counts.map((c) => [c.collection_id, c.n]));

    return {
      projectId,
      collections: collections.map((row) => ({
        ...toCollectionShape(row),
        productCount: countById.get(row.id) ?? 0,
      })),
    };
  }));

  /* ── products ── */

  app.post('/v1/merchandise/collections/:id/products', orgRoute(async ({ tx, membership, request, reply }) => {
    const collectionId = (request.params as { id: string }).id;
    const collection = await resolveCollection(tx, collectionId);
    if (collection === null) return reply.code(404).send({ error: 'collection not found' });

    const body = (request.body ?? {}) as Record<string, unknown>;
    const name = readString(body['name'], MAX_NAME);
    if (name === null) return reply.code(400).send({ error: 'name is required' });
    const productType = body['productType'];
    if (typeof productType !== 'string' || !(PRODUCT_TYPES as readonly string[]).includes(productType)) {
      return reply.code(400).send({ error: `productType must be one of ${PRODUCT_TYPES.join(', ')}` });
    }
    const packSizeRaw = body['packSize'];
    const packSize = packSizeRaw === undefined ? 1 : packSizeRaw;
    if (typeof packSize !== 'number' || !Number.isInteger(packSize) || packSize < 1 || packSize > 24) {
      return reply.code(400).send({ error: 'packSize must be an integer from 1 to 24' });
    }

    const [row] = await tx<ProductRow[]>`
      insert into merchandise_products (org_id, collection_id, product_type, name, pack_size, created_by)
      values (${membership.orgId}::uuid, ${collectionId}::uuid, ${productType as ProductType}, ${name},
              ${packSize}, ${membership.userId}::uuid)
      returning id, collection_id, product_type, name, pack_size, created_at`;
    if (row === undefined) throw new Error('merchandise product insert returned no row');
    return reply.code(201).send(toProductShape(row));
  }));

  app.get('/v1/merchandise/collections/:id/products', orgRoute(async ({ tx, request, reply }) => {
    const collectionId = (request.params as { id: string }).id;
    const collection = await resolveCollection(tx, collectionId);
    if (collection === null) return reply.code(404).send({ error: 'collection not found' });

    const products = await tx<ProductRow[]>`
      select id, collection_id, product_type, name, pack_size, created_at
      from merchandise_products where collection_id = ${collectionId}::uuid
      order by created_at asc, id asc`;
    return { collection: toCollectionShape(collection), products: products.map(toProductShape) };
  }));

  /** One product with its collection and project context, for a customiser
   * page's initial load — the breadcrumb a person reads to know where they
   * are (Movie / Collection / Product) comes from this, not three round trips. */
  app.get('/v1/merchandise/products/:id', orgRoute(async ({ tx, request, reply }) => {
    const productId = (request.params as { id: string }).id;
    const product = await resolveProduct(tx, productId);
    if (product === null) return reply.code(404).send({ error: 'product not found' });
    const collection = await resolveCollection(tx, product.collection_id);
    if (collection === null) {
      // Cascade means this should not happen, but a dangling reference is
      // reported, never assumed away.
      return reply.code(404).send({ error: 'this product\'s collection no longer exists' });
    }
    const [project] = await tx<{ id: string; title: string }[]>`
      select id, title from projects where id = ${collection.project_id}::uuid`;
    return {
      product: toProductShape(product),
      collection: toCollectionShape(collection),
      project: project === undefined ? null : { id: project.id, title: project.title },
    };
  }));

  /* ── designs ── */

  app.post('/v1/merchandise/products/:id/designs', orgRoute(async ({ tx, membership, request, reply }) => {
    const productId = (request.params as { id: string }).id;
    const product = await resolveProduct(tx, productId);
    if (product === null) return reply.code(404).send({ error: 'product not found' });

    const body = (request.body ?? {}) as Record<string, unknown>;
    const name = readString(body['name'], MAX_NAME);
    if (name === null) return reply.code(400).send({ error: 'name is required' });

    const colorRaw = body['garmentColorHex'];
    const garmentColorHex = colorRaw === undefined ? '#f6f2ea' : colorRaw;
    if (typeof garmentColorHex !== 'string' || !HEX.test(garmentColorHex)) {
      return reply.code(400).send({ error: 'garmentColorHex must be a #rrggbb hex colour' });
    }

    let printSourceId: string | null = null;
    if (body['printSourceMoodboardImageId'] !== undefined && body['printSourceMoodboardImageId'] !== null) {
      const raw = body['printSourceMoodboardImageId'];
      if (typeof raw !== 'string' || !UUID.test(raw)) {
        return reply.code(400).send({ error: 'printSourceMoodboardImageId must be a uuid' });
      }
      // RESOLVED AGAINST THIS ORG, same trust boundary resolveCharacterId uses
      // in moodboards.ts: a reference picked in the UI must actually be
      // reachable — RLS on moodboard_images already scopes this to the org,
      // this existence check is what turns "nothing came back" into a named
      // 400 instead of a design silently saved with a dangling id.
      const found = await tx<{ id: string }[]>`select id from moodboard_images where id = ${raw}::uuid`;
      if (found[0] === undefined) {
        return reply.code(400).send({
          error: 'printSourceMoodboardImageId does not name a reference image this organisation can see',
        });
      }
      printSourceId = raw;
    }

    const config = body['config'];
    if (config !== undefined && (typeof config !== 'object' || config === null || Array.isArray(config))) {
      return reply.code(400).send({ error: 'config must be an object' });
    }

    const [row] = await tx<DesignRow[]>`
      insert into merchandise_designs
        (org_id, product_id, name, garment_color_hex, print_source_moodboard_image_id, config, created_by)
      values (${membership.orgId}::uuid, ${productId}::uuid, ${name}, ${garmentColorHex},
              ${printSourceId}, ${tx.json((config ?? {}) as never)}, ${membership.userId}::uuid)
      returning id, product_id, name, garment_color_hex, print_source_moodboard_image_id, config,
                created_at, updated_at`;
    if (row === undefined) throw new Error('merchandise design insert returned no row');
    return reply.code(201).send(toDesignShape(row));
  }));

  app.get('/v1/merchandise/products/:id/designs', orgRoute(async ({ tx, request, reply }) => {
    const productId = (request.params as { id: string }).id;
    const product = await resolveProduct(tx, productId);
    if (product === null) return reply.code(404).send({ error: 'product not found' });

    const designs = await tx<DesignRow[]>`
      select id, product_id, name, garment_color_hex, print_source_moodboard_image_id, config,
             created_at, updated_at
      from merchandise_designs where product_id = ${productId}::uuid
      order by updated_at desc, id desc`;
    return { product: toProductShape(product), designs: designs.map(toDesignShape) };
  }));
}
