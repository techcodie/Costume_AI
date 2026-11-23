/**
 * MOVIE MERCHANDISE'S STUDIO FRONT PAGE, AND CAPS, MUGS AND POSTERS
 * (preview36 17928–17975; 0135).
 *
 * The front page's figures come from saved records only, and these tests
 * hold the two that a design file invents and this one must not:
 *
 *   - the "from" price is the LOWEST cost per piece recorded on a saved
 *     design of that product — and a product whose designs carry no cost has
 *     no price at all, not a zero;
 *   - the version thumbnails are the newest three saved designs of that
 *     product, named by id, and a product with none has none.
 *
 * Plus the three new product types, which are created like any other and,
 * having no sleeves, refuse a sleeve placement on the server as a bag does.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const ORG = 'c9c9c9c9-c9c9-4c9c-8c9c-c9c9c9c9c9c9';
const OTHER = 'dadadada-dada-4ada-8ada-dadadadadada';

let app: FastifyInstance;
let owner: postgres.Sql;
let userId = '';
let outsider = '';
let projectId = '';
let characterId = '';
let collectionId = '';

const auth = (sub = userId, org = ORG) => ({ authorization: `Bearer ${app.jwt.sign({ sub })}`, 'x-org-id': org });

async function product(productType: string, name: string): Promise<string> {
  const r = await app.inject({
    method: 'POST', url: `/v1/merchandise/collections/${collectionId}/products?projectId=${projectId}`, headers: auth(),
    payload: { productType, name },
  });
  expect(r.statusCode, r.body).toBe(201);
  return (r.json() as { id: string }).id;
}

/** A saved design, `minutesAgo` old, so "newest" is decided by the test. */
async function design(productId: string, name: string, minutesAgo: number): Promise<string> {
  const r = await app.inject({
    method: 'POST', url: `/v1/merchandise/products/${productId}/designs?projectId=${projectId}`, headers: auth(),
    payload: { name },
  });
  expect(r.statusCode, r.body).toBe(201);
  const id = (r.json() as { id: string }).id;
  await owner`update merchandise_designs set updated_at = now() - make_interval(mins => ${minutesAgo}) where id = ${id}`;
  return id;
}

/** A design's production details, as the production panel saves them. */
async function details(designId: string, unitCostMinor: number | null, sizes: Record<string, number | string>, character: string | null = null): Promise<void> {
  await owner`insert into merch_design_production (org_id, client_id, design_id, unit_cost_minor, sizes, character_id, created_by)
    values (${ORG}, ${designId}, ${designId}, ${unitCostMinor}, ${owner.json(sizes)}, ${character}, ${userId}::uuid)`;
}

interface Studio {
  products: { productType: string; designs: number; from: { currency: string; amountMinor: number }[]; sizes: string[] }[];
  versions: { productType: string; productId: string; characterName: string | null; design: { id: string; name: string } }[];
}

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  owner = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
  await owner`select set_config('app.current_org', ${ORG}, false)`;
  await owner`insert into orgs (id, org_id, name) values (${ORG}, ${ORG}, 'Studio Front')`;
  const [u] = await owner<{ id: string }[]>`insert into users (email, display_name) values ('front@merch.test', 'Ana Brook') returning id`;
  userId = u?.id ?? '';
  await owner`insert into memberships (org_id, user_id, role) values (${ORG}, ${userId}::uuid, 'designer')`;
  const [p] = await owner<{ id: string }[]>`insert into projects (org_id, title) values (${ORG}, 'Harbour Lights') returning id`;
  projectId = p?.id ?? '';
  const [c] = await owner<{ id: string }[]>`insert into characters (org_id, project_id, normalized, canonical_name) values (${ORG}, ${projectId}, 'VESNA', 'Vesna') returning id`;
  characterId = c?.id ?? '';
  await owner`select set_config('app.current_org', ${OTHER}, false)`;
  await owner`insert into orgs (id, org_id, name) values (${OTHER}, ${OTHER}, 'Elsewhere')`;
  const [o] = await owner<{ id: string }[]>`insert into users (email) values ('o@merch.test') returning id`;
  outsider = o?.id ?? '';
  await owner`insert into memberships (org_id, user_id, role) values (${OTHER}, ${outsider}::uuid, 'designer')`;
  await owner`select set_config('app.current_org', ${ORG}, false)`;
  app = await buildServer({ databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 1, storage: TEST_STORAGE });
  await app.ready();
  const created = await app.inject({
    method: 'POST', url: `/v1/projects/${projectId}/merchandise/collections`, headers: auth(), payload: { name: 'Launch' },
  });
  collectionId = (created.json() as { id: string }).id;
}, 60_000);

