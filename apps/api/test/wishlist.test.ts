/**
 * SIR'S 7 DECEMBER WISH LIST (0186; routes/wishlist.ts).
 *
 * Pinned:
 *   - one list for everything hearted: a marketplace listing (the studio's own and another studio's published one),
 *     a shop product, a design customization, and a gig — each priced from the thing itself, read now;
 *   - the running total is summed by the API, per currency, from the things with a price to buy; a gig (pay in
 *     words) is COUNTED as no price and never added as zero; a rental's day rate is shown and never added; a sold
 *     listing is shown as sold and left out;
 *   - "Move it to the project" writes one budget_misc row per item into the production's budget, keyed by the
 *     thing, and says how many it added; moving the same items again adds nothing and says so;
 *   - a locked, archived or currency-less production refuses the move; a viewer cannot move; another studio
 *     cannot move into this studio's production.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import type { WishItem, WishList } from '../src/routes/wishlist.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const STUDIO = 'e1e1e1e1-e1e1-4e1e-8e1e-e1e1e1e10186';
const SELLER = 'e2e2e2e2-e2e2-4e2e-8e2e-e2e2e2e20186';

let app: FastifyInstance;
let owner: postgres.Sql;
type Who = 'designer' | 'viewer' | 'seller';
const who: Record<Who, { id: string; org: string; role: string }> = {
  designer: { id: '', org: STUDIO, role: 'owner' },
  viewer: { id: '', org: STUDIO, role: 'viewer' },
  seller: { id: '', org: SELLER, role: 'owner' },
};
type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
const as = (k: Who, method: Method, url: string, payload?: Record<string, unknown>) => app.inject({
  method, url, headers: { authorization: `Bearer ${app.jwt.sign({ sub: who[k].id })}`, 'x-org-id': who[k].org }, remoteAddress: '203.0.113.9',
  ...(payload === undefined ? {} : { payload }),
});
const list = async (k: Who = 'designer'): Promise<WishList> => {
  const r = await as(k, 'GET', '/v1/wishlist');
  expect(r.statusCode, r.body).toBe(200);
  return r.json() as WishList;
};
const item = (l: WishList, key: string): WishItem => {
  const i = l.items.find((x) => x.key === key);
  if (i === undefined) throw new Error(`no item ${key} in ${l.items.map((x) => x.key).join(', ')}`);
  return i;
};
const one = async (q: Promise<{ id: string }[]>): Promise<string> => {
  const [r] = await q;
  if (r === undefined) throw new Error('the fixture insert returned no row');
  return r.id;
};

/** The things hearted, by what they are. */
const ids = { sell: '', rent: '', sold: '', both: '', bothPublic: '', shop: '', design: '', gig: '', project: '', bare: '', locked: '' };

