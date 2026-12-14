/**
 * SIR'S MARKETING (0215; routes/cms-marketing.ts; marketing/welcome.ts).
 *
 * Pinned:
 *   - a campaign goes out through the existing mail outbox, one mail per
 *     person, each carrying its own working unsubscribe link, and one line
 *     per person in Messaging History naming the campaign; one audit row;
 *   - a scheduled campaign waits in the outbox until its time;
 *   - the unsubscribe link works with no session, the address leaves every
 *     later audience, and campaign mail still waiting for it is cancelled;
 *   - the welcome emails are sent at their real moments — sign-up, a
 *     newsletter subscription, a studio becoming a paid membership — only
 *     while switched On, and never by hand;
 *   - a WhatsApp campaign is saved and can never be sent (no provider);
 *   - a CSV list import counts its bad, repeated and on-platform rows;
 *   - an admin whose role lacks Messaging is refused by the API.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import { readRazorpayConfig, signWebhook } from '../src/billing/razorpay.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const WEBHOOK_SECRET = 'fake-razorpay-webhook-secret-0123456789';
const PLAN_PLUS = 'plan_FakePlus0001';
const HOME = 'e1e1e1e1-e1e1-4e1e-8e1e-e1e1e1e1e1e1';
const OTHER = 'e2e2e2e2-e2e2-4e2e-8e2e-e2e2e2e2e2e2';
const PASSWORD = 'pleated organza hem 42';

let app: FastifyInstance;
let owner: postgres.Sql;
let clock = Date.now();
type Who = 'boss' | 'analyst' | 'tailor' | 'designer';
const ids: Record<Who, string> = { boss: '', analyst: '', tailor: '', designer: '' };
const orgOf: Record<Who, string> = { boss: HOME, analyst: HOME, tailor: OTHER, designer: OTHER };
const as = (k: Who, method: 'GET' | 'POST' | 'PUT' | 'DELETE', url: string, payload?: Record<string, unknown>) => app.inject({
  method, url, headers: { authorization: `Bearer ${app.jwt.sign({ sub: ids[k] })}`, 'x-org-id': orgOf[k] }, ...(payload === undefined ? {} : { payload }),
});
const DESIGNERS = { groups: ['Users'], roles: ['Costume designer'] };

interface Mail { id: string; to_email: string; subject: string; html_body: string | null; status: string; next_attempt_at: Date; last_error: string | null }
const mailsTo = (email: string) => owner<Mail[]>`select id, to_email, subject, html_body, status, next_attempt_at, last_error from mail_outbox where to_email = ${email} order by created_at, id`;
const tokenIn = (html: string | null): string => /\/unsubscribe\?t=([0-9a-f]{32})/.exec(html ?? '')?.[1] ?? '';

async function draft(payload: Record<string, unknown>): Promise<string> {
  const r = await as('boss', 'POST', '/v1/admin/cms/marketing/campaigns', payload);
  expect(r.statusCode, r.body).toBe(201);
  return (r.json() as { id: string }).id;
}

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  owner = postgres(OWNER_URL, { max: 2, onnotice: () => {} });
  await owner`insert into orgs (id, org_id, name) values (${HOME}, ${HOME}, 'Platform Home'), (${OTHER}, ${OTHER}, 'A Workshop')`;
  for (const [k, admin, persona, city] of [['boss', true, null, null], ['analyst', true, null, null],
    ['tailor', false, 'tailor', 'Pune'], ['designer', false, 'designer', 'Mumbai']] as const) {
    ids[k] = (await owner<{ id: string }[]>`insert into users (email, display_name, is_platform_admin, persona, city)
      values (${`${k}@mk.test`}, ${`Person ${k}`}, ${admin}, ${persona}, ${city}) returning id`)[0]?.id ?? '';
    // The workshop has one owner, the tailor, so a webhook about its subscription acts as the tailor.
    await owner`insert into memberships (org_id, user_id, role) values (${orgOf[k]}, ${ids[k]}::uuid, ${k === 'designer' ? 'admin' : 'owner'})`;
  }
  await owner`update users set admin_role = 'analyst' where id = ${ids.analyst}`;
  const razorpay = readRazorpayConfig({
    RAZORPAY_KEY_ID: 'rzp_test_FakeKey0001', RAZORPAY_KEY_SECRET: 'fake-razorpay-key-secret-0123456789', RAZORPAY_WEBHOOK_SECRET: WEBHOOK_SECRET,
    RAZORPAY_PLAN_PLUS: PLAN_PLUS, RAZORPAY_PLAN_GOLD: 'plan_FakeGold0001', RAZORPAY_PLAN_PLATINUM: 'plan_FakePlat0001',
    // Never called: a webhook carries the subscription it is about.
    RAZORPAY_API_BASE: 'http://127.0.0.1:9', RAZORPAY_CHECKOUT_URL: 'http://127.0.0.1:9/v1/checkout.js',
  });
  if (razorpay === null) throw new Error('the test Razorpay configuration was read as not set up');
  app = await buildServer({
    databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 2, storage: TEST_STORAGE, throttle: { trustedProxyHops: 0 },
    publicUrl: 'https://studio.example', razorpay, now: () => clock,
  });
  await app.ready();
}, 120_000);

afterAll(async () => {
  await app?.close();
  await owner?.end({ timeout: 5 });
});

describe('templates and audiences', () => {
  it('his Plain letter is the one seeded template; saving a designed one is audited', async () => {
    const list = ((await as('boss', 'GET', '/v1/admin/cms/marketing/templates')).json() as { templates: { name: string }[] }).templates;
    expect(list.map((t) => t.name)).toEqual(['Plain letter']);
    const r = await as('boss', 'POST', '/v1/admin/cms/marketing/templates', { name: 'December letter', kind: 'newsletter', html: '<p>Hi {name}</p>', design: { blocks: [] } });
    expect(r.statusCode, r.body).toBe(201);
    const id = (r.json() as { id: string }).id;
    const [a] = await owner<{ action: string }[]>`select action from admin_audit where target_id = ${id}`;
    expect(a?.action).toBe('email_template.add');
  });

  it('an audience counts real people by role and city, and refuses a group it does not offer', async () => {
    const count = async (spec: Record<string, unknown>) => (await as('boss', 'POST', '/v1/admin/cms/marketing/audience/count', { spec })).json() as { n: number; cities: string[] };
    expect((await count(DESIGNERS)).n).toBe(1);
    expect((await count({ groups: ['Users'], cities: ['pune'] })).n).toBe(1);
    expect((await count({ groups: ['Users'] })).n).toBe(4);
    expect((await count({ groups: ['Tailor workshops'] })).n).toBe(1);
    expect((await count({ groups: [] })).n).toBe(0);
    expect((await count(DESIGNERS)).cities.sort()).toEqual(['Mumbai', 'Pune']);
    const who = (await as('boss', 'POST', '/v1/admin/cms/marketing/audience/people', { spec: { groups: ['Users'], roles: ['Tailor'] } })).json() as { people: { name: string; email: string }[] };
    expect(who.people.map((p) => p.email)).toEqual(['tailor@mk.test']);
    const bad = await as('boss', 'POST', '/v1/admin/cms/marketing/audience/count', { spec: { groups: ['Brands'] } });
    expect(bad.statusCode).toBe(400);
  });

  it('a CSV list counts its bad, repeated and on-platform rows; deleting it takes the contacts only it brought', async () => {
    const r = await as('boss', 'POST', '/v1/admin/cms/marketing/lists', { name: 'Fair visitors', source: 'csv', rows: [
      { name: 'Vesna', email: 'vesna@fair.test', city: 'Goa' }, { email: 'VESNA@fair.test' }, { email: 'not an address' }, { email: 'tailor@mk.test' },
    ] });
    expect(r.statusCode, r.body).toBe(201);
    const v = r.json() as { id: string; rows: number; bad: number; dup: number; exist: number };
    expect([v.rows, v.bad, v.dup, v.exist]).toEqual([2, 1, 1, 1]);
    const people = (await as('boss', 'POST', '/v1/admin/cms/marketing/audience/people', { spec: { groups: [], lists: [v.id] } })).json() as { people: { email: string; city: string | null }[] };
    expect(people.people.map((p) => [p.email, p.city])).toEqual([['tailor@mk.test', null], ['vesna@fair.test', 'Goa']]);
    expect((await as('boss', 'DELETE', `/v1/admin/cms/marketing/lists/${v.id}`)).statusCode).toBe(200);
    expect((await owner`select 1 from marketing_contacts where email = 'vesna@fair.test'`).length).toBe(0);
    expect((await owner`select 1 from marketing_contacts where email = 'tailor@mk.test'`).length).toBe(1);
  });
});

describe('sending a campaign', () => {
  it('one mail per person through the outbox, each with its own unsubscribe link, History naming the campaign, one audit row', async () => {
    const picture = `/api/cms-image/${'a'.repeat(64)}`;
    const id = await draft({ type: 'newsletter', name: 'December news', subject: 'News for {name}', html: `<p>Hello {name} in {city}</p><img src="${picture}">`, audience: DESIGNERS });
    const before = Number((await owner<{ n: string }[]>`select count(*)::text as n from admin_audit`)[0]?.n);
    const r = await as('boss', 'POST', `/v1/admin/cms/marketing/campaigns/${id}/send`, {});
    expect(r.statusCode, r.body).toBe(200);
    expect(r.json()).toEqual({ people: 1, scheduled: false, at: null });
    const [m] = await mailsTo('designer@mk.test');
    expect(m?.subject).toBe('News for Person designer');
    expect(m?.html_body).toContain('Hello Person designer in Mumbai');
    // A picture from the email designer is made whole: a mail program has no site to resolve /api/… against.
    expect(m?.html_body).toContain(`src="https://studio.example${picture}"`);
    expect(tokenIn(m?.html_body ?? null)).toMatch(/^[0-9a-f]{32}$/);
    const [h] = await owner<{ campaign_id: string; status: string; to_address: string }[]>`select campaign_id, status, to_address from cms_messages where mail_id = ${m?.id ?? ''}::uuid`;
    expect(h).toEqual({ campaign_id: id, status: 'Queued', to_address: 'designer@mk.test' });
    expect(Number((await owner<{ n: string }[]>`select count(*)::text as n from admin_audit`)[0]?.n)).toBe(before + 1);
    const c = ((await as('boss', 'GET', `/v1/admin/cms/marketing/campaigns/${id}`)).json() as { campaign: { status: string; count: number; messages: number } }).campaign;
    expect([c.status, c.count, c.messages]).toEqual(['Sent', 1, 1]);
    // A sent campaign is kept as it went out.
    const edit = await as('boss', 'PUT', `/v1/admin/cms/marketing/campaigns/${id}`, { type: 'newsletter', name: 'Changed', subject: 'x', html: '<p>x</p>' });
    expect(edit.statusCode).toBe(400);
    expect((await as('boss', 'DELETE', `/v1/admin/cms/marketing/campaigns/${id}`)).statusCode).toBe(400);
  });

  it('a scheduled campaign waits in the outbox until its time', async () => {
    const id = await draft({ type: 'promo', name: 'Offer', subject: 'An offer', html: '<p>Hi</p>', audience: DESIGNERS });
    const at = new Date(Date.now() + 3 * 86_400_000).toISOString();
    const r = await as('boss', 'POST', `/v1/admin/cms/marketing/campaigns/${id}/send`, { at });
    expect(r.json()).toEqual({ people: 1, scheduled: true, at });
    const waiting = (await mailsTo('designer@mk.test')).filter((m) => m.subject === 'An offer');
    expect(waiting.map((m) => [m.status, m.next_attempt_at.toISOString()])).toEqual([['queued', at]]);
    const c = ((await as('boss', 'GET', `/v1/admin/cms/marketing/campaigns/${id}`)).json() as { campaign: { status: string } }).campaign;
    expect(c.status).toBe('Scheduled');
  });

  it('nobody to send to is refused, and a WhatsApp campaign is saved but never sent', async () => {
    const empty = await draft({ type: 'newsletter', name: 'Nobody', subject: 'x', html: '<p>x</p>', audience: { groups: [] } });
    expect((await as('boss', 'POST', `/v1/admin/cms/marketing/campaigns/${empty}/send`, {})).json()).toEqual({ error: 'Pick who to send to first' });
    const wa = await draft({ ch: 'whatsapp', name: 'Fitting reminder', msg: 'Hi {name}, fittings are on Monday.', audience: DESIGNERS });
    const r = await as('boss', 'POST', `/v1/admin/cms/marketing/campaigns/${wa}/send`, {});
    expect(r.statusCode).toBe(400);
    expect(r.json()).toEqual({ error: 'WhatsApp is not connected yet, so a WhatsApp campaign cannot be sent.' });
    const c = ((await as('boss', 'GET', `/v1/admin/cms/marketing/campaigns/${wa}`)).json() as { campaign: { ch: string; status: string; msg: string } }).campaign;
    expect([c.ch, c.status, c.msg]).toEqual(['whatsapp', 'Draft', 'Hi {name}, fittings are on Monday.']);
  });
});

describe('the unsubscribe link', () => {
  it('works with no session; the address leaves later audiences and its waiting campaign mail is cancelled', async () => {
    const [first] = await mailsTo('designer@mk.test');
    const token = tokenIn(first?.html_body ?? null);
    const view = await app.inject({ method: 'GET', url: `/v1/marketing/unsubscribe/${token}` });
    expect(view.statusCode, view.body).toBe(200);
    expect(view.json()).toEqual({ email: 'de…@mk.test', state: 'not_subscribed' });
    const off = await app.inject({ method: 'POST', url: `/v1/marketing/unsubscribe/${token}`, payload: { on: false } });
    expect(off.json()).toEqual({ state: 'unsubscribed' });
    const offer = (await mailsTo('designer@mk.test')).filter((m) => m.subject === 'An offer');
    expect(offer.map((m) => [m.status, m.last_error])).toEqual([['failed', 'This address unsubscribed before the mail went out.']]);
    expect(((await as('boss', 'POST', '/v1/admin/cms/marketing/audience/count', { spec: DESIGNERS })).json() as { n: number }).n).toBe(0);
    expect((await app.inject({ method: 'GET', url: `/v1/marketing/unsubscribe/${'f'.repeat(32)}` })).statusCode).toBe(404);
    // Only a token-shaped path is public: anything else asks for a session like every other route.
    expect((await app.inject({ method: 'POST', url: '/v1/marketing/unsubscribe/not-a-token', payload: { on: false } })).statusCode).toBe(401);
  });
});

describe('welcome emails at their moments', () => {
  const signup = (email: string) => {
    clock += 120_000;
    return app.inject({ method: 'POST', url: '/v1/auth/signup', payload: {
      persona: 'designer', name: 'Ira Sen', email, password: PASSWORD, answers: { studio: 'Studio Nila', years: '6–10', specialisation: ['Period'] },
    } });
  };
  const welcomes = async (email: string, subject: string) => (await mailsTo(email)).filter((m) => m.subject === subject);
  let joining = '';

  it('joining: sent at sign-up only while it is On, never by hand, and stopped by Off', async () => {
    joining = await draft({ type: 'welcome', wcat: 'joining', name: 'Welcome aboard', subject: 'Welcome, {name}', html: '<p>Welcome {name}</p>' });
    expect((await as('boss', 'POST', `/v1/admin/cms/marketing/campaigns/${joining}/send`, {})).statusCode).toBe(400);
    expect((await signup('first@join.test')).statusCode).toBe(201);
    expect(await welcomes('first@join.test', 'Welcome, Ira Sen')).toHaveLength(0);

    expect((await as('boss', 'POST', `/v1/admin/cms/marketing/campaigns/${joining}/welcome`, { on: true })).json()).toEqual({ on: true });
    expect((await signup('second@join.test')).statusCode).toBe(201);
    const sent = await welcomes('second@join.test', 'Welcome, Ira Sen');
    expect(sent).toHaveLength(1);
    expect(sent[0]?.html_body).toContain('Welcome Ira Sen');
    const [h] = await owner<{ campaign_id: string }[]>`select campaign_id from cms_messages where mail_id = ${sent[0]?.id ?? ''}::uuid`;
    expect(h?.campaign_id).toBe(joining);

    await as('boss', 'POST', `/v1/admin/cms/marketing/campaigns/${joining}/welcome`, { on: false });
    expect((await signup('third@join.test')).statusCode).toBe(201);
    expect(await welcomes('third@join.test', 'Welcome, Ira Sen')).toHaveLength(0);
  });

  it('subscribing: a fresh subscription from Settings gets it once', async () => {
    const id = await draft({ type: 'welcome', wcat: 'subscribing', name: 'Thanks for subscribing', subject: 'You are subscribed', html: '<p>Thanks</p>' });
    await as('boss', 'POST', `/v1/admin/cms/marketing/campaigns/${id}/welcome`, { on: true });
    const on = await as('designer', 'PUT', '/v1/me/newsletter', { on: true });
    expect(on.json()).toEqual({ state: 'subscribed', welcomed: true });
    expect((await as('designer', 'PUT', '/v1/me/newsletter', { on: true })).json()).toEqual({ state: 'subscribed', welcomed: false });
    expect((await as('designer', 'GET', '/v1/me/newsletter')).json()).toEqual({ state: 'subscribed' });
    expect(await welcomes('designer@mk.test', 'You are subscribed')).toHaveLength(1);
    expect(((await as('boss', 'POST', '/v1/admin/cms/marketing/audience/count', { spec: { ...DESIGNERS, sub: 'sub' } })).json() as { n: number }).n).toBe(1);
  });

  it('paid: sent when the studio becomes a paid membership, not again on the next charge', async () => {
    const id = await draft({ type: 'welcome', wcat: 'paid', name: 'Thank you for joining Plus', subject: 'Your membership is active', html: '<p>Thank you</p>' });
    await as('boss', 'POST', `/v1/admin/cms/marketing/campaigns/${id}/welcome`, { on: true });
    await owner`insert into subscriptions (org_id, plan, status, trial_ends_at, razorpay_subscription_id)
      values (${OTHER}, 'plus', 'trialing', now() + interval '14 days', 'sub_MkTest0001')
      on conflict (org_id) do update set plan = 'plus', status = 'trialing', trial_ends_at = now() + interval '14 days', razorpay_subscription_id = 'sub_MkTest0001'`;
    const deliver = (event: string) => {
      const body = JSON.stringify({ entity: 'event', event, contains: ['subscription'], created_at: Math.floor(Date.now() / 1000),
        payload: { subscription: { entity: { entity: 'subscription', id: 'sub_MkTest0001', plan_id: PLAN_PLUS, status: 'active' } } } });
      return app.inject({ method: 'POST', url: '/v1/billing/webhooks/razorpay', payload: body, headers: {
        'content-type': 'application/json', 'x-razorpay-signature': signWebhook(body, WEBHOOK_SECRET), 'x-razorpay-event-id': `evt_${Math.random().toString(36).slice(2)}` } });
    };
    expect((await deliver('subscription.activated')).json()).toEqual({ outcome: 'applied' });
    // The tailor owns the studio: the webhook acts as its owner.
    expect(await welcomes('tailor@mk.test', 'Your membership is active')).toHaveLength(1);
    expect((await deliver('subscription.updated')).json()).toEqual({ outcome: 'applied' });
    expect(await welcomes('tailor@mk.test', 'Your membership is active')).toHaveLength(1);
  });
});

describe('who may', () => {
  it('an admin whose role lacks Messaging is refused by the API', async () => {
    const r = await as('analyst', 'GET', '/v1/admin/cms/marketing/campaigns');
    expect(r.statusCode).toBe(403);
    expect(r.json()).toEqual({ error: 'Your admin role does not include Messaging.' });
    expect((await as('analyst', 'POST', '/v1/admin/cms/marketing/campaigns', { type: 'newsletter', name: 'x' })).statusCode).toBe(403);
  });

  it('a studio member who is not an admin is refused too', async () => {
    expect((await as('designer', 'GET', '/v1/admin/cms/marketing/overview')).statusCode).toBe(403);
  });
});

describe('the sidebar’s figures under Email marketing (0226)', () => {
  it('each kind sir’s sub-list names is counted, and they add up to Email marketing’s own figure', async () => {
    await draft({ type: 'newsletter', name: 'Figures: news', subject: 'n', html: '<p>n</p>', audience: DESIGNERS });
    await draft({ type: 'promo', name: 'Figures: offer', subject: 'p', html: '<p>p</p>', audience: DESIGNERS });
    await draft({ type: 'welcome', wcat: 'joining', name: 'Figures: joining', subject: 'j', html: '<p>j</p>' });
    await draft({ type: 'welcome', wcat: 'subscribing', name: 'Figures: subscribing', subject: 's', html: '<p>s</p>' });
    await draft({ type: 'welcome', wcat: 'non', name: 'Figures: not subscribing', subject: 'x', html: '<p>x</p>' });
    const r = await as('boss', 'GET', '/v1/admin/cms/counts');
    expect(r.statusCode, r.body).toBe(200);
    const c = (r.json() as { counts: Record<string, number> }).counts;
    const n = async (where: { type?: string; wfor?: string }): Promise<number> => Number((await owner<{ n: string }[]>`
      select count(*)::text as n from marketing_campaigns where channel = 'email'
        and (${where.type ?? null}::text is null or type = ${where.type ?? null})
        and (${where.wfor ?? null}::text is null or welcome_for = ${where.wfor ?? null})`)[0]?.n);
    const want = {
      'mkemail': await n({}),
      'mkemail.newsletter': await n({ type: 'newsletter' }),
      'mkemail.promo': await n({ type: 'promo' }),
      'mkemail.welcome': await n({ type: 'welcome' }),
      'mkemail.welcome:joining': await n({ type: 'welcome', wfor: 'joining' }),
      'mkemail.welcome:subscribing': await n({ type: 'welcome', wfor: 'subscribing' }),
      'mkemail.welcome:non': await n({ type: 'welcome', wfor: 'non' }),
    };
    // Not vacuous: every kind has at least the one drafted above.
    for (const v of Object.values(want)) expect(v).toBeGreaterThan(0);
    expect(Object.fromEntries(Object.keys(want).map((k) => [k, c[k]]))).toEqual(want);
    expect(want['mkemail']).toBe(want['mkemail.newsletter'] + want['mkemail.promo'] + want['mkemail.welcome']);
  });
});
