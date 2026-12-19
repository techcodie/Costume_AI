/**
 * UPDATE 5 · PROMPT 11c — paying through Razorpay, and GST invoices (D14, D38).
 *
 * Against a LOCAL FAKE of Razorpay's Subscriptions API, which insists on the
 * Basic key. Pinned:
 *   - checkout refuses, in words, until payments are set up: the keys, the
 *     company's GST details, the three policies, and the studio's billing
 *     profile;
 *   - checkout makes a subscription and answers what Checkout needs; the
 *     handler's signature is checked against the subscription THIS server
 *     stored, and only then does the plan change;
 *   - the webhook refuses anything unsigned or wrongly signed with 400;
 *     `subscription.activated` flips the plan; `subscription.charged` issues
 *     one invoice per payment, numbered CAI/<financial year>/0001, with
 *     CGST + SGST inside the company's state and IGST outside it, its PDF
 *     kept, and the receipt mailed with it; a repeated delivery changes
 *     nothing; a stranger's subscription is kept as unmatched;
 *   - halted makes the studio read-only; an upgrade applies now and a
 *     downgrade at the period's end; cancelling waits for the period's end.
 *
 * Since 0192 checkout makes a Razorpay plan for the catalogue's price the
 * first time (POST /v1/plans on the fake) and subscribes to it; the old
 * RAZORPAY_PLAN_* ids are still read, so a delivery naming one is still
 * recognised. Gold is not offered in sir's catalogue, so this file offers it
 * first: its price, ₹2,999, is what these invoices are computed from.
 */
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import { financialYear, splitCharge, withGstMinor } from '../src/billing/gst.js';
import { readRazorpayConfig, signPayment, signWebhook, type RazorpayConfig } from '../src/billing/razorpay.js';
import { createS3Storage, ensureBucket } from '../src/storage.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const ORG = 'c1c1c1c1-c1c1-4c1c-8c1c-c1c1c1c1c1c1';
const KEY_ID = 'rzp_test_FakeKey0001';
const KEY_SECRET = 'fake-razorpay-key-secret-0123456789';
const WEBHOOK_SECRET = 'fake-razorpay-webhook-secret-0123456789';
const PLAN_IDS = { plus: 'plan_FakePlus0001', gold: 'plan_FakeGold0001', platinum: 'plan_FakePlat0001' } as const;
const storage = createS3Storage(TEST_STORAGE);

/** The fake's plans, by id, as POST /v1/plans made them. */
const plans = new Map<string, { id: string; period: string; amount: number }>();
/** The fake's subscriptions, by id. */
const subs = new Map<string, { id: string; plan_id: string; status: string; customer_id: string | null; current_start: number | null; current_end: number | null }>();
const seen: string[] = [];
/**
 * The fake's billing period: a month that began 15 days ago and is still running, whatever today is. It was a fixed
 * 18 November to 18 December 2026, so from 18 December 2026 11:06 UTC the period had ended and cancelling no longer
 * read as "waits for the period's end".
 */
