/**
 * SIR'S 7 DECEMBER "DESIGN CUSTOMIZATIONS AND STYLING" (0180; routes/design-customizations.ts, routes/cms-content.ts,
 * the design_product kind in routes/commerce-studio.ts).
 *
 * Pinned:
 *   - the shop is the CMS library's PUBLISHED "Design customization" designs and nothing else: a draft, or a
 *     published design of another category, is not in it; with none published it is empty, not invented;
 *   - an admin keeps what the card prints (description, sizes, customise-with, fabrics, minimum) with the design,
 *     in the same audit row, and a wrong value is refused with its sentence;
 *   - "Make for" lists the studio's live productions and each one's cast;
 *   - a saved customisation is a row the studio reads back; it may use only what its product offers, a fabric the
 *     product comes in, a character of the production chosen, and a picture the studio uploaded;
 *   - another studio cannot see, change or delete it; a viewer cannot save one;
 *   - the heart keeps the product in My Library's saved products, and the shop shows the folder;
 *   - a product the platform deletes leaves the design saying what it was of.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const HOME = 'c1c1c1c1-c1c1-4c1c-8c1c-c1c1c1c1c180';
const STUDIO = 'c2c2c2c2-c2c2-4c2c-8c2c-c2c2c2c2c180';
const OTHER = 'c3c3c3c3-c3c3-4c3c-8c3c-c3c3c3c3c180';

let app: FastifyInstance;
let owner: postgres.Sql;
type Who = 'boss' | 'designer' | 'viewer' | 'stranger';
const who: Record<Who, { id: string; org: string; role: string; admin: boolean }> = {
  boss: { id: '', org: HOME, role: 'owner', admin: true },
  designer: { id: '', org: STUDIO, role: 'owner', admin: false },
  viewer: { id: '', org: STUDIO, role: 'viewer', admin: false },
  stranger: { id: '', org: OTHER, role: 'owner', admin: false },
};
type Method = 'GET' | 'POST' | 'PUT' | 'DELETE';
const as = (k: Who, method: Method, url: string, payload?: Record<string, unknown>) => app.inject({
  method, url, headers: { authorization: `Bearer ${app.jwt.sign({ sub: who[k].id })}`, 'x-org-id': who[k].org }, remoteAddress: '203.0.113.9',
  ...(payload === undefined ? {} : { payload }),
});

interface Product { id: string; title: string; price: number; description: string | null; sizes: string[] | null; customiseWith: string[] | null;
  fabrics: string[] | null; minPieces: number | null; img: string | null; imgUrl: string | null; savedFolder: string | null }
interface Design { id: string; productId: string | null; productTitle: string; name: string; garmentHex: string | null; fabric: string | null;
  pattern: string | null; patternHex: string | null; items: { front: Record<string, unknown>[]; back: Record<string, unknown>[] };
  madeFor: string; projectId: string | null; projectTitle: string | null; characterId: string | null; characterName: string | null; scene: string | null; by: string }

const shopOf = async (k: Who): Promise<Product[]> => ((await as(k, 'GET', '/v1/customize/shop')).json() as { products: Product[] }).products;
const designsOf = async (k: Who): Promise<Design[]> => ((await as(k, 'GET', '/v1/customize/designs')).json() as { designs: Design[] }).designs;

/** A real PNG: the signature and an IHDR chunk, enough for anything that reads its first bytes. */
const png = (seed: number): string => `data:image/png;base64,${Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.from('0000000d49484452000000010000000108060000001f15c489', 'hex'), Buffer.from([seed])]).toString('base64')}`;

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  owner = postgres(OWNER_URL, { max: 2, onnotice: () => {} });
  await owner`insert into orgs (id, org_id, name) values (${HOME}, ${HOME}, 'Platform Home'), (${STUDIO}, ${STUDIO}, 'Saffron Lane Studio'),
    (${OTHER}, ${OTHER}, 'Northern Lights Studio')`;
  for (const k of Object.keys(who) as Who[]) {
    who[k].id = (await owner<{ id: string }[]>`insert into users (email, display_name, is_platform_admin, email_verified_at, persona)
      values (${`${k}@customize.test`}, ${`Person ${k}`}, ${who[k].admin}, now(), 'designer') returning id`)[0]?.id ?? '';
    await owner`insert into memberships (org_id, user_id, role) values (${who[k].org}, ${who[k].id}::uuid, ${who[k].role})`;
  }
  app = await buildServer({ databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 2, storage: TEST_STORAGE, throttle: { trustedProxyHops: 0 }, publicUrl: 'https://studio.example' });
  await app.ready();
}, 120_000);

