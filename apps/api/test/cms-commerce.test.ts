/**
 * SIR'S COMMERCE AND GROWTH PAGES (0168; routes/cms-commerce.ts).
 *
 * Pinned, each by what it changed:
 *   - Shop: a brand and a product start Pending; the site sells a product only
 *     once it is Live AND its brand Verified; each act is one audit row; no
 *     rating is invented;
 *   - Orders: the site takes cash on delivery and refuses the other three
 *     modes with the sentence; stock is checked at placement and moves only
 *     when the order is shipped (or paid), and back on a refund; Mark shipped
 *     queues the email and records WhatsApp and SMS as not connected; revenue
 *     is money received;
 *   - Marketplace: review off changes nothing; on, a newly published listing
 *     is not public until approved, and it is in the approval count and the
 *     queue; another studio opening a listing is a view, the seller is not;
 *     Remove takes a live one down and settles its reports;
 *   - his listing drawer (0203): a Save changes the seller's row and the
 *     published copy together, with one audit row, so the seller publishing
 *     again keeps it; a bad value is refused in its sentence and changes
 *     neither; a role without Commerce is refused;
 *   - Leads: a Consult us request, a demo call and a shop order each make one;
 *     stages and edits are audited; the owner is an admin;
 *   - Consult us: Send next update moves one step, sends on the channel the
 *     person chose, and the person reads the same step on their own page;
 *   - Proposals: sent, viewed, accepted, declined — never a draft;
 *   - his roles: Finance has Commerce and not Leads, Support the reverse;
 *   - the sidebar's counts equal counts read here; the search finds a lead.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const HOME = 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1';
const BUYER = 'f2f2f2f2-f2f2-4f2f-8f2f-f2f2f2f2f2f2';
const SELLER = 'f3f3f3f3-f3f3-4f3f-8f3f-f3f3f3f3f3f3';

type Who = 'boss' | 'finance' | 'support' | 'buyer' | 'seller';
const ORG_OF: Record<Who, string> = { boss: HOME, finance: HOME, support: HOME, buyer: BUYER, seller: SELLER };
const ids: Record<Who, string> = { boss: '', finance: '', support: '', buyer: '', seller: '' };

let app: FastifyInstance;
let owner: postgres.Sql;
const call = (who: Who, method: 'GET' | 'POST' | 'PUT', url: string, payload?: Record<string, unknown>) => app.inject({
  method, url, headers: { authorization: `Bearer ${app.jwt.sign({ sub: ids[who] })}`, 'x-org-id': ORG_OF[who] },
  ...(payload === undefined ? {} : { payload }),
});
const n = async (q: Promise<{ n: string }[]>): Promise<number> => Number((await q)[0]?.n ?? '-1');
const audits = (kind: string): Promise<number> => n(owner`select count(*)::text as n from admin_audit where target_kind = ${kind}`);

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  owner = postgres(OWNER_URL, { max: 2, onnotice: () => {} });
  await owner`insert into orgs (id, org_id, name) values (${HOME}, ${HOME}, 'Platform Home'), (${BUYER}, ${BUYER}, 'Saffron Lane Productions'),
    (${SELLER}, ${SELLER}, 'Marwar Costume House')`;
  for (const [k, admin, phone] of [['boss', true, null], ['finance', true, null], ['support', true, null],
    ['buyer', false, '+91 98200 11111'], ['seller', false, null]] as const) {
    ids[k] = (await owner<{ id: string }[]>`insert into users (email, display_name, is_platform_admin, email_verified_at, persona, phone)
      values (${`${k}@commerce.test`}, ${`Person ${k}`}, ${admin}, now(), 'designer', ${phone}) returning id`)[0]?.id ?? '';
    await owner`insert into memberships (org_id, user_id, role) values (${ORG_OF[k]}, ${ids[k]}::uuid, 'owner')`;
  }
  await owner`update users set admin_role = 'finance' where id = ${ids.finance}`;
  await owner`update users set admin_role = 'support' where id = ${ids.support}`;
  app = await buildServer({ databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 2, storage: TEST_STORAGE, throttle: { trustedProxyHops: 0 }, publicUrl: 'https://studio.example' });
  await app.ready();
}, 120_000);

afterAll(async () => {
  await app?.close();
  await owner?.end({ timeout: 5 });
});

interface Product { id: string; name: string; status: string; brandStatus: string; priceMinor: number; stock: number; sold: number }
interface Brand { id: string; name: string; status: string; products: number; salesMinor: number }
const shop = async (): Promise<{ products: Product[]; brands: Brand[] }> => (await call('finance', 'GET', '/v1/admin/cms/shop')).json();
const onSite = async (): Promise<{ id: string; priceMinor: number; stock: number }[]> =>
  ((await call('buyer', 'GET', '/v1/shop/catalogue')).json() as { products: { id: string; priceMinor: number; stock: number }[] }).products;
const stockOf = async (id: string): Promise<{ stock: number; sold: number }> =>
  (await owner<{ stock: number; sold: number }[]>`select stock, sold from cms_shop_products where id = ${id}::uuid`)[0] ?? { stock: -1, sold: -1 };

let brandId = '';
let productId = '';

describe('his Shop', () => {
  it('Support is refused the Shop with the sentence; Finance opens it', async () => {
    const refused = await call('support', 'GET', '/v1/admin/cms/shop');
    expect([refused.statusCode, refused.json()]).toEqual([403, { error: 'Your admin role does not include Commerce.' }]);
    expect((await call('finance', 'GET', '/v1/admin/cms/shop')).statusCode).toBe(200);
  });

  it('a brand and a product start Pending; the site sells the product only once it is Live and its brand Verified; one audit row each', async () => {
    const before = (await audits('brand')) + (await audits('shop_product'));
    const b = await call('finance', 'POST', '/v1/admin/cms/shop/brands', { name: 'Rangrez', city: 'Jaipur', type: 'Budding designer' });
    expect(b.statusCode, b.body).toBe(201);
    brandId = (b.json() as { id: string }).id;
    const p = await call('finance', 'POST', '/v1/admin/cms/shop/products', {
      brandId, name: 'Hand-block kurta', cat: 'Ethnic', price: 1499.5, stock: 3, made: 'Ready to ship', status: 'Pending' });
    expect(p.statusCode, p.body).toBe(201);
    productId = (p.json() as { id: string }).id;
    expect((await shop()).products.find((x) => x.id === productId)).toMatchObject({ status: 'Pending', brandStatus: 'Pending', priceMinor: 149950, stock: 3, sold: 0 });
    expect((await onSite()).map((x) => x.id)).not.toContain(productId);

    expect((await call('finance', 'POST', `/v1/admin/cms/shop/products/${productId}/approve`)).json()).toEqual({ status: 'Live' });
    expect((await onSite()).map((x) => x.id), 'a Live product of a brand not yet verified is not for sale').not.toContain(productId);
    expect((await call('finance', 'POST', `/v1/admin/cms/shop/brands/${brandId}/verify`)).json()).toEqual({ status: 'Verified' });
    expect((await onSite()).find((x) => x.id === productId)).toMatchObject({ priceMinor: 149950, stock: 3 });
    expect((await audits('brand')) + (await audits('shop_product'))).toBe(before + 4);

    const again = await call('finance', 'POST', `/v1/admin/cms/shop/products/${productId}/approve`);
    expect([again.statusCode, again.json()]).toEqual([400, { error: 'Only a pending product is approved or rejected.' }]);
  });

  it('a brand sells from its own storefront until an admin makes it an Instagram seller with its handle (0178, read back by 0179); audited', async () => {
    const before = await audits('brand');
    expect((await shop()).brands.find((x) => x.id === brandId)).toMatchObject({ channel: 'brand', instagram: null });
    const handleless = await call('finance', 'PUT', `/v1/admin/cms/brands/${brandId}/channel`, { channel: 'instagram', instagram: '' });
    expect(handleless.statusCode).toBe(400);
    const set = await call('finance', 'PUT', `/v1/admin/cms/brands/${brandId}/channel`, { channel: 'instagram', instagram: '@rangrez.jaipur' });
    expect(set.statusCode, set.body).toBe(200);
    expect((await shop()).brands.find((x) => x.id === brandId)).toMatchObject({ channel: 'instagram', instagram: 'rangrez.jaipur' });
    expect(await audits('brand')).toBe(before + 1);
    const back = await call('finance', 'PUT', `/v1/admin/cms/brands/${brandId}/channel`, { channel: 'brand', instagram: null });
    expect(back.statusCode, back.body).toBe(200);
    expect((await shop()).brands.find((x) => x.id === brandId)).toMatchObject({ channel: 'brand', instagram: null });
  });

  it('no rating is invented: a product carries none', async () => {
    const row = (await shop()).products.find((x) => x.id === productId) as unknown as Record<string, unknown>;
    expect(Object.keys(row)).not.toContain('rating');
  });

  it('a product keeps its pictures in order, saved with its details as one act; the Shop shows them, cover first (0202)', async () => {
    /* A real PNG's first bytes, varied by seed so each is its own picture. */
    const png = (seed: number): string => `data:image/png;base64,${Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      Buffer.from('0000000d49484452000000010000000108060000001f15c489', 'hex'), Buffer.from([seed])]).toString('base64')}`;
    const upload = async (seed: number): Promise<string> => {
      const r = await call('finance', 'POST', '/v1/admin/cms/images', { dataUrl: png(seed), purpose: 'shop' });
      expect(r.statusCode, r.body).toBe(201);
      return (r.json() as { sha: string }).sha;
    };
    const [a, b, c] = [await upload(41), await upload(42), await upload(43)];
    const body = { brandId, name: 'Hand-block kurta', cat: 'Ethnic', price: 1499.5, stock: 3, made: 'Ready to ship', status: 'Live' };
    const before = await audits('shop_product');

    const saved = await call('finance', 'PUT', `/v1/admin/cms/shop/products/${productId}`, { ...body, pictures: [b, a, c] });
    expect(saved.statusCode, saved.body).toBe(200);
    const row = (await shop()).products.find((x) => x.id === productId) as unknown as { pictures: { sha: string; url: string }[] };
    expect(row.pictures.map((x) => x.sha), 'in the order sent; the first is the cover').toEqual([b, a, c]);
    expect(row.pictures.every((x) => x.url.includes(`cms/${x.sha}`))).toBe(true);
    // One audit row for the details and one for the pictures.
    expect(await audits('shop_product')).toBe(before + 2);

    const site = ((await call('buyer', 'GET', '/v1/shop/storefront')).json() as { products: { id: string; pictures: { sha: string; url: string }[] }[] }).products;
    const mine = site.find((x) => x.id === productId);
    expect(mine?.pictures.map((x) => x.sha)).toEqual([b, a, c]);
    expect(mine?.pictures[0]?.url).toContain(`cms/${b}`);

    // Left out, the pictures stay; the same list again leaves no audit row.
    expect((await call('finance', 'PUT', `/v1/admin/cms/shop/products/${productId}`, body)).statusCode).toBe(200);
    expect((await call('finance', 'PUT', `/v1/admin/cms/shop/products/${productId}`, { ...body, pictures: [b, a, c] })).statusCode).toBe(200);
    expect(((await shop()).products.find((x) => x.id === productId) as unknown as { pictures: { sha: string }[] }).pictures.map((x) => x.sha)).toEqual([b, a, c]);
    expect(await audits('shop_product')).toBe(before + 4);

    const twice = await call('finance', 'PUT', `/v1/admin/cms/shop/products/${productId}`, { ...body, pictures: [a, a] });
    expect([twice.statusCode, twice.json()]).toEqual([400, { error: 'The same picture is in the list twice.' }]);
    const many = await call('finance', 'PUT', `/v1/admin/cms/shop/products/${productId}`, { ...body, pictures: Array.from({ length: 13 }, (_, i) => i.toString(16).padStart(64, '0')) });
    expect([many.statusCode, many.json()]).toEqual([400, { error: 'A product has 12 pictures at most.' }]);
    // A sha nobody uploaded is refused by the database, and the details sent with it are not kept either: one act.
    const stranger = await call('finance', 'PUT', `/v1/admin/cms/shop/products/${productId}`, { ...body, name: 'Renamed kurta', pictures: ['f'.repeat(64)] });
    expect([stranger.statusCode, stranger.json()]).toEqual([400, { error: 'That image was not uploaded. Choose it again.' }]);
    expect((await shop()).products.find((x) => x.id === productId)?.name).toBe('Hand-block kurta');

    expect((await call('finance', 'PUT', `/v1/admin/cms/shop/products/${productId}`, { ...body, pictures: [] })).statusCode).toBe(200);
    expect(((await shop()).products.find((x) => x.id === productId) as unknown as { pictures: unknown[] }).pictures).toEqual([]);
  });

  it('refuses a product that is not whole, by sentence, and a second brand of the same name', async () => {
    const bad = await call('finance', 'POST', '/v1/admin/cms/shop/products', { brandId, name: 'Cap', cat: 'Hats', price: 10, stock: 1, made: 'Ready to ship' });
    expect(bad.json()).toEqual({ error: 'Pick a category: Menswear, Womenswear, Kidswear, Accessories, Footwear, Ethnic, Streetwear.' });
    const neg = await call('finance', 'POST', '/v1/admin/cms/shop/products', { brandId, name: 'Cap', cat: 'Accessories', price: -1, stock: 1, made: 'Ready to ship' });
    expect(neg.json()).toEqual({ error: 'The price is a number of rupees, 0 or more.' });
    const twice = await call('finance', 'POST', '/v1/admin/cms/shop/brands', { name: ' rangrez ', type: 'Brand' });
    expect([twice.statusCode, twice.json()]).toEqual([400, { error: 'There is already a brand called rangrez.' }]);
  });
});