const PERIOD_START = Math.floor(Date.now() / 1000) - 15 * 86_400;
const PERIOD_END = PERIOD_START + 30 * 86_400;
let origin = '';
let close: () => Promise<void> = async () => {};
let refusePatch = false;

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
    seen.push(`${req.method} ${url.pathname} ${JSON.stringify(body)}`);
    if (req.method === 'POST' && url.pathname === '/v1/plans') {
      const item = body['item'] as { amount?: unknown; currency?: unknown } | undefined;
      if ((body['period'] !== 'monthly' && body['period'] !== 'yearly') || typeof item?.amount !== 'number' || item.currency !== 'INR') {
        return json(400, { error: { code: 'BAD_REQUEST_ERROR', description: 'period and item {amount, currency} are required' } });
      }
      const id = `plan_FakeMade${String(plans.size + 1).padStart(4, '0')}`;
      plans.set(id, { id, period: body['period'], amount: item.amount });
      return json(200, { entity: 'plan', id, period: body['period'], interval: 1, item });
    }
    if (req.method === 'POST' && url.pathname === '/v1/subscriptions') {
      if (typeof body['plan_id'] !== 'string' || typeof body['total_count'] !== 'number') return json(400, { error: { code: 'BAD_REQUEST_ERROR', description: 'plan_id and total_count are required' } });
      const id = `sub_Fake${String(subs.size + 1).padStart(4, '0')}`;
      const sub = { id, plan_id: body['plan_id'], status: 'created', customer_id: null, current_start: null, current_end: null };
      subs.set(id, sub);
      return json(200, { entity: 'subscription', ...sub });
    }
    const m = /^\/v1\/subscriptions\/(sub_[A-Za-z0-9]+)(\/cancel)?$/.exec(url.pathname);
    const sub = m?.[1] === undefined ? undefined : subs.get(m[1]);
    if (sub === undefined) return json(400, { error: { code: 'BAD_REQUEST_ERROR', description: 'The id provided does not exist' } });
    if (req.method === 'GET') return json(200, { entity: 'subscription', ...sub });
    if (req.method === 'PATCH') {
      if (refusePatch) return json(400, { error: { code: 'BAD_REQUEST_ERROR', description: 'Subscription cannot be updated as it was authorised with UPI' } });
      if (body['schedule_change_at'] === 'now') sub.plan_id = String(body['plan_id']);
      return json(200, { entity: 'subscription', ...sub });
    }
    if (req.method === 'POST' && m?.[2] === '/cancel') return json(200, { entity: 'subscription', ...sub, status: body['cancel_at_cycle_end'] === 1 ? sub.status : 'cancelled' });
    return json(404, { error: { code: 'BAD_REQUEST_ERROR', description: 'no route' } });
  })();
}

let app: FastifyInstance;
let bare: FastifyInstance;
let owner: postgres.Sql;
let userId = '';
let config: RazorpayConfig;

const call = (server: FastifyInstance, method: 'GET' | 'POST' | 'PUT', url: string, payload?: Record<string, unknown>) => server.inject({
  method, url, headers: { authorization: `Bearer ${server.jwt.sign({ sub: userId })}`, 'x-org-id': ORG }, ...(payload === undefined ? {} : { payload }),
});

/** What Razorpay delivers: the raw body, its signature, and the event id. */
function deliver(event: string, subscription: Record<string, unknown>, payment?: Record<string, unknown>, eventId = `evt_${Math.random().toString(36).slice(2)}`, secret = WEBHOOK_SECRET) {
  const body = JSON.stringify({
    entity: 'event', account_id: 'acc_Fake', event, contains: payment === undefined ? ['subscription'] : ['subscription', 'payment'],
    payload: { subscription: { entity: { entity: 'subscription', ...subscription } }, ...(payment === undefined ? {} : { payment: { entity: { entity: 'payment', ...payment } } }) },
    created_at: Math.floor(Date.now() / 1000),
  });
  return app.inject({
    method: 'POST', url: '/v1/billing/webhooks/razorpay', payload: body,
    headers: { 'content-type': 'application/json', 'x-razorpay-signature': signWebhook(body, secret), 'x-razorpay-event-id': eventId },
  });
}

const setSetting = (key: string, value: string | null) => owner`update platform_settings set value = ${value === null ? null : owner.json(value)} where key = ${key}`;