afterAll(async () => {
  await app?.close();
  await owner?.end({ timeout: 5 });
});

const ids = { product: '', narrow: '', project: '', vesna: '', other: '', otherCast: '', file: '', strangerFile: '', design: '' };
const SHOP = { description: 'Breathable mesh jersey with a sporty fit', sizes: ['S', 'M', 'L', 'XL', 'XXL'],
  customiseWith: ['Print', 'Embroidery', 'Text', 'Colours', 'Fabric'], fabrics: ['Cotton jersey', 'Wool melton'], minPieces: 1 };

describe('the shop is what the CMS publishes', () => {
  it('is empty before anything is published, and says so with an empty list', async () => {
    const r = await as('designer', 'GET', '/v1/customize/shop');
    expect(r.statusCode).toBe(200);
    expect(r.json()).toEqual({ products: [] });
  });

  it('an admin keeps the card’s details with the design, in one audit row; a draft is not in the shop', async () => {
    const pic = await as('boss', 'POST', '/v1/admin/cms/images', { dataUrl: png(7), purpose: 'design' });
    const sha = (pic.json() as { sha: string }).sha;
    const audits = async (): Promise<number> => Number((await owner<{ n: string }[]>`select count(*)::text as n from admin_audit`)[0]?.n ?? '-1');
    const before = await audits();
    const r = await as('boss', 'POST', '/v1/admin/cms/designs', { title: 'Mesh football tee', cat: 'Design customization', price: 2290, status: 'Draft', image: sha, shop: SHOP });
    expect(r.statusCode).toBe(201);
    ids.product = (r.json() as { id: string }).id;
    expect(await audits()).toBe(before + 1);
    const [row] = await owner<{ description: string; sizes: string[]; customise_with: string[]; fabrics: string[]; min_pieces: number }[]>`
      select description, sizes, customise_with, fabrics, min_pieces from cms_designs where id = ${ids.product}`;
    expect(row).toEqual({ description: SHOP.description, sizes: SHOP.sizes, customise_with: SHOP.customiseWith, fabrics: SHOP.fabrics, min_pieces: 1 });
    expect(await shopOf('designer')).toEqual([]);
  });

  it('a published one is in every studio’s shop with its picture; another category is not', async () => {
    expect((await as('boss', 'POST', '/v1/admin/cms/designs/status', { ids: [ids.product], status: 'Published' })).statusCode).toBe(200);
    await as('boss', 'POST', '/v1/admin/cms/designs', { title: 'Court lehenga', cat: 'Pattern', price: 0, status: 'Published' });
    const shop = await shopOf('designer');
    expect(shop.map((p) => p.id)).toEqual([ids.product]);
    expect(shop[0]).toMatchObject({ title: 'Mesh football tee', price: 2290, ...SHOP, savedFolder: null });
    expect(shop[0]?.imgUrl).toContain(shop[0]?.img ?? 'no picture');
    expect((await shopOf('stranger')).map((p) => p.id)).toEqual([ids.product]);
  });

  it('an edit without shop details keeps them; one with them replaces them all', async () => {
    const put = (shop?: Record<string, unknown>) => as('boss', 'PUT', `/v1/admin/cms/designs/${ids.product}`,
      { title: 'Mesh football tee', cat: 'Design customization', price: 2290, status: 'Published', ...(shop === undefined ? {} : { shop }) });
    expect((await put()).statusCode).toBe(200);
    expect((await shopOf('designer'))[0]?.sizes).toEqual(SHOP.sizes);
    expect((await put({ ...SHOP, minPieces: 6 })).statusCode).toBe(200);
    expect((await shopOf('designer'))[0]?.minPieces).toBe(6);
    expect((await put(SHOP)).statusCode).toBe(200);
  });

  it('refuses a wrong detail with its sentence', async () => {
    const save = (shop: Record<string, unknown>) => as('boss', 'POST', '/v1/admin/cms/designs', { title: 'Polo', cat: 'Design customization', price: 2390, status: 'Draft', shop });
    expect((await save({ customiseWith: ['Print', 'Sequins'] })).json()).toEqual({ error: 'Customise with is Print, Embroidery, Text, Colours or Fabric.' });
    expect((await save({ sizes: ['S', 's'] })).json()).toEqual({ error: 'List up to 20 sizes, each once and 12 characters at most.' });
    expect((await save({ minPieces: 0 })).json()).toEqual({ error: 'The minimum order is a whole number of pieces, 1 or more.' });
    expect((await save({ description: 'x'.repeat(301) })).json()).toEqual({ error: 'A description is 300 characters at most.' });
    expect((await as('boss', 'POST', '/v1/admin/cms/designs', { title: 'Polo', cat: 'Design customization', price: 2390, status: 'Draft', shop: ['S'] })).json())
      .toEqual({ error: 'The shop details are a set of fields.' });
  });
});