let orderId = '';

describe('orders and payments', () => {
  it('the site takes cash on delivery; online modes wait for payments to be switched on; stock is checked; the order is Pending and made a lead', async () => {
    const order = (over: Record<string, unknown>) => call('buyer', 'POST', `/v1/shop/catalogue/${productId}/order`,
      { qty: 2, mode: 'cod', deliverTo: '12 Hill Road, Bandra, Mumbai', phone: '+91 98200 11111', ...over });
    // This server has no Razorpay keys: an online order is refused in words and nothing is placed (0192).
    const upi = await order({ mode: 'upi' });
    expect([upi.statusCode, upi.json()]).toEqual([503, { error: 'Payments are not set up yet.', code: 'payments_not_set_up' }]);
    const many = await order({ qty: 5 });
    expect([many.statusCode, many.json()]).toEqual([400, { error: 'Only 3 left in stock.' }]);
    const ok = await order({});
    expect(ok.statusCode, ok.body).toBe(201);
    const placed = ok.json() as { id: string; ref: string; status: string };
    expect(placed.status).toBe('Pending');
    expect(placed.ref).toMatch(/^OR-\d+$/);
    orderId = placed.id;

    const mine = (await call('buyer', 'GET', '/v1/shop/orders/mine')).json() as { orders: { id: string; status: string; amountMinor: number }[] };
    expect(mine.orders.find((o) => o.id === orderId)).toMatchObject({ status: 'Pending', amountMinor: 299900 });
    const admin = (await call('finance', 'GET', '/v1/admin/cms/orders')).json() as { orders: Record<string, unknown>[] };
    expect(admin.orders.find((o) => o['id'] === orderId)).toMatchObject({ ref: placed.ref, status: 'Pending', mode: 'COD', src: 'Shop', n: 2, amountMinor: 299900, cust: 'Person buyer' });
    // Placing takes nothing off the shelf: an order nobody pays must not empty it.
    expect(await stockOf(productId)).toEqual({ stock: 3, sold: 0 });
    const [lead] = await owner<{ source: string; kind: string; value_minor: string }[]>`
      select source, kind, value_minor::text from cms_leads where origin_kind = 'order' and origin_id = ${orderId}::uuid`;
    expect(lead).toEqual({ source: 'shop', kind: 'costume_supply', value_minor: '299900' });
  });

  it('Mark shipped tells the customer — the email is queued, WhatsApp and SMS recorded as not connected — and takes the stock', async () => {
    const r = await call('finance', 'POST', `/v1/admin/cms/orders/${orderId}/shipped`);
    expect(r.statusCode, r.body).toBe(200);
    expect(r.json()).toEqual({ status: 'Shipped', sent: { queued: 1, failed: 2 } });
    const mails = await owner<{ subject: string }[]>`select subject from mail_outbox where to_email = 'buyer@commerce.test'`;
    expect(mails.map((m) => m.subject)).toEqual([expect.stringMatching(/^Your order OR-\d+ has shipped$/)]);
    const msgs = await owner<{ channel: string; status: string; error: string | null }[]>`
      select channel, status, error from cms_messages where to_user = ${ids.buyer}::uuid and template = 'Order shipped' order by channel`;
    expect(msgs).toEqual([
      { channel: 'Email', status: 'Queued', error: null },
      { channel: 'SMS', status: 'Failed', error: 'SMS is not connected yet. Connect a provider in Settings, Integrations.' },
      { channel: 'WhatsApp', status: 'Failed', error: 'WhatsApp is not connected yet. Connect a provider in Settings, Integrations.' },
    ]);
    expect(await stockOf(productId)).toEqual({ stock: 1, sold: 2 });
  });

  it('cash on delivery is paid when delivered; only then is it revenue, and only then can it be refunded — which puts the stock back', async () => {
    const early = await call('finance', 'POST', `/v1/admin/cms/orders/${orderId}/refunded`);
    expect([early.statusCode, early.json()]).toEqual([400, { error: 'Only a paid order is refunded.' }]);
    const read = async () => (await call('finance', 'GET', '/v1/admin/cms/orders')).json() as { days: { day: string; amountMinor: number }[] };
    expect((await read()).days.at(-1)?.amountMinor).toBe(0);
    expect((await call('finance', 'POST', `/v1/admin/cms/orders/${orderId}/delivered`)).json()).toEqual({ status: 'Delivered', sent: null });
    const days = (await read()).days;
    expect(days).toHaveLength(30);
    expect(days.at(-1)?.amountMinor).toBe(299900);
    const [paid] = await owner<{ paid: boolean }[]>`select paid_at is not null as paid from cms_orders where id = ${orderId}::uuid`;
    expect(paid?.paid).toBe(true);
    expect((await call('finance', 'POST', `/v1/admin/cms/orders/${orderId}/refunded`)).json()).toEqual({ status: 'Refunded', sent: null });
    expect(await stockOf(productId)).toEqual({ stock: 3, sold: 0 });
    expect((await read()).days.at(-1)?.amountMinor, 'a refund is not revenue').toBe(0);
    const acts = await owner<{ action: string }[]>`select action from admin_audit where target_kind = 'order' order by created_at, id`;
    expect(acts.map((a) => a.action)).toEqual(['order.shipped', 'order.delivered', 'order.refunded']);
  });

  it('an order paid online ships only once paid, and is marked paid by its Razorpay payment, never by hand (0192)', async () => {
    const [o] = await owner<{ id: string }[]>`insert into cms_orders (org_id, user_id, customer_name, source, items, amount_minor, mode, deliver_to)
      values (${BUYER}, ${ids.buyer}::uuid, 'Person buyer', 'shop',
        ${owner.json([{ productId, name: 'Hand-block kurta', qty: 1, priceMinor: 149950 }])}, 149950, 'upi', '12 Hill Road') returning id`;
    const id = o?.id ?? '';
    const ship = await call('finance', 'POST', `/v1/admin/cms/orders/${id}/shipped`);
    expect([ship.statusCode, ship.json()]).toEqual([400, { error: 'Mark it paid first: only a cash-on-delivery order ships before it is paid.' }]);
    const byHand = await call('finance', 'POST', `/v1/admin/cms/orders/${id}/paid`);
    expect([byHand.statusCode, byHand.json()]).toEqual([400, { error: 'An online order is marked paid when Razorpay confirms its payment, not by hand.' }]);
    expect(await stockOf(productId), 'nothing was taken off stock').toEqual({ stock: 3, sold: 0 });
  });
});

