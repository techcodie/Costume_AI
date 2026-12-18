/**
 * PAYMENTS, COMPLETE (0192) — sir's 10 December Settings › Billing and Payments.
 *
 * Against a LOCAL FAKE of Razorpay (plans, subscriptions and orders), which
 * insists on the Basic key. Pinned:
 *   - without keys nothing is charged and the wallet says so;
 *   - a plan is paid yearly at ten months, through a Razorpay plan made for
 *     the catalogue's price; a move between monthly and yearly is refused;
 *   - an administrator renames and reprices a plan, and every page reads it;
 *   - an add-on (space, or a designer or viewer seat) is a Razorpay order, paid on a verified signature, and its
 *     space counts in the storage limit; it gets a GST invoice naming its item;
 *   - a credit top-up is credited ONCE, however often its webhook arrives;
 *     an image past the plan's allowance takes five credits once kept, and
 *     with fewer than five the plan's refusal stands;
 *   - a forged signature, a wrong secret and a wrong amount pay nothing;
 *   - a Shop order paid online stays Pending until Razorpay's signature;
 *   - a Marketplace purchase and a rental are collected to CostumeAI with
 *     the commission when paid; the commission is admin-edited; payouts are
 *     recorded, never more than is owed.
 *
 * Studios, people and pieces here are invented for this file.
 */
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import { withGst } from '../src/billing/catalogue.js';
import { readRazorpayConfig, signOrderPayment, signPayment, signWebhook, type RazorpayConfig } from '../src/billing/razorpay.js';
import { creditsFor } from '../src/routes/payments.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const HOME = 'e5e5e5e5-e5e5-4e5e-8e5e-e5e5e5e5e5e5';
const STUDIO = 'e6e6e6e6-e6e6-4e6e-8e6e-e6e6e6e6e6e6';
const SELLER = 'e7e7e7e7-e7e7-4e7e-8e7e-e7e7e7e7e7e7';
const KEY_ID = 'rzp_test_FakeKey0192';
const KEY_SECRET = 'fake-razorpay-key-secret-0192-abcdefgh';
const WEBHOOK_SECRET = 'fake-razorpay-webhook-secret-0192-abcdefgh';

type Who = 'boss' | 'finance' | 'owner' | 'seller';
const ORG_OF: Record<Who, string> = { boss: HOME, finance: HOME, owner: STUDIO, seller: SELLER };
const ids: Record<Who, string> = { boss: '', finance: '', owner: '', seller: '' };

/* ── the fake ── */
const plans = new Map<string, { id: string; period: string; amount: number }>();
const subs = new Map<string, { id: string; plan_id: string; status: string; customer_id: string | null; current_start: number | null; current_end: number | null; total_count: number }>();
/** The fake's yearly period: began 30 days ago and runs a year from then, whatever today is (it was fixed, ending 18 November 2027). */
const YEAR_START = Math.floor(Date.now() / 1000) - 30 * 86_400;
const YEAR_END = YEAR_START + 365 * 86_400;
const orders = new Map<string, { id: string; amount: number; currency: string; receipt: string }>();
let origin = '';
let close: () => Promise<void> = async () => {};

async function readBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  for await (const c of req) chunks.push(c as Buffer);
  const text = Buffer.concat(chunks).toString('utf8');
  return text === '' ? {} : JSON.parse(text) as Record<string, unknown>;
}

function handler(req: IncomingMessage, res: ServerResponse): void {
  void (async () => {
    const json = (status: number, body: unknown): void => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)); };
    if (req.headers['authorization'] !== `Basic ${Buffer.from(`${KEY_ID}:${KEY_SECRET}`).toString('base64')}`) return json(401, { error: { code: 'BAD_REQUEST_ERROR', description: 'Authentication failed' } });
    const url = new URL(req.url ?? '/', 'http://fake');
    const body = await readBody(req);
    if (req.method === 'POST' && url.pathname === '/v1/plans') {
      const item = body['item'] as { amount?: unknown; currency?: unknown } | undefined;
      if ((body['period'] !== 'monthly' && body['period'] !== 'yearly') || typeof item?.amount !== 'number' || item.currency !== 'INR') return json(400, { error: { description: 'bad plan' } });
      const id = `plan_Made${String(plans.size + 1).padStart(4, '0')}`;
      plans.set(id, { id, period: body['period'], amount: item.amount });
      return json(200, { entity: 'plan', id, period: body['period'], interval: 1, item });
    }
    if (req.method === 'POST' && url.pathname === '/v1/orders') {
      if (typeof body['amount'] !== 'number' || !Number.isInteger(body['amount']) || body['currency'] !== 'INR') return json(400, { error: { description: 'bad order' } });
      const id = `order_Fake${String(orders.size + 1).padStart(4, '0')}`;
      orders.set(id, { id, amount: body['amount'], currency: 'INR', receipt: String(body['receipt'] ?? '') });
      return json(200, { entity: 'order', id, amount: body['amount'], currency: 'INR', status: 'created' });
    }
    if (req.method === 'POST' && url.pathname === '/v1/subscriptions') {
      if (typeof body['plan_id'] !== 'string' || !plans.has(body['plan_id']) || typeof body['total_count'] !== 'number') return json(400, { error: { description: 'The id provided does not exist' } });
      const id = `sub_Fake${String(subs.size + 1).padStart(4, '0')}`;
      const sub = { id, plan_id: body['plan_id'], status: 'created', customer_id: null, current_start: null, current_end: null, total_count: body['total_count'] };
      subs.set(id, sub);
      return json(200, { entity: 'subscription', ...sub });
    }
    const m = /^\/v1\/subscriptions\/(sub_[A-Za-z0-9]+)$/.exec(url.pathname);
    const sub = m?.[1] === undefined ? undefined : subs.get(m[1]);
    if (sub !== undefined && req.method === 'GET') return json(200, { entity: 'subscription', ...sub });
    return json(404, { error: { description: 'no route' } });
  })();
}

