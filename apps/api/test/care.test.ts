/**
 * UPDATE 5 · PROMPT 12 — the care details (D19, D39; 0129).
 *
 * Pinned here:
 *   - every member reads the HTML's values, the phone absent (null) until it
 *     is set, and how many training videos are published;
 *   - a visitor with NO session reads the same four, and only those four —
 *     a key added under `care.` later is not published by accident;
 *   - a platform administrator's change is what every studio reads next,
 *     signed in or not; the phone can be set and cleared, and cleared is SQL
 *     NULL, never a JSON null;
 *   - a member who is not a platform administrator gets 403 on every admin
 *     route, with the sentence, and changes nothing;
 *   - each refusal says why, in a sentence; an unknown key is not there;
 *   - care messages and call requests go to the "Costume designer help"
 *     address as it is set NOW, not to an address fixed at start-up.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import { EMAIL_REFUSED, HOURS_REFUSED, PHONE_REFUSED } from '../src/care/settings.js';
import { CALL_REQUESTS_A_DAY } from '../src/routes/messaging.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const ORG_A = 'c1c1c1c1-c1c1-4c1c-8c1c-c1c1c1c1c1c1';
const ORG_B = 'c2c2c2c2-c2c2-4c2c-8c2c-c2c2c2c2c2c2';
const DESIGN = { emailSoftware: 'help@costumeai.studio', emailDesigner: 'help@costumedesigner.live', phone: null, hours: 'Mon–Sat · 10 am – 7 pm IST' };
// Prompt 16: the console refuses anyone else before a route is reached, in one sentence.
const ADMIN_ONLY = 'The platform console is for the platform’s administrators.';

let app: FastifyInstance;
let owner: postgres.Sql;
const users: Record<string, string> = {};

const h = (who: string, org: string) => ({ authorization: `Bearer ${app.jwt.sign({ sub: users[who] ?? '' })}`, 'x-org-id': org });
const get = (who: string, org: string, url: string) => app.inject({ method: 'GET', url, headers: h(who, org) });
const put = (who: string, org: string, url: string, payload: unknown) => app.inject({ method: 'PUT', url, headers: h(who, org), payload: payload as Record<string, unknown> });
// Prompt 16: every change carries a reason, kept in admin_audit.
const setCare = (key: string, value: unknown, who = 'admin') => put(who, ORG_A, `/v1/admin/care/${key}`, { value, reason: 'Confirmed by the owner' });
const stored = async (key: string) => (await owner<{ value: unknown; is_null: boolean }[]>`select value, value is null as is_null from platform_settings where key = ${key}`)[0];

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  owner = postgres(OWNER_URL, { max: 2, onnotice: () => {} });
  for (const [org, name] of [[ORG_A, 'Care A'], [ORG_B, 'Care B']] as const) await owner`insert into orgs (id, org_id, name) values (${org}, ${org}, ${name})`;
  for (const [who, org, role, admin] of [['admin', ORG_A, 'owner', true], ['designer', ORG_A, 'designer', false], ['outsider', ORG_B, 'owner', false]] as const) {
    const [u] = await owner<{ id: string }[]>`insert into users (email, display_name, is_platform_admin) values (${`${who}@care.test`}, ${who}, ${admin}) returning id`;
    users[who] = u?.id ?? '';
    await owner`insert into memberships (org_id, user_id, role) values (${org}, ${users[who] ?? ''}::uuid, ${role})`;
  }
  app = await buildServer({ databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 2, storage: TEST_STORAGE, publicUrl: 'https://studio.example' });
  await app.ready();
}, 120_000);

afterAll(async () => {
  await app?.close();
  await owner?.end();
});

describe('reading the care details', () => {
  it('every member, in any studio, reads the design’s values — the phone null — and the published training videos (none)', async () => {
    for (const [who, org] of [['designer', ORG_A], ['outsider', ORG_B]] as const) {
      const r = await get(who, org, '/v1/care');
      expect(r.statusCode, r.body).toBe(200);
      expect(r.json()).toEqual({ contacts: DESIGN, trainingVideos: 0 });
    }
  });

  it('a visitor with no session reads the same four from /v1/care/public', async () => {
    const r = await app.inject({ method: 'GET', url: '/v1/care/public' });
    expect(r.statusCode, r.body).toBe(200);
    expect(r.json()).toEqual({ contacts: DESIGN });
    expect(r.headers['cache-control']).toBe('no-store');
    // The members' route still wants a session.
    expect((await app.inject({ method: 'GET', url: '/v1/care' })).statusCode).toBe(401);
  });

  it('the public read is the four keys BY NAME: a later `care.` key, and the company’s details, stay private', async () => {
    await owner`insert into platform_settings (key, value) values ('care.escalationNote', '"internal only"'::jsonb)`;
    await owner`update platform_settings set value = '"Costume AI Studio Pvt Ltd"'::jsonb where key = 'company.legalName'`;
    try {
      const r = await app.inject({ method: 'GET', url: '/v1/care/public' });
      expect(r.statusCode).toBe(200);
      expect(r.body).not.toContain('internal only');
      expect(r.body).not.toContain('Pvt Ltd');
      expect(Object.keys((r.json() as { contacts: Record<string, unknown> }).contacts).sort()).toEqual(['emailDesigner', 'emailSoftware', 'hours', 'phone']);
    } finally {
      await owner`delete from platform_settings where key = 'care.escalationNote'`;
      await owner`update platform_settings set value = null where key = 'company.legalName'`;
    }
  });
});

describe('the platform’s administrators set them', () => {
  it('a member who is not a platform administrator is refused every admin route, with the sentence, and changes nothing', async () => {
    for (const [who, org] of [['designer', ORG_A], ['outsider', ORG_B]] as const) {
      const g = await get(who, org, '/v1/admin/care');
      expect(g.statusCode, `${who} GET`).toBe(403);
      expect(g.json().error).toBe(ADMIN_ONLY);
      for (const key of ['care.emailDesigner', 'care.phone', 'care.nonsense']) {
        const p = await put(who, org, `/v1/admin/care/${key}`, { value: '+44 20 7946 0018' });
        expect(p.statusCode, `${who} PUT ${key}`).toBe(403);
        expect(p.json().error).toBe(ADMIN_ONLY);
      }
    }
    expect(await stored('care.phone')).toEqual({ value: null, is_null: true });
  });

  it('the administrator reads each value with when it was last set', async () => {
    const r = await get('admin', ORG_A, '/v1/admin/care');
    expect(r.statusCode, r.body).toBe(200);
    const body = r.json() as { contacts: unknown; updatedAt: Record<string, string | null> };
    expect(body.contacts).toEqual(DESIGN);
    expect(Object.keys(body.updatedAt).sort()).toEqual(['care.emailDesigner', 'care.emailSoftware', 'care.hours', 'care.phone']);
    for (const at of Object.values(body.updatedAt)) expect(Number.isNaN(Date.parse(at ?? ''))).toBe(false);
  });

  it('a changed address is what every studio reads next, signed in or not', async () => {
    const r = await setCare('care.emailDesigner', '  designers@studio.example  ');
    expect(r.statusCode, r.body).toBe(200);
    expect(r.json()).toMatchObject({ key: 'care.emailDesigner', value: 'designers@studio.example' });
    expect((await get('outsider', ORG_B, '/v1/care')).json().contacts.emailDesigner).toBe('designers@studio.example');
    expect((await app.inject({ method: 'GET', url: '/v1/care/public' })).json().contacts.emailDesigner).toBe('designers@studio.example');
    const row = await owner<{ updated_by: string }[]>`select updated_by from platform_settings where key = 'care.emailDesigner'`;
    expect(row[0]?.updated_by).toBe(users['admin']);
  });

  it('the phone is absent until set, then read everywhere; cleared, it is SQL NULL again — never a JSON null', async () => {
    expect((await get('designer', ORG_A, '/v1/care')).json().contacts.phone).toBeNull();
    const set = await setCare('care.phone', '+44  20 7946 0018');
    expect(set.statusCode, set.body).toBe(200);
    // Runs of spaces are made single, as the database's CHECK requires.
    expect(set.json().value).toBe('+44 20 7946 0018');
    expect((await get('outsider', ORG_B, '/v1/care')).json().contacts.phone).toBe('+44 20 7946 0018');
    expect((await setCare('care.phone', '')).statusCode).toBe(200);
    expect(await stored('care.phone')).toEqual({ value: null, is_null: true });
    expect((await setCare('care.phone', '+44 20 7946 0000')).statusCode).toBe(200);
    expect((await setCare('care.phone', null)).statusCode).toBe(200);
    expect(await stored('care.phone')).toEqual({ value: null, is_null: true });
    expect((await app.inject({ method: 'GET', url: '/v1/care/public' })).json().contacts.phone).toBeNull();
  });

  it('each refusal says why, and stores nothing', async () => {
    const cases: [string, unknown, number, string][] = [
      ['care.emailSoftware', 'help at costumeai.studio', 400, EMAIL_REFUSED],
      ['care.emailSoftware', '', 400, EMAIL_REFUSED],
      ['care.emailDesigner', null, 400, EMAIL_REFUSED],
      // A local number: a tel: link from abroad would not dial it.
      ['care.phone', '022 4000 1234', 400, PHONE_REFUSED],
      ['care.phone', '+91 98200', 400, PHONE_REFUSED],
      ['care.phone', 919820000000, 400, PHONE_REFUSED],
      ['care.hours', '   ', 400, HOURS_REFUSED],
      ['care.hours', 'x'.repeat(81), 400, HOURS_REFUSED],
      ['care.nonsense', 'anything', 404, 'There is no such setting.'],
      ['company.gstin', '27AAACC1234F1Z5', 404, 'There is no such setting.'],
    ];
    for (const [key, value, status, sentence] of cases) {
      const r = await setCare(key, value);
      expect(r.statusCode, `${key} ${JSON.stringify(value)}`).toBe(status);
      expect(r.json().error).toBe(sentence);
    }
    const extra = await put('admin', ORG_A, '/v1/admin/care/care.hours', { value: 'Mon–Fri', note: 'x', reason: 'Confirmed by the owner' });
    expect(extra.statusCode).toBe(400);
    expect(extra.json().error).toBe('unknown field(s): note');
    expect((await put('admin', ORG_A, '/v1/admin/care/care.hours', { reason: 'Confirmed by the owner' })).statusCode).toBe(400);
    expect((await stored('care.emailSoftware'))?.value).toBe('help@costumeai.studio');
    expect((await stored('care.hours'))?.value).toBe('Mon–Sat · 10 am – 7 pm IST');
  });

  it('the database refuses a bad value even when the API’s check is not in the way', async () => {
    let caught: unknown;
    try {
      await owner`update platform_settings set value = '"022 4000 1234"'::jsonb where key = 'care.phone'`;
    } catch (error) {
      caught = error;
    }
    expect((caught as { constraint_name?: string } | undefined)?.constraint_name).toBe('platform_settings_care_phone');
  });
});

describe('care mail goes to the address as it is set now', () => {
  const outbox = (to: string) => owner<{ id: string; reply_to: string | null }[]>`select id, reply_to from mail_outbox where to_email = ${to} order by created_at, id`;

  it('a care message, then the address changes, then the next one goes to the new address', async () => {
    expect((await setCare('care.emailDesigner', 'first@studio.example')).statusCode).toBe(200);
    const first = await app.inject({ method: 'POST', url: '/v1/care/messages', headers: h('designer', ORG_A), payload: { subject: 'Printing', body: 'The sheet prints blank.', contact: 'me@designer.test' } });
    expect(first.statusCode, first.body).toBe(201);
    expect(first.json().to).toBe('first@studio.example');
    expect((await outbox('first@studio.example')).map((m) => m.id)).toContain(first.json().mailId);

    expect((await setCare('care.emailDesigner', 'second@studio.example')).statusCode).toBe(200);
    const call = await app.inject({ method: 'POST', url: '/v1/care/calls', headers: h('designer', ORG_A), payload: { topic: 'Support', date: '2026-12-03', time: '11:30', minutes: 30, timeZone: 'Asia/Kolkata', name: 'Ira Sen', email: 'ira@designer.test' } });
    expect(call.statusCode, call.body).toBe(201);
    expect((await outbox('second@studio.example')).map((m) => m.id)).toContain(call.json().mailId);
    // The requester's copy says where to reply: the address as set now.
    const copy = await owner<{ reply_to: string | null }[]>`select reply_to from mail_outbox where id = ${call.json().confirmationMailId}::uuid`;
    expect(copy[0]?.reply_to).toBe('second@studio.example');
    expect((await outbox('first@studio.example')).length).toBe(1);
    await setCare('care.emailDesigner', 'help@costumedesigner.live');
  });
});

describe('call requests mail the address a person types, so a person may send only so many a day', () => {
  const ask = { topic: 'Support', date: '2026-12-10', time: '11:30', minutes: 15, timeZone: 'Asia/Kolkata', name: 'Admin', email: 'someone@else.example' };
  const mine = async (): Promise<number> =>
    (await owner<{ n: number }[]>`select count(*)::int as n from call_requests where user_id = ${users['admin'] ?? ''}::uuid`)[0]?.n ?? -1;
  const mails = async (): Promise<number> =>
    (await owner<{ n: number }[]>`select count(*)::int as n from mail_outbox where to_email = 'someone@else.example'`)[0]?.n ?? -1;

  it(`the ${CALL_REQUESTS_A_DAY + 1}th in a day is refused with a 429, and nothing is written or mailed`, async () => {
    // Fill the day up to one short of the ceiling directly, then the last allowed one through the route.
    const had = await mine();
    expect(had).toBeGreaterThanOrEqual(0);
    for (let i = had; i < CALL_REQUESTS_A_DAY - 1; i += 1) {
      await owner`insert into call_requests (org_id, user_id, topic, on_date, at_time, minutes, time_zone, name, email)
        values (${ORG_A}, ${users['admin'] ?? ''}::uuid, 'Support', '2026-12-10', '11:30', 15, 'Asia/Kolkata', 'Admin', 'admin@care.test')`;
    }
    const last = await app.inject({ method: 'POST', url: '/v1/care/calls', headers: h('admin', ORG_A), payload: ask });
    expect(last.statusCode, last.body).toBe(201);
    expect(await mine()).toBe(CALL_REQUESTS_A_DAY);
    const before = { rows: await mine(), mails: await mails() };
    expect(before.mails).toBe(1);

    const over = await app.inject({ method: 'POST', url: '/v1/care/calls', headers: h('admin', ORG_A), payload: ask });
    expect([over.statusCode, over.json().error]).toEqual([429, `That is the limit of ${CALL_REQUESTS_A_DAY} call requests a day. The team has the ones you sent; try again tomorrow.`]);
    expect({ rows: await mine(), mails: await mails() }).toEqual(before);

    // Another person in the same studio is not held to this person's day.
    const other = await app.inject({ method: 'POST', url: '/v1/care/calls', headers: h('designer', ORG_A), payload: { ...ask, email: 'designer@care.test' } });
    expect(other.statusCode, other.body).toBe(201);

    // A day later the person may ask again: the ceiling counts the last day, not all time.
    await owner`update call_requests set created_at = created_at - interval '25 hours' where user_id = ${users['admin'] ?? ''}::uuid`;
    const tomorrow = await app.inject({ method: 'POST', url: '/v1/care/calls', headers: h('admin', ORG_A), payload: ask });
    expect(tomorrow.statusCode, tomorrow.body).toBe(201);
  });

  it('a name with NUL in it is refused with a 400, not a 500', async () => {
    const r = await app.inject({ method: 'POST', url: '/v1/care/calls', headers: h('designer', ORG_A), payload: { ...ask, name: 'Ad\u0000min' } });
    expect(r.statusCode, r.body).toBe(400);
  });
});