let publicId = '';
let waitingId = '';

describe('the marketplace', () => {
  const sell = async (title: string, offer: 'rent' | 'sell', city: string): Promise<{ listing: string; public: string }> => {
    const l = await call('seller', 'POST', '/v1/market/listings', { title, priceMinor: 250000, currency: 'INR', category: 'bridal', status: 'listed', offer, city });
    expect(l.statusCode, l.body).toBe(201);
    const listing = (l.json() as { listing: { id: string; offer: string; city: string } }).listing;
    expect(listing).toMatchObject({ offer, city });
    const p = await call('seller', 'POST', `/v1/market/listings/${listing.id}/publish`);
    expect(p.statusCode, p.body).toBe(200);
    return { listing: listing.id, public: (p.json() as { publicId: string }).publicId };
  };
  const publicIds = async (): Promise<string[]> => ((await call('buyer', 'GET', '/v1/market/public')).json() as { listings: { id: string }[] }).listings.map((l) => l.id);

  it('with review off (the default) a published listing is public at once, saying rent or sell and its city', async () => {
    publicId = (await sell('Court lehenga', 'rent', 'Jaipur')).public;
    const listed = ((await call('buyer', 'GET', '/v1/market/public')).json() as { listings: { id: string; offer: string; city: string }[] }).listings;
    expect(listed.find((l) => l.id === publicId)).toMatchObject({ offer: 'rent', city: 'Jaipur' });
  });

  it('turned on, the next listing waits: not public, in the queue and the count; public once approved', async () => {
    const on = await call('boss', 'PUT', '/v1/admin/cms/market/review', { on: true });
    expect(on.statusCode, on.body).toBe(200);
    expect((await owner<{ action: string; target_id: string }[]>`select action, target_id from admin_audit order by created_at desc, id desc limit 1`)[0])
      .toEqual({ action: 'setting.set', target_id: 'market.reviewListings' });
    const waiting = await sell('Colonial officer coat', 'sell', 'Mumbai');
    waitingId = waiting.public;
    expect(await publicIds()).not.toContain(waitingId);
    const mine = (await call('seller', 'GET', '/v1/published/listing')).json() as { published: { id: string; review: string }[] };
    expect(mine.published.find((p) => p.id === waiting.listing)?.review).toBe('pending');
    const enquire = await call('buyer', 'POST', `/v1/market/public/${waitingId}/enquiries`, { kind: 'buy', message: 'Is it available?' });
    expect([enquire.statusCode, enquire.json()]).toEqual([404, { error: 'That listing is not published.' }]);
    const queue = (await call('finance', 'GET', '/v1/admin/cms/market/pending')).json() as { listings: { id: string; type: string; city: string }[] };
    expect(queue.listings).toEqual([expect.objectContaining({ id: waitingId, type: 'Sell', city: 'Mumbai' })]);
    const pending = await n(owner`select count(*)::text as n from public_listings where review = 'pending' and hidden_at is null`);
    expect(pending).toBe(1);
    expect(((await call('boss', 'GET', '/v1/admin/cms/counts')).json() as { counts: Record<string, number> }).counts['approvals']).toBe(pending);

    expect((await call('finance', 'POST', `/v1/admin/cms/market/${waitingId}/approve`)).json()).toEqual({ status: 'Live' });
    expect(await publicIds()).toContain(waitingId);
    await call('boss', 'PUT', '/v1/admin/cms/market/review', { on: false });
  });

  it('another studio opening a listing is a view; the seller opening their own is not', async () => {
    const views = async (): Promise<number> => ((await call('finance', 'GET', '/v1/admin/cms/market')).json() as { listings: { id: string; views: number }[] })
      .listings.find((l) => l.id === publicId)?.views ?? -1;
    expect(await views()).toBe(0);
    expect((await call('buyer', 'GET', `/v1/market/public/${publicId}`)).statusCode).toBe(200);
    expect((await call('buyer', 'GET', `/v1/market/public/${publicId}`)).statusCode).toBe(200);
    expect(await views()).toBe(2);
    const [l] = await owner<{ listing_id: string }[]>`select listing_id from public_listings where id = ${publicId}::uuid`;
    expect((await call('seller', 'GET', `/v1/market/listings/${l?.listing_id ?? ''}`)).statusCode).toBe(200);
    expect(await views()).toBe(2);
  });

  it('Remove takes a live listing down and settles its open reports', async () => {
    expect((await call('buyer', 'POST', '/v1/reports', { kind: 'listing', id: publicId, reason: 'spam' })).statusCode).toBe(201);
    const row = async () => ((await call('finance', 'GET', '/v1/admin/cms/market')).json() as { listings: { id: string; reports: number; status: string }[] })
      .listings.find((x) => x.id === publicId);
    expect(await row()).toMatchObject({ reports: 1, status: 'Live' });
    expect((await call('finance', 'POST', `/v1/admin/cms/market/${publicId}/remove`)).json()).toEqual({ status: 'Rejected' });
    expect(await row()).toMatchObject({ reports: 0, status: 'Rejected' });
    expect(await publicIds()).not.toContain(publicId);
    expect((await owner<{ status: string }[]>`select status from moderation_reports where target_id = ${publicId}::uuid`).map((r) => r.status)).toEqual(['hidden']);
  });
});