let app: FastifyInstance;
let bare: FastifyInstance;
let owner: postgres.Sql;

const call = (who: Who, method: 'GET' | 'POST' | 'PUT', url: string, payload?: Record<string, unknown>, server?: FastifyInstance) => (server ?? app).inject({
  method, url, headers: { authorization: `Bearer ${(server ?? app).jwt.sign({ sub: ids[who] })}`, 'x-org-id': ORG_OF[who] },
  ...(payload === undefined ? {} : { payload }),
});

/** What Razorpay delivers about a payment for an order: the raw body, its signature and its event id. */
function deliverPayment(event: string, payment: Record<string, unknown>, eventId: string, secret = WEBHOOK_SECRET) {
  const body = JSON.stringify({
    entity: 'event', account_id: 'acc_Fake', event, contains: event === 'order.paid' ? ['payment', 'order'] : ['payment'],
    payload: {
      payment: { entity: { entity: 'payment', status: 'captured', ...payment } },
      ...(event === 'order.paid' ? { order: { entity: { entity: 'order', id: payment['order_id'], status: 'paid', amount: payment['amount'] } } } : {}),
    },
    created_at: Math.floor(Date.now() / 1000),
  });
  return app.inject({
    method: 'POST', url: '/v1/billing/webhooks/razorpay', payload: body,
    headers: { 'content-type': 'application/json', 'x-razorpay-signature': signWebhook(body, secret), 'x-razorpay-event-id': eventId },
  });
}

const one = async <T>(q: Promise<T[]>): Promise<T | undefined> => (await q)[0];
const balance = async (): Promise<number> => ((await call('owner', 'GET', '/v1/billing/wallet')).json() as { credits: number }).credits;

interface Checkout { paymentId: string; checkoutUrl: string; options: { key: string; order_id: string; amount: number; currency: string } }

beforeAll(async () => {
  const server = createServer(handler);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  close = () => new Promise((resolve) => { server.closeAllConnections(); server.close(() => resolve()); });
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  owner = postgres(OWNER_URL, { max: 2, onnotice: () => {} });
  await owner`insert into orgs (id, org_id, name) values (${HOME}, ${HOME}, 'Platform Home'), (${STUDIO}, ${STUDIO}, 'Lantern Lane Pictures'),
    (${SELLER}, ${SELLER}, 'Old Mill Costume Hire')`;
  for (const [k, admin] of [['boss', true], ['finance', true], ['owner', false], ['seller', false]] as const) {
    ids[k] = (await owner<{ id: string }[]>`insert into users (email, display_name, is_platform_admin, email_verified_at, persona)
      values (${`${k}@payments.test`}, ${`Person ${k}`}, ${admin}, now(), 'designer') returning id`)[0]?.id ?? '';
    await owner`insert into memberships (org_id, user_id, role) values (${ORG_OF[k]}, ${ids[k]}::uuid, 'owner')`;
  }
  await owner`update users set admin_role = 'super_admin' where id = ${ids.boss}`;
  await owner`update users set admin_role = 'finance' where id = ${ids.finance}`;
  // Payments set up: the company's GST details and the three policies (0128).
  for (const [k, v] of [['company.legalName', 'Costume AI Studio Pvt Ltd'], ['company.gstin', '27AAACC1234F1Z5'], ['company.state', '27'],
    ['company.address', '12 Film City Road, Mumbai 400065'], ['legal.terms', 'Terms.'], ['legal.privacy', 'Privacy.'], ['legal.refunds', 'Refunds.']] as const) {
    await owner`update platform_settings set value = ${owner.json(v)} where key = ${k}`;
  }
  // No RAZORPAY_PLAN_* at all: since 0192 they are optional.
  const config = readRazorpayConfig({
    RAZORPAY_KEY_ID: KEY_ID, RAZORPAY_KEY_SECRET: KEY_SECRET, RAZORPAY_WEBHOOK_SECRET: WEBHOOK_SECRET,
    RAZORPAY_API_BASE: origin, RAZORPAY_CHECKOUT_URL: `${origin}/v1/checkout.js`,
  });
  if (config === null) throw new Error('the test configuration was read as not set up');
  const razorpay: RazorpayConfig = config;
  app = await buildServer({ databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 2, storage: TEST_STORAGE, razorpay, throttle: { trustedProxyHops: 0 } });
  bare = await buildServer({ databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 1, storage: TEST_STORAGE, razorpay: null, throttle: { trustedProxyHops: 0 } });
  await app.ready();
  await bare.ready();
  const profile = await call('owner', 'PUT', '/v1/billing/profile', {
    legalName: 'Lantern Lane Pictures LLP', addressLine1: '4 Carter Road', city: 'Mumbai', state: '27', pin: '400050',
  });
  if (profile.statusCode !== 200) throw new Error(`billing profile: ${profile.body}`);
}, 120_000);

afterAll(async () => {
  await app?.close();
  await bare?.close();
  await owner?.end({ timeout: 5 });
  await close();
});