beforeAll(async () => {
  const server = createServer(handler);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  close = () => new Promise((resolve) => { server.closeAllConnections(); server.close(() => resolve()); });
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  await ensureBucket(TEST_STORAGE);
  owner = postgres(OWNER_URL, { max: 2, onnotice: () => {} });
  await owner`insert into orgs (id, org_id, name) values (${ORG}, ${ORG}, 'Paying Co')`;
  userId = (await owner<{ id: string }[]>`insert into users (email, display_name) values ('owner@paying.test', 'Asha Owner') returning id`)[0]?.id ?? '';
  await owner`insert into memberships (org_id, user_id, role) values (${ORG}, ${userId}::uuid, 'owner')`;
  await owner`update plan_catalogue set offered = true where key = 'gold'`;
  const found = readRazorpayConfig({
    RAZORPAY_KEY_ID: KEY_ID, RAZORPAY_KEY_SECRET: KEY_SECRET, RAZORPAY_WEBHOOK_SECRET: WEBHOOK_SECRET,
    RAZORPAY_PLAN_PLUS: PLAN_IDS.plus, RAZORPAY_PLAN_GOLD: PLAN_IDS.gold, RAZORPAY_PLAN_PLATINUM: PLAN_IDS.platinum,
    RAZORPAY_API_BASE: origin, RAZORPAY_CHECKOUT_URL: `${origin}/v1/checkout.js`,
  });
  if (found === null) throw new Error('the test configuration was read as not set up');
  config = found;
  app = await buildServer({ databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 2, storage: TEST_STORAGE, razorpay: config });
  bare = await buildServer({ databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 1, storage: TEST_STORAGE, razorpay: null });
  await app.ready();
  await bare.ready();
}, 60_000);

afterAll(async () => {
  await app?.close();
  await bare?.close();
  await owner?.end({ timeout: 5 });
  await close();
});

describe('GST, by arithmetic', () => {
  it('adds 18% to a price, and splits a charge back so the parts add up', () => {
    expect(withGstMinor(999)).toEqual({ subtotalMinor: 99900, gstMinor: 17982, totalMinor: 117882 });
    expect(splitCharge(117882, true)).toEqual({ subtotalMinor: 99900, cgstMinor: 8991, sgstMinor: 8991, igstMinor: 0, totalMinor: 117882 });
    expect(splitCharge(117882, false)).toEqual({ subtotalMinor: 99900, cgstMinor: 0, sgstMinor: 0, igstMinor: 17982, totalMinor: 117882 });
    // An odd paisa of tax goes to SGST, and the parts still add up.
    const odd = splitCharge(100001, true);
    expect(odd.subtotalMinor + odd.cgstMinor + odd.sgstMinor).toBe(100001);
  });

  it('names India’s financial year by the date in India', () => {
    expect(financialYear(new Date('2027-03-31T18:00:00Z'))).toBe('2026-27');
    expect(financialYear(new Date('2027-03-31T18:31:00Z'))).toBe('2027-28');
  });
});

describe('checkout refuses until payments are set up', () => {
  it('says payments are not set up when the server has no Razorpay keys', async () => {
    const r = await call(bare, 'POST', '/v1/billing/checkout', { plan: 'gold' });
    expect(r.statusCode).toBe(503);
    expect((r.json() as { message: string }).message).toBe('Payments are not set up yet.');
  });

  it('then waits for the company’s GST details, then the three policies, then the studio’s billing profile', async () => {
    let r = await call(app, 'POST', '/v1/billing/checkout', { plan: 'gold' });
    expect((r.json() as { message: string }).message).toBe('Payments are not set up yet: the company’s GST details are not set.');
    await setSetting('company.legalName', 'Costume AI Studio Pvt Ltd');
    await setSetting('company.gstin', '27AAACC1234F1Z5');
    await setSetting('company.state', '27');
    await setSetting('company.address', '12 Film City Road, Mumbai 400065');
    r = await call(app, 'POST', '/v1/billing/checkout', { plan: 'gold' });
    expect((r.json() as { message: string }).message).toBe('Payments are not set up yet: the terms of service, privacy policy and refund policy are being prepared.');
    for (const k of ['legal.terms', 'legal.privacy', 'legal.refunds']) await setSetting(k, `The ${k} text.`);
    r = await call(app, 'POST', '/v1/billing/checkout', { plan: 'gold' });
    expect(r.statusCode).toBe(409);
    expect((r.json() as { error: string }).error).toBe('no_billing_profile');
  });
});