describe('his listing drawer: the seller’s listing and its published copy, edited as one (0203)', () => {
  interface Words { title: string; offer: string; price: string; sale: string | null; deposit: string | null; city: string | null; condition: string | null; sizes: string[]; description: string | null }
  let listingId = '';
  let listedId = '';
  /** Both copies of the listing's words, read from the database: what the seller's studio reads and what other studios read. */
  const both = async (): Promise<{ seller: Words | undefined; published: Words | undefined }> => {
    const cols = (t: 'market_listings' | 'public_listings', id: string) => owner<Words[]>`
      select title, offer, price_minor::text as price, sale_price_minor::text as sale, deposit_minor::text as deposit, city, condition, sizes, description
      from ${owner(t)} where id = ${id}::uuid`;
    return { seller: (await cols('market_listings', listingId))[0], published: (await cols('public_listings', listedId))[0] };
  };
  const edits = (): Promise<number> => n(owner`select count(*)::text as n from admin_audit where action = 'listing.edit' and target_id = ${listedId}`);
  const saved = { title: 'Vesna bridal sari, hand-woven', offer: 'both', price: 2400, salePrice: 65000, deposit: 6000, city: 'Udaipur',
    condition: 'like_new', sizes: ['S', ' M ', ''], description: 'Worn once on set.' };
  const want: Words = { title: 'Vesna bridal sari, hand-woven', offer: 'both', price: '240000', sale: '6500000', deposit: '600000', city: 'Udaipur',
    condition: 'like_new', sizes: ['S', 'M'], description: 'Worn once on set.' };

  it('the drawer reads the listing as buyers read it, with the seller’s own pictures as links (never their keys)', async () => {
    const l = await call('seller', 'POST', '/v1/market/listings', {
      title: 'Vesna wedding sari', priceMinor: 180000, currency: 'INR', category: 'bridal', status: 'listed', offer: 'rent', city: 'Jaipur', depositMinor: 500000, sizes: ['M'] });
    expect(l.statusCode, l.body).toBe(201);
    listingId = (l.json() as { listing: { id: string } }).listing.id;
    await owner`insert into library_items (org_id, library, listing_id, title, storage_key, sha256, media_type, byte_size, created_by)
      values (${SELLER}, 'listing', ${listingId}::uuid, 'Front', ${`listings/${listingId}/front.png`}, ${'a'.repeat(64)}, 'image/png', 1200, ${ids.seller}::uuid)`;
    const p = await call('seller', 'POST', `/v1/market/listings/${listingId}/publish`);
    expect(p.statusCode, p.body).toBe(200);
    listedId = (p.json() as { publicId: string }).publicId;

    const r = await call('finance', 'GET', `/v1/admin/cms/market/${listedId}`);
    expect(r.statusCode, r.body).toBe(200);
    expect(r.json()).toMatchObject({ id: listedId, listingId, sellerRow: true, title: 'Vesna wedding sari', offer: 'rent', priceMinor: 180000,
      salePriceMinor: null, depositMinor: 500000, city: 'Jaipur', sizes: ['M'], seller: 'Marwar Costume House', status: 'Live' });
    const pictures = (r.json() as { pictures: Record<string, unknown>[] }).pictures;
    expect(pictures.map((x) => x['title'])).toEqual(['Front']);
    expect(String(pictures[0]?.['url'])).toContain(`listings/${listingId}/front.png`);
    expect(Object.keys(pictures[0] ?? {}).sort()).toEqual(['id', 'title', 'url']);
  });

  it('an admin’s Save changes the seller’s row AND the published copy, with one audit row; other studios read it', async () => {
    const before = await edits();
    expect(before).toBe(0);
    const r = await call('finance', 'PUT', `/v1/admin/cms/market/${listedId}`, saved);
    expect([r.statusCode, r.json()]).toEqual([200, { saved: true }]);
    expect(await both()).toEqual({ seller: want, published: want });

    const rows = await owner<{ before: Record<string, unknown>; after: Record<string, unknown> }[]>`
      select before, after from admin_audit where action = 'listing.edit' and target_id = ${listedId}`;
    expect(rows).toHaveLength(1);
    expect(rows[0]?.before).toMatchObject({ title: 'Vesna wedding sari', offer: 'rent', priceMinor: 180000 });
    expect(rows[0]?.after).toMatchObject({ title: want.title, offer: 'both', priceMinor: 240000, salePriceMinor: 6500000, sellerRowChanged: true });

    const board = ((await call('buyer', 'GET', '/v1/market/board')).json() as { listings: { key: string; title: string; offer: string; priceMinor: number; salePriceMinor: number | null; city: string }[] }).listings;
    expect(board.find((x) => x.key === `pub.${listedId}`)).toMatchObject({ title: want.title, offer: 'both', priceMinor: 240000, salePriceMinor: 6500000, city: 'Udaipur' });

    // The same words again write nothing and leave no second audit row.
    expect((await call('finance', 'PUT', `/v1/admin/cms/market/${listedId}`, saved)).statusCode).toBe(200);
    expect(await edits()).toBe(1);
  });

  it('the seller publishing again keeps the admin’s change, and the seller’s own page reads it', async () => {
    const p = await call('seller', 'POST', `/v1/market/listings/${listingId}/publish`);
    expect(p.statusCode, p.body).toBe(200);
    expect((p.json() as { publicId: string }).publicId).toBe(listedId);
    expect(await both()).toEqual({ seller: want, published: want });
    expect(((await call('seller', 'GET', `/v1/market/listings/${listingId}`)).json() as { listing: { title: string } }).listing.title).toBe(want.title);
  });

  it('refuses a bad value in its own sentence, and changes neither copy', async () => {
    const was = await both();
    const cases: [Record<string, unknown>, string][] = [
      [{ title: '   ' }, 'A listing needs its title, 200 characters at most.'],
      [{ offer: 'swap' }, 'A listing is for rent, for sale, or both.'],
      [{ price: -5 }, 'The price is a number of rupees, 0 or more.'],
      [{ salePrice: null }, 'Add a sale price: a piece to rent and to buy has both.'],
      [{ offer: 'rent', salePrice: 900 }, 'Only a piece to rent and to buy has a separate sale price.'],
      [{ offer: 'sell', salePrice: null }, 'A deposit is held on a rental; a piece only for sale has none.'],
      [{ deposit: 'a lot' }, 'The deposit is a number of rupees, 0 or more.'],
      [{ condition: 'mint' }, 'The condition is Like new, Good or Worn-in, or not said.'],
      [{ sizes: Array.from({ length: 21 }, (_, i) => `S${i}`) }, 'A listing has 20 sizes at most.'],
      [{ city: 'C'.repeat(81) }, 'The city is 80 characters at most.'],
    ];
    for (const [over, sentence] of cases) {
      // A new title rides along with each bad value, so a refusal that let the rest through would show.
      const r = await call('finance', 'PUT', `/v1/admin/cms/market/${listedId}`, { ...saved, title: 'Dragutin coat', ...over });
      expect([r.statusCode, r.json()], JSON.stringify(over)).toEqual([400, { error: sentence }]);
    }
    expect(await both()).toEqual(was);
    expect(await edits()).toBe(1);
    const none = await call('finance', 'PUT', '/v1/admin/cms/market/00000000-0000-4000-8000-000000000000', saved);
    expect([none.statusCode, none.json()]).toEqual([404, { error: 'There is no such listing.' }]);
  });

  it('Support, whose role has no Commerce, is refused the drawer and the Save', async () => {
    const read = await call('support', 'GET', `/v1/admin/cms/market/${listedId}`);
    expect([read.statusCode, read.json()]).toEqual([403, { error: 'Your admin role does not include Commerce.' }]);
    const save = await call('support', 'PUT', `/v1/admin/cms/market/${listedId}`, { ...saved, title: 'Dragutin coat' });
    expect([save.statusCode, save.json()]).toEqual([403, { error: 'Your admin role does not include Commerce.' }]);
    expect((await both()).published?.title).toBe(want.title);
  });
});

