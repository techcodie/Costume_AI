/**
 * UPDATE 5 · PROMPT 11b — plans and the limits they hold (D14, D33).
 *
 * Pinned:
 *   - a new organisation is on a 14-day trial of the plus plan, made by 0128's
 *     trigger, and its banner says "Your Studio trial ends in 14 days" (the
 *     plan's name is the catalogue's since 0192, seeded from sir's file);
 *   - the meters are what the studio holds, equal to counts read here, and
 *     the same picture kept twice is counted once;
 *   - the limit is allowed and the next one refused: on Starter the second
 *     production is made and the third answers 402 with the sentence; Studio
 *     limits no productions (sir's "Unlimited projects");
 *   - storage and generations refuse the same way, before anything is kept
 *     or any model is asked; an image allowance is stated in credits;
 *   - a trial that has ended puts the studio on Starter, not read-only: the
 *     first request says so and moves the row, every write within Starter
 *     still works, what it holds is all still there, and only more than
 *     Starter allows is refused;
 *   - payments that stopped do the same, and keep the Razorpay id;
 *   - a role change that would take a team seat the plan and the seats
 *     bought do not have is refused, offering a seat; a viewer with no viewer
 *     seat takes a team seat; a studio over its seats loses nobody;
 *   - a student's own organisation is on the free Student plan, and
 *     `orgs.plan` follows the subscription.
 */
import { createHash, randomUUID } from 'node:crypto';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import { limitSentence } from '../src/billing/state.js';
import { ensureBucket } from '../src/storage.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const ORG = 'b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1';
const ENT = 'b2b2b2b2-b2b2-4b2b-8b2b-b2b2b2b2b2b2';
const LAPSED = 'b3b3b3b3-b3b3-4b3b-8b3b-b3b3b3b3b3b3';
const STOPPED = 'b4b4b4b4-b4b4-4b4b-8b4b-b4b4b4b4b4b4';
const SEATS = 'b5b5b5b5-b5b5-4b5b-8b5b-b5b5b5b5b5b5';

let app: FastifyInstance;
let owner: postgres.Sql;
const users: Record<string, string> = {};

const call = (org: string, method: 'GET' | 'POST' | 'PUT', url: string, payload?: Record<string, unknown>) => app.inject({
  method, url, headers: { authorization: `Bearer ${app.jwt.sign({ sub: users[org] ?? '' })}`, 'x-org-id': org }, ...(payload === undefined ? {} : { payload }),
});
const sha = (b: Uint8Array): string => createHash('sha256').update(b).digest('hex');

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  await ensureBucket(TEST_STORAGE);
  owner = postgres(OWNER_URL, { max: 2, onnotice: () => {} });
  for (const [org, name] of [[ORG, 'Limits Co'], [ENT, 'Enterprise Co'], [LAPSED, 'Lapsed Co'], [STOPPED, 'Stopped Co'], [SEATS, 'Seats Co']] as const) {
    await owner`insert into orgs (id, org_id, name) values (${org}, ${org}, ${name})`;
    const [u] = await owner<{ id: string }[]>`insert into users (email) values (${`owner-${name.split(' ')[0]?.toLowerCase()}@plans.test`}) returning id`;
    users[org] = u?.id ?? '';
    await owner`insert into memberships (org_id, user_id, role) values (${org}, ${users[org] ?? ''}::uuid, 'owner')`;
  }
  app = await buildServer({ databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 2, storage: TEST_STORAGE });
  await app.ready();
}, 60_000);

afterAll(async () => {
  await app?.close();
  await owner?.end({ timeout: 5 });
});