describe('checkout, the handler and the webhook', () => {
  let subId = '';

  it('makes a Razorpay subscription for the plan and answers what Checkout needs', async () => {
    const profile = await call(app, 'PUT', '/v1/billing/profile', {
      legalName: 'Paying Co LLP', gstin: '27AAAPC5678K1Z2', addressLine1: '7 Linking Road', city: 'Mumbai', state: '27', pin: '400050',
    });
    expect(profile.statusCode, profile.body).toBe(200);
    const r = await call(app, 'POST', '/v1/billing/checkout', { plan: 'gold' });
    expect(r.statusCode, r.body).toBe(201);
    const body = r.json() as { checkoutUrl: string; options: { key: string; subscription_id: string; name: string } };
    expect(body.checkoutUrl).toBe(`${origin}/v1/checkout.js`);
    expect(body.options.key).toBe(KEY_ID);
    expect(body.options.name).toBe('Costume AI');
    subId = body.options.subscription_id;
    // A Razorpay plan made for Gold's catalogue price with GST, monthly, and the subscription on it.
    const made = plans.get(subs.get(subId)?.plan_id ?? '');
    expect(made).toEqual({ id: subs.get(subId)?.plan_id, period: 'monthly', amount: withGstMinor(2999).totalMinor });
    expect(seen.some((s) => s.includes('"total_count":120'))).toBe(true);
    expect((await owner<{ id: string }[]>`select razorpay_subscription_id as id from subscriptions where org_id = ${ORG}`)[0]?.id).toBe(subId);
  });

  it('refuses a handler payment whose signature does not cover THIS studio’s subscription', async () => {
    const forged = await call(app, 'POST', '/v1/billing/checkout/verify', {
      razorpay_payment_id: 'pay_Fake0001', razorpay_subscription_id: subId, razorpay_signature: signPayment('pay_Fake0001', 'sub_Someone', KEY_SECRET),
    });
    expect(forged.statusCode).toBe(400);
    expect((await owner<{ plan: string; status: string }[]>`select plan, status from subscriptions where org_id = ${ORG}`)[0]).toEqual({ plan: 'plus', status: 'trialing' });
  });

  it('a signed handler payment puts the studio on the plan Razorpay names', async () => {
    const s = subs.get(subId);
    if (s === undefined) throw new Error('no fake subscription');
    Object.assign(s, { status: 'active', customer_id: 'cust_Fake0001', current_start: PERIOD_START, current_end: PERIOD_END });
    const r = await call(app, 'POST', '/v1/billing/checkout/verify', {
      razorpay_payment_id: 'pay_Fake0001', razorpay_subscription_id: subId, razorpay_signature: signPayment('pay_Fake0001', subId, KEY_SECRET),
    });
    expect(r.statusCode, r.body).toBe(200);
    expect((r.json() as { plan: { key: string }; status: string; paying: boolean })).toMatchObject({ plan: { key: 'gold' }, status: 'active', paying: true });
    expect((await owner<{ plan: string }[]>`select plan from orgs where id = ${ORG}`)[0]?.plan).toBe('gold');
  });

  it('refuses an unsigned delivery and a wrongly signed one with 400, and changes nothing', async () => {
    const unsigned = await app.inject({ method: 'POST', url: '/v1/billing/webhooks/razorpay', payload: '{"event":"subscription.halted"}', headers: { 'content-type': 'application/json' } });
    expect(unsigned.statusCode).toBe(400);
    const wrong = await deliver('subscription.halted', { id: subId, plan_id: PLAN_IDS.gold, status: 'halted' }, undefined, 'evt_wrong', 'not-the-secret');
    expect(wrong.statusCode).toBe(400);
    expect((await owner<{ status: string }[]>`select status from subscriptions where org_id = ${ORG}`)[0]?.status).toBe('active');
  });

  it('issues one invoice per charge, numbered for the financial year, with CGST + SGST inside the state, its PDF kept and the receipt mailed', async () => {
    const charge = { id: 'pay_Fake0002', amount: withGstMinor(2999).totalMinor, currency: 'INR', status: 'captured' };
    const sub = { id: subId, plan_id: PLAN_IDS.gold, status: 'active', customer_id: 'cust_Fake0001', current_start: PERIOD_START, current_end: PERIOD_END };
    const r = await deliver('subscription.charged', sub, charge, 'evt_charge_1');
    expect(r.statusCode, r.body).toBe(200);
    expect(r.json()).toEqual({ outcome: 'applied' });
    const [inv] = await owner<{ number: string; subtotal_minor: string; cgst_minor: string; sgst_minor: string; igst_minor: string; total_minor: string; place_of_supply: string; pdf_file_id: string }[]>`
      select number, subtotal_minor::text, cgst_minor::text, sgst_minor::text, igst_minor::text, total_minor::text, place_of_supply, pdf_file_id from invoices where org_id = ${ORG}`;
    expect(inv?.number).toBe(`CAI/${financialYear(new Date())}/0001`);
    expect(inv?.number.length).toBe(16);
    expect([inv?.subtotal_minor, inv?.cgst_minor, inv?.sgst_minor, inv?.igst_minor, inv?.total_minor]).toEqual(['299900', '26991', '26991', '0', '353882']);
    const [file] = await owner<{ storage_key: string; content_type: string }[]>`select storage_key, content_type from org_files where id = ${inv?.pdf_file_id ?? ''}::uuid`;
    expect(file?.content_type).toBe('application/pdf');
    const pdf = Buffer.from(await storage.get(file?.storage_key ?? ''));
    expect(pdf.subarray(0, 5).toString('latin1')).toBe('%PDF-');
    const [mail] = await owner<{ kind: string; to_email: string; subject: string; attachments: { fileId: string }[] }[]>`
      select kind, to_email, subject, attachments from mail_outbox where org_id = ${ORG} and kind = 'receipt'`;
    expect(mail).toMatchObject({ kind: 'receipt', to_email: 'owner@paying.test', subject: `Your Costume AI receipt — CAI/${financialYear(new Date())}/0001` });
    expect(mail?.attachments[0]?.fileId).toBe(inv?.pdf_file_id);
    const listed = (await call(app, 'GET', '/v1/billing/invoices')).json() as { invoices: { number: string; totalMinor: number }[] };
    expect(listed.invoices.map((i) => [i.number, i.totalMinor])).toEqual([[inv?.number, 353882]]);
    const download = await call(app, 'GET', `/v1/billing/invoices/${(listed.invoices[0] as { id?: string }).id ?? ''}/pdf`);
    expect(download.headers['content-type']).toBe('application/pdf');
  });

  it('a repeated delivery of the same event changes nothing, and a second charge gets the next number with IGST outside the state', async () => {
    const charge = { id: 'pay_Fake0002', amount: withGstMinor(2999).totalMinor, currency: 'INR', status: 'captured' };
    const sub = { id: subId, plan_id: PLAN_IDS.gold, status: 'active', current_start: PERIOD_START, current_end: PERIOD_END };
    expect((await deliver('subscription.charged', sub, charge, 'evt_charge_1')).json()).toEqual({ outcome: 'duplicate' });
    expect((await owner<{ n: number }[]>`select count(*)::int as n from invoices where org_id = ${ORG}`)[0]?.n).toBe(1);
    await call(app, 'PUT', '/v1/billing/profile', { legalName: 'Paying Co LLP', addressLine1: '3 MG Road', city: 'Bengaluru', state: '29', pin: '560001' });
    const second = await deliver('subscription.charged', sub, { ...charge, id: 'pay_Fake0003' }, 'evt_charge_2');
    expect(second.json()).toEqual({ outcome: 'applied' });
    const rows = await owner<{ number: string; cgst_minor: string; igst_minor: string; bill_to_gstin: string | null }[]>`
      select number, cgst_minor::text, igst_minor::text, bill_to_gstin from invoices where org_id = ${ORG} order by number`;
    expect(rows.map((r) => [r.number.slice(-4), r.cgst_minor, r.igst_minor])).toEqual([['0001', '26991', '0'], ['0002', '0', '53982']]);
    // The first invoice kept what it was issued with: its buyer's GSTIN is still on it.
    expect(rows[0]?.bill_to_gstin).toBe('27AAAPC5678K1Z2');
  });

  it('keeps a delivery for a subscription that is not ours as unmatched, and answers 200', async () => {
    const r = await deliver('subscription.activated', { id: 'sub_Stranger0001', plan_id: PLAN_IDS.plus, status: 'active' }, undefined, 'evt_stranger');
    expect(r.json()).toEqual({ outcome: 'unmatched' });
    expect((await owner<{ outcome: string; matched_org_id: string | null }[]>`select outcome, matched_org_id from billing_events where event_id = 'evt_stranger'`)[0]).toEqual({ outcome: 'unmatched', matched_org_id: null });
  });

  it('an upgrade applies now; a downgrade waits for the period’s end; a UPI subscription is refused in words', async () => {
    const up = await call(app, 'POST', '/v1/billing/change', { plan: 'platinum' });
    expect(up.statusCode, up.body).toBe(200);
    expect((up.json() as { change: string }).change).toBe('now');
    expect((await owner<{ plan: string }[]>`select plan from subscriptions where org_id = ${ORG}`)[0]?.plan).toBe('platinum');
    const down = await call(app, 'POST', '/v1/billing/change', { plan: 'plus' });
    expect((down.json() as { change: string }).change).toBe('period_end');
    expect((await owner<{ plan: string; scheduled_plan: string }[]>`select plan, scheduled_plan from subscriptions where org_id = ${ORG}`)[0]).toEqual({ plan: 'platinum', scheduled_plan: 'plus' });
    refusePatch = true;
    const upi = await call(app, 'POST', '/v1/billing/change', { plan: 'gold' });
    refusePatch = false;
    expect(upi.statusCode).toBe(409);
    expect((upi.json() as { message: string }).message).toContain('A subscription set up with UPI cannot be changed');
  });

  it('cancelling waits for the period’s end; halted payments put the studio on Starter, the free plan', async () => {
    const cancelled = await call(app, 'POST', '/v1/billing/cancel', {});
    expect(cancelled.statusCode, cancelled.body).toBe(200);
    expect((await owner<{ cancel: boolean; status: string }[]>`select cancel_at_period_end as cancel, status from subscriptions where org_id = ${ORG}`)[0]).toEqual({ cancel: true, status: 'active' });
    await deliver('subscription.halted', { id: subId, plan_id: PLAN_IDS.platinum, status: 'halted' }, undefined, 'evt_halted');
    // Sir's file (0192): a studio with no paid plan is on Starter. It was read-only before; now it keeps working within Starter.
    const usage = (await call(app, 'GET', '/v1/usage')).json() as { plan: { key: string }; readOnly: boolean; banner: { text: string } };
    expect(usage.plan.key).toBe('starter');
    expect(usage.readOnly).toBe(false);
    // The catalogue's name for platinum, seeded from sir's 10 December file.
    expect(usage.banner.text).toContain('Payments for your Production House plan stopped, so the studio is on Starter');
    expect((await owner<{ plan: string; rz: string | null }[]>`select plan, razorpay_subscription_id as rz from subscriptions where org_id = ${ORG}`)[0]).toEqual({ plan: 'starter', rz: subId });
    expect((await call(app, 'POST', '/v1/projects', { title: 'Within Starter' })).statusCode).toBe(201);
  });
});