let requestId = '';

describe('leads', () => {
  interface Lead { id: string; name: string; src: string; type: string; stage: string; valueMinor: number | null; budget: string | null; origin: string; owner: string }
  const leads = async (): Promise<Lead[]> => ((await call('support', 'GET', '/v1/admin/cms/leads')).json() as { leads: Lead[] }).leads;

  it('a Consult us request becomes a lead, with its budget kept as words', async () => {
    const r = await call('buyer', 'POST', '/v1/consult/requests', {
      service: 'design', productionName: 'Monsoon Letters', budget: '₹25–30 lakh', message: 'A period drama, 40 characters.', details: {},
      contactName: 'Ira Sen', contactEmail: 'ira@buyer.test' });
    expect(r.statusCode, r.body).toBe(201);
    requestId = (r.json() as { id: string }).id;
    const [row] = await owner<{ id: string }[]>`select id from cms_leads where origin_kind = 'consult_request' and origin_id = ${requestId}::uuid`;
    expect((await leads()).find((l) => l.id === row?.id)).toMatchObject({
      name: 'Ira Sen', src: 'Consult us', type: 'Full costume plan', stage: 'New', valueMinor: null, budget: '₹25–30 lakh', origin: expect.stringMatching(/^INQ-/) });
  });

  it('Finance is refused Leads; Support moves a stage (audited) and sets the owner — an admin, never anybody else', async () => {
    expect((await call('finance', 'GET', '/v1/admin/cms/leads')).json()).toEqual({ error: 'Your admin role does not include Leads.' });
    const [row] = await owner<{ id: string }[]>`select id from cms_leads where origin_id = ${requestId}::uuid`;
    const id = row?.id ?? '';
    expect((await call('support', 'POST', `/v1/admin/cms/leads/${id}/stage`, { stage: 'Contacted' })).json()).toEqual({ stage: 'Contacted' });
    const twice = await call('support', 'POST', `/v1/admin/cms/leads/${id}/stage`, { stage: 'Contacted' });
    expect([twice.statusCode, twice.json()]).toEqual([400, { error: 'The lead is already Contacted.' }]);
    expect((await owner<{ action: string }[]>`select action from admin_audit where target_kind = 'lead' and target_id = ${id}`).map((a) => a.action)).toEqual(['lead.stage']);
    const notAdmin = await call('support', 'PUT', `/v1/admin/cms/leads/${id}`, { ownerId: ids.buyer });
    expect([notAdmin.statusCode, notAdmin.json()]).toEqual([400, { error: 'The owner is somebody on the admin team.' }]);
    expect((await call('support', 'PUT', `/v1/admin/cms/leads/${id}`, { ownerId: ids.support, value: 500000, next: '2026-12-20' })).statusCode).toBe(200);
    expect((await leads()).find((l) => l.id === id)).toMatchObject({ owner: 'Person support', valueMinor: 50000000 });
  });

  it('Message sends on the channels picked, to the lead’s own details, with one audit row', async () => {
    const [row] = await owner<{ id: string }[]>`select id from cms_leads where origin_id = ${requestId}::uuid`;
    const r = await call('support', 'POST', `/v1/admin/cms/leads/${row?.id ?? ''}/message`, { channels: 'WhatsApp + Email', subject: 'Your project', body: 'Hello {name}, can we talk on Monday?' });
    expect([r.statusCode, r.json()]).toEqual([201, { queued: 1, failed: 1 }]);
    const [mail] = await owner<{ text_body: string }[]>`select text_body from mail_outbox where to_email = 'ira@buyer.test' and subject = 'Your project'`;
    expect(mail?.text_body).toContain('Hello Ira Sen, can we talk on Monday?');
    expect(await n(owner`select count(*)::text as n from admin_audit where action = 'lead.message'`)).toBe(1);
  });
});

