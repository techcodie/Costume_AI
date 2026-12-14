/**
 * SIR'S 14 DECEMBER CATALOG MANAGEMENT (0211; routes/cms-catalog.ts).
 *
 * Pinned, each against the database:
 *   - his Cost price is kept per item for the Shop, Merchandise and the Design Studio, changed and cleared (cleared is
 *     absent, never 0), each change audited once and an unchanged save not at all; Components carry none;
 *   - the cost is the team's: no public read carries it, and each place's cost is refused to a role without that
 *     place's module (the Shop is Commerce, the rest Content);
 *   - Place, Take down and Hold move an item in each of the four places, and what is placed is on that place's
 *     public read, and what is taken down is not; one audit row names every item an act moved;
 *   - a Shop product with no orders is deleted with its cost, and one that has sold is kept, with the sentence why;
 *   - the Marketplace is read only here, and only with Commerce;
 *   - a team member given Catalog management reaches these routes and not the Marketplace's own;
 *   - the sidebar's figure is every item in the four places.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const HOME = 'f3f3f3f3-f3f3-4f3f-8f3f-f3f3f3f3f3f3';
const STUDIO = 'f4f4f4f4-f4f4-4f4f-8f4f-f4f4f4f4f4f4';

let app: FastifyInstance;
let owner: postgres.Sql;
const ids = { boss: '', content: '', finance: '', member: '', shopper: '', reader: '' };
type Who = keyof typeof ids;
const orgOf = (k: Who): string => (k === 'reader' ? STUDIO : HOME);
const as = (k: Who, method: 'GET' | 'POST' | 'PUT' | 'DELETE', url: string, payload?: Record<string, unknown>) => app.inject({
  method, url, ...(payload === undefined ? {} : { payload }),
  headers: { authorization: `Bearer ${app.jwt.sign({ sub: ids[k] })}`, 'x-org-id': orgOf(k) },
});
const one = async (q: Promise<{ id: string }[]>): Promise<string> => (await q)[0]?.id ?? '';
const made = async (k: Who, url: string, payload: Record<string, unknown>): Promise<string> => {
  const r = await as(k, 'POST', url, payload);
  expect(r.statusCode, r.body).toBe(201);
  return (r.json() as { id: string }).id;
};
const audits = async (action: string, target: string): Promise<number> =>
  Number((await owner<{ n: string }[]>`select count(*)::text as n from admin_audit where action = ${action} and target_id = ${target}`)[0]?.n ?? '-1');

const TEAM = (email: string, sections: string[]) => owner`
  insert into cms_team_profiles (email, role_title, sections, kyc_status, work_days, work_from, work_to, work_mode, salary_minor, payday, created_by, updated_by)
  values (${email}, 'Catalog desk', ${sections}, 'pending', ${['Mon']}, '10:00', '18:00', 'Office', 0, '1st', ${ids.boss}::uuid, ${ids.boss}::uuid)`;

let brand = '';
const item = { shop: '', merch: '', ds: '', comp: '' };

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  owner = postgres(OWNER_URL, { max: 2, onnotice: () => {} });
  app = await buildServer({ databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 2, storage: TEST_STORAGE, throttle: { trustedProxyHops: 0 } });
  await app.ready();
  await owner`insert into orgs (id, org_id, name) values (${HOME}, ${HOME}, 'Platform Home')`;
  await owner`insert into orgs (id, org_id, name) values (${STUDIO}, ${STUDIO}, 'A studio')`;
  ids.boss = await one(owner`insert into users (email, display_name, is_platform_admin) values ('boss@catalog.test', 'Boss', true) returning id`);
  ids.content = await one(owner`insert into users (email, display_name, is_platform_admin, admin_role) values ('content@catalog.test', 'Content', true, 'content_manager') returning id`);
  ids.finance = await one(owner`insert into users (email, display_name, is_platform_admin, admin_role) values ('finance@catalog.test', 'Finance', true, 'finance') returning id`);
  ids.member = await one(owner`insert into users (email, display_name, is_platform_admin, admin_role) values ('member@catalog.test', 'Member', true, 'team') returning id`);
  ids.shopper = await one(owner`insert into users (email, display_name, is_platform_admin, admin_role) values ('shopper@catalog.test', 'Shopper', true, 'team') returning id`);
  ids.reader = await one(owner`insert into users (email, display_name) values ('reader@catalog.test', 'Reader') returning id`);
  await TEAM('member@catalog.test', ['catalog']);
  await TEAM('shopper@catalog.test', ['shop']);
  for (const k of Object.keys(ids) as Who[]) await owner`insert into memberships (org_id, user_id, role) values (${orgOf(k)}, ${ids[k]}::uuid, ${k === 'reader' ? 'designer' : 'admin'})`;
  brand = await one(owner`insert into cms_brands (name, kind, status, created_by) values ('Vesna Atelier', 'brand', 'verified', ${ids.boss}::uuid) returning id`);
  item.shop = await made('boss', '/v1/admin/cms/shop/products', { brandId: brand, name: 'Hand-block kurta', cat: 'Ethnic', price: 2400, stock: 7, made: 'Ready to ship', status: 'Pending' });
  item.merch = await made('boss', '/v1/admin/cms/merch', { name: 'Crew tee', type: 'T-shirt', price: 2100, moq: 25, stock: 40, tpl: 'Flat mockup', status: 'Draft' });
  item.ds = await made('boss', '/v1/admin/cms/designs', { title: 'Warrior armour I', cat: 'Pattern', price: 900, status: 'Draft' });
  item.comp = await made('boss', '/v1/admin/cms/components', { name: 'Gold zari lace', cat: 'Embroideries', era: 'Regional', region: 'Varanasi', status: 'Draft' });
}, 120_000);

afterAll(async () => {
  await app.close();
  await owner.end();
});

describe('his Cost price', () => {
  it('is kept, changed and cleared for a Shop product, Merchandise and a design, each change audited once', async () => {
    for (const [kind, id] of [['shop', item.shop], ['merch', item.merch], ['ds', item.ds]] as const) {
      expect((await as('boss', 'PUT', `/v1/admin/cms/catalog/costs/${kind}/${id}`, { cost: 1234.56 })).statusCode).toBe(200);
      expect((await as('boss', 'GET', `/v1/admin/cms/catalog/costs/${kind}`)).json()).toEqual({ costs: { [id]: 1234.56 } });
      // The same figure again writes nothing.
      expect((await as('boss', 'PUT', `/v1/admin/cms/catalog/costs/${kind}/${id}`, { cost: 1234.56 })).statusCode).toBe(200);
      expect(await audits('catalog_item.cost', id)).toBe(1);
      expect((await as('boss', 'PUT', `/v1/admin/cms/catalog/costs/${kind}/${id}`, { cost: 1300 })).json()).toEqual({ cost: 1300 });
      expect(await audits('catalog_item.cost', id)).toBe(2);
      const [row] = await owner<{ before: { costMinor: number }; after: { costMinor: number; place: string } }[]>`
        select before, after from admin_audit where action = 'catalog_item.cost' and target_id = ${id} order by created_at desc limit 1`;
      expect(row?.before.costMinor).toBe(123456);
      expect(row?.after.costMinor).toBe(130000);
    }
    // Cleared, an item has no cost: absent from the read, never 0.
    expect((await as('boss', 'PUT', `/v1/admin/cms/catalog/costs/merch/${item.merch}`, { cost: null })).json()).toEqual({ cost: null });
    expect((await as('boss', 'GET', '/v1/admin/cms/catalog/costs/merch')).json()).toEqual({ costs: {} });
    expect(Number((await owner<{ n: string }[]>`select count(*)::text as n from cms_catalog_costs where merch_id = ${item.merch}::uuid`)[0]?.n)).toBe(0);
    expect(await audits('catalog_item.cost', item.merch)).toBe(3);
  });

  it('is refused for Components, below zero, and for an item that does not exist, with one sentence each', async () => {
    const comp = await as('boss', 'PUT', `/v1/admin/cms/catalog/costs/comp/${item.comp}`, { cost: 10 });
    expect(comp.statusCode).toBe(404);
    expect(comp.json()).toEqual({ error: 'Only Shop products, Merchandise and Design Studio items have a cost price.' });
    const low = await as('boss', 'PUT', `/v1/admin/cms/catalog/costs/ds/${item.ds}`, { cost: -5 });
    expect(low.statusCode).toBe(400);
    expect(low.json()).toEqual({ error: 'A cost price is 0 or more rupees, at most 1,00,00,000.' });
    const none = await as('boss', 'PUT', `/v1/admin/cms/catalog/costs/ds/${item.merch}`, { cost: 5 });
    expect(none.statusCode).toBe(404);
    expect(none.json()).toEqual({ error: 'There is no such item.' });
  });

  it('is refused to a role without its place’s module: the Shop is Commerce, Merchandise and designs Content', async () => {
    const shopByContent = await as('content', 'GET', '/v1/admin/cms/catalog/costs/shop');
    expect(shopByContent.statusCode).toBe(403);
    expect(shopByContent.json()).toEqual({ error: 'Your admin role does not include Commerce.' });
    expect((await as('content', 'GET', '/v1/admin/cms/catalog/costs/ds')).statusCode).toBe(200);
    const merchByFinance = await as('finance', 'PUT', `/v1/admin/cms/catalog/costs/merch/${item.merch}`, { cost: 99 });
    expect(merchByFinance.statusCode).toBe(403);
    expect(merchByFinance.json()).toEqual({ error: 'Your admin role does not include Content.' });
    expect((await as('finance', 'GET', '/v1/admin/cms/catalog/costs/shop')).statusCode).toBe(200);
    // A user who is not an admin reaches none of it.
    expect((await as('reader', 'GET', '/v1/admin/cms/catalog/costs/ds')).statusCode).toBe(403);
  });

  it('is on no public read', async () => {
    await as('boss', 'PUT', `/v1/admin/cms/catalog/costs/shop/${item.shop}`, { cost: 7777.77 });
    await as('boss', 'PUT', `/v1/admin/cms/catalog/costs/merch/${item.merch}`, { cost: 7777.77 });
    await as('boss', 'PUT', `/v1/admin/cms/catalog/costs/ds/${item.ds}`, { cost: 7777.77 });
    await as('boss', 'POST', '/v1/admin/cms/catalog/shop/place', { ids: [item.shop], to: 'place' });
    await as('boss', 'POST', '/v1/admin/cms/catalog/merch/place', { ids: [item.merch], to: 'place' });
    await as('boss', 'POST', '/v1/admin/cms/catalog/ds/place', { ids: [item.ds], to: 'place' });
    for (const url of ['/v1/shop/catalogue', '/v1/merch-catalogue', '/v1/design-library']) {
      const r = await as('reader', 'GET', url);
      expect(r.statusCode).toBe(200);
      // The read is the one the item is on; the cost is not in it, by value or by name.
      expect(r.body).toMatch(/Hand-block kurta|Crew tee|Warrior armour I/);
      expect(r.body).not.toMatch(/777777|7777\.77|cost/i);
    }
  });
});

describe('Place, Take down and Hold', () => {
  it('moves an item in each of the four places, and its public read follows', async () => {
    const onShop = async (): Promise<boolean> => ((await as('reader', 'GET', '/v1/shop/catalogue')).json() as { products: { id: string }[] }).products.some((p) => p.id === item.shop);
    const onMerch = async (): Promise<boolean> => ((await as('reader', 'GET', '/v1/merch-catalogue')).json() as { products: { id: string }[] }).products.some((p) => p.id === item.merch);
    const onLibrary = async (): Promise<boolean> => ((await as('reader', 'GET', '/v1/design-library')).json() as { designs: { id: string }[] }).designs.some((p) => p.id === item.ds);
    const onComponents = async (): Promise<boolean> => ((await as('reader', 'GET', '/v1/platform-components?group=embroideries')).json() as { components: { id: string }[] }).components.some((p) => p.id === item.comp);
    const status = async (table: 'cms_shop_products' | 'cms_merch_products' | 'cms_designs' | 'cms_components', id: string): Promise<string> =>
      (await owner<{ s: string }[]>`select status as s from ${owner(table)} where id = ${id}::uuid`)[0]?.s ?? 'missing';

    for (const [kind, id, table, on] of [
      ['shop', item.shop, 'cms_shop_products', onShop], ['merch', item.merch, 'cms_merch_products', onMerch],
      ['ds', item.ds, 'cms_designs', onLibrary], ['comp', item.comp, 'cms_components', onComponents],
    ] as const) {
      const placed = await as('boss', 'POST', `/v1/admin/cms/catalog/${kind}/place`, { ids: [id], to: 'place' });
      expect(placed.statusCode, placed.body).toBe(200);
      expect(await status(table, id)).toBe({ shop: 'live', merch: 'Live', ds: 'Published', comp: 'Published' }[kind]);
      expect(await on()).toBe(true);
      expect((await as('boss', 'POST', `/v1/admin/cms/catalog/${kind}/place`, { ids: [id], to: 'take_down' })).json()).toEqual({ moved: 1 });
      expect(await status(table, id)).toBe({ shop: 'hidden', merch: 'Draft', ds: 'Draft', comp: 'Draft' }[kind]);
      expect(await on()).toBe(false);
      await as('boss', 'POST', `/v1/admin/cms/catalog/${kind}/place`, { ids: [id], to: 'hold' });
      expect(await status(table, id)).toBe({ shop: 'hidden', merch: 'Hidden', ds: 'Draft', comp: 'Draft' }[kind]);
      expect(await on()).toBe(false);
      expect(await audits('catalog_item.place', id)).toBeGreaterThanOrEqual(1);
      expect(await audits('catalog_item.take_down', id)).toBe(1);
    }
  });

  it('places several at once with one audit row naming them all, and an act that moves nothing writes nothing', async () => {
    const second = await made('boss', '/v1/admin/cms/merch', { name: 'Premiere cap', type: 'Cap', price: 2200, moq: 10, stock: 5, tpl: 'Flat mockup', status: 'Draft' });
    const before = Number((await owner<{ n: string }[]>`select count(*)::text as n from admin_audit where action = 'catalog_item.place'`)[0]?.n);
    expect((await as('boss', 'POST', '/v1/admin/cms/catalog/merch/place', { ids: [item.merch, second], to: 'place' })).json()).toEqual({ moved: 2 });
    const [row] = await owner<{ target_id: string; after: { ids: string[]; place: string } }[]>`
      select target_id, after from admin_audit where action = 'catalog_item.place' order by created_at desc limit 1`;
    expect(row?.target_id).toBe('2 items');
    expect(row?.after.place).toBe('Movie Merchandise');
    expect([...(row?.after.ids ?? [])].sort()).toEqual([item.merch, second].sort());
    expect((await as('boss', 'POST', '/v1/admin/cms/catalog/merch/place', { ids: [item.merch, second], to: 'place' })).json()).toEqual({ moved: 0 });
    expect(Number((await owner<{ n: string }[]>`select count(*)::text as n from admin_audit where action = 'catalog_item.place'`)[0]?.n)).toBe(before + 1);
  });

  it('refuses an item that is not in the place named, and an act it does not know', async () => {
    const wrong = await as('boss', 'POST', '/v1/admin/cms/catalog/shop/place', { ids: [item.merch], to: 'place' });
    expect(wrong.statusCode).toBe(404);
    expect(wrong.json()).toEqual({ error: 'There is no such item.' });
    const act = await as('boss', 'POST', '/v1/admin/cms/catalog/shop/place', { ids: [item.shop], to: 'sell' });
    expect(act.statusCode).toBe(400);
    expect(act.json()).toEqual({ error: 'Place, take down or hold.' });
    expect((await as('boss', 'POST', '/v1/admin/cms/catalog/market/place', { ids: [item.shop], to: 'place' })).statusCode).toBe(404);
  });
});

describe('deleting a Shop product', () => {
  it('deletes one with no orders, and its cost with it; keeps one that has sold, with the sentence why', async () => {
    const spare = await made('boss', '/v1/admin/cms/shop/products', { brandId: brand, name: 'Potli bag', cat: 'Accessories', price: 800, stock: 3, made: 'Ready to ship', status: 'Pending' });
    await as('boss', 'PUT', `/v1/admin/cms/catalog/costs/shop/${spare}`, { cost: 300 });
    const gone = await as('boss', 'DELETE', `/v1/admin/cms/catalog/shop/${spare}`);
    expect(gone.json()).toEqual({ deleted: true });
    expect(Number((await owner<{ n: string }[]>`select count(*)::text as n from cms_shop_products where id = ${spare}::uuid`)[0]?.n)).toBe(0);
    expect(Number((await owner<{ n: string }[]>`select count(*)::text as n from cms_catalog_costs where shop_product_id = ${spare}::uuid`)[0]?.n)).toBe(0);
    expect(await audits('shop_product.delete', spare)).toBe(1);

    await owner`update cms_shop_products set sold = 2 where id = ${item.shop}::uuid`;
    const kept = await as('boss', 'DELETE', `/v1/admin/cms/catalog/shop/${item.shop}`);
    expect(kept.statusCode).toBe(400);
    expect(kept.json()).toEqual({ error: 'This product has orders, so it is kept. Take it down instead.' });
    expect(Number((await owner<{ n: string }[]>`select count(*)::text as n from cms_shop_products where id = ${item.shop}::uuid`)[0]?.n)).toBe(1);
    await owner`update cms_shop_products set sold = 0 where id = ${item.shop}::uuid`;
  });
});

describe('the Marketplace, read only', () => {
  it('is read with Commerce, and refused without it', async () => {
    const r = await as('boss', 'GET', '/v1/admin/cms/catalog/market');
    expect(r.statusCode).toBe(200);
    expect(Array.isArray((r.json() as { listings: unknown[] }).listings)).toBe(true);
    const c = await as('content', 'GET', '/v1/admin/cms/catalog/market');
    expect(c.statusCode).toBe(403);
    expect(c.json()).toEqual({ error: 'Your admin role does not include Commerce.' });
  });
});

describe('a team member given Catalog management', () => {
  it('reaches the catalog’s routes and its places’ own, and not the Marketplace’s moderation', async () => {
    expect((await as('member', 'GET', '/v1/admin/cms/catalog/costs/shop')).statusCode).toBe(200);
    expect((await as('member', 'GET', '/v1/admin/cms/merch')).statusCode).toBe(200);
    expect((await as('member', 'POST', '/v1/admin/cms/catalog/comp/place', { ids: [item.comp], to: 'place' })).statusCode).toBe(200);
    expect((await as('member', 'GET', '/v1/admin/cms/catalog/market')).statusCode).toBe(200);
    const market = await as('member', 'GET', '/v1/admin/cms/market');
    expect(market.statusCode).toBe(403);
    expect(market.json()).toEqual({ error: 'This section is not part of your access.' });
    // And a member given only the Shop does not reach the catalog.
    expect((await as('shopper', 'GET', '/v1/admin/cms/catalog/costs/shop')).statusCode).toBe(403);
  });

  it('sees the sidebar figure of every item in the four places', async () => {
    const [n] = await owner<{ n: string }[]>`select ((select count(*) from cms_shop_products) + (select count(*) from cms_merch_products)
      + (select count(*) from cms_designs) + (select count(*) from cms_components))::text as n`;
    expect(Number(n?.n)).toBeGreaterThanOrEqual(5);
    const counts = (await as('member', 'GET', '/v1/admin/cms/counts')).json() as { counts: Record<string, number> };
    expect(counts.counts).toEqual({ catalog: Number(n?.n) });
    expect(((await as('boss', 'GET', '/v1/admin/cms/counts')).json() as { counts: Record<string, number> }).counts['catalog']).toBe(Number(n?.n));
  });
});