describe('a new organisation', () => {
  it('is on a 14-day Plus trial, made by the trigger, and the banner counts the days', async () => {
    const [sub] = await owner<{ plan: string; status: string; days: number }[]>`
      select plan, status, round(extract(epoch from trial_ends_at - now()) / 86400)::int as days from subscriptions where org_id = ${ORG}`;
    expect(sub).toEqual({ plan: 'plus', status: 'trialing', days: 14 });
    const usage = (await call(ORG, 'GET', '/v1/usage')).json() as { plan: { key: string }; status: string; trialDaysLeft: number; banner: { text: string } };
    expect(usage.plan.key).toBe('plus');
    expect(usage.status).toBe('trialing');
    expect(usage.trialDaysLeft).toBe(14);
    expect(usage.banner.text).toBe('Your Studio trial ends in 14 days');
  });

  it('counts days as the trial’s end says: three days and an hour left is four days', async () => {
    await owner`update subscriptions set trial_ends_at = now() + interval '3 days 1 hour' where org_id = ${ORG}`;
    const usage = (await call(ORG, 'GET', '/v1/usage')).json() as { trialDaysLeft: number; banner: { text: string; tone: string } };
    expect(usage.trialDaysLeft).toBe(4);
    expect(usage.banner.text).toBe('Your Studio trial ends in 4 days');
    await owner`update subscriptions set trial_ends_at = now() + interval '14 days' where org_id = ${ORG}`;
  });

  it('mirrors its plan on orgs.plan, and a student’s own organisation is on the free Student plan', async () => {
    expect((await owner<{ plan: string }[]>`select plan from orgs where id = ${ORG}`)[0]?.plan).toBe('plus');
    const [student] = await owner<{ id: string }[]>`insert into users (email, persona) values ('student@plans.test', 'student') returning id`;
    const [made] = await owner<{ org: string }[]>`select app.auth_create_org(${student?.id ?? ''}::uuid, 'My studies') as org`;
    const [sub] = await owner<{ plan: string; status: string; trial_ends_at: Date | null; mirrored: string }[]>`
      select s.plan, s.status, s.trial_ends_at, o.plan as mirrored from subscriptions s join orgs o on o.id = s.org_id where s.org_id = ${made?.org ?? ''}`;
    expect(sub).toEqual({ plan: 'student', status: 'active', trial_ends_at: null, mirrored: 'student' });
  });
});

describe('the meters', () => {
  it('equal the counts read here, and a picture kept twice takes its space once', async () => {
    const [p] = await owner<{ id: string }[]>`insert into projects (org_id, title) values (${ORG}, 'Meter One') returning id`;
    const bytes = new TextEncoder().encode(`meter-${randomUUID()}`);
    const key = `orgs/${ORG}/projects/org/${sha(bytes)}`;
    for (const name of ['a.png', 'b.png']) {
      await owner`insert into org_files (org_id, kind, storage_key, sha256, byte_size, content_type, original_name, created_by)
                  values (${ORG}, 'picture', ${key}, ${sha(bytes)}, ${bytes.length}, 'image/png', ${name}, ${users[ORG] ?? ''})`;
    }
    const usage = (await call(ORG, 'GET', '/v1/usage')).json() as { usage: { storageBytes: number; productions: number; scripts: number; generations: number } };
    const [counts] = await owner<{ productions: number; scripts: number }[]>`
      select (select count(*) from projects where org_id = ${ORG})::int as productions, (select count(*) from scripts where org_id = ${ORG})::int as scripts`;
    expect(usage.usage.productions).toBe(counts?.productions);
    expect(usage.usage.scripts).toBe(counts?.scripts);
    expect(usage.usage.storageBytes).toBe(bytes.length);
    expect(usage.usage.generations).toBe(0);
    await owner`delete from org_files where storage_key = ${key}`;
    await owner`delete from projects where id = ${p?.id ?? ''}`;
  });
});