describe('without Razorpay keys', () => {
  it('the wallet and add-ons say payments are not switched on, and nothing is ordered', async () => {
    const before = orders.size;
    const w = await call('owner', 'GET', '/v1/billing/wallet', undefined, bare);
    expect(w.statusCode, w.body).toBe(200);
    expect((w.json() as { payments: { offered: boolean; why: string } }).payments).toEqual({ offered: false, why: 'Payments are not set up yet.' });
    const topup = await call('owner', 'POST', '/v1/billing/wallet/topup', { pack: 'credits_50' }, bare);
    expect([topup.statusCode, (topup.json() as { message: string }).message]).toEqual([503, 'Payments are not set up yet.']);
    const addon = await call('owner', 'POST', '/v1/billing/addons', { key: 'storage_10', cycle: 'monthly' }, bare);
    expect(addon.statusCode).toBe(503);
    const cat = (await call('owner', 'GET', '/v1/shop/catalogue', undefined, bare)).json() as { modes: { key: string; open: boolean }[] };
    expect(cat.modes.map((m) => [m.key, m.open])).toEqual([['cod', true], ['upi', false], ['card', false], ['net_banking', false]]);
    // The Shop studio and the Marketplace read the same state, so their screens say the same sentence.
    for (const path of ['/v1/shop/storefront', '/v1/market/rules']) {
      const s = await call('owner', 'GET', path, undefined, bare);
      expect(s.statusCode, s.body).toBe(200);
      expect((s.json() as { payments?: unknown }).payments, path).toEqual({ offered: false, why: 'Payments are not set up yet.' });
    }
    expect(orders.size, 'Razorpay was asked for nothing').toBe(before);
    expect(await one(owner<{ n: number }[]>`select count(*)::int as n from payment_orders`)).toEqual({ n: 0 });
  });
});

describe('the plans, monthly or yearly, from the catalogue', () => {
  it('lists sir’s plans with yearly at ten months and GST added, Gold kept but not offered', async () => {
    const r = await call('owner', 'GET', '/v1/billing/plans');
    expect(r.statusCode, r.body).toBe(200);
    const listed = (r.json() as { plans: { key: string; name: string; offered: boolean; badge: string | null; monthlyMinor: number; yearlyMinor: number; yearlyWithGstMinor: number }[] }).plans;
    expect(listed.map((p) => [p.key, p.name, p.offered, p.badge, p.monthlyMinor, p.yearlyMinor])).toEqual([
      ['plus', 'Studio', true, 'Most chosen', 149900, 1499000],
      ['gold', 'Gold', false, null, 299900, 2999000],
      ['platinum', 'Production House', true, null, 799900, 7999000],
    ]);
    expect(listed.find((p) => p.key === 'platinum')?.yearlyWithGstMinor).toBe(9438820);
    const gold = await call('owner', 'POST', '/v1/billing/checkout', { plan: 'gold' });
    expect([gold.statusCode, (gold.json() as { error: string }).error]).toEqual([409, 'plan_not_offered']);
  });

  let subId = '';
  it('a yearly checkout subscribes to a Razorpay plan made for the year’s price with GST, for ten years', async () => {
    const r = await call('owner', 'POST', '/v1/billing/checkout', { plan: 'platinum', cycle: 'yearly' });
    expect(r.statusCode, r.body).toBe(201);
    const body = r.json() as { options: { subscription_id: string; description: string } };
    subId = body.options.subscription_id;
    const sub = subs.get(subId);
    expect(plans.get(sub?.plan_id ?? '')).toEqual({ id: sub?.plan_id, period: 'yearly', amount: withGst(7999000).totalMinor });
    expect(sub?.total_count).toBe(10);
    expect(body.options.description).toBe('Production House plan — ₹79,990 a year + 18% GST');
    expect(await one(owner<{ plan: string; cycle: string; amount: string }[]>`select plan, cycle, amount_minor::text as amount from razorpay_plans`))
      .toEqual({ plan: 'platinum', cycle: 'yearly', amount: '9438820' });
  });

  it('the signed handler puts the studio on the plan, yearly; a move to monthly is refused in words', async () => {
    const s = subs.get(subId);
    if (s === undefined) throw new Error('no fake subscription');
    Object.assign(s, { status: 'active', customer_id: 'cust_Fake0192', current_start: YEAR_START, current_end: YEAR_END });
    const r = await call('owner', 'POST', '/v1/billing/checkout/verify', {
      razorpay_payment_id: 'pay_Yearly0001', razorpay_subscription_id: subId, razorpay_signature: signPayment('pay_Yearly0001', subId, KEY_SECRET),
    });
    expect(r.statusCode, r.body).toBe(200);
    expect(r.json()).toMatchObject({ plan: { key: 'platinum', name: 'Production House' }, cycle: 'yearly', status: 'active', paying: true });
    expect(await one(owner<{ cycle: string }[]>`select billing_cycle as cycle from subscriptions where org_id = ${STUDIO}`)).toEqual({ cycle: 'yearly' });
    const monthly = await call('owner', 'POST', '/v1/billing/change', { plan: 'plus', cycle: 'monthly' });
    expect(monthly.statusCode).toBe(409);
    expect(monthly.json()).toMatchObject({ error: 'cycle_change' });
  });

  it('an administrator renames and reprices a plan, and the pages read it; the last plan on offer stays offered', async () => {
    const finance = await call('finance', 'PUT', '/v1/admin/cms/payments/plans/platinum', { name: 'Production House', monthlyMinor: 799900, yearlyMinor: 7999000, offered: true });
    expect([finance.statusCode, finance.json()]).toEqual([403, { error: 'Your admin role does not include Settings.' }]);
    const r = await call('boss', 'PUT', '/v1/admin/cms/payments/plans/platinum', { name: 'Production House Pro', monthlyMinor: 849900, yearlyMinor: 8499000, offered: true, badge: 'For big shows', reason: 'New price list' });
    expect(r.statusCode, r.body).toBe(200);
    const usage = (await call('owner', 'GET', '/v1/usage')).json() as { plan: { name: string } };
    expect(usage.plan.name).toBe('Production House Pro');
    const listed = ((await call('owner', 'GET', '/v1/billing/plans')).json() as { plans: { key: string; monthlyMinor: number; badge: string | null }[] }).plans;
    expect(listed.find((p) => p.key === 'platinum')).toMatchObject({ monthlyMinor: 849900, badge: 'For big shows' });
    expect(await one(owner<{ action: string; reason: string }[]>`select action, reason from admin_audit where target_id = 'platinum' order by created_at desc limit 1`))
      .toEqual({ action: 'plan.price', reason: 'New price list' });
    await call('boss', 'PUT', '/v1/admin/cms/payments/plans/plus', { name: 'Studio', monthlyMinor: 149900, yearlyMinor: 1499000, offered: false });
    const last = await call('boss', 'PUT', '/v1/admin/cms/payments/plans/platinum', { name: 'Production House', monthlyMinor: 799900, yearlyMinor: 7999000, offered: false });
    expect([last.statusCode, last.json()]).toEqual([400, { error: 'At least one plan stays on offer.' }]);
    await call('boss', 'PUT', '/v1/admin/cms/payments/plans/plus', { name: 'Studio', monthlyMinor: 149900, yearlyMinor: 1499000, offered: true, badge: 'Most chosen' });
    await call('boss', 'PUT', '/v1/admin/cms/payments/plans/platinum', { name: 'Production House', monthlyMinor: 799900, yearlyMinor: 7999000, offered: true });
  });
});