afterAll(async () => {
  await app?.close();
  await owner?.end({ timeout: 5 });
});

describe('caps, mugs and posters', () => {
  it('are created like any other product', async () => {
    for (const type of ['cap', 'mug', 'poster']) await product(type, `Launch ${type}`);
  });

  it('refuse a sleeve placement on the server, as a bag does', async () => {
    const mug = await product('mug', 'Sleeve rig mug');
    const r = await app.inject({
      method: 'POST', url: `/v1/merchandise/products/${mug}/designs?projectId=${projectId}`, headers: auth(),
      payload: { name: 'Sleeve on a mug', config: { print: { front: { preset: 'sleeve', x: 0.2, y: 0.3, scale: 0.1, rotation: 0 } } } },
    });
    expect(r.statusCode, r.body).toBe(400);
    expect((r.json() as { error: string }).error).toMatch(/sleeve.*not valid on a mug/);
  });
});

describe('the studio front page', () => {
  let teeDesigns: string[] = [];
  let capDesign = '';

  beforeAll(async () => {
    const tee = await product('tshirt', 'Crew tee');
    // Four tee designs, so "the newest three" has one to leave out.
    teeDesigns = [
      await design(tee, 'Tee oldest', 40),
      await design(tee, 'Tee older', 30),
      await design(tee, 'Tee newer', 20),
      await design(tee, 'Tee newest', 10),
    ];
    await details(teeDesigns[0] ?? '', 34900, { S: 10, M: 5 });
    await details(teeDesigns[2] ?? '', 29900, { L: 0, XL: 4 }, characterId);
    const cap = await product('cap', 'Dad cap');
    capDesign = await design(cap, 'Cap navy', 5);
    // A cap with production details but no cost recorded: no price. Its one size
    // was stored as a string, which the panel never writes: it must neither count
    // as planned nor fail the page.
    await details(capDesign, null, { M: 'three' });
  });

  it('a "from" price is the lowest recorded cost per piece; with none, there is no price', async () => {
    const r = await app.inject({ method: 'GET', url: `/v1/projects/${projectId}/merchandise/studio`, headers: auth() });
    expect(r.statusCode, r.body).toBe(200);
    const body = r.json() as Studio;
    const byType = new Map(body.products.map((p) => [p.productType, p]));
    expect(byType.get('tshirt')?.designs).toBe(4);
    expect(byType.get('tshirt')?.from).toEqual([{ currency: 'INR', amountMinor: 29900 }]);
    expect([...(byType.get('tshirt')?.sizes ?? [])].sort()).toEqual(['M', 'S', 'XL']);
    expect(byType.get('cap')?.designs).toBe(1);
    expect(byType.get('cap')?.from).toEqual([]);
    expect(byType.get('cap')?.sizes).toEqual([]);
    // Products with no saved design are absent, not listed with zeros.
    expect(byType.has('mug')).toBe(false);
    expect(byType.has('poster')).toBe(false);
  });

  it('versions are the newest three saved designs of a product, by id, with the character they were made for', async () => {
    const body = (await app.inject({ method: 'GET', url: `/v1/projects/${projectId}/merchandise/studio`, headers: auth() })).json() as Studio;
    const tee = body.versions.filter((v) => v.productType === 'tshirt');
    expect(tee.map((v) => v.design.id)).toEqual([teeDesigns[3], teeDesigns[2], teeDesigns[1]]);
    expect(tee.find((v) => v.design.id === teeDesigns[2])?.characterName).toBe('Vesna');
    expect(tee.find((v) => v.design.id === teeDesigns[3])?.characterName).toBeNull();
    expect(body.versions.filter((v) => v.productType === 'cap').map((v) => v.design.id)).toEqual([capDesign]);
  });

  it('another org’s member reads this production as missing', async () => {
    const r = await app.inject({ method: 'GET', url: `/v1/projects/${projectId}/merchandise/studio`, headers: auth(outsider, OTHER) });
    expect(r.statusCode).toBe(404);
  });
});