/** A listing of `k`'s studio, listed; returns its id. */
async function listing(k: Who, body: Record<string, unknown>): Promise<string> {
  const r = await as(k, 'POST', '/v1/market/listings', { currency: 'INR', category: 'period', status: 'listed', ...body });
  expect(r.statusCode, r.body).toBe(201);
  return (r.json() as { listing: { id: string } }).listing.id;
}
async function heart(kind: string, refId: string): Promise<void> {
  const r = await as('designer', 'POST', '/v1/library/saves', { kind, refId, folder: 'Wish list' });
  expect(r.statusCode, r.body).toBe(201);
}

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  owner = postgres(OWNER_URL, { max: 2, onnotice: () => {} });
  await owner`insert into orgs (id, org_id, name) values (${STUDIO}, ${STUDIO}, 'Saffron Lane Studio'), (${SELLER}, ${SELLER}, 'Weavers Row')`;
  for (const k of Object.keys(who) as Who[]) {
    who[k].id = (await owner<{ id: string }[]>`insert into users (email, display_name, email_verified_at, persona)
      values (${`${k}@wishlist.test`}, ${`Person ${k}`}, now(), 'designer') returning id`)[0]?.id ?? '';
    await owner`insert into memberships (org_id, user_id, role) values (${who[k].org}, ${who[k].id}::uuid, ${who[k].role})`;
  }
  app = await buildServer({ databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 2, storage: TEST_STORAGE, throttle: { trustedProxyHops: 0 }, publicUrl: 'https://studio.example' });
  await app.ready();

  // The marketplace: the studio's own pieces (one to sell, one to rent, one sold) and another studio's published one.
  ids.sell = await listing('designer', { title: 'Banarasi silk, six metres', offer: 'sell', priceMinor: 1_250_000 });
  ids.rent = await listing('designer', { title: 'Period sherwani to rent', offer: 'rent', priceMinor: 80_000 });
  ids.sold = await listing('designer', { title: 'Velvet cape', offer: 'sell', priceMinor: 300_000 });
  ids.both = await listing('seller', { title: 'Zardozi lehenga', offer: 'both', priceMinor: 50_000, salePriceMinor: 900_000 });
  const pub = await as('seller', 'POST', `/v1/market/listings/${ids.both}/publish`);
  expect(pub.statusCode, pub.body).toBe(200);
  ids.bothPublic = (pub.json() as { publicId: string }).publicId;
  // The Shop: one live product of a verified brand. A design customization, published.
  const brand = await one(owner`insert into cms_brands (name, kind, status, created_by) values ('Rangrez Ateliers', 'brand', 'verified', ${who.seller.id}::uuid) returning id`);
  ids.shop = await one(owner`insert into cms_shop_products (brand_id, name, category, price_minor, stock, fulfilment, status, created_by)
    values (${brand}::uuid, 'Silk stole', 'Accessories', 220000, 4, 'ready_to_ship', 'live', ${who.seller.id}::uuid) returning id`);
  ids.design = await one(owner`insert into cms_designs (title, category, price_rupees, status) values ('Mesh football tee', 'Design customization', 2290, 'Published') returning id`);
  // A gig on the Freelance gigs board: the pay is words.
  const lead = await one(owner`insert into leads (org_id, title, category, created_by, status, role)
    values (${SELLER}, 'Wedding sequence', 'Surface designers', ${who.seller.id}::uuid, 'open', 'Embroidery artist') returning id`);
  ids.gig = await one(owner`insert into public_leads (lead_id, poster_org_id, poster_name, title, category, status, role, budget_text)
    values (${lead}::uuid, ${SELLER}, 'Weavers Row', 'Wedding sequence', 'Surface designers', 'open', 'Embroidery artist', '₹2,500 a day, negotiable') returning id`);

  // Three productions: one budgeting in rupees, one with no currency yet, one locked.
  for (const [k, title] of [['project', 'Monsoon Letters'], ['bare', 'Untitled short'], ['locked', 'Glass Palace']] as const) {
    ids[k] = await one(owner`insert into projects (org_id, title) values (${STUDIO}, ${title}) returning id`);
  }
  for (const k of ['project', 'locked'] as const) {
    const t = await as('designer', 'PUT', `/v1/projects/${ids[k]}/budget-target`, { targetMinor: 400_000_000, currency: 'INR' });
    expect(t.statusCode, t.body).toBe(200);
  }
  const lock = await as('designer', 'POST', `/v1/projects/${ids.locked}/budget-lock`, { locked: true });
  expect(lock.statusCode, lock.body).toBe(200);
}, 120_000);

afterAll(async () => {
  await app?.close();
  await owner?.end({ timeout: 5 });
});

