/**
 * SIR'S 14 DECEMBER INFLUENCERS (0212; routes/cms-influencers.ts).
 *
 * Pinned, each against the database:
 *   - an influencer is added with their channels and the campaign they applied to; followers are the channels' sum and
 *     engagement is weighted by followers; one address is one influencer; Approve / Decline decide a waiting application
 *     once; an edit keeps the decision while the campaign is unchanged;
 *   - scripts are Placeholder until written, Copy is never sent, Delete removes, a picture must have been uploaded;
 *   - his Send writes one brief, queues one mail per person, records WhatsApp as not connected, gives an attached coupon
 *     to each person with their own code, and that code is in their mail; Preview writes nothing;
 *   - coupons refuse his invalid shapes, pause and resume, and one on an order is kept;
 *   - conversions and commission are computed only from orders that carried a coupon: Confirmed, Pending and Refunded
 *     from the order's status, a failed payment is no sale, a shared code earns no one; Mark paid pays what is due once;
 *   - influencers are the Leads module and coupons Commerce: a role without them is refused and nothing changes; a
 *     team member given Registered influencers reaches influencers and not coupons;
 *   - the sidebar's figures.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const HOME = 'f5f5f5f5-f5f5-4f5f-8f5f-f5f5f5f5f5f5';
const BUYER = 'f6f6f6f6-f6f6-4f6f-8f6f-f6f6f6f6f6f6';

let app: FastifyInstance;
let owner: postgres.Sql;
const ids = { boss: '', support: '', finance: '', content: '', member: '', buyer: '' };
type Who = keyof typeof ids;
const as = (k: Who, method: 'GET' | 'POST' | 'PUT' | 'DELETE', url: string, payload?: Record<string, unknown>) => app.inject({
  method, url, ...(payload === undefined ? {} : { payload }),
  headers: { authorization: `Bearer ${app.jwt.sign({ sub: ids[k] })}`, 'x-org-id': k === 'buyer' ? BUYER : HOME },
});
const one = async (q: Promise<{ id: string }[]>): Promise<string> => (await q)[0]?.id ?? '';
const made = async (k: Who, url: string, payload: Record<string, unknown>): Promise<string> => {
  const r = await as(k, 'POST', url, payload);
  expect(r.statusCode, r.body).toBe(201);
  return (r.json() as { id: string }).id;
};
const count = async (q: Promise<{ n: string }[]>): Promise<number> => Number((await q)[0]?.n ?? '-1');
const audits = (action: string, target: string): Promise<number> =>
  count(owner<{ n: string }[]>`select count(*)::text as n from admin_audit where action = ${action} and target_id = ${target}`);

interface Card { id: string; ref: string; name: string; followers: number; er: number | null;
  channels: { platform: string; handle: string; followers: number; er: number }[];
  applied: { campaign: string; rate: number | null; status: string } | null; briefs: { subject: string }[] }
const cards = async (): Promise<Card[]> => {
  const r = await as('boss', 'GET', '/v1/admin/cms/influencers');
  expect(r.statusCode, r.body).toBe(200);
  return (r.json() as { influencers: Card[] }).influencers;
};
const card = async (id: string): Promise<Card> => {
  const c = (await cards()).find((x) => x.id === id);
  if (c === undefined) throw new Error(`influencer ${id} is not listed`);
  return c;
};

const PERSON = (name: string, email: string, extra: Record<string, unknown> = {}) => ({
  name, email, phone: '+91 98200 11111', city: 'Mumbai', country: 'India', niche: 'Costume history', payout: 'UPI', verified: true,
  channels: [{ platform: 'Instagram', handle: '@vesna_wears', followers: 30000, er: 5 }, { platform: 'YouTube', handle: 'vesnawears', followers: 10000, er: 1 }],
  ...extra,
});
const PAY = { fix: true, fixv: 8000, bon: false, bar: false, aff: true, affv: 10, cur: 'INR', terms: 'Net 15 after posting', methods: ['UPI'] };

const people = { vesna: '', dragutin: '', third: '' };

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  owner = postgres(OWNER_URL, { max: 2, onnotice: () => {} });
  app = await buildServer({ databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 2, storage: TEST_STORAGE, throttle: { trustedProxyHops: 0 } });
  await app.ready();
  await owner`insert into orgs (id, org_id, name) values (${HOME}, ${HOME}, 'Platform Home'), (${BUYER}, ${BUYER}, 'Buyer Home')`;
  ids.boss = await one(owner`insert into users (email, display_name, is_platform_admin) values ('boss@infl.test', 'Boss', true) returning id`);
  ids.support = await one(owner`insert into users (email, display_name, is_platform_admin, admin_role) values ('support@infl.test', 'Support', true, 'support') returning id`);
  ids.finance = await one(owner`insert into users (email, display_name, is_platform_admin, admin_role) values ('finance@infl.test', 'Finance', true, 'finance') returning id`);
  ids.content = await one(owner`insert into users (email, display_name, is_platform_admin, admin_role) values ('content@infl.test', 'Content', true, 'content_manager') returning id`);
  ids.member = await one(owner`insert into users (email, display_name, is_platform_admin, admin_role) values ('member@infl.test', 'Member', true, 'team') returning id`);
  ids.buyer = await one(owner`insert into users (email, display_name) values ('buyer@infl.test', 'Buyer') returning id`);
  await owner`insert into cms_team_profiles (email, role_title, sections, kyc_status, work_days, work_from, work_to, work_mode, salary_minor, payday, created_by, updated_by)
    values ('member@infl.test', 'Creator desk', ${['infl']}, 'pending', ${['Mon']}, '10:00', '18:00', 'Office', 0, '1st', ${ids.boss}::uuid, ${ids.boss}::uuid)`;
  for (const k of Object.keys(ids) as Who[]) await owner`insert into memberships (org_id, user_id, role) values (${k === 'buyer' ? BUYER : HOME}, ${ids[k]}::uuid, ${k === 'buyer' ? 'designer' : 'admin'})`;
});

afterAll(async () => {
  await app.close();
  await owner.end();
});

describe('Registered influencers', () => {
  it('adds an influencer with channels and an application; followers sum, engagement weighs by followers; one address is one person', async () => {
    people.vesna = await made('boss', '/v1/admin/cms/influencers', PERSON('Vesna Petrovic', 'vesna@creators.test', { application: { campaign: 'Festive lookbook reel', rate: 5000 } }));
    const c = await card(people.vesna);
    expect(c.ref).toMatch(/^IN-\d+$/);
    expect(c.followers).toBe(40000);
    // (5 × 30000 + 1 × 10000) / 40000 = 4.0
    expect(c.er).toBe(4);
    expect(c.channels.map((x) => x.platform)).toEqual(['Instagram', 'YouTube']);
    expect(c.applied).toMatchObject({ campaign: 'Festive lookbook reel', rate: 5000, status: 'pending' });
    expect(await audits('influencer.add', people.vesna)).toBe(1);

    const before = await count(owner<{ n: string }[]>`select count(*)::text as n from cms_influencers`);
    const twice = await as('boss', 'POST', '/v1/admin/cms/influencers', PERSON('Someone Else', 'VESNA@creators.test'));
    expect(twice.statusCode).toBe(400);
    expect((twice.json() as { error: string }).error).toBe('Another influencer already has that email address.');
    expect(await count(owner<{ n: string }[]>`select count(*)::text as n from cms_influencers`)).toBe(before);

    const bad = await as('boss', 'POST', '/v1/admin/cms/influencers', PERSON('Two Channels', 'two@creators.test', {
      channels: [{ platform: 'Instagram', handle: '@a', followers: 1, er: 1 }, { platform: 'Instagram', handle: '@b', followers: 2, er: 1 }] }));
    expect(bad.statusCode).toBe(400);
    expect((bad.json() as { error: string }).error).toBe('Each channel once: that one is listed twice.');
  });

  it('Approve decides a waiting application once; a role without Leads is refused and nothing changes', async () => {
    people.dragutin = await made('support', '/v1/admin/cms/influencers', PERSON('Dragutin Milosavljevic', 'dragutin@creators.test', { application: { campaign: 'Made to measure story', rate: null } }));
    const refused = await as('content', 'POST', `/v1/admin/cms/influencers/${people.dragutin}/decide`, { status: 'approved' });
    expect(refused.statusCode).toBe(403);
    expect((await card(people.dragutin)).applied?.status).toBe('pending');
    expect((await as('content', 'GET', '/v1/admin/cms/influencers')).statusCode).toBe(403);

    const ok = await as('support', 'POST', `/v1/admin/cms/influencers/${people.dragutin}/decide`, { status: 'approved' });
    expect(ok.statusCode, ok.body).toBe(200);
    expect((await card(people.dragutin)).applied?.status).toBe('approved');
    expect(await audits('influencer.approve', people.dragutin)).toBe(1);
    const again = await as('support', 'POST', `/v1/admin/cms/influencers/${people.dragutin}/decide`, { status: 'declined' });
    expect(again.statusCode).toBe(400);
    expect((await card(people.dragutin)).applied?.status).toBe('approved');
  });

  it('an edit keeps the decision while the campaign is unchanged, and a new campaign waits again', async () => {
    const same = await as('boss', 'PUT', `/v1/admin/cms/influencers/${people.dragutin}`, PERSON('Dragutin Milosavljevic', 'dragutin@creators.test', { city: 'Pune', application: { campaign: 'Made to measure story', rate: 7000 } }));
    expect(same.statusCode, same.body).toBe(200);
    expect((await card(people.dragutin)).applied).toMatchObject({ status: 'approved', rate: 7000 });
    await as('boss', 'PUT', `/v1/admin/cms/influencers/${people.dragutin}`, PERSON('Dragutin Milosavljevic', 'dragutin@creators.test', { application: { campaign: 'Period drama wardrobe tour', rate: 7000 } }));
    expect((await card(people.dragutin)).applied).toMatchObject({ campaign: 'Period drama wardrobe tour', status: 'pending' });
    expect(await audits('influencer.edit', people.dragutin)).toBe(2);
  });
});

interface Script { id: string; title: string; status: string; sent: number }
const scripts = async (): Promise<Script[]> => ((await as('boss', 'GET', '/v1/admin/cms/influencers/scripts')).json() as { scripts: Script[] }).scripts;

describe('Influencer scripts', () => {
  it('a script is a Placeholder until written; Copy is never sent; Delete removes it; a picture must be uploaded', async () => {
    const id = await made('boss', '/v1/admin/cms/influencers/scripts', { title: 'Festive lookbook reel', campaign: 'Festive lookbook reel', format: 'Instagram reel', postBy: null, body: '', images: [] });
    expect((await scripts()).find((s) => s.id === id)?.status).toBe('Placeholder');
    const w = await as('boss', 'PUT', `/v1/admin/cms/influencers/scripts/${id}`, { title: 'Festive lookbook reel', format: 'Instagram reel', postBy: '2026-12-30', body: 'Open on the dupatta.\n\nEnd on the code.', images: [] });
    expect(w.statusCode, w.body).toBe(200);
    expect((await scripts()).find((s) => s.id === id)?.status).toBe('Ready');

    const pic = await as('boss', 'PUT', `/v1/admin/cms/influencers/scripts/${id}`, { title: 'Festive lookbook reel', format: 'Instagram reel', body: 'x', images: [{ sha: 'a'.repeat(64), caption: 'Mood' }] });
    expect(pic.statusCode).toBe(400);
    expect((pic.json() as { error: string }).error).toBe('A reference picture was not uploaded.');

    const copy = await as('boss', 'POST', `/v1/admin/cms/influencers/scripts/${id}/copy`);
    expect(copy.statusCode, copy.body).toBe(201);
    const copyId = (copy.json() as { id: string }).id;
    expect((await scripts()).find((s) => s.id === copyId)).toMatchObject({ title: 'Festive lookbook reel (copy)', sent: 0 });
    expect((await as('boss', 'DELETE', `/v1/admin/cms/influencers/scripts/${copyId}`)).statusCode).toBe(200);
    expect((await scripts()).some((s) => s.id === copyId)).toBe(false);
    expect(await audits('influencer_script.delete', copyId)).toBe(1);
  });
});

interface Coupon { id: string; code: string; status: string; used: number; people: { id: string; name: string; code: string }[] }
const coupons = async (): Promise<Coupon[]> => ((await as('boss', 'GET', '/v1/admin/cms/coupons')).json() as { coupons: Coupon[] }).coupons;
const couponOf = async (id: string): Promise<Coupon> => {
  const c = (await coupons()).find((x) => x.id === id);
  if (c === undefined) throw new Error(`coupon ${id} is not listed`);
  return c;
};
const HOUR = 3600_000;
const COUPON = (code: string, extra: Record<string, unknown> = {}) => ({
  code, name: `${code} offer`, kind: 'pct', value: 20, min: 0, limit: 500, scope: 'Shop', comm: 10, personal: false,
  start: new Date(Date.now() - HOUR).toISOString(), end: new Date(Date.now() + 48 * HOUR).toISOString(), people: [], ...extra,
});

describe('his Send', () => {
  it('Preview writes nothing; Send writes one brief, a mail per person, WhatsApp as not connected, and gives the coupon with each person\'s code', async () => {
    const script = (await scripts()).find((s) => s.title === 'Festive lookbook reel');
    if (script === undefined) throw new Error('the script from the test above is missing');
    const coupon = await made('finance', '/v1/admin/cms/coupons', COUPON('STYLE20', { personal: true }));
    const outboxBefore = await count(owner<{ n: string }[]>`select count(*)::text as n from mail_outbox`);
    const send = { scripts: [script.id], people: [people.vesna, people.dragutin], subject: 'Creator brief from Costume AI Studio',
      message: 'Hi {name}, we liked your work.', pay: PAY, coupon, email: true, whatsapp: true };

    const preview = await as('boss', 'POST', '/v1/admin/cms/influencers/briefs/preview', send);
    expect(preview.statusCode, preview.body).toBe(200);
    const p = preview.json() as { to: string; text: string };
    expect(p.to).toBe('Vesna Petrovic');
    expect(p.text).toContain('Hi Vesna, we liked your work.');
    expect(p.text).toContain('Your coupon: STYLE20-VESNA');
    expect(p.text).toContain('Fixed fee per post: ₹8,000');
    expect((await couponOf(coupon)).people).toHaveLength(0);
    expect(await count(owner<{ n: string }[]>`select count(*)::text as n from mail_outbox`)).toBe(outboxBefore);

    const r = await as('boss', 'POST', '/v1/admin/cms/influencers/briefs', send);
    expect(r.statusCode, r.body).toBe(200);
    const sent = r.json() as { brief: string; sent: { queued: number; failed: number } };
    expect(sent.sent).toEqual({ queued: 2, failed: 2 });
    const mails = await owner<{ to_email: string; text_body: string }[]>`select to_email, text_body from mail_outbox where subject = 'Creator brief from Costume AI Studio' order by to_email`;
    expect(mails.map((m) => m.to_email)).toEqual(['dragutin@creators.test', 'vesna@creators.test']);
    expect(mails.find((m) => m.to_email === 'dragutin@creators.test')?.text_body).toContain('Your coupon: STYLE20-DRAGUTIN');
    expect(mails.find((m) => m.to_email === 'vesna@creators.test')?.text_body).toContain('Your coupon: STYLE20-VESNA');
    const wa = await owner<{ status: string; error: string | null }[]>`select status, error from cms_messages where channel = 'WhatsApp' and template = ${'Creator brief: Creator brief from Costume AI Studio'.slice(0, 80)}`;
    expect(wa).toHaveLength(2);
    expect(wa.every((m) => m.status === 'Failed' && (m.error ?? '').includes('not connected'))).toBe(true);

    expect((await couponOf(coupon)).people.map((x) => x.code).sort()).toEqual(['STYLE20-DRAGUTIN', 'STYLE20-VESNA']);
    const list = (await as('boss', 'GET', '/v1/admin/cms/influencers')).json() as { briefs: { id: string; count: number; scripts: string; pay: string }[] };
    expect(list.briefs.find((b) => b.id === sent.brief)).toMatchObject({ count: 2, scripts: 'Festive lookbook reel' });
    expect(list.briefs.find((b) => b.id === sent.brief)?.pay).toContain('coupon STYLE20');
    expect((await scripts()).find((s) => s.id === script.id)?.sent).toBe(2);
    expect((await card(people.vesna)).briefs.map((b) => b.subject)).toEqual(['Creator brief from Costume AI Studio']);
  });

  it('a Send with no payout option or no channel is refused, and nothing is written', async () => {
    const script = (await scripts()).find((s) => s.title === 'Festive lookbook reel');
    const briefs = await count(owner<{ n: string }[]>`select count(*)::text as n from cms_influencer_briefs`);
    const none = await as('boss', 'POST', '/v1/admin/cms/influencers/briefs', { scripts: [script?.id], people: [people.vesna], subject: 'S', pay: { ...PAY, fix: false, aff: false } });
    expect((none.json() as { error: string }).error).toBe('Choose at least one payout option.');
    const quiet = await as('boss', 'POST', '/v1/admin/cms/influencers/briefs', { scripts: [script?.id], people: [people.vesna], subject: 'S', pay: PAY, email: false, whatsapp: false });
    expect((quiet.json() as { error: string }).error).toBe('Choose email, WhatsApp or both.');
    expect(await count(owner<{ n: string }[]>`select count(*)::text as n from cms_influencer_briefs`)).toBe(briefs);
  });
});

describe('Influencer coupons', () => {
  it('refuses his invalid shapes; pauses and resumes; Scheduled and Expired by their dates', async () => {
    for (const [extra, error] of [
      [{ code: 'no' }, 'Code needs 3 to 20 letters, numbers, - or _.'],
      [{ value: 101 }, 'Check the discount value.'],
      [{ end: new Date(Date.now() - 2 * HOUR).toISOString() }, 'The end time must be after the start.'],
      [{ code: 'STYLE20' }, 'That code is already used.'],
    ] as const) {
      const r = await as('finance', 'POST', '/v1/admin/cms/coupons', COUPON('SHOP500', extra));
      expect(r.statusCode, JSON.stringify(extra)).toBe(400);
      expect((r.json() as { error: string }).error).toBe(error);
    }
    const id = await made('finance', '/v1/admin/cms/coupons', COUPON('SHOP500', { kind: 'flat', value: 500, min: 2999 }));
    expect((await couponOf(id)).status).toBe('Active');
    expect((await as('finance', 'POST', `/v1/admin/cms/coupons/${id}/pause`)).statusCode).toBe(200);
    expect((await couponOf(id)).status).toBe('Paused');
    await as('finance', 'POST', `/v1/admin/cms/coupons/${id}/resume`);
    expect((await couponOf(id)).status).toBe('Active');
    const later = await made('finance', '/v1/admin/cms/coupons', COUPON('M2M10', { start: new Date(Date.now() + 24 * HOUR).toISOString(), end: new Date(Date.now() + 72 * HOUR).toISOString() }));
    expect((await couponOf(later)).status).toBe('Scheduled');
    const gone = await made('finance', '/v1/admin/cms/coupons', COUPON('STUDIO25', { start: new Date(Date.now() - 72 * HOUR).toISOString(), end: new Date(Date.now() - 24 * HOUR).toISOString() }));
    expect((await couponOf(gone)).status).toBe('Expired');
    expect((await as('support', 'GET', '/v1/admin/cms/coupons')).statusCode).toBe(403);
    expect((await as('support', 'POST', `/v1/admin/cms/coupons/${id}/pause`)).statusCode).toBe(403);
    expect((await couponOf(id)).status).toBe('Active');
  });

  it('Email sends each person their own code; WhatsApp waits for a provider', async () => {
    const style = (await coupons()).find((c) => c.code === 'STYLE20');
    if (style === undefined) throw new Error('STYLE20 is missing');
    const r = await as('finance', 'POST', `/v1/admin/cms/coupons/${style.id}/email`, { subject: 'Your coupon', message: 'Thank you {name}.', email: true, whatsapp: true });
    expect(r.statusCode, r.body).toBe(200);
    expect((r.json() as { sent: { queued: number; failed: number; people: number } }).sent).toEqual({ queued: 2, failed: 2, people: 2 });
    const mail = await owner<{ text_body: string }[]>`select text_body from mail_outbox where subject = 'Your coupon' and to_email = 'vesna@creators.test'`;
    expect(mail).toHaveLength(1);
    expect(mail[0]?.text_body).toContain('Thank you Vesna.');
    expect(mail[0]?.text_body).toContain('Your coupon: STYLE20-VESNA');
  });
});

describe('Influencer conversions', () => {
  const order = async (status: 'paid' | 'pending' | 'refunded' | 'failed', amount: number): Promise<string> => one(owner`
    insert into cms_orders (org_id, user_id, customer_name, source, items, amount_minor, mode, status, deliver_to, paid_at, refunded_at, failed_at)
    values (${BUYER}, ${ids.buyer}::uuid, 'Buyer', 'shop', ${owner.json([{ name: 'Hand-block kurta', qty: 1, priceMinor: amount }])}, ${amount}, 'upi', ${status},
      '12 Hill Road, Bandra, Mumbai', ${status === 'paid' || status === 'refunded' ? new Date() : null}, ${status === 'refunded' ? new Date() : null},
      ${status === 'failed' ? new Date() : null}) returning id`);
  const carried = (orderId: string, coupon: string, influencer: string | null, code: string, discount: number) => owner`
    insert into cms_coupon_orders (order_id, coupon_id, influencer_id, code, discount_minor) values (${orderId}::uuid, ${coupon}::uuid, ${influencer}::uuid, ${code}, ${discount})`;
  interface Conv { id: string; coupon: string; influencerId: string | null; gross: number; disc: number; net: number; comm: number; status: string }
  interface Payout { id: string; earned: number; pending: number; paid: number; due: number }
  const read = async (): Promise<{ conversions: Conv[]; payouts: Payout[] }> => {
    const r = await as('finance', 'GET', '/v1/admin/cms/coupons/conversions');
    expect(r.statusCode, r.body).toBe(200);
    return r.json() as { conversions: Conv[]; payouts: Payout[] };
  };

  it('computes each conversion from its order: Confirmed, Pending, Refunded; a failed payment is no sale; a shared code earns no one', async () => {
    const style = (await coupons()).find((c) => c.code === 'STYLE20');
    const shared = (await coupons()).find((c) => c.code === 'SHOP500');
    if (style === undefined || shared === undefined) throw new Error('coupons from the tests above are missing');
    const o = { paid: await order('paid', 100000), pending: await order('pending', 50000), refunded: await order('refunded', 30000),
      failed: await order('failed', 20000), shared: await order('paid', 80000) };
    await carried(o.paid, style.id, people.vesna, 'STYLE20-VESNA', 25000);
    await carried(o.pending, style.id, people.vesna, 'STYLE20-VESNA', 12500);
    await carried(o.refunded, style.id, people.vesna, 'STYLE20-VESNA', 7500);
    await carried(o.failed, style.id, people.vesna, 'STYLE20-VESNA', 5000);
    await carried(o.shared, shared.id, null, 'SHOP500', 50000);

    const { conversions, payouts } = await read();
    const byId = new Map(conversions.map((c) => [c.id, c]));
    // Paid 1,000 rupees after a 250 discount: list price 1,250; commission 10% of what was paid.
    expect(byId.get(o.paid)).toMatchObject({ gross: 1250, disc: 250, net: 1000, comm: 100, status: 'Confirmed' });
    expect(byId.get(o.pending)).toMatchObject({ net: 500, comm: 50, status: 'Pending' });
    expect(byId.get(o.refunded)).toMatchObject({ comm: 0, status: 'Refunded' });
    expect(byId.has(o.failed)).toBe(false);
    expect(byId.get(o.shared)).toMatchObject({ influencerId: null, comm: 0, status: 'Confirmed' });
    expect(conversions).toHaveLength(4);
    expect(payouts.find((x) => x.id === people.vesna)).toEqual(expect.objectContaining({ earned: 100, pending: 50, paid: 0, due: 100 }));
    // Used counts the coupon's orders that were not refunded.
    expect((await couponOf(style.id)).used).toBe(2);

    const del = await as('finance', 'DELETE', `/v1/admin/cms/coupons/${style.id}`);
    expect(del.statusCode).toBe(400);
    expect((del.json() as { error: string }).error).toBe('This coupon is on orders, so it is kept. Pause it instead.');
    expect((await coupons()).some((c) => c.id === style.id)).toBe(true);
  });

  it('Mark paid pays what is due once, by the method they chose', async () => {
    const r = await as('finance', 'POST', `/v1/admin/cms/coupons/payouts/${people.vesna}`);
    expect(r.statusCode, r.body).toBe(200);
    expect((r.json() as { paid: number }).paid).toBe(100);
    const rows = await owner<{ amount_minor: string; method: string | null }[]>`select amount_minor::text, method from cms_influencer_payouts where influencer_id = ${people.vesna}::uuid`;
    expect(rows).toEqual([{ amount_minor: '10000', method: 'UPI' }]);
    expect((await read()).payouts.find((x) => x.id === people.vesna)).toEqual(expect.objectContaining({ paid: 100, due: 0 }));
    const again = await as('finance', 'POST', `/v1/admin/cms/coupons/payouts/${people.vesna}`);
    expect(again.statusCode).toBe(400);
    expect((again.json() as { error: string }).error).toBe('Nothing is due to Vesna Petrovic.');
    expect(await count(owner<{ n: string }[]>`select count(*)::text as n from cms_influencer_payouts`)).toBe(1);
    expect((await as('support', 'POST', `/v1/admin/cms/coupons/payouts/${people.dragutin}`)).statusCode).toBe(403);
  });
});

describe('who reaches what', () => {
  it('a team member given Registered influencers reaches influencers and not coupons', async () => {
    expect((await as('member', 'GET', '/v1/admin/cms/influencers')).statusCode).toBe(200);
    expect((await as('member', 'GET', '/v1/admin/cms/coupons')).statusCode).toBe(403);
    expect((await as('member', 'GET', '/v1/admin/cms/coupons/conversions')).statusCode).toBe(403);
    const counts = (await as('member', 'GET', '/v1/admin/cms/counts')).json() as { counts: Record<string, number> };
    expect(Object.keys(counts.counts)).toEqual(['infl']);
  });

  it('the sidebar figures: influencers, scripts, active coupons and conversions', async () => {
    const counts = ((await as('boss', 'GET', '/v1/admin/cms/counts')).json() as { counts: Record<string, number> }).counts;
    expect(counts['infl']).toBe(await count(owner<{ n: string }[]>`select count(*)::text as n from cms_influencers`));
    expect(counts['inscr']).toBe(1);
    // STYLE20 and SHOP500 are active; M2M10 is scheduled and STUDIO25 expired.
    expect(counts['incp']).toBe(2);
    expect(counts['incv']).toBe(4);
  });
});