describe('the limits hold', () => {
  it('on Starter the second production is made and the third is refused, with the sentence; on Studio none is refused', async () => {
    await owner`update subscriptions set plan = 'starter', status = 'active', trial_ends_at = null where org_id = ${ORG}`;
    for (let i = 1; i <= 2; i += 1) {
      const r = await call(ORG, 'POST', '/v1/projects', { title: `Production ${i}` });
      expect(r.statusCode, r.body).toBe(201);
    }
    const third = await call(ORG, 'POST', '/v1/projects', { title: 'Production 3' });
    expect(third.statusCode).toBe(402);
    const sentence = 'Your plan, Starter, allows 2 productions — you have 2. See Plans & pricing.';
    expect(third.json()).toEqual({ error: sentence, code: 'plan_limit', message: sentence });
    expect((await owner<{ n: number }[]>`select count(*)::int as n from projects where org_id = ${ORG}`)[0]?.n).toBe(2);
    // Back on a Studio trial: sir's Studio has unlimited projects.
    await owner`update subscriptions set plan = 'plus', status = 'trialing', trial_ends_at = now() + interval '14 days' where org_id = ${ORG}`;
    for (let i = 3; i <= 5; i += 1) expect((await call(ORG, 'POST', '/v1/projects', { title: `Production ${i}` })).statusCode).toBe(201);
  });

  it('states each plan’s allowance as sir’s file does', async () => {
    const plans = (await call(ORG, 'GET', '/v1/billing/plans')).json() as {
      plans: { key: string; limits: { seats: number | null; credits: number; storageGb: number; productions: number | null } }[];
      starter: { name: string; limits: { seats: number; credits: number; storageGb: number; productions: number } };
    };
    const facts = (k: string) => plans.plans.find((p) => p.key === k)?.limits;
    expect(plans.starter).toMatchObject({ name: 'Starter', limits: { seats: 1, credits: 20, storageGb: 5, productions: 2 } });
    expect(facts('plus')).toMatchObject({ seats: 5, credits: 150, storageGb: 20, productions: null });
    expect(facts('platinum')).toMatchObject({ seats: 25, credits: 1000, storageGb: 200, productions: null });
    // Gold, not in his file, keeps what it had and limits no seats.
    expect(facts('gold')).toMatchObject({ seats: null, credits: 2500, storageGb: 20, productions: 10 });
  });

  it('words every limit the same way, an image allowance in credits', () => {
    // The sentence takes the plan's name as the catalogue has it.
    expect(limitSentence('Gold', 'scripts', 50, '50')).toBe('Your plan, Gold, allows 50 scripts of your own — you have 50. See Plans & pricing.');
    expect(limitSentence('Studio', 'generations', 30, '150')).toBe('Your plan, Studio, allows 150 image credits a month (5 an image) — you have used 150, and the wallet has too few credits. Top up on Payments, or see Plans & pricing.');
    expect(limitSentence('Starter', 'storageGb', 5, '4.98 GB')).toBe('Your plan, Starter, allows 5 GB of storage — you have 4.98 GB. See Plans & pricing.');
  });

  it('refuses a file that would pass the storage limit before keeping it', async () => {
    await owner`update subscriptions set plan = 'enterprise', status = 'active', trial_ends_at = null,
                custom_limits = '{"storageGb": 0, "generations": 0, "scripts": 0, "productions": 0}' where org_id = ${ENT}`;
    const bytes = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...new TextEncoder().encode(`limit-${randomUUID()}`)]);
    const claim = { kind: 'picture', projectId: null, sha256: sha(bytes), byteSize: bytes.length, contentType: 'image/png', name: 'over.png' };
    const presigned = await call(ENT, 'POST', '/v1/files/presign', claim);
    expect(presigned.statusCode, presigned.body).toBe(200);
    expect((await fetch(presigned.json().uploadUrl as string, { method: 'PUT', body: bytes.slice().buffer })).ok).toBe(true);
    const r = await call(ENT, 'POST', '/v1/files/confirm', claim);
    expect(r.statusCode).toBe(402);
    expect((r.json() as { message: string }).message).toBe('Your plan, Enterprise, allows 0 GB of storage — you have 0.00 GB. See Plans & pricing.');
    expect((await owner<{ n: number }[]>`select count(*)::int as n from org_files where org_id = ${ENT}`)[0]?.n).toBe(0);
  });

  it('refuses a generation past the month’s allowance, with no wallet credits, before the image service is asked', async () => {
    await owner`insert into image_briefs (org_id, client_id, prompt, size, created_by) values (${ENT}, 'limit-brief', 'An ivory coat', '1024', ${users[ENT] ?? ''})`;
    const r = await call(ENT, 'POST', '/v1/image-briefs/limit-brief/generate', {});
    expect(r.statusCode).toBe(402);
    expect((r.json() as { message: string }).message).toBe('Your plan, Enterprise, allows 0 image credits a month (5 an image) — you have used 0, and the wallet has too few credits. Top up on Payments, or see Plans & pricing.');
    expect((await owner<{ n: number }[]>`select count(*)::int as n from usage_events where org_id = ${ENT} and kind = 'image'`)[0]?.n).toBe(0);
  });
});