describe('the wish list', () => {
  it('is empty before anything is hearted: no figure is invented', async () => {
    const l = await list();
    expect(l.items).toEqual([]);
    expect(l.total).toEqual({ totals: [], count: 0, priced: 0, noPrice: 0, perDay: 0, gone: 0, fromPrices: 0 });
    expect(l.projects.map((p) => p.title)).toEqual(['Glass Palace', 'Monsoon Letters', 'Untitled short']);
    expect(l.canWrite).toBe(true);
  });

  it('gathers everything hearted in the shop, the marketplace and gigs, each priced from the thing itself', async () => {
    for (const [kind, id] of [['listing', ids.sell], ['listing', ids.rent], ['listing', ids.sold], ['public_listing', ids.bothPublic],
      ['shop_product', ids.shop], ['design_product', ids.design]] as const) await heart(kind, id);
    const g = await as('designer', 'PUT', `/v1/gigs/${ids.gig}/save`);
    expect(g.statusCode, g.body).toBe(200);
    // Sold after the heart: the list reads the listing now, not what the save kept.
    await owner`update market_listings set status = 'sold' where id = ${ids.sold}::uuid`;

    const l = await list();
    expect(l.items).toHaveLength(7);
    expect(item(l, `listing:${ids.sell}`)).toMatchObject({ from: 'Marketplace', title: 'Banarasi silk, six metres', available: true,
      price: { kind: 'each', minor: 1_250_000, currency: 'INR' } });
    expect(item(l, `listing:${ids.rent}`)).toMatchObject({ available: true, price: { kind: 'per_day', minor: 80_000, currency: 'INR' } });
    expect(item(l, `listing:${ids.sold}`)).toMatchObject({ available: false, status: 'Sold' });
    expect(item(l, `public_listing:${ids.bothPublic}`)).toMatchObject({ seller: 'Weavers Row', available: true,
      price: { kind: 'each', minor: 900_000, currency: 'INR' } });
    expect(item(l, `shop_product:${ids.shop}`)).toMatchObject({ from: 'Shop', seller: 'Rangrez Ateliers', price: { kind: 'each', minor: 220_000, currency: 'INR' } });
    expect(item(l, `design_product:${ids.design}`)).toMatchObject({ from: 'Design customizations', price: { kind: 'from', minor: 229_000, currency: 'INR' } });
    // A gig's pay is words. It is counted as no price, never as nought.
    expect(item(l, `gig:${ids.gig}`)).toMatchObject({ from: 'Freelance gigs', title: 'Embroidery artist · Wedding sequence', seller: 'Weavers Row', available: true,
      price: { kind: 'none', minor: null, currency: null, words: '₹2,500 a day, negotiable' } });
  });

  it('keeps a running total summed by the API from the stored prices: only what can be bought, a rental and a gig counted aside', async () => {
    const l = await list();
    const [stored] = await owner<{ market: string; shop: string; design: string; pub: string }[]>`
      select (select sum(price_minor) from market_listings where id = ${ids.sell}::uuid)::text as market,
             (select price_minor from cms_shop_products where id = ${ids.shop}::uuid)::text as shop,
             (select price_rupees * 100 from cms_designs where id = ${ids.design}::uuid)::text as design,
             (select sale_price_minor from public_listings where id = ${ids.bothPublic}::uuid)::text as pub`;
    const expected = Number(stored?.market) + Number(stored?.shop) + Number(stored?.design) + Number(stored?.pub);
    expect(expected).toBe(2_599_000);
    expect(l.total).toEqual({ totals: [{ currency: 'INR', minor: expected }], count: 7, priced: 4, noPrice: 1, perDay: 1, gone: 1, fromPrices: 1 });
  });

  it('a viewer reads the same list and cannot move anything', async () => {
    const l = await list('viewer');
    expect(l.canWrite).toBe(false);
    expect(l.items.filter((i) => i.kind !== 'gig')).toHaveLength(6); // the gigs are the person's own; the products the studio's
    const r = await as('viewer', 'POST', '/v1/wishlist/move', { projectId: ids.project, month: 1, keys: [`listing:${ids.sell}`] });
    expect(r.statusCode).toBe(403);
  });
});