describe('Consult us requests', () => {
  interface Mine { id: string; status: string; statusLabel: string; progress: { steps: string[]; at: number; closed: boolean } }
  const mine = async (): Promise<Mine | undefined> => ((await call('buyer', 'GET', '/v1/consult/requests/mine')).json() as { requests: Mine[] }).requests.find((r) => r.id === requestId);

  it('Send next update moves one step, sends it on the channel the person chose, and the person reads the same step', async () => {
    const r = await call('support', 'POST', `/v1/admin/cms/consult/consult/${requestId}/next`);
    expect(r.statusCode, r.body).toBe(200);
    expect(r.json()).toEqual({ status: 'In review', chan: 'Email', queued: 1, failed: 0 });
    expect(await n(owner`select count(*)::text as n from mail_outbox where to_email = 'ira@buyer.test' and subject like '%: In review'`)).toBe(1);
    expect(await mine()).toMatchObject({ status: 'in_review', statusLabel: 'In review — the team is reading it',
      progress: { steps: ['Received', 'In review', 'Quoted', 'In progress', 'Done'], at: 1, closed: false } });
    const listed = ((await call('support', 'GET', '/v1/admin/cms/consult')).json() as { requests: { id: string; status: string; type: string }[] }).requests;
    expect(listed.find((x) => x.id === requestId)).toMatchObject({ status: 'In review', type: 'Movie project' });
  });

  it('…to Done, and no further; then Closed, once', async () => {
    for (const want of ['Quoted', 'Scheduled', 'Done']) {
      expect(((await call('support', 'POST', `/v1/admin/cms/consult/consult/${requestId}/next`)).json() as { status: string }).status).toBe(want);
    }
    const past = await call('support', 'POST', `/v1/admin/cms/consult/consult/${requestId}/next`);
    expect([past.statusCode, past.json()]).toEqual([400, { error: 'This request is Done: there is no next step to send.' }]);
    expect((await call('support', 'POST', `/v1/admin/cms/consult/consult/${requestId}/close`)).json()).toEqual({ status: 'Closed' });
    expect((await mine())?.progress).toEqual({ steps: ['Received', 'In review', 'Quoted', 'In progress', 'Done'], at: 4, closed: true });
    const again = await call('support', 'POST', `/v1/admin/cms/consult/consult/${requestId}/close`);
    expect([again.statusCode, again.json()]).toEqual([400, { error: 'The request is already closed.' }]);
  });

  it('WhatsApp or SMS updates need a phone; with one, the request keeps the person’s choice', async () => {
    const ask = { service: 'ask', message: 'Do you rent armour?', details: {}, contactName: 'Ira Sen', contactEmail: 'ira@buyer.test' };
    const noPhone = await call('buyer', 'POST', '/v1/consult/requests', { ...ask, updatesVia: 'WhatsApp + Email' });
    expect([noPhone.statusCode, noPhone.json()]).toEqual([400, { error: 'Give a phone number for WhatsApp or SMS updates.' }]);
    const ok = await call('buyer', 'POST', '/v1/consult/requests', { ...ask, updatesVia: 'Email + WhatsApp', contactPhone: '+91 98200 11111' });
    expect(ok.statusCode, ok.body).toBe(201);
    expect((await owner<{ v: string }[]>`select updates_via as v from consult_requests where id = ${(ok.json() as { id: string }).id}::uuid`)[0]?.v).toBe('WhatsApp + Email');
  });

  it('a demo call is a lead and moves along the same steps; Scheduled is what Customer care reads as confirmed', async () => {
    const c = await call('buyer', 'POST', '/v1/care/calls', { topic: 'Product demo', date: '2026-12-10', time: '11:30', minutes: 15, timeZone: 'Asia/Kolkata', name: 'Ira Sen', email: 'ira@buyer.test', page: '/care' });
    expect(c.statusCode, c.body).toBe(201);
    const id = (c.json() as { id: string }).id;
    expect(await n(owner`select count(*)::text as n from cms_leads where origin_kind = 'call_request' and origin_id = ${id}::uuid`)).toBe(1);
    for (const want of ['In review', 'Quoted', 'Scheduled']) {
      expect(((await call('support', 'POST', `/v1/admin/cms/consult/call/${id}/next`)).json() as { status: string }).status).toBe(want);
    }
    const calls = ((await call('buyer', 'GET', '/v1/care/calls/mine')).json() as { calls: { id: string; state: string; status: string; progress: { at: number } }[] }).calls;
    expect(calls.find((x) => x.id === id)).toMatchObject({ state: 'confirmed', status: 'scheduled', progress: { at: 3 } });
  });

  it('a support call is not a lead', async () => {
    const c = await call('buyer', 'POST', '/v1/care/calls', { topic: 'Support', date: '2026-12-11', time: '10:00', minutes: 15, timeZone: 'Asia/Kolkata', name: 'Ira Sen', email: 'ira@buyer.test' });
    expect(c.statusCode, c.body).toBe(201);
    expect(await n(owner`select count(*)::text as n from cms_leads where origin_id = ${(c.json() as { id: string }).id}::uuid`)).toBe(0);
  });

  it('a support message is marked handled once', async () => {
    const m = await call('buyer', 'POST', '/v1/care/messages', { subject: 'Login trouble', body: 'I cannot open my notes.' });
    expect(m.statusCode, m.body).toBe(201);
    const [row] = await owner<{ id: string }[]>`select id from care_messages where subject = 'Login trouble'`;
    const id = row?.id ?? '';
    expect((await call('support', 'POST', `/v1/admin/cms/care/${id}/handled`)).json()).toEqual({ status: 'Done' });
    const again = await call('support', 'POST', `/v1/admin/cms/care/${id}/handled`);
    expect([again.statusCode, again.json()]).toEqual([400, { error: 'That message is already handled.' }]);
    const care = ((await call('support', 'GET', '/v1/admin/cms/consult')).json() as { care: { id: string; status: string }[] }).care;
    expect(care.find((x) => x.id === id)?.status).toBe('Done');
  });
});

