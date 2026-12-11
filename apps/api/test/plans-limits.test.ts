/**
 * UPDATE 5 · PROMPT 11b — plans and the limits they hold (D14, D33).
 *
 * Pinned:
 *   - a new organisation is on a 14-day trial of the plus plan, made by 0128's
 *     trigger, and its banner says "Your Studio trial ends in 14 days" (the
 *     plan's name is the catalogue's since 0192, seeded from sir's file);
 *   - the meters are what the studio holds, equal to counts read here, and
 *     the same picture kept twice is counted once;
 *   - the limit is allowed and the next one refused: on Plus the fourth
 *     production is made and the fifth answers 402 with the sentence;
 *   - storage and generations refuse the same way, before anything is kept
 *     or any model is asked;
 *   - a trial that has ended makes the studio read-only: a write answers 402,
 *     a read and the person's own account still work, and the status is
 *     brought up to date;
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
  for (const [org, name] of [[ORG, 'Limits Co'], [ENT, 'Enterprise Co'], [LAPSED, 'Lapsed Co']] as const) {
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
  it('on Plus the fourth production is made and the fifth is refused, with the sentence', async () => {
    for (let i = 1; i <= 4; i += 1) {
      const r = await call(ORG, 'POST', '/v1/projects', { title: `Production ${i}` });
      expect(r.statusCode, r.body).toBe(201);
    }
    const fifth = await call(ORG, 'POST', '/v1/projects', { title: 'Production 5' });
    expect(fifth.statusCode).toBe(402);
    const sentence = 'Your plan, Studio, allows 4 productions — you have 4. See Plans & pricing.';
    expect(fifth.json()).toEqual({ error: sentence, code: 'plan_limit', message: sentence });
    expect((await owner<{ n: number }[]>`select count(*)::int as n from projects where org_id = ${ORG}`)[0]?.n).toBe(4);
  });

  it('words every limit the same way', () => {
    // The sentence takes the plan's name as the catalogue has it.
    expect(limitSentence('Studio', 'scripts', 20, '20')).toBe('Your plan, Studio, allows 20 scripts of your own — you have 20. See Plans & pricing.');
    expect(limitSentence('Gold', 'generations', 500, '500')).toBe('Your plan, Gold, allows 500 image generations a month — you have 500. See Plans & pricing.');
    expect(limitSentence('Studio', 'storageGb', 1, '0.98 GB')).toBe('Your plan, Studio, allows 1 GB of storage — you have 0.98 GB. See Plans & pricing.');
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

  it('refuses a generation past the month’s limit before the image service is asked', async () => {
    await owner`insert into image_briefs (org_id, client_id, prompt, size, created_by) values (${ENT}, 'limit-brief', 'An ivory coat', '1024', ${users[ENT] ?? ''})`;
    const r = await call(ENT, 'POST', '/v1/image-briefs/limit-brief/generate', {});
    expect(r.statusCode).toBe(402);
    expect((r.json() as { message: string }).message).toBe('Your plan, Enterprise, allows 0 image generations a month — you have 0. See Plans & pricing.');
    expect((await owner<{ n: number }[]>`select count(*)::int as n from usage_events where org_id = ${ENT} and kind = 'image'`)[0]?.n).toBe(0);
  });
});

describe('read-only, when a trial ends unpaid', () => {
  beforeAll(async () => {
    await owner`update subscriptions set trial_ends_at = now() - interval '1 minute' where org_id = ${LAPSED}`;
  });

  it('refuses a write with 402 and says what to do, and brings the stored status up to date', async () => {
    const r = await call(LAPSED, 'POST', '/v1/projects', { title: 'After the trial' });
    expect(r.statusCode).toBe(402);
    const sentence = 'Your Studio trial has ended, so the studio is read-only: everything can still be viewed and exported, and nothing new can be made. Choose a plan to carry on. See Plans & pricing.';
    expect(r.json()).toEqual({ error: sentence, code: 'read_only', message: sentence });
    expect((await owner<{ status: string }[]>`select status from subscriptions where org_id = ${LAPSED}`)[0]?.status).toBe('read_only');
  });

  it('still reads, and the person’s own account still saves: nothing is deleted', async () => {
    await owner`insert into projects (org_id, title) values (${LAPSED}, 'Kept')`;
    const list = await call(LAPSED, 'GET', '/v1/projects');
    expect(list.statusCode).toBe(200);
    expect(JSON.stringify(list.json())).toContain('Kept');
    const pref = await call(LAPSED, 'PUT', '/v1/me/preferences/ask.nudges', { value: false });
    expect(pref.statusCode, pref.body).toBe(200);
    const usage = (await call(LAPSED, 'GET', '/v1/usage')).json() as { readOnly: boolean; banner: { tone: string } };
    expect(usage.readOnly).toBe(true);
    expect(usage.banner.tone).toBe('stop');
  });
});