describe('moving it to the project', () => {
  const all = (): string[] => [`listing:${ids.sell}`, `listing:${ids.rent}`, `listing:${ids.sold}`, `public_listing:${ids.bothPublic}`,
    `shop_product:${ids.shop}`, `design_product:${ids.design}`, `gig:${ids.gig}`];

  it('names every problem with the request before reading anything', async () => {
    expect((await as('designer', 'POST', '/v1/wishlist/move', { projectId: 'nope', month: 1, keys: all() })).statusCode).toBe(400);
    expect((await as('designer', 'POST', '/v1/wishlist/move', { projectId: ids.project, month: 0, keys: all() })).statusCode).toBe(400);
    expect((await as('designer', 'POST', '/v1/wishlist/move', { projectId: ids.project, month: 1, keys: [] })).statusCode).toBe(400);
  });

  it('refuses a production with no currency, a locked one and an archived one, writing nothing', async () => {
    const bare = await as('designer', 'POST', '/v1/wishlist/move', { projectId: ids.bare, month: 1, keys: all() });
    expect(bare.statusCode).toBe(409);
    expect(bare.json()).toMatchObject({ error: 'this production has no currency yet' });
    const locked = await as('designer', 'POST', '/v1/wishlist/move', { projectId: ids.locked, month: 1, keys: all() });
    expect(locked.statusCode).toBe(409);
    expect(locked.json()).toMatchObject({ error: 'the budget is locked' });
    const [n] = await owner<{ n: number }[]>`select count(*)::int as n from budget_misc where source_key is not null`;
    expect(n?.n).toBe(0);
  });

  it('adds each item with a price to buy as one Miscellaneous row of the production\'s budget, and says how many', async () => {
    const r = await as('designer', 'POST', '/v1/wishlist/move', { projectId: ids.project, month: 2, keys: all() });
    expect(r.statusCode, r.body).toBe(200);
    const body = r.json() as { added: number; already: number; skipped: Record<string, number>; said: string; list: WishList };
    expect(body.added).toBe(4);
    expect(body.already).toBe(0);
    expect(body.skipped).toEqual({ notSaved: 0, gone: 1, noPrice: 1, perDay: 1, otherCurrency: 0 });
    expect(body.said).toBe('4 items added to Monsoon Letters budget. 1 has no price; 1 is a rental priced by the day; 1 is no longer for sale.');

    const rows = await owner<{ source_key: string; month: number; category: string; description: string; vendor: string | null; amount_minor: string; currency: string; created_by: string }[]>`
      select source_key, month, category, description, vendor, amount_minor::text, currency, created_by::text from budget_misc
      where project_id = ${ids.project}::uuid order by source_key`;
    expect(rows.map((x) => [x.source_key, x.description, x.vendor, Number(x.amount_minor)])).toEqual([
      [`wish:design_product:${ids.design}`, 'Mesh football tee (from price, one piece)', null, 229_000],
      [`wish:listing:${ids.sell}`, 'Banarasi silk, six metres', 'Saffron Lane Studio', 1_250_000],
      [`wish:public_listing:${ids.bothPublic}`, 'Zardozi lehenga', 'Weavers Row', 900_000],
      [`wish:shop_product:${ids.shop}`, 'Silk stole', 'Rangrez Ateliers', 220_000],
    ].sort((a, b) => (String(a[0]) < String(b[0]) ? -1 : 1)));
    for (const x of rows) expect([x.month, x.category, x.currency, x.created_by]).toEqual([2, 'other', 'INR', who.designer.id]);
    // The list now says where each one went.
    expect(item(body.list, `shop_product:${ids.shop}`).inBudgets).toEqual([{ projectId: ids.project, title: 'Monsoon Letters' }]);
    expect(item(body.list, `listing:${ids.rent}`).inBudgets).toEqual([]);
    // The budget page reads the same rows.
    const ws = await as('designer', 'GET', `/v1/projects/${ids.project}/budget-workspace`);
    expect((ws.json() as { misc: { description: string }[] }).misc.map((m) => m.description)).toContain('Silk stole');
  });

  it('moving the same items again adds nothing, and says they were already there', async () => {
    const r = await as('designer', 'POST', '/v1/wishlist/move', { projectId: ids.project, month: 3, keys: [`shop_product:${ids.shop}`, `listing:${ids.sell}`] });
    expect(r.statusCode, r.body).toBe(200);
    const body = r.json() as { added: number; already: number; said: string };
    expect([body.added, body.already]).toEqual([0, 2]);
    expect(body.said).toBe('0 items added to Monsoon Letters budget. 2 were already in it.');
    const [n] = await owner<{ n: number }[]>`select count(*)::int as n from budget_misc where project_id = ${ids.project}::uuid and source_key is not null`;
    expect(n?.n).toBe(4);
  });

  it('an un-hearted item is no longer on the list, so it is not moved', async () => {
    const del = await as('designer', 'DELETE', `/v1/library/saves/listing/${ids.rent}`);
    expect(del.statusCode).toBe(204);
    const r = await as('designer', 'POST', '/v1/wishlist/move', { projectId: ids.project, month: 1, keys: [`listing:${ids.rent}`] });
    expect((r.json() as { skipped: { notSaved: number }; added: number })).toMatchObject({ added: 0, skipped: { notSaved: 1 } });
    expect((await list()).items.some((i) => i.key === `listing:${ids.rent}`)).toBe(false);
  });

  it('an archived production is refused; another studio cannot move into this one', async () => {
    await owner`update projects set archived_at = now() where id = ${ids.bare}::uuid`;
    const archived = await as('designer', 'POST', '/v1/wishlist/move', { projectId: ids.bare, month: 1, keys: [`shop_product:${ids.shop}`] });
    expect(archived.statusCode).toBe(409);
    expect((await list()).projects.map((p) => p.title)).toEqual(['Glass Palace', 'Monsoon Letters']);
    const stranger = await as('seller', 'POST', '/v1/wishlist/move', { projectId: ids.project, month: 1, keys: [`shop_product:${ids.shop}`] });
    expect(stranger.statusCode).toBe(404);
  });
});