describe('an add-on', () => {
  it('is a Razorpay order for the price with GST, paid on a verified signature; its space counts and its invoice names it', async () => {
    const r = await call('owner', 'POST', '/v1/billing/addons', { key: 'storage_50', cycle: 'yearly' });
    expect(r.statusCode, r.body).toBe(201);
    const c = r.json() as Checkout & { subtotalMinor: number; totalMinor: number };
    // A year is ten months: ₹5,990 before GST, ₹7,068.20 with it.
    expect([c.subtotalMinor, c.totalMinor, c.options.amount]).toEqual([599000, 706820, 706820]);
    expect(orders.get(c.options.order_id)?.amount).toBe(706820);
    const before = ((await call('owner', 'GET', '/v1/usage')).json() as { limits: { addedStorageGb: number } }).limits.addedStorageGb;
    expect(before).toBe(0);
    const paid = await call('owner', 'POST', '/v1/billing/payments/verify', {
      razorpay_order_id: c.options.order_id, razorpay_payment_id: 'pay_Addon0001', razorpay_signature: signOrderPayment(c.options.order_id, 'pay_Addon0001', KEY_SECRET),
    });
    expect(paid.statusCode, paid.body).toBe(200);
    expect(paid.json()).toMatchObject({ paid: true, purpose: 'addon' });
    const usage = (await call('owner', 'GET', '/v1/usage')).json() as { limits: { storageGb: number; addedStorageGb: number; totalStorageBytes: number } };
    expect(usage.limits.addedStorageGb).toBe(50);
    expect(usage.limits.totalStorageBytes).toBe((usage.limits.storageGb + 50) * 1024 ** 3);
    const addon = await one(owner<{ gb: number; cycle: string; days: number }[]>`
      select storage_gb as gb, cycle, round(extract(epoch from ends_at - starts_at) / 86400)::int as days from org_addons where org_id = ${STUDIO}`);
    expect(addon?.gb).toBe(50);
    expect(addon?.cycle).toBe('yearly');
    expect([365, 366]).toContain(addon?.days);
    const invoice = await one(owner<{ plan: string | null; item: string; total: string; subtotal: string }[]>`
      select plan, item, total_minor::text as total, subtotal_minor::text as subtotal from invoices where razorpay_payment_id = 'pay_Addon0001'`);
    expect(invoice).toEqual({ plan: null, item: '+50 GB storage add-on, one year', total: '706820', subtotal: '599000' });
    const listed = (await call('owner', 'GET', '/v1/billing/invoices')).json() as { invoices: { item: string | null; plan: unknown }[] };
    expect(listed.invoices.find((i) => i.item !== null)).toMatchObject({ plan: null, item: '+50 GB storage add-on, one year' });
  });

  it('a designer seat is bought the same way: the plan’s seats and the seat bought are the studio’s seats, and its invoice names it', async () => {
    const extras = (await call('owner', 'GET', '/v1/billing/extras')).json() as { seats: { key: string; kind: string; monthlyMinor: number; monthlyWithGstMinor: number }[] };
    // Sir's price list: a designer seat ₹299 a month, a viewer seat ₹99.
    expect(extras.seats.map((e) => [e.key, e.kind, e.monthlyMinor, e.monthlyWithGstMinor])).toEqual([
      ['designer_seat', 'seat', 29900, 35282], ['viewer_seat', 'viewer', 9900, 11682],
    ]);
    const before = (await call('owner', 'GET', '/v1/usage')).json() as { plan: { key: string }; seats: { allowed: number | null } };
    const r = await call('owner', 'POST', '/v1/billing/addons', { key: 'designer_seat', cycle: 'monthly' });
    expect(r.statusCode, r.body).toBe(201);
    const c = r.json() as Checkout & { subtotalMinor: number; totalMinor: number };
    expect([c.subtotalMinor, c.totalMinor, c.options.amount]).toEqual([29900, 35282, 35282]);
    const paid = await call('owner', 'POST', '/v1/billing/payments/verify', {
      razorpay_order_id: c.options.order_id, razorpay_payment_id: 'pay_Seat0001', razorpay_signature: signOrderPayment(c.options.order_id, 'pay_Seat0001', KEY_SECRET),
    });
    expect(paid.statusCode, paid.body).toBe(200);
    const row = await one(owner<{ gb: number; seats: number; viewers: number; cycle: string }[]>`
      select a.storage_gb as gb, a.seats, a.viewers, a.cycle from org_addons a join payment_orders po on po.id = a.payment_order_id where po.razorpay_payment_id = 'pay_Seat0001'`);
    expect(row).toEqual({ gb: 0, seats: 1, viewers: 0, cycle: 'monthly' });
    // The studio is on Production House from the yearly checkout above: its 25 seats, and one bought.
    expect(before).toMatchObject({ plan: { key: 'platinum' }, seats: { allowed: 25 } });
    expect(((await call('owner', 'GET', '/v1/usage')).json() as { seats: { allowed: number | null } }).seats.allowed).toBe(26);
    expect(((await call('owner', 'GET', '/v1/billing/extras')).json() as { addedSeats: unknown }).addedSeats).toEqual({ seats: 1, viewers: 0 });
    const invoice = await one(owner<{ item: string; total: string }[]>`select item, total_minor::text as total from invoices where razorpay_payment_id = 'pay_Seat0001'`);
    expect(invoice).toEqual({ item: 'Designer seat, one month', total: '35282' });
  });
});