describe('a saved customisation', () => {
  beforeAll(async () => {
    const r = await as('boss', 'POST', '/v1/admin/cms/designs', { title: 'Contrast-trim polo', cat: 'Design customization', price: 2390, status: 'Published',
      shop: { customiseWith: ['Print', 'Colours'] } });
    ids.narrow = (r.json() as { id: string }).id;
    ids.project = (await owner<{ id: string }[]>`insert into projects (org_id, title) values (${STUDIO}, 'The Long Winter') returning id`)[0]?.id ?? '';
    ids.other = (await owner<{ id: string }[]>`insert into projects (org_id, title) values (${STUDIO}, 'Cold Meridian') returning id`)[0]?.id ?? '';
    ids.vesna = (await owner<{ id: string }[]>`insert into characters (org_id, project_id, normalized, canonical_name, scene_count)
      values (${STUDIO}, ${ids.project}, 'VESNA', 'VESNA', 12) returning id`)[0]?.id ?? '';
    ids.otherCast = (await owner<{ id: string }[]>`insert into characters (org_id, project_id, normalized, canonical_name)
      values (${STUDIO}, ${ids.other}, 'DRAGUTIN', 'DRAGUTIN') returning id`)[0]?.id ?? '';
    const file = async (org: string, by: string, sha: string): Promise<string> => (await owner<{ id: string }[]>`
      insert into org_files (org_id, kind, storage_key, sha256, byte_size, content_type, original_name, created_by)
      values (${org}, 'picture', ${`orgs/${org}/org/${sha}`}, ${sha}, 10, 'image/png', 'crest.png', ${by}) returning id`)[0]?.id ?? '';
    ids.file = await file(STUDIO, who.designer.id, 'ab'.repeat(32));
    ids.strangerFile = await file(OTHER, who.stranger.id, 'ba'.repeat(32));
  });

  const front = [{ id: 1, k: 'art', a: 'star', x: 100, y: 92, s: 1.1, r: 0, m: 'print', c: '#e2703a' },
    { id: 2, k: 'text', t: 'VESNA', f: 'serif', x: 100, y: 110, s: 1, r: 0, m: 'emb', c: '#e0b45a' }];
  const body = (over: Record<string, unknown> = {}) => ({ productId: ids.product, name: 'Mesh football tee design', garmentHex: '#7a1d3d',
    fabric: 'Wool melton', pattern: 'dots', patternHex: '#1b3a5c', items: { front, back: [] }, madeFor: 'general', ...over });

  it('“Make for” is the studio’s live productions and their cast', async () => {
    const r = await as('designer', 'GET', '/v1/customize/productions');
    expect(r.statusCode).toBe(200);
    const { productions } = r.json() as { productions: { id: string; title: string; characters: { id: string; name: string }[] }[] };
    expect(productions.map((p) => p.id)).toEqual([ids.project, ids.other]);
    expect(productions.find((p) => p.id === ids.project)?.characters).toEqual([{ id: ids.vesna, name: 'VESNA' }]);
    expect(((await as('stranger', 'GET', '/v1/customize/productions')).json() as { productions: unknown[] }).productions).toEqual([]);
  });

  it('is saved, and read back as it was saved', async () => {
    const r = await as('designer', 'POST', '/v1/customize/designs', body({ madeFor: 'character', projectId: ids.project, characterId: ids.vesna, scene: 'Sc 12, frozen lake' }));
    expect(r.statusCode).toBe(201);
    const d = (r.json() as { design: Design }).design;
    ids.design = d.id;
    expect(d).toMatchObject({ productId: ids.product, productTitle: 'Mesh football tee', name: 'Mesh football tee design', garmentHex: '#7a1d3d',
      fabric: 'Wool melton', pattern: 'dots', patternHex: '#1b3a5c', madeFor: 'character', projectId: ids.project, projectTitle: 'The Long Winter',
      characterId: ids.vesna, characterName: 'VESNA', scene: 'Sc 12, frozen lake', by: 'Person designer' });
    expect(d.items.front).toEqual(front);
    const [row] = await owner<{ org_id: string; created_by: string }[]>`select org_id, created_by from design_customizations where id = ${d.id}`;
    expect(row).toEqual({ org_id: STUDIO, created_by: who.designer.id });
    expect((await designsOf('designer')).map((x) => x.id)).toEqual([d.id]);
  });

  it('uses only what its product offers, with a sentence that says which', async () => {
    const narrow = (over: Record<string, unknown>) => as('designer', 'POST', '/v1/customize/designs',
      { productId: ids.narrow, name: 'Polo', items: { front: [], back: [] }, madeFor: 'general', ...over });
    expect((await narrow({ garmentHex: '#7a1d3d' })).statusCode).toBe(201);
    expect((await narrow({ fabric: 'Linen canvas' })).json()).toEqual({ error: 'Contrast-trim polo is not offered with fabric, so it cannot carry another fabric.' });
    expect((await narrow({ items: { front: [front[1]], back: [] } })).json()).toEqual({ error: 'Contrast-trim polo is not offered with embroidery, so it cannot carry embroidery.' });
    expect((await narrow({ items: { front: [{ ...front[1], m: 'print' }], back: [] } })).json()).toEqual({ error: 'Contrast-trim polo is not offered with text, so it cannot carry lettering.' });
    expect((await as('designer', 'POST', '/v1/customize/designs', body({ fabric: 'Denim twill' }))).json()).toEqual({ error: 'Mesh football tee does not come in Denim twill.' });
  });

  it('names a character of the production chosen, and only when made for one', async () => {
    const post = (over: Record<string, unknown>) => as('designer', 'POST', '/v1/customize/designs', body(over));
    expect((await post({ madeFor: 'character' })).json()).toEqual({ error: 'Choose the character it is made for.' });
    expect((await post({ madeFor: 'character', projectId: ids.project, characterId: ids.otherCast })).json()).toEqual({ error: 'That character is not in the production chosen.' });
    expect((await post({ madeFor: 'general', projectId: ids.project, characterId: ids.vesna })).json()).toEqual({ error: 'Only a design made for a character names one.' });
    expect((await post({ madeFor: 'everyone' })).json()).toEqual({ error: 'A design is made for a character or is a general design.' });
    expect((await post({ name: '   ' })).json()).toEqual({ error: 'Name the design (120 characters at most).' });
  });

  it('carries a picture only when it is one of the studio’s own uploads', async () => {
    const pic = (file: string) => ({ items: { front: [], back: [{ id: 3, k: 'img', file, ar: 0.75, x: 100, y: 90, s: 1.4, r: 0, m: 'print' }] } });
    expect((await as('designer', 'POST', '/v1/customize/designs', body(pic(ids.strangerFile)))).json()).toEqual({ error: 'That picture is not one of your studio’s uploads.' });
    const ok = await as('designer', 'POST', '/v1/customize/designs', body(pic(ids.file)));
    expect(ok.statusCode).toBe(201);
    expect((ok.json() as { design: Design }).design.items.back[0]).toMatchObject({ k: 'img', file: ids.file });
  });

  it('refuses something placed that is not his, by the sentence for it', async () => {
    const r = await as('designer', 'POST', '/v1/customize/designs', body({ items: { front: [{ ...front[0], a: 'skull' }], back: [] } }));
    expect(r.statusCode).toBe(400);
    expect(r.json()).toEqual({ error: 'Something placed on the garment cannot be kept: each is his artwork, text of 30 characters at most, or an uploaded picture, on the garment.' });
  });

  it('is changed in place, and another studio can neither see nor touch it', async () => {
    const r = await as('designer', 'PUT', `/v1/customize/designs/${ids.design}`, body({ name: 'Captain’s jersey', madeFor: 'general', projectId: ids.project }));
    expect(r.statusCode).toBe(200);
    expect((r.json() as { design: Design }).design).toMatchObject({ id: ids.design, name: 'Captain’s jersey', madeFor: 'general', characterId: null });
    expect((await designsOf('stranger')).map((d) => d.id)).toEqual([]);
    expect((await as('stranger', 'PUT', `/v1/customize/designs/${ids.design}`, body())).statusCode).toBe(404);
    expect((await as('stranger', 'DELETE', `/v1/customize/designs/${ids.design}`)).statusCode).toBe(404);
    const [row] = await owner<{ name: string }[]>`select name from design_customizations where id = ${ids.design}`;
    expect(row?.name).toBe('Captain’s jersey');
  });

  it('a viewer cannot save or delete one', async () => {
    expect((await as('viewer', 'POST', '/v1/customize/designs', body())).json()).toEqual({ error: 'Only the studio’s team saves designs.' });
    expect((await as('viewer', 'DELETE', `/v1/customize/designs/${ids.design}`)).statusCode).toBe(403);
  });
});