describe('Starter, when a trial ends unpaid', () => {
  beforeAll(async () => {
    // Three productions held from the trial: more than Starter allows, and none of them goes anywhere.
    for (const title of ['Kept one', 'Kept two', 'Kept three']) await owner`insert into projects (org_id, title) values (${LAPSED}, ${title})`;
    await owner`update subscriptions set trial_ends_at = now() - interval '1 minute' where org_id = ${LAPSED}`;
  });

  it('the first request says so, and moves the studio to Starter; the next says where it is', async () => {
    const first = (await call(LAPSED, 'GET', '/v1/usage')).json() as { plan: { key: string; name: string }; status: string; readOnly: boolean; banner: { tone: string; text: string } };
    expect(first).toMatchObject({ plan: { key: 'starter', name: 'Starter' }, status: 'active', readOnly: false });
    expect(first.banner).toEqual({ tone: 'warn', text: 'Your Studio trial has ended, so the studio is on Starter, the free plan: everything it holds stays, and only making more than Starter allows is refused. Choose a plan to carry on. See Plans & pricing.' });
    const [row] = await owner<{ plan: string; status: string; trial_ends_at: Date | null; mirrored: string }[]>`
      select s.plan, s.status, s.trial_ends_at, o.plan as mirrored from subscriptions s join orgs o on o.id = s.org_id where s.org_id = ${LAPSED}`;
    expect(row).toEqual({ plan: 'starter', status: 'active', trial_ends_at: null, mirrored: 'starter' });
    const next = (await call(LAPSED, 'GET', '/v1/usage')).json() as { banner: { tone: string; text: string } };
    expect(next.banner.tone).toBe('info');
    expect(next.banner.text).toMatch(/^Your studio is on Starter, the free plan\./);
  });

  it('keeps everything it holds and every write Starter allows; only a third production is refused', async () => {
    const list = await call(LAPSED, 'GET', '/v1/projects');
    expect(list.statusCode).toBe(200);
    for (const title of ['Kept one', 'Kept two', 'Kept three']) expect(JSON.stringify(list.json())).toContain(title);
    const pref = await call(LAPSED, 'PUT', '/v1/me/preferences/ask.nudges', { value: false });
    expect(pref.statusCode, pref.body).toBe(200);
    const more = await call(LAPSED, 'POST', '/v1/projects', { title: 'After the trial' });
    expect(more.statusCode).toBe(402);
    expect((more.json() as { code: string; message: string })).toMatchObject({ code: 'plan_limit', message: 'Your plan, Starter, allows 2 productions — you have 3. See Plans & pricing.' });
    expect((await owner<{ n: number }[]>`select count(*)::int as n from projects where org_id = ${LAPSED}`)[0]?.n).toBe(3);
  });
});

describe('Starter, when payments stop', () => {
  it('a halted plan is Starter at the next request, and keeps its Razorpay id so a later payment still finds the studio', async () => {
    await owner`update subscriptions set plan = 'platinum', status = 'read_only', trial_ends_at = null, billing_cycle = 'monthly',
                razorpay_subscription_id = 'sub_StoppedPayments1' where org_id = ${STOPPED}`;
    const usage = (await call(STOPPED, 'GET', '/v1/usage')).json() as { plan: { key: string }; readOnly: boolean; paying: boolean; banner: { text: string } };
    expect(usage).toMatchObject({ plan: { key: 'starter' }, readOnly: false, paying: false });
    expect(usage.banner.text).toMatch(/^Payments for your Production House plan stopped, so the studio is on Starter/);
    const [row] = await owner<{ plan: string; status: string; cycle: string | null; rz: string | null }[]>`
      select plan, status, billing_cycle as cycle, razorpay_subscription_id as rz from subscriptions where org_id = ${STOPPED}`;
    expect(row).toEqual({ plan: 'starter', status: 'active', cycle: null, rz: 'sub_StoppedPayments1' });
    expect((await call(STOPPED, 'POST', '/v1/projects', { title: 'Still working' })).statusCode).toBe(201);
  });
});