describe('the credit wallet', () => {
  let topup: Checkout;
  it('a pack is a Razorpay order for its price with GST; nothing is credited before Razorpay says it was paid', async () => {
    const r = await call('owner', 'POST', '/v1/billing/wallet/topup', { pack: 'credits_150' });
    expect(r.statusCode, r.body).toBe(201);
    topup = r.json() as Checkout;
    expect(topup.options.amount).toBe(withGst(129900).totalMinor);
    expect(await balance()).toBe(0);
  });

  it('is credited ONCE: a replayed order.paid is a duplicate, payment.captured for the same payment and the handler change nothing', async () => {
    const payment = { id: 'pay_Wallet0001', order_id: topup.options.order_id, amount: topup.options.amount, currency: 'INR', method: 'upi' };
    expect((await deliverPayment('order.paid', payment, 'evt_wallet_1')).json()).toEqual({ outcome: 'applied' });
    expect((await deliverPayment('order.paid', payment, 'evt_wallet_1')).json()).toEqual({ outcome: 'duplicate' });
    expect((await deliverPayment('payment.captured', payment, 'evt_wallet_2')).json()).toEqual({ outcome: 'ignored' });
    const handler = await call('owner', 'POST', '/v1/billing/payments/verify', {
      razorpay_order_id: topup.options.order_id, razorpay_payment_id: 'pay_Wallet0001', razorpay_signature: signOrderPayment(topup.options.order_id, 'pay_Wallet0001', KEY_SECRET),
    });
    expect(handler.statusCode, handler.body).toBe(200);
    expect(await balance()).toBe(150);
    expect(await one(owner<{ n: number }[]>`select count(*)::int as n from wallet_entries where org_id = ${STUDIO}`)).toEqual({ n: 1 });
    expect(await one(owner<{ n: number }[]>`select count(*)::int as n from invoices where razorpay_payment_id = 'pay_Wallet0001' and item = '150 credits'`)).toEqual({ n: 1 });
    const history = (await call('owner', 'GET', '/v1/billing/wallet')).json() as { entries: { kind: string; credits: number }[] };
    expect(history.entries.map((e) => [e.kind, e.credits])).toEqual([['topup', 150]]);
  });

  it('a custom amount buys at the rate of the biggest pack it reaches, and a spend can never take the balance below zero', async () => {
    expect(creditsFor(100000, [{ priceMinor: 49900, credits: 50 }, { priceMinor: 129900, credits: 150 }])).toBe(100);
    const r = await call('owner', 'POST', '/v1/billing/wallet/topup', { amountMinor: 100000 });
    expect(r.statusCode, r.body).toBe(201);
    expect((r.json() as { credits: number }).credits).toBe(100);
    const tiny = await call('owner', 'POST', '/v1/billing/wallet/topup', { amountMinor: 100 });
    expect(tiny.statusCode).toBe(400);
    const refused = await owner.begin(async (t) => {
      await t`select set_config('app.current_org', ${STUDIO}, true), set_config('app.current_user', ${ids.owner}, true)`;
      await t`select app.wallet_spend(151, 'Too many images')`;
    }).then(() => null, (e: { message: string }) => e.message);
    expect(refused).toBe('The wallet holds 150 credits; this needs 151.');
    expect(await balance()).toBe(150);
  });
});

describe('spending the wallet', () => {
  const previousProvider = process.env['IMAGE_PROVIDER'];
  const imagesHere = async (): Promise<number> => (await one(owner<{ n: number }[]>`select count(*)::int as n from image_generations where org_id = ${STUDIO}`))?.n ?? -1;
  const draw = () => app.inject({ method: 'POST', url: '/v1/image-briefs/brief-wallet/generate', headers: { authorization: `Bearer ${app.jwt.sign({ sub: ids.owner })}`, 'x-org-id': STUDIO }, payload: {} });

  beforeAll(async () => {
    process.env['IMAGE_PROVIDER'] = 'fake';
    await owner`insert into image_briefs (org_id, client_id, prompt, size, created_by) values (${STUDIO}, 'brief-wallet', 'A saffron kurta', '1024', ${ids.owner})`;
    // The plan's allowance used up: Production House draws 1,000 images a month.
    const sha = 'c'.repeat(64);
    const [f] = await owner<{ id: string }[]>`insert into org_files (org_id, kind, storage_key, sha256, byte_size, content_type, original_name, created_by)
      values (${STUDIO}, 'picture', ${`orgs/${STUDIO}/org/${sha}`}, ${sha}, 10, 'image/png', 'drawn.png', ${ids.owner}) returning id`;
    await owner`insert into image_generations (org_id, file_id, model, size, prompt, created_by)
      select ${STUDIO}, ${f?.id ?? ''}::uuid, 'fake-image', '1024', 'Already drawn', ${ids.owner}::uuid from generate_series(1, 1000)`;
  });
  afterAll(() => {
    if (previousProvider === undefined) delete process.env['IMAGE_PROVIDER'];
    else process.env['IMAGE_PROVIDER'] = previousProvider;
  });

  it('an image past the plan’s allowance takes five credits once it is kept, and the spend is in the history', async () => {
    expect(await balance()).toBe(150);
    const before = await imagesHere();
    expect(before).toBe(1000);
    const r = await draw();
    expect(r.statusCode, r.body).toBe(201);
    expect((r.json() as { walletCreditsLeft: number }).walletCreditsLeft).toBe(145);
    expect(await imagesHere()).toBe(before + 1);
    expect(await balance()).toBe(145);
    const history = (await call('owner', 'GET', '/v1/billing/wallet')).json() as { entries: { kind: string; credits: number; what: string }[] };
    expect(history.entries.map((e) => [e.kind, e.credits])).toEqual([['spend', -5], ['topup', 150]]);
    expect(history.entries[0]?.what).toBe('An image in the Image workspace');
  });

  it('with fewer than five credits left, the plan’s refusal stands and nothing is drawn or spent', async () => {
    await owner.begin(async (t) => {
      await t`select set_config('app.current_org', ${STUDIO}, true), set_config('app.current_user', ${ids.owner}, true)`;
      await t`select app.wallet_spend(141, 'Set down for this test')`;
    });
    expect(await balance()).toBe(4);
    const before = await imagesHere();
    const r = await draw();
    expect(r.statusCode, r.body).toBe(402);
    expect(await imagesHere()).toBe(before);
    expect(await balance()).toBe(4);
    // Back to 150 for what follows: a top-up is the only way in, so the test pays one.
    const t = (await call('owner', 'POST', '/v1/billing/wallet/topup', { pack: 'credits_150' })).json() as Checkout;
    const paid = await call('owner', 'POST', '/v1/billing/payments/verify', {
      razorpay_order_id: t.options.order_id, razorpay_payment_id: 'pay_Wallet0002', razorpay_signature: signOrderPayment(t.options.order_id, 'pay_Wallet0002', KEY_SECRET),
    });
    expect(paid.statusCode, paid.body).toBe(200);
    expect(await balance()).toBe(154);
  });
});