describe('the heart', () => {
  it('keeps the product in My Library’s saved products, and the shop shows its folder', async () => {
    const r = await as('designer', 'POST', '/v1/library/saves', { kind: 'design_product', refId: ids.product, folder: 'Favourites' });
    expect(r.statusCode).toBe(201);
    expect(r.json()).toMatchObject({ area: 'products', folder: 'Favourites' });
    const [row] = await owner<{ title: string; subtitle: string; price_minor: string }[]>`
      select title, subtitle, price_minor::text from library_saves where kind = 'design_product' and ref_id = ${ids.product}`;
    expect(row).toEqual({ title: 'Mesh football tee', subtitle: 'Design customization', price_minor: '229000' });
    expect((await shopOf('designer')).find((p) => p.id === ids.product)?.savedFolder).toBe('Favourites');
    // Another studio's shop knows nothing of this studio's hearts.
    expect((await shopOf('stranger')).find((p) => p.id === ids.product)?.savedFolder).toBeNull();
    expect((await as('designer', 'DELETE', `/v1/library/saves/design_product/${ids.product}`)).statusCode).toBe(204);
    expect((await shopOf('designer')).find((p) => p.id === ids.product)?.savedFolder).toBeNull();
  });

  it('cannot keep a product that is not in the shop', async () => {
    const draft = (await (await as('boss', 'POST', '/v1/admin/cms/designs', { title: 'Hidden polo', cat: 'Design customization', price: 2390, status: 'Draft' })).json()) as { id: string };
    expect((await as('designer', 'POST', '/v1/library/saves', { kind: 'design_product', refId: draft.id, folder: 'Favourites' })).statusCode).toBe(404);
  });
});

describe('when the platform takes a product down', () => {
  it('a saved design still says what it was of, and no longer names it', async () => {
    expect((await as('boss', 'DELETE', `/v1/admin/cms/designs/${ids.product}`)).statusCode).toBe(200);
    const d = (await designsOf('designer')).find((x) => x.id === ids.design);
    expect(d).toMatchObject({ productId: null, productTitle: 'Mesh football tee', name: 'Captain’s jersey' });
    expect((await as('designer', 'PUT', `/v1/customize/designs/${ids.design}`, { productId: ids.product, name: 'Again', items: { front: [], back: [] }, madeFor: 'general' })).json())
      .toEqual({ error: 'That product is not in the shop any more.' });
    expect((await as('designer', 'DELETE', `/v1/customize/designs/${ids.design}`)).statusCode).toBe(204);
    expect((await designsOf('designer')).some((x) => x.id === ids.design)).toBe(false);
  });
});