describe('team seats', () => {
  const member = async (role: string, n: number): Promise<string> => {
    const [u] = await owner<{ id: string }[]>`insert into users (email) values (${`${role}-${n}@seats.test`}) returning id`;
    await owner`insert into memberships (org_id, user_id, role) values (${SEATS}, ${u?.id ?? ''}::uuid, ${role})`;
    return u?.id ?? '';
  };
  const seatsBought = async (seats: number, viewers: number): Promise<void> => {
    const [o] = await owner<{ id: string }[]>`
      insert into payment_orders (org_id, user_id, purpose, amount_minor, subtotal_minor, currency, razorpay_order_id, status, razorpay_payment_id, paid_at, extra_key, cycle)
      values (${SEATS}, ${users[SEATS] ?? ''}, 'addon', 35282, 29900, 'INR', ${`order_Seats${seats}${viewers}`}, 'paid', ${`pay_Seats${seats}${viewers}`}, now(),
              ${seats > 0 ? 'designer_seat' : 'viewer_seat'}, 'monthly') returning id`;
    await owner`insert into org_addons (org_id, extra_key, storage_gb, seats, viewers, cycle, starts_at, ends_at, payment_order_id)
                values (${SEATS}, ${seats > 0 ? 'designer_seat' : 'viewer_seat'}, 0, ${seats}, ${viewers}, 'monthly', now() - interval '1 minute', now() + interval '1 month', ${o?.id ?? ''})`;
  };

  it('on Starter (one seat) a viewer takes the one viewer seat bought, and making them a designer is refused, offering a designer seat', async () => {
    await owner`update subscriptions set plan = 'starter', status = 'active', trial_ends_at = null where org_id = ${SEATS}`;
    const viewer = await member('viewer', 1);
    // Over the plan before anything was bought: a viewer with no viewer seat takes a team seat, and nobody is removed.
    const over = (await call(SEATS, 'GET', '/v1/usage')).json() as { seats: { allowed: number; used: number; team: number; viewers: number; viewerSeats: number } };
    expect(over.seats).toEqual({ allowed: 1, viewerSeats: 0, team: 1, viewers: 1, used: 2 });
    await seatsBought(0, 1);
    const r = await call(SEATS, 'PUT', `/v1/org/people/${viewer}/role`, { role: 'designer' });
    expect(r.statusCode).toBe(402);
    const sentence = 'Your plan, Starter, has 1 team seat, and 1 is in use. Add a designer seat for ₹299 a month on Payments, or see Plans & pricing.';
    expect(r.json()).toEqual({ error: sentence, code: 'plan_limit', message: sentence });
    expect((await owner<{ role: string }[]>`select role from memberships where user_id = ${viewer}::uuid`)[0]?.role).toBe('viewer');
  });

  it('a designer seat bought lets the change through; a change that takes no more seats is never refused', async () => {
    await seatsBought(1, 0);
    const viewer = (await owner<{ id: string }[]>`select user_id as id from memberships where org_id = ${SEATS} and role = 'viewer'`)[0]?.id ?? '';
    expect((await call(SEATS, 'PUT', `/v1/org/people/${viewer}/role`, { role: 'designer' })).statusCode).toBe(200);
    // Two designers on two seats; a third made a viewer would take the viewer seat bought.
    const third = await member('designer', 3);
    const used = (await call(SEATS, 'GET', '/v1/usage')).json() as { seats: { allowed: number; used: number } };
    expect(used.seats).toMatchObject({ allowed: 2, used: 3 });
    expect((await call(SEATS, 'PUT', `/v1/org/people/${third}/role`, { role: 'viewer' })).statusCode).toBe(200);
    expect((await call(SEATS, 'PUT', `/v1/org/people/${third}/role`, { role: 'admin' })).statusCode).toBe(402);
  });

  it('a guest made a team member takes a seat like anyone else: refused past the seats, let through once one is bought, never straight to admin', async () => {
    const guest = await member('guest', 4);
    const before = (await call(SEATS, 'GET', '/v1/usage')).json() as { seats: { allowed: number; used: number } };
    expect(before.seats).toMatchObject({ allowed: 2, used: 2 });
    expect((await call(SEATS, 'PUT', `/v1/org/people/${guest}/role`, { role: 'admin' })).statusCode).toBe(400);
    expect((await call(SEATS, 'PUT', `/v1/org/people/${guest}/role`, { role: 'designer' })).statusCode).toBe(402);
    expect((await owner<{ role: string }[]>`select role from memberships where user_id = ${guest}::uuid`)[0]?.role).toBe('guest');
    await seatsBought(2, 0);
    expect((await call(SEATS, 'PUT', `/v1/org/people/${guest}/role`, { role: 'designer' })).statusCode).toBe(200);
    expect((await owner<{ role: string }[]>`select role from memberships where user_id = ${guest}::uuid`)[0]?.role).toBe('designer');
    const after = (await call(SEATS, 'GET', '/v1/usage')).json() as { seats: { allowed: number; used: number } };
    expect(after.seats).toMatchObject({ allowed: 4, used: 3 });
  });
});