describe('his Proposals', () => {
  it('sent, viewed, accepted and declined — never a draft', async () => {
    const made: Record<string, string> = {};
    for (const [title, status, viewed] of [['Draft one', 'draft', false], ['Sent one', 'sent', false], ['Viewed one', 'sent', true],
      ['Accepted one', 'accepted', true], ['Declined one', 'declined', false]] as const) {
      const [p] = await owner<{ id: string }[]>`insert into projects (org_id, title) values (${BUYER}, ${title}) returning id`;
      const sent = status === 'draft' ? null : new Date().toISOString();
      const decided = status === 'accepted' || status === 'declined';
      const [pr] = await owner<{ id: string }[]>`insert into proposals (org_id, project_id, status, sent_at, viewed_at, decided_at, decided_by, created_by)
        values (${BUYER}, ${p?.id ?? ''}::uuid, ${status}, ${sent}, ${viewed ? sent : null}, ${decided ? sent : null}, ${decided ? ids.buyer : null}, ${ids.buyer}::uuid) returning id`;
      made[title] = pr?.id ?? '';
    }
    const list = ((await call('support', 'GET', '/v1/admin/cms/proposals')).json() as { proposals: { id: string; status: string; from: string }[] }).proposals;
    const status = (t: string): string | undefined => list.find((x) => x.id === made[t])?.status;
    expect([status('Draft one'), status('Sent one'), status('Viewed one'), status('Accepted one'), status('Declined one')])
      .toEqual([undefined, 'Sent', 'Viewed', 'Accepted', 'Declined']);
  });
});