describe('a forged payment', () => {
  it('a signature over another order, a wrong webhook secret, a wrong amount and a stranger’s order pay nothing', async () => {
    const r = await call('owner', 'POST', '/v1/billing/wallet/topup', { pack: 'credits_50' });
    const c = r.json() as Checkout;
    const forged = await call('owner', 'POST', '/v1/billing/payments/verify', {
      razorpay_order_id: c.options.order_id, razorpay_payment_id: 'pay_Forged0001', razorpay_signature: signOrderPayment('order_Someone', 'pay_Forged0001', KEY_SECRET),
    });
    expect([forged.statusCode, (forged.json() as { error: string }).error]).toEqual([400, 'bad_signature']);
    const wrongKey = await call('owner', 'POST', '/v1/billing/payments/verify', {
      razorpay_order_id: c.options.order_id, razorpay_payment_id: 'pay_Forged0001', razorpay_signature: signOrderPayment(c.options.order_id, 'pay_Forged0001', 'not-the-key-secret'),
    });
    expect(wrongKey.statusCode).toBe(400);
    const stranger = await call('owner', 'POST', '/v1/billing/payments/verify', {
      razorpay_order_id: 'order_Stranger01', razorpay_payment_id: 'pay_Forged0001', razorpay_signature: signOrderPayment('order_Stranger01', 'pay_Forged0001', KEY_SECRET),
    });
    expect([stranger.statusCode, (stranger.json() as { error: string }).error]).toEqual([400, 'payment_not_ours']);
    const payment = { id: 'pay_Forged0002', order_id: c.options.order_id, amount: c.options.amount, currency: 'INR' };
    expect((await deliverPayment('order.paid', payment, 'evt_forged_1', 'not-the-webhook-secret')).statusCode).toBe(400);
    expect((await deliverPayment('order.paid', { ...payment, amount: 100 }, 'evt_forged_2')).json()).toEqual({ outcome: 'failed' });
    expect(await one(owner<{ status: string }[]>`select status from payment_orders where razorpay_order_id = ${c.options.order_id}`)).toEqual({ status: 'created' });
    expect(await balance()).toBe(154);
  });
});

