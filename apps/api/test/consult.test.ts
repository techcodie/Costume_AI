/**
 * THE TEACHER'S "CONSULT US", AND A PERSON'S OWN CALL REQUESTS (0152).
 *
 * Pinned, each read back from the rows and the mail outbox:
 *   - his five services, each with the questions it asks, are what the form reads;
 *   - a request is the row, a mail to the care team (reply-to the person) and a
 *     copy to the person, together; a refused one writes nothing at all;
 *   - a person lists their own requests, never a colleague's, and sees the status
 *     the platform team set; only the platform team moves it, with a reason;
 *   - a 15-minute call can be asked for; the team's decision is what the person
 *     reads back, and a guest reads their own calls too.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import { CONSULT } from '../src/consult/services.js';
import { CONSULT_REQUESTS_A_DAY } from '../src/routes/consult.js';
import { CONSOLE_REFUSED, REASON_REQUIRED } from '../src/admin/reason.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const ORG = 'c5c5c5c5-c5c5-4c5c-8c5c-c5c5c5c5c5c5';
const HOME = 'c6c6c6c6-c6c6-4c6c-8c6c-c6c6c6c6c6c6';
const CARE = 'care@consult.example';

let app: FastifyInstance;
let owner: postgres.Sql;
const users: Record<'designer' | 'assistant' | 'guest' | 'admin', string> = { designer: '', assistant: '', guest: '', admin: '' };
const orgOf = (who: keyof typeof users): string => (who === 'admin' ? HOME : ORG);

type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
const call = (who: keyof typeof users, method: Method, url: string, payload?: unknown) => app.inject({
  method, url, headers: { authorization: `Bearer ${app.jwt.sign({ sub: users[who] })}`, 'x-org-id': orgOf(who) },
  ...(payload === undefined ? {} : { payload: payload as Record<string, unknown> }),
});
const one = async (q: Promise<{ id: string }[]>): Promise<string> => (await q)[0]?.id ?? '';
const outbox = (to: string) => owner<{ id: string; subject: string; reply_to: string | null; text_body: string }[]>`
  select id, subject, reply_to, text_body from mail_outbox where to_email = ${to} order by created_at, id`;
const count = async (table: 'consult_requests' | 'mail_outbox'): Promise<number> =>
  Number((await owner.unsafe<{ n: string }[]>(`select count(*)::text as n from ${table}`))[0]?.n ?? '-1');

const ask = {
  service: 'merchandise', productionName: 'Monsoon Letters', budget: '₹4–5 lakh', message: 'Totes and tees for the premiere crew.',
  details: { items: 'Tote bags and tees', pieces: '1200', deliverBy: '2027-03-01' },
  contactName: 'Ira Sen', contactEmail: 'ira@studio.test', contactPhone: '+91 22 4000 1234', page: '/consult/merchandise',
};

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  owner = postgres(OWNER_URL, { max: 2, onnotice: () => {} });
  await owner`insert into orgs (id, org_id, name) values (${ORG}, ${ORG}, 'Consult Studio'), (${HOME}, ${HOME}, 'Platform Home')`;
  for (const [who, role, admin] of [['designer', 'owner', false], ['assistant', 'designer', false], ['guest', 'guest', false], ['admin', 'owner', true]] as const) {
    users[who] = await one(owner<{ id: string }[]>`insert into users (email, display_name, is_platform_admin, email_verified_at)
      values (${`${who}@consult.test`}, ${`Person ${who}`}, ${admin}, now()) returning id`);
    await owner`insert into memberships (org_id, user_id, role) values (${orgOf(who)}, ${users[who]}::uuid, ${role})`;
  }
  await owner`update platform_settings set value = ${owner.json(CARE)} where key = 'care.emailDesigner'`;
  app = await buildServer({ databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 2, storage: TEST_STORAGE, publicUrl: 'https://studio.example' });
  await app.ready();
}, 120_000);

afterAll(async () => {
  await app?.close();
  await owner?.end({ timeout: 5 });
});

describe('Consult us', () => {
  it('the form reads his five services, in his menu’s words, each with its own questions', async () => {
    const r = await call('designer', 'GET', '/v1/consult/services');
    expect(r.statusCode, r.body).toBe(200);
    const services = (r.json() as { services: { key: string; label: string; questions: { key: string }[] }[] }).services;
    expect(services.map((s) => [s.key, s.label])).toEqual([
      ['design', 'Design a movie project'], ['merchandise', 'Manufacture movie merchandise'], ['scripts', 'Prepare multiple scripts'],
      ['ai', 'Implement AI services'], ['ask', 'Ask us more'],
    ]);
    expect(services.find((s) => s.key === 'merchandise')?.questions.map((q) => q.key)).toEqual(['items', 'pieces', 'deliverBy']);
    expect(services.length).toBe(CONSULT.length);
  });

  it('a request is the row, a mail to the care team that replies to the person, and a copy to the person', async () => {
    const r = await call('designer', 'POST', '/v1/consult/requests', ask);
    expect(r.statusCode, r.body).toBe(201);
    const made = r.json() as { id: string; mailId: string; confirmationMailId: string; status: string };
    expect(made.status).toBe('new');
    const [row] = await owner<{ user_id: string; service: string; production_name: string; budget: string; details: unknown; contact_phone: string;
      status: string; mail_id: string; confirmation_mail_id: string; content_type: string | null; start_on: string | null }[]>`
      select user_id, service, production_name, budget, details, contact_phone, status, mail_id, confirmation_mail_id, content_type, start_on::text
      from consult_requests where id = ${made.id}::uuid`;
    expect(row).toEqual({
      user_id: users.designer, service: 'merchandise', production_name: 'Monsoon Letters', budget: '₹4–5 lakh',
      // The count typed as text is stored as the whole number it is.
      details: { items: 'Tote bags and tees', pieces: 1200, deliverBy: '2027-03-01' }, contact_phone: '+91 22 4000 1234',
      status: 'new', mail_id: made.mailId, confirmation_mail_id: made.confirmationMailId,
      // Merchandise does not ask the kind of work or the start: nothing sent for them is kept.
      content_type: null, start_on: null,
    });
    const toCare = await outbox(CARE);
    expect(toCare.map((m) => [m.id, m.subject, m.reply_to])).toEqual([[made.mailId, 'Consult us — Manufacture movie merchandise', 'ira@studio.test']]);
    expect(toCare[0]?.text_body).toContain('How many pieces in all: 1,200');
    expect(toCare[0]?.text_body).toContain('Totes and tees for the premiere crew.');
    const toPerson = await outbox('ira@studio.test');
    expect(toPerson.map((m) => [m.id, m.subject, m.reply_to])).toEqual([[made.confirmationMailId, 'Your CostumeAI request — Manufacture movie merchandise', CARE]]);
  });

  it('each service keeps the answers it asks — design with its kind of work and start, scripts, AI services, and a plain question', async () => {
    const design = await call('designer', 'POST', '/v1/consult/requests', {
      service: 'design', productionName: 'Cold Meridian', contentType: 'feature', startOn: '2027-01-10', budget: 'about ₹30 lakh',
      message: 'Fourteen characters across two eras.', details: { characters: 14, shootDays: 32 }, contactName: 'Ira Sen', contactEmail: 'ira@studio.test',
    });
    expect(design.statusCode, design.body).toBe(201);
    const scripts = await call('designer', 'POST', '/v1/consult/requests', {
      // 0190: his scripts page asks the name first.
      service: 'scripts', productionName: 'Six episodes', message: 'Six episodes to break down.', details: { scripts: 6, pages: 340 }, contactName: 'Ira Sen', contactEmail: 'ira@studio.test',
    });
    expect(scripts.statusCode, scripts.body).toBe(201);
    const ai = await call('designer', 'POST', '/v1/consult/requests', {
      service: 'ai', message: 'Research and breakdowns.', details: { services: ['research', 'breakdown'] }, contactName: 'Ira Sen', contactEmail: 'ira@studio.test',
    });
    expect(ai.statusCode, ai.body).toBe(201);
    const plain = await call('designer', 'POST', '/v1/consult/requests', {
      service: 'ask', message: 'Do you train assistants?', details: {}, contactName: 'Ira Sen', contactEmail: 'ira@studio.test',
    });
    expect(plain.statusCode, plain.body).toBe(201);
    const rows = await owner<{ id: string; content_type: string | null; start_on: string | null; details: unknown }[]>`
      select id, content_type, start_on::text, details from consult_requests where id = any(${[design.json().id, scripts.json().id, ai.json().id, plain.json().id]}::uuid[])`;
    const by = new Map(rows.map((x) => [x.id, x]));
    expect(by.get(design.json().id)).toMatchObject({ content_type: 'feature', start_on: '2027-01-10', details: { characters: 14, shootDays: 32 } });
    expect(by.get(scripts.json().id)).toMatchObject({ details: { scripts: 6, pages: 340 } });
    expect(by.get(ai.json().id)).toMatchObject({ details: { services: ['research', 'breakdown'] } });
    expect(by.get(plain.json().id)).toMatchObject({ details: {} });
  });

  it('a refused request writes nothing — no row, no mail — and says what is wrong', async () => {
    const rows = await count('consult_requests');
    const mails = await count('mail_outbox');
    const cases: [Record<string, unknown>, string][] = [
      [{ ...ask, service: 'casting' }, 'Choose one of the five services.'],
      [{ ...ask, details: { items: 'Tees' } }, 'Answer “How many pieces in all”.'],
      [{ ...ask, details: { ...ask.details, pieces: '0' } }, '“How many pieces in all” is a whole number from 1 to 10,00,000.'],
      [{ ...ask, details: { ...ask.details, colour: 'red' } }, '“Manufacture movie merchandise” does not ask for colour.'],
      [{ ...ask, details: { ...ask.details, deliverBy: '2027-02-30' } }, '“Needed by” is a date.'],
      [{ ...ask, service: 'design', contentType: 'podcast', details: {} }, 'Choose the kind of work from the list.'],
      [{ ...ask, service: 'ai', details: { services: ['magic'] } }, 'Choose from the list for “Which services”.'],
      [{ ...ask, message: '   ' }, 'Write what you would like the team to know (at most 4,000 characters).'],
      [{ ...ask, contactEmail: 'nobody' }, 'Give an email the team can reply to.'],
      [{ ...ask, contactPhone: 'call me' }, 'A phone number is digits, with + ( ) - or spaces.'],
      // A field the request does not have is refused by name, never dropped unseen.
      [{ ...ask, colour: 'red' }, 'unknown field: colour'],
      [{ ...ask, service: 'design', contentType: 7, details: {} }, 'Choose the kind of work from the list.'],
      // Each of these reached Postgres and came back 500: a year it has not got, and a NUL it cannot store.
      [{ ...ask, service: 'design', startOn: '0000-01-01', details: {} }, 'The start is a date.'],
      [{ ...ask, details: { ...ask.details, deliverBy: '0000-01-01' } }, '“Needed by” is a date.'],
      [{ ...ask, contactName: 'Ira\u0000Sen' }, 'Give the name to reply to.'],
      [{ ...ask, details: { ...ask.details, items: 'Tot\u0000es' } }, '“What to make” is at most 300 characters.'],
    ];
    for (const [payload, error] of cases) {
      const r = await call('designer', 'POST', '/v1/consult/requests', payload);
      expect([r.statusCode, (r.json() as { error: string }).error], JSON.stringify(payload)).toEqual([400, error]);
    }
    expect(await count('consult_requests')).toBe(rows);
    expect(await count('mail_outbox')).toBe(mails);
  });

  it('a person lists their own requests, never a colleague’s', async () => {
    const theirs = await call('assistant', 'POST', '/v1/consult/requests', { ...ask, contactEmail: 'assistant@consult.test', productionName: 'Assistant’s own' });
    expect(theirs.statusCode, theirs.body).toBe(201);
    const mine = (await call('designer', 'GET', '/v1/consult/requests/mine')).json() as { requests: { id: string; statusLabel: string }[] };
    expect(mine.requests.length).toBeGreaterThan(0);
    expect(mine.requests.map((x) => x.id)).not.toContain(theirs.json().id);
    const assistant = (await call('assistant', 'GET', '/v1/consult/requests/mine')).json() as { requests: { id: string }[] };
    expect(assistant.requests.map((x) => x.id)).toEqual([theirs.json().id]);
  });

  it('only the platform team moves a request, with a reason, and the person reads the new status', async () => {
    const made = (await call('designer', 'POST', '/v1/consult/requests', { ...ask, productionName: 'Status check' })).json() as { id: string };
    // An ordinary owner is refused the console outright.
    const refused = await call('designer', 'POST', `/v1/admin/consult-queue/${made.id}/status`, { status: 'answered', reason: 'Trying my luck' });
    expect([refused.statusCode, (refused.json() as { error: string }).error]).toEqual([403, CONSOLE_REFUSED]);
    const queue = await call('admin', 'GET', '/v1/admin/consult-queue');
    expect(queue.statusCode, queue.body).toBe(200);
    const listed = (queue.json() as { requests: { id: string; org: string; service: string; status: string }[] }).requests.find((x) => x.id === made.id);
    expect(listed).toMatchObject({ org: 'Consult Studio', service: 'merchandise', status: 'new' });
    const noReason = await call('admin', 'POST', `/v1/admin/consult-queue/${made.id}/status`, { status: 'answered' });
    expect([noReason.statusCode, (noReason.json() as { error: string }).error]).toEqual([400, REASON_REQUIRED]);
    const moved = await call('admin', 'POST', `/v1/admin/consult-queue/${made.id}/status`, { status: 'answered', reason: 'Quote sent by email' });
    expect(moved.statusCode, moved.body).toBe(200);
    const [row] = await owner<{ status: string; status_changed_by: string; audited: string }[]>`
      select r.status, r.status_changed_by, (select count(*)::text from admin_audit a where a.target_id = ${made.id} and a.action = 'consult.status') as audited
      from consult_requests r where r.id = ${made.id}::uuid`;
    expect(row).toEqual({ status: 'answered', status_changed_by: users.admin, audited: '1' });
    const mine = (await call('designer', 'GET', '/v1/consult/requests/mine')).json() as { requests: { id: string; status: string; statusLabel: string }[] };
    expect(mine.requests.find((x) => x.id === made.id)).toMatchObject({ status: 'answered', statusLabel: 'Answered — see your email' });
    // Moving it to where it already is says so, and writes no audit row.
    const again = await call('admin', 'POST', `/v1/admin/consult-queue/${made.id}/status`, { status: 'answered', reason: 'Quote sent by email' });
    expect([again.statusCode, (again.json() as { error: string }).error]).toEqual([400, 'The request is already answered.']);
  });

  it('a guest of the studio is not offered Consult us', async () => {
    const r = await call('guest', 'POST', '/v1/consult/requests', ask);
    expect(r.statusCode).toBe(403);
  });
});

describe('a person’s own call requests', () => {
  const callAsk = { topic: 'Product demo', date: '2026-12-10', time: '11:30', minutes: 15, timeZone: 'Asia/Kolkata', name: 'Ira Sen', email: 'ira@studio.test', page: '/care' };

  it('a 15-minute call can be asked for, and reads back as requested', async () => {
    const r = await call('designer', 'POST', '/v1/care/calls', callAsk);
    expect(r.statusCode, r.body).toBe(201);
    const id = (r.json() as { id: string }).id;
    const [row] = await owner<{ minutes: number }[]>`select minutes from call_requests where id = ${id}::uuid`;
    expect(row?.minutes).toBe(15);
    const mine = (await call('designer', 'GET', '/v1/care/calls/mine')).json() as { calls: { id: string; state: string; minutes: number }[] };
    expect(mine.calls.find((c) => c.id === id)).toMatchObject({ state: 'requested', minutes: 15 });
  });

  it('the team’s decision is what the person reads back; the call is handled too, and the decision is in the audit log', async () => {
    const id = (await call('designer', 'POST', '/v1/care/calls', { ...callAsk, minutes: 30 })).json().id as string;
    const bad = await call('admin', 'POST', `/v1/admin/care-queue/call_request/${id}/decision`, { decision: 'maybe', reason: 'Not sure yet' });
    expect([bad.statusCode, (bad.json() as { error: string }).error]).toEqual([400, 'Confirm the call or decline it.']);
    const ok = await call('admin', 'POST', `/v1/admin/care-queue/call_request/${id}/decision`, { decision: 'confirmed', reason: 'Link sent for Thursday' });
    expect(ok.statusCode, ok.body).toBe(200);
    const [row] = await owner<{ decision: string; decided_by: string; handled: boolean; audited: string }[]>`
      select c.decision, c.decided_by, c.handled_at is not null as handled,
             (select count(*)::text from admin_audit a where a.target_id = ${id} and a.action = 'care.call.decide') as audited
      from call_requests c where c.id = ${id}::uuid`;
    expect(row).toEqual({ decision: 'confirmed', decided_by: users.admin, handled: true, audited: '1' });
    const mine = (await call('designer', 'GET', '/v1/care/calls/mine')).json() as { calls: { id: string; state: string }[] };
    expect(mine.calls.find((c) => c.id === id)?.state).toBe('confirmed');
    const queue = (await call('admin', 'GET', '/v1/admin/care-queue')).json() as { calls: { id: string; decision: string | null }[] };
    expect(queue.calls.find((c) => c.id === id)?.decision).toBe('confirmed');

    // 0158: the same answer again is refused, and the record still names who confirmed it, with one audit row.
    const again = await call('admin', 'POST', `/v1/admin/care-queue/call_request/${id}/decision`, { decision: 'confirmed', reason: 'Clicked twice' });
    expect([again.statusCode, (again.json() as { error: string }).error]).toEqual([400, 'The call is already confirmed.']);
    const [kept] = await owner<{ decided_by: string; audited: string }[]>`
      select c.decided_by, (select count(*)::text from admin_audit a where a.target_id = ${id} and a.action = 'care.call.decide') as audited
      from call_requests c where c.id = ${id}::uuid`;
    expect(kept).toEqual({ decided_by: users.admin, audited: '1' });
    // Changing the answer is still a decision.
    const changed = await call('admin', 'POST', `/v1/admin/care-queue/call_request/${id}/decision`, { decision: 'declined', reason: 'The guest cancelled' });
    expect(changed.statusCode, changed.body).toBe(200);
  });

  it('a guest reads their own calls, and only theirs', async () => {
    const guests = await call('guest', 'POST', '/v1/care/calls', { ...callAsk, email: 'guest@consult.test' });
    expect(guests.statusCode, guests.body).toBe(201);
    const r = await call('guest', 'GET', '/v1/care/calls/mine');
    expect(r.statusCode, r.body).toBe(200);
    expect((r.json() as { calls: { id: string }[] }).calls.map((c) => c.id)).toEqual([guests.json().id]);
  });
});

describe('Consult us is not a way to mail anyone, as often as you like', () => {
  it('a person’s eleventh request in a day is refused, and writes nothing — no row, no mail', async () => {
    const [had] = await owner<{ n: number }[]>`select count(*)::int as n from consult_requests where user_id = ${users.assistant}::uuid and created_at > now() - interval '1 day'`;
    const missing = CONSULT_REQUESTS_A_DAY - (had?.n ?? 0);
    expect(missing).toBeGreaterThan(0);
    for (let i = 0; i < missing; i += 1) {
      await owner`insert into consult_requests (org_id, user_id, service, message, details, contact_name, contact_email)
        values (${ORG}, ${users.assistant}::uuid, 'ask', ${`Question ${i}`}, '{}'::jsonb, 'Person assistant', 'assistant@consult.test')`;
    }
    const rows = await count('consult_requests');
    const mails = await count('mail_outbox');
    const r = await call('assistant', 'POST', '/v1/consult/requests', { ...ask, contactEmail: 'someone-else@elsewhere.test' });
    expect([r.statusCode, (r.json() as { error: string }).error])
      .toEqual([429, `That is the limit of ${CONSULT_REQUESTS_A_DAY} requests a day. The team has the ones you sent; try again tomorrow.`]);
    expect(await count('consult_requests')).toBe(rows);
    expect(await count('mail_outbox')).toBe(mails);
    // A colleague's ceiling is their own.
    const designer = await call('designer', 'POST', '/v1/consult/requests', { ...ask, productionName: 'Not the assistant’s limit' });
    expect(designer.statusCode, designer.body).toBe(201);
  });
});