describe('the sidebar’s counts and the top bar’s search', () => {
  it('each of this group’s counts equals the count read here', async () => {
    const want = {
      shop: await n(owner`select count(*)::text as n from cms_shop_products`),
      market: await n(owner`select count(*)::text as n from public_listings`),
      orders: await n(owner`select count(*)::text as n from cms_orders`),
      leads: await n(owner`select count(*)::text as n from cms_leads where stage not in ('won', 'lost')`),
      consult: await n(owner`select ((select count(*) from consult_requests) + (select count(*) from call_requests))::text as n`),
      proposals: await n(owner`select count(*)::text as n from proposals where status <> 'draft'`),
    };
    // None of them is a count of nothing: a zero would pass against a broken query.
    expect(Object.values(want).every((v) => v > 0)).toBe(true);
    expect(((await call('boss', 'GET', '/v1/admin/cms/counts')).json() as { counts: Record<string, number> }).counts).toMatchObject(want);
  });

  it('finds a lead by name and a shop product by its name', async () => {
    const hits = ((await call('boss', 'GET', '/v1/admin/cms/search?q=Ira%20S')).json() as { hits: { kind: string; title: string; table: string }[] }).hits;
    expect(hits).toEqual(expect.arrayContaining([expect.objectContaining({ kind: 'Leads', title: 'Ira Sen', table: 'ld' })]));
    const kurta = ((await call('boss', 'GET', '/v1/admin/cms/search?q=block%20kurta')).json() as { hits: { kind: string; title: string }[] }).hits;
    expect(kurta).toEqual([expect.objectContaining({ kind: 'Shop', title: 'Hand-block kurta' })]);
  });
});