let productId = '';
describe('the Shop, paid online', () => {
  beforeAll(async () => {
    const [b] = await owner<{ id: string }[]>`insert into cms_brands (name, kind, status, created_by) values ('Indigo Loom', 'brand', 'verified', ${ids.boss}) returning id`;
    const [p] = await owner<{ id: string }[]>`insert into cms_shop_products (brand_id, name, category, price_minor, stock, fulfilment, status, created_by)
      values (${b?.id ?? ''}, 'Block-print stole', 'Accessories', 125000, 5, 'ready_to_ship', 'live', ${ids.boss}) returning id`;
    productId = p?.id ?? '';
  });

  it('offers the online modes once payments are on; an online order waits Pending until Razorpay’s signature, then is paid and takes stock', async () => {
    const cat = (await call('owner', 'GET', '/v1/shop/catalogue')).json() as { modes: { key: string; open: boolean }[] };
    expect(cat.modes.map((m) => [m.key, m.open])).toEqual([['cod', true], ['upi', true], ['card', true], ['net_banking', true]]);
    for (const path of ['/v1/shop/storefront', '/v1/market/rules']) {
      expect(((await call('owner', 'GET', path)).json() as { payments?: unknown }).payments, path).toEqual({ offered: true, why: null });
    }
    const r = await call('owner', 'POST', `/v1/shop/catalogue/${productId}/order`, { qty: 2, mode: 'upi', deliverTo: '4 Carter Road, Bandra' });
    expect(r.statusCode, r.body).toBe(201);
    const placed = r.json() as { id: string; ref: string; status: string; amountMinor: number; checkout: Checkout };
    expect([placed.status, placed.amountMinor, placed.checkout.options.amount]).toEqual(['Pending', 250000, 250000]);
    const stock = async () => one(owner<{ stock: number; sold: number }[]>`select stock, sold from cms_shop_products where id = ${productId}::uuid`);
    expect(await stock()).toEqual({ stock: 5, sold: 0 });
    const mine = (await call('owner', 'GET', '/v1/shop/orders/mine')).json() as { orders: { id: string; status: string; paymentId: string | null }[] };
    expect(mine.orders.find((o) => o.id === placed.id)).toMatchObject({ status: 'Pending', paymentId: placed.checkout.paymentId });
    const byHand = await call('boss', 'POST', `/v1/admin/cms/orders/${placed.id}/paid`);
    expect([byHand.statusCode, byHand.json()]).toEqual([400, { error: 'An online order is marked paid when Razorpay confirms its payment, not by hand.' }]);
    const forged = await call('owner', 'POST', '/v1/billing/payments/verify', {
      razorpay_order_id: placed.checkout.options.order_id, razorpay_payment_id: 'pay_Shop0001', razorpay_signature: 'f'.repeat(64),
    });
    expect(forged.statusCode).toBe(400);
    expect(await one(owner<{ status: string }[]>`select status from cms_orders where id = ${placed.id}::uuid`)).toEqual({ status: 'pending' });
    const invoicesBefore = await one(owner<{ n: number }[]>`select count(*)::int as n from invoices`);
    const paid = await call('owner', 'POST', '/v1/billing/payments/verify', {
      razorpay_order_id: placed.checkout.options.order_id, razorpay_payment_id: 'pay_Shop0001',
      razorpay_signature: signOrderPayment(placed.checkout.options.order_id, 'pay_Shop0001', KEY_SECRET),
    });
    expect(paid.statusCode, paid.body).toBe(200);
    expect(await one(owner<{ status: string; mode: string }[]>`select status, mode from cms_orders where id = ${placed.id}::uuid`)).toEqual({ status: 'paid', mode: 'upi' });
    expect(await stock()).toEqual({ stock: 3, sold: 2 });
    // Money collected for a brand is not CostumeAI's supply: no CostumeAI invoice.
    expect(await one(owner<{ n: number }[]>`select count(*)::int as n from invoices`)).toEqual(invoicesBefore);
  });
});

/** A listed piece of the seller's, published to the marketplace; its public id. */
async function listAndPublish(body: Record<string, unknown>): Promise<{ listing: string; pub: string }> {
  const r = await call('seller', 'POST', '/v1/market/listings', { currency: 'INR', category: 'period', status: 'listed', ...body });
  expect(r.statusCode, r.body).toBe(201);
  const listing = (r.json() as { listing: { id: string } }).listing.id;
  const p = await call('seller', 'POST', `/v1/market/listings/${listing}/publish`);
  expect(p.statusCode, p.body).toBe(200);
  return { listing, pub: (p.json() as { publicId: string }).publicId };
}

interface PayoutItem { id: string; kind: string; grossMinor: number; commissionBps: number; commissionMinor: number; owedMinor: number; paidOutMinor: number; depositMinor: number; depositReturnedMinor: number; payeeOrgId: string }
const payouts = async (): Promise<{ commissionBps: number; items: PayoutItem[] }> => (await call('finance', 'GET', '/v1/admin/cms/payments')).json();

describe('the Marketplace and rentals: collected to CostumeAI, paid out by a person', () => {
  it('the commission is 0% until an administrator with Settings sets it, and each change is audited', async () => {
    expect((await payouts()).commissionBps).toBe(0);
    const finance = await call('finance', 'PUT', '/v1/admin/cms/payments/commission', { bps: 1000 });
    expect([finance.statusCode, finance.json()]).toEqual([403, { error: 'Your admin role does not include Settings.' }]);
    const tooMuch = await call('boss', 'PUT', '/v1/admin/cms/payments/commission', { bps: 5001 });
    expect(tooMuch.statusCode).toBe(400);
    const set = await call('boss', 'PUT', '/v1/admin/cms/payments/commission', { bps: 1000, reason: 'Ten percent from January' });
    expect([set.statusCode, set.json()]).toEqual([200, { commissionBps: 1000 }]);
    expect(await one(owner<{ action: string; target_id: string; reason: string }[]>`
      select action, target_id, reason from admin_audit where target_id = 'market.commissionBps' order by created_at desc limit 1`))
      .toEqual({ action: 'setting.set', target_id: 'market.commissionBps', reason: 'Ten percent from January' });
    expect((await payouts()).commissionBps).toBe(1000);
  });

  let saleId = '';
  it('a purchase is paid to CostumeAI with the commission then in force; the piece is sold; earnings are paid out, never more than owed', async () => {
    const { listing, pub } = await listAndPublish({ title: 'Velvet frock coat', offer: 'sell', priceMinor: 450000 });
    const own = await call('seller', 'POST', `/v1/market/board/own.${listing}/buy`, { mode: 'upi', deliverTo: 'Mill Lane' });
    expect(own.statusCode).toBe(400);
    const cod = await call('owner', 'POST', `/v1/market/board/pub.${pub}/buy`, { mode: 'cod', deliverTo: '4 Carter Road' });
    expect(cod.statusCode).toBe(400);
    const r = await call('owner', 'POST', `/v1/market/board/pub.${pub}/buy`, { mode: 'card', deliverTo: '4 Carter Road, Bandra' });
    expect(r.statusCode, r.body).toBe(201);
    const bought = r.json() as { order: { ref: string; amountMinor: number }; checkout: Checkout };
    expect(bought.checkout.options.amount).toBe(450000);
    saleId = bought.checkout.paymentId;
    // A commission changed after the purchase does not change what this payment owes.
    await call('boss', 'PUT', '/v1/admin/cms/payments/commission', { bps: 2000 });
    const payment = { id: 'pay_Market0001', order_id: bought.checkout.options.order_id, amount: 450000, currency: 'INR', method: 'card' };
    expect((await deliverPayment('payment.captured', payment, 'evt_market_1')).json()).toEqual({ outcome: 'applied' });
    expect(await one(owner<{ status: string }[]>`select status from market_listings where id = ${listing}::uuid`)).toEqual({ status: 'sold' });
    const item = (await payouts()).items.find((i) => i.id === saleId);
    expect(item).toMatchObject({ kind: 'marketplace', grossMinor: 450000, commissionBps: 1000, commissionMinor: 45000, owedMinor: 405000, paidOutMinor: 0, payeeOrgId: SELLER });
    const over = await call('finance', 'POST', '/v1/admin/cms/payments/payouts', { paymentId: saleId, kind: 'earning', amountMinor: 405001, method: 'bank_transfer', paidOn: '2026-12-10' });
    expect([over.statusCode, over.json()]).toEqual([400, { error: 'That is more than is owed: 405000 paise owed, 0 already paid out.' }]);
    const deposit = await call('finance', 'POST', '/v1/admin/cms/payments/payouts', { paymentId: saleId, kind: 'deposit', amountMinor: 100, method: 'upi', paidOn: '2026-12-10' });
    expect([deposit.statusCode, deposit.json()]).toEqual([400, { error: 'Only a rental holds a deposit.' }]);
    const ok = await call('finance', 'POST', '/v1/admin/cms/payments/payouts', {
      paymentId: saleId, kind: 'earning', amountMinor: 405000, method: 'bank_transfer', reference: 'NEFT 0192', paidOn: '2026-12-10', note: 'Paid in full',
    });
    expect(ok.statusCode, ok.body).toBe(201);
    expect((await payouts()).items.find((i) => i.id === saleId)).toMatchObject({ paidOutMinor: 405000 });
    expect(await one(owner<{ payee: string; amount: string; recorded_by: string }[]>`
      select payee_org_id as payee, amount_minor::text as amount, recorded_by from market_payouts where payment_order_id = ${saleId}::uuid`))
      .toEqual({ payee: SELLER, amount: '405000', recorded_by: ids.finance });
    expect(await one(owner<{ n: number }[]>`select count(*)::int as n from admin_audit where action = 'order.payout'`)).toEqual({ n: 1 });
  });

  it('a rental is paid once accepted: the lender is owed the fee less commission, the deposit goes back to the renter, and a paid booking is not cancelled here', async () => {
    const { pub } = await listAndPublish({ title: 'Brocade sherwani', offer: 'rent', priceMinor: 200000, depositMinor: 500000 });
    const start = new Date(Date.now() + 20 * 86_400_000).toISOString().slice(0, 10);
    const end = new Date(Date.now() + 22 * 86_400_000).toISOString().slice(0, 10);
    const asked = await call('owner', 'POST', '/v1/market/bookings', { key: `pub.${pub}`, startsOn: start, endsOn: end });
    expect(asked.statusCode, asked.body).toBe(201);
    const booking = (asked.json() as { booking: { id: string; feeMinor: number; depositMinor: number; totalMinor: number } }).booking;
    const early = await call('owner', 'POST', `/v1/market/bookings/${booking.id}/pay`);
    expect([early.statusCode, early.json()]).toEqual([400, { error: 'A booking is paid once the owner has accepted it.' }]);
    expect((await call('seller', 'POST', `/v1/market/bookings/${booking.id}/decide`, { accept: true })).statusCode).toBe(200);
    const r = await call('owner', 'POST', `/v1/market/bookings/${booking.id}/pay`);
    expect(r.statusCode, r.body).toBe(201);
    const c = (r.json() as { checkout: Checkout }).checkout;
    expect(c.options.amount).toBe(booking.totalMinor);
    // Asked again before paying: the same Razorpay order.
    const again = await call('owner', 'POST', `/v1/market/bookings/${booking.id}/pay`);
    expect((again.json() as { checkout: Checkout }).checkout.options.order_id).toBe(c.options.order_id);
    const paid = await call('owner', 'POST', '/v1/billing/payments/verify', {
      razorpay_order_id: c.options.order_id, razorpay_payment_id: 'pay_Rental0001', razorpay_signature: signOrderPayment(c.options.order_id, 'pay_Rental0001', KEY_SECRET),
    });
    expect(paid.statusCode, paid.body).toBe(200);
    const lent = (await call('seller', 'GET', '/v1/market/bookings')).json() as { received: { id: string; paidAt: string | null }[] };
    expect(lent.received.find((b) => b.id === booking.id)?.paidAt).not.toBeNull();
    const cancel = await call('owner', 'POST', `/v1/market/bookings/${booking.id}/cancel`);
    expect([cancel.statusCode, cancel.json()]).toEqual([409, { error: 'This booking is paid. To cancel it, write to Customer care: the refund is made by hand.' }]);
    // The commission in force when it was paid: 20% (set during the purchase above).
    const item = (await payouts()).items.find((i) => i.id === c.paymentId);
    expect(item).toMatchObject({ kind: 'rental', grossMinor: booking.feeMinor, commissionBps: 2000, owedMinor: booking.feeMinor - Math.round(booking.feeMinor * 0.2), depositMinor: booking.depositMinor });
    const back = await call('finance', 'POST', '/v1/admin/cms/payments/payouts', { paymentId: c.paymentId, kind: 'deposit', amountMinor: booking.depositMinor, method: 'upi', paidOn: '2026-12-10' });
    expect(back.statusCode, back.body).toBe(201);
    expect(await one(owner<{ payee: string }[]>`select payee_org_id as payee from market_payouts where payment_order_id = ${c.paymentId}::uuid and kind = 'deposit'`))
      .toEqual({ payee: STUDIO });
    expect((await payouts()).items.find((i) => i.id === c.paymentId)).toMatchObject({ depositReturnedMinor: booking.depositMinor });
  });
});
