/**
 * SIR'S 10 DECEMBER "CONSULT US" (0190): a booked call, the wizard's request, and his CMS.
 *
 * Pinned, each read back from the rows, the mail outbox and the audit log:
 *   - the calendar reads the call hours (his Mon–Sat, half hours, IST) and which half hours are taken, as times only;
 *   - a booking is the row and two mails; a slot already taken is refused — by the database, across orgs — and a
 *     refused booking writes nothing at all;
 *   - the person who booked a call, and only they, can cancel it while it is still to come, and the slot is free again;
 *   - the wizard's request keeps his answers in his words, takes a script PDF instead of a brief, and never names the file
 *     in a mail; scripts need a name, AI services at least one service;
 *   - his CMS reads every booking, sets the call hours and opens a script — each audited, each refused without Leads.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import { addDays, istDay, isoWeekday } from '../src/consult/calls.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const ORG = 'd5d5d5d5-d5d5-4d5d-8d5d-d5d5d5d5d5d5';
const OTHER = 'd7d7d7d7-d7d7-4d7d-8d7d-d7d7d7d7d7d7';
const HOME = 'd6d6d6d6-d6d6-4d6d-8d6d-d6d6d6d6d6d6';
const CARE = 'care@bookings.example';

type Who = 'designer' | 'assistant' | 'guest' | 'other' | 'support' | 'finance';
const ORG_OF: Record<Who, string> = { designer: ORG, assistant: ORG, guest: ORG, other: OTHER, support: HOME, finance: HOME };
const users: Record<Who, string> = { designer: '', assistant: '', guest: '', other: '', support: '', finance: '' };

let app: FastifyInstance;
let owner: postgres.Sql;
const call = (who: Who, method: 'GET' | 'POST' | 'PUT', url: string, payload?: unknown) => app.inject({
  method, url, headers: { authorization: `Bearer ${app.jwt.sign({ sub: users[who] })}`, 'x-org-id': ORG_OF[who] },
  ...(payload === undefined ? {} : { payload: payload as Record<string, unknown> }),
});
const count = async (table: 'call_requests' | 'consult_requests' | 'mail_outbox'): Promise<number> =>
  Number((await owner.unsafe<{ n: string }[]>(`select count(*)::text as n from ${table}`))[0]?.n ?? '-1');
const outbox = (to: string) => owner<{ id: string; subject: string; reply_to: string | null; text_body: string; attachments: { filename: string }[] }[]>`
  select id, subject, reply_to, text_body, attachments from mail_outbox where to_email = ${to} order by created_at, id`;
const errorOf = (r: { statusCode: number; json: () => unknown }): [number, string] => [r.statusCode, (r.json() as { error: string }).error];

/** Open days (Mon–Sat) at least three days ahead, so "at least two hours away" never decides a test. */
const today = istDay(new Date());
const openDays: string[] = [];
for (let d = 3; openDays.length < 6; d += 1) {
  const day = addDays(today, d);
  if (isoWeekday(day) !== 7) openDays.push(day);
}
const [DAY_A = '', DAY_B = '', DAY_C = '', DAY_D = '', DAY_E = '', DAY_F = ''] = openDays;
const SUNDAY = (() => { for (let d = 1; ; d += 1) { const day = addDays(today, d); if (isoWeekday(day) === 7) return day; } })();

const book = {
  topic: 'Costume design for a movie', role: 'Producer', mode: 'Video call', minutes: 30, date: DAY_A, time: '10:00',
  name: 'Vesna', email: 'vesna@bookings.test', phone: '+91 98765 43210', house: 'A production house',
  query: 'A period drama, fourteen principal characters. We need a costume plan and a budget range.', page: '/consult/ask',
};
interface Slot { time: string; free: boolean; why?: string }
const slots = async (date: string, minutes = 30): Promise<Slot[]> =>
  ((await call('designer', 'GET', `/v1/consult/slots?date=${date}&minutes=${minutes}`)).json() as { slots: Slot[] }).slots;

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  owner = postgres(OWNER_URL, { max: 2, onnotice: () => {} });
  await owner`insert into orgs (id, org_id, name) values (${ORG}, ${ORG}, 'Booking Studio'), (${OTHER}, ${OTHER}, 'Another Studio'),
    (${HOME}, ${HOME}, 'Platform Home')`;
  for (const [who, role, admin] of [['designer', 'owner', false], ['assistant', 'designer', false], ['guest', 'guest', false],
    ['other', 'owner', false], ['support', 'owner', true], ['finance', 'owner', true]] as const) {
    users[who] = (await owner<{ id: string }[]>`insert into users (email, display_name, is_platform_admin, email_verified_at)
      values (${`${who}@bookings.test`}, ${`Person ${who}`}, ${admin}, now()) returning id`)[0]?.id ?? '';
    await owner`insert into memberships (org_id, user_id, role) values (${ORG_OF[who]}, ${users[who]}::uuid, ${role})`;
  }
  await owner`update users set admin_role = 'support' where id = ${users.support}`;
  await owner`update users set admin_role = 'finance' where id = ${users.finance}`;
  await owner`update platform_settings set value = ${owner.json(CARE)} where key = 'care.emailDesigner'`;
  app = await buildServer({ databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 2, storage: TEST_STORAGE, publicUrl: 'https://studio.example' });
  await app.ready();
}, 120_000);

afterAll(async () => {
  await app?.close();
  await owner?.end({ timeout: 5 });
});

describe('the calendar', () => {
  it('reads his hours: Mon to Sat, 10 AM to 6 PM IST with no calls 1 to 2 PM, booked up to 60 days ahead', async () => {
    const r = await call('designer', 'GET', '/v1/consult/slots');
    expect(r.statusCode, r.body).toBe(200);
    expect(r.json()).toMatchObject({
      timeZone: 'Asia/Kolkata', hours: { days: [1, 2, 3, 4, 5, 6], opens: '10:00', closes: '18:00', breakFrom: '13:00', breakTo: '14:00' },
      hoursInWords: 'Mon to Sat, 10 AM to 6 PM IST, closed 1 PM to 2 PM', today, lastDay: addDays(today, 60), leadHours: 2,
      lengths: [20, 30, 45], modes: ['Video call', 'Phone call', 'WhatsApp call'], date: null, slots: [],
    });
  });

  it('an open day is its half hours outside the break; a 45-minute call holds two, so it cannot start in the last one before the break or the close', async () => {
    const thirty = await slots(DAY_F);
    expect(thirty.map((s) => s.time)).toEqual(['10:00', '10:30', '11:00', '11:30', '12:00', '12:30', '14:00', '14:30', '15:00', '15:30', '16:00', '16:30', '17:00', '17:30']);
    expect(thirty.every((s) => s.free)).toBe(true);
    const fortyFive = (await slots(DAY_F, 45)).map((s) => s.time);
    expect(fortyFive).toEqual(['10:00', '10:30', '11:00', '11:30', '12:00', '14:00', '14:30', '15:00', '15:30', '16:00', '16:30', '17:00']);
  });

  it('a Sunday, a day gone and a day past the horizon are closed, and a malformed ask is refused', async () => {
    const closed = async (date: string) => ((await call('designer', 'GET', `/v1/consult/slots?date=${date}`)).json() as { closed: string; slots: Slot[] });
    expect(await closed(SUNDAY)).toMatchObject({ closed: 'closed-day', slots: [] });
    expect(await closed(addDays(today, -1))).toMatchObject({ closed: 'past', slots: [] });
    expect(await closed(addDays(today, 61))).toMatchObject({ closed: 'too-far', slots: [] });
    expect(errorOf(await call('designer', 'GET', '/v1/consult/slots?date=2027-02-30'))).toEqual([400, 'The date is a day, written YYYY-MM-DD.']);
    expect(errorOf(await call('designer', 'GET', `/v1/consult/slots?date=${DAY_A}&minutes=25`))).toEqual([400, 'A call is 20, 30, 45 minutes.']);
  });
});

describe('a booked call', () => {
  let booked = '';

  it('is the row and two mails, each with the invitation; the call is a lead of the kind its topic names', async () => {
    const r = await call('designer', 'POST', '/v1/consult/bookings', book);
    expect(r.statusCode, r.body).toBe(201);
    const made = r.json() as { id: string; slot: string; mailId: string; confirmationMailId: string };
    booked = made.id;
    expect(made.slot).toBe(new Date(`${DAY_A}T10:00:00+05:30`).toISOString());
    const [row] = await owner<Record<string, unknown>[]>`
      select topic, to_char(on_date, 'YYYY-MM-DD') as on_date, at_time, minutes, time_zone, slot_start, slot_end, mode, phone, house, role, query,
        status, cancelled_at, mail_id from call_requests where id = ${made.id}::uuid`;
    expect(row).toEqual({
      topic: 'Costume design for a movie', on_date: DAY_A, at_time: '10:00', minutes: 30, time_zone: 'Asia/Kolkata',
      slot_start: new Date(`${DAY_A}T10:00:00+05:30`), slot_end: new Date(`${DAY_A}T10:30:00+05:30`), mode: 'Video call',
      phone: '+91 98765 43210', house: 'A production house', role: 'Producer', query: book.query, status: 'new', cancelled_at: null,
      mail_id: made.mailId,
    });
    const toCare = await outbox(CARE);
    expect(toCare.map((m) => [m.id, m.subject, m.reply_to])).toEqual([[made.mailId, 'Consulting call — Costume design for a movie', 'vesna@bookings.test']]);
    expect(toCare[0]?.text_body).toContain('Video call · 30 min · Costume design for a movie');
    expect(toCare[0]?.attachments.map((a) => a.filename)).toEqual(['CostumeAI-consulting-call.ics']);
    const toPerson = await outbox('vesna@bookings.test');
    expect(toPerson.map((m) => [m.id, m.subject, m.reply_to])).toEqual([[made.confirmationMailId, 'Your CostumeAI consulting call', CARE]]);
    expect(toPerson[0]?.text_body).toContain('We confirm by email within 24 hours.');
    const [lead] = await owner<{ kind: string }[]>`select kind from cms_leads where origin_kind = 'call_request' and origin_id = ${made.id}::uuid`;
    expect(lead?.kind).toBe('full_costume_plan');
  });

  it('its half hour now reads taken — as a time, never as who took it', async () => {
    const r = await call('other', 'GET', `/v1/consult/slots?date=${DAY_A}`);
    expect(r.statusCode, r.body).toBe(200);
    expect((r.json() as { slots: Slot[] }).slots.find((s) => s.time === '10:00')).toEqual({ time: '10:00', free: false, why: 'taken' });
    expect(r.body).not.toContain('Vesna');
    expect(r.body).not.toContain(booked);
  });

  it('a slot already taken is refused — to a colleague, to another studio, and for a call that only overlaps it — and nothing is written', async () => {
    const rows = await count('call_requests');
    const mails = await count('mail_outbox');
    const TAKEN: [number, string] = [409, 'That time has just been taken. Pick another.'];
    expect(errorOf(await call('assistant', 'POST', '/v1/consult/bookings', { ...book, email: 'assistant@bookings.test' }))).toEqual(TAKEN);
    expect(errorOf(await call('other', 'POST', '/v1/consult/bookings', { ...book, email: 'other@bookings.test' }))).toEqual(TAKEN);
    const long = await call('designer', 'POST', '/v1/consult/bookings', { ...book, minutes: 45, time: '11:00' });
    expect(long.statusCode, long.body).toBe(201);
    expect(errorOf(await call('other', 'POST', '/v1/consult/bookings', { ...book, time: '11:30', email: 'other@bookings.test' }))).toEqual(TAKEN);
    expect(await count('call_requests')).toBe(rows + 1);
    expect(await count('mail_outbox')).toBe(mails + 2);
  });

  it('a refused booking says what is wrong, and writes nothing', async () => {
    const rows = await count('call_requests');
    const mails = await count('mail_outbox');
    const cases: [Record<string, unknown>, string][] = [
      [{ ...book, topic: 'Gossip' }, 'Choose what the call is about.'],
      [{ ...book, role: 'Stunt double' }, 'Choose what you are from the list.'],
      [{ ...book, mode: 'Carrier pigeon' }, 'Choose how we should call you.'],
      [{ ...book, minutes: 25 }, 'A call is 20, 30, 45 minutes.'],
      [{ ...book, name: 'V' }, 'Please add your name.'],
      [{ ...book, email: 'nobody' }, 'Please add a valid email.'],
      [{ ...book, phone: '+91 12345' }, 'Please add a phone number: eight digits at least.'],
      [{ ...book, query: 'too short' }, 'Please add a short query: 10 characters at least.'],
      [{ ...book, query: 'q'.repeat(601) }, 'Your query is at most 600 characters.'],
      [{ ...book, query: '' }, 'Please add a short query: 10 characters at least.'],
      [{ ...book, time: '10:15' }, 'Pick a date and a time.'],
      [{ ...book, date: '2027-02-30' }, 'Pick a date and a time.'],
      [{ ...book, date: SUNDAY }, 'Calls run Mon to Sat, 10 AM to 6 PM IST, closed 1 PM to 2 PM. Pick another day.'],
      [{ ...book, date: addDays(today, -1) }, 'That day has gone. Pick another.'],
      [{ ...book, date: addDays(today, 61) }, 'Calls can be booked up to 60 days ahead.'],
      [{ ...book, time: '18:00' }, 'Calls run Mon to Sat, 10 AM to 6 PM IST, closed 1 PM to 2 PM. Pick one of the free times.'],
      [{ ...book, time: '17:30', minutes: 45 }, 'Calls run Mon to Sat, 10 AM to 6 PM IST, closed 1 PM to 2 PM. Pick one of the free times.'],
      [{ ...book, time: '12:30', minutes: 45 }, 'Calls run Mon to Sat, 10 AM to 6 PM IST, closed 1 PM to 2 PM. Pick one of the free times.'],
      [{ ...book, colour: 'red' }, 'unknown field: colour'],
    ];
    for (const [payload, error] of cases) {
      expect(errorOf(await call('designer', 'POST', '/v1/consult/bookings', payload)), JSON.stringify(payload)).toEqual([400, error]);
    }
    expect(await count('call_requests')).toBe(rows);
    expect(await count('mail_outbox')).toBe(mails);
  });

  it('a guest of the studio is not offered it', async () => {
    expect((await call('guest', 'POST', '/v1/consult/bookings', { ...book, date: DAY_E })).statusCode).toBe(403);
    expect((await call('guest', 'GET', '/v1/consult/slots')).statusCode).toBe(403);
  });

  it('reads back on the person’s own list with his timeline, and only theirs', async () => {
    const mine = (await call('designer', 'GET', '/v1/care/calls/mine')).json() as {
      calls: { id: string; state: string; booking: { mode: string; canCancel: boolean; progress: { steps: string[]; at: number; closed: boolean } } | null }[] };
    expect(mine.calls.find((c) => c.id === booked)).toMatchObject({
      state: 'requested',
      booking: { mode: 'Video call', canCancel: true, progress: { steps: ['Query sent', 'Admin reads it', 'Slot confirmed', 'Consulting call', 'Notes sent'], at: 0, closed: false } },
    });
    const theirs = (await call('assistant', 'GET', '/v1/care/calls/mine')).json() as { calls: { id: string }[] };
    expect(theirs.calls.map((c) => c.id)).not.toContain(booked);
  });

  it('only the person who booked it cancels it, once, while it is still to come — and the slot is free again', async () => {
    const colleague = await call('assistant', 'POST', `/v1/consult/bookings/${booked}/cancel`);
    expect(errorOf(colleague)).toEqual([404, 'There is no such booking of yours.']);
    const mails = await count('mail_outbox');
    const r = await call('designer', 'POST', `/v1/consult/bookings/${booked}/cancel`);
    expect(r.statusCode, r.body).toBe(200);
    expect(r.json()).toMatchObject({ id: booked, state: 'cancelled' });
    const [row] = await owner<{ cancelled_by: string; status: string; cancelled: boolean }[]>`
      select cancelled_by, status, cancelled_at is not null as cancelled from call_requests where id = ${booked}::uuid`;
    expect(row).toEqual({ cancelled_by: users.designer, status: 'closed', cancelled: true });
    expect(await count('mail_outbox')).toBe(mails + 1);
    expect((await outbox(CARE)).at(-1)?.subject).toBe('Call cancelled — Costume design for a movie');
    expect(errorOf(await call('designer', 'POST', `/v1/consult/bookings/${booked}/cancel`))).toEqual([409, 'This call is already cancelled.']);
    expect((await slots(DAY_A)).find((s) => s.time === '10:00')).toEqual({ time: '10:00', free: true });
    const again = await call('other', 'POST', '/v1/consult/bookings', { ...book, email: 'other@bookings.test' });
    expect(again.statusCode, again.body).toBe(201);
    const mine = (await call('designer', 'GET', '/v1/care/calls/mine')).json() as { calls: { id: string; state: string; booking: { canCancel: boolean } }[] };
    expect(mine.calls.find((c) => c.id === booked)).toMatchObject({ state: 'cancelled', booking: { canCancel: false } });
    // The team cannot bring a cancelled call back.
    const decide = await call('support', 'POST', `/v1/admin/care-queue/call_request/${booked}/decision`, { decision: 'confirmed', reason: 'Bringing it back' });
    expect(errorOf(decide)).toEqual([400, 'The person cancelled this call.']);
  });

  it('a call that has started, a closed one, and a Support-panel request cannot be cancelled', async () => {
    const [past] = await owner<{ id: string }[]>`insert into call_requests (org_id, user_id, topic, on_date, at_time, minutes, time_zone, name, email,
        slot_start, slot_end, mode, phone, query)
      values (${ORG}, ${users.designer}::uuid, 'Something else', '2026-01-05', '10:00', 30, 'Asia/Kolkata', 'Vesna', 'vesna@bookings.test',
        '2026-01-05T04:30:00Z', '2026-01-05T05:00:00Z', 'Phone call', '+91 98765 43210', 'A question asked long ago.') returning id`;
    expect(errorOf(await call('designer', 'POST', `/v1/consult/bookings/${past?.id ?? ''}/cancel`))).toEqual([409, 'This call has already started.']);
    const closed = await call('designer', 'POST', '/v1/consult/bookings', { ...book, date: DAY_B });
    expect(closed.statusCode, closed.body).toBe(201);
    await owner`update call_requests set status = 'closed' where id = ${(closed.json() as { id: string }).id}::uuid`;
    expect(errorOf(await call('designer', 'POST', `/v1/consult/bookings/${(closed.json() as { id: string }).id}/cancel`))).toEqual([409, 'This call is closed.']);
    const support = await call('designer', 'POST', '/v1/care/calls', { topic: 'Support', date: DAY_B, time: '11:30', minutes: 15, timeZone: 'Asia/Kolkata', name: 'Vesna', email: 'vesna@bookings.test' });
    expect(support.statusCode, support.body).toBe(201);
    expect(errorOf(await call('designer', 'POST', `/v1/consult/bookings/${(support.json() as { id: string }).id}/cancel`))).toEqual([404, 'There is no such booking of yours.']);
    expect(errorOf(await call('designer', 'POST', '/v1/consult/bookings/not-an-id/cancel'))).toEqual([404, 'There is no such booking of yours.']);
  });
});

describe('the movie-project wizard, scripts and AI services', () => {
  let pdfId = '';
  let wizardId = '';
  let picture = '';
  let colleagues = '';
  const wizard = {
    service: 'design', productionName: 'Working title', budget: '₹10–25 lakh', startOn: addDays(today, 90), updatesVia: 'Email',
    details: {
      kind: 'Feature film', industry: 'Bollywood', genres: ['Period drama', 'Romance'], want: ['Lead characters', 'Supporting cast'], characters: 14,
      cast: [{ name: 'VESNA', role: 'Lead', look: 'Tall, wool coats', ref: 'A reference film', from: 0, to: 60 }, { name: '  ', role: 'Lead' },
        { name: 'DRAGUTIN MILOSAVLJEVIC', role: 'Antagonist', from: 20, to: 100 }],
      refs: 'One per line', songs: 4, scenes: 110, locations: 12, shootDays: 40, exactBudget: '₹18,00,000', timeline: '3–6 months', scope: 'make',
      remarks: 'Fittings in Mumbai',
    },
    contactName: 'Vesna', contactEmail: 'vesna@bookings.test', contactPhone: '+91 98765 43210', page: '/consult/design',
  };

  beforeAll(async () => {
    const file = async (who: Who, kind: string, type: string, digit: string): Promise<string> =>
      (await owner<{ id: string }[]>`insert into org_files (org_id, kind, storage_key, sha256, byte_size, content_type, original_name, created_by)
        values (${ORG_OF[who]}, ${kind}, ${`orgs/${ORG_OF[who]}/projects/org/${digit.repeat(64)}`}, ${digit.repeat(64)}, 2048, ${type},
          'Untitled draft.pdf', ${users[who]}::uuid) returning id`)[0]?.id ?? '';
    pdfId = await file('designer', 'document', 'application/pdf', 'a');
    picture = await file('designer', 'picture', 'image/png', 'b');
    colleagues = await file('assistant', 'document', 'application/pdf', 'c');
  });

  it('keeps his answers in his words, takes the script PDF instead of a brief, and never names the file in a mail', async () => {
    const r = await call('designer', 'POST', '/v1/consult/requests', { ...wizard, scriptFileId: pdfId });
    expect(r.statusCode, r.body).toBe(201);
    const made = r.json() as { id: string; mailId: string };
    wizardId = made.id;
    const [row] = await owner<{ message: string | null; script_file_id: string; budget: string; details: Record<string, unknown> }[]>`
      select message, script_file_id, budget, details from consult_requests where id = ${made.id}::uuid`;
    expect(row).toMatchObject({ message: null, script_file_id: pdfId, budget: '₹10–25 lakh' });
    // The blank row he starts with is left out; the named ones are whole.
    expect(row?.details['cast']).toEqual([
      { name: 'VESNA', role: 'Lead', look: 'Tall, wool coats', ref: 'A reference film', from: 0, to: 60 },
      { name: 'DRAGUTIN MILOSAVLJEVIC', role: 'Antagonist', from: 20, to: 100 },
    ]);
    expect(row?.details).toMatchObject({ kind: 'Feature film', genres: ['Period drama', 'Romance'], scope: 'make', timeline: '3–6 months' });
    const [toCare] = await owner<{ text_body: string }[]>`select text_body from mail_outbox where id = ${made.mailId}::uuid`;
    expect(toCare?.text_body).toContain('A script PDF is attached to this request. Open it from the CMS, Consult us.');
    expect(toCare?.text_body).toContain('What do you need from us: Design and manufacture');
    const mails = await owner<{ text_body: string }[]>`select text_body from mail_outbox`;
    expect(mails.filter((m) => m.text_body.includes('Untitled draft'))).toEqual([]);
  });

  it('refuses a brief and a script both missing, a file that is not the person’s own PDF, and a broken character row', async () => {
    const rows = await count('consult_requests');
    const cases: [Record<string, unknown>, string][] = [
      [{ ...wizard }, 'Give us a short brief, or upload the script as a PDF.'],
      [{ ...wizard, scriptFileId: picture }, 'Upload the script as a PDF first.'],
      [{ ...wizard, scriptFileId: colleagues }, 'Upload the script as a PDF first.'],
      [{ ...wizard, scriptFileId: 'not-an-id' }, 'Upload the script as a PDF first.'],
      [{ ...wizard, message: 'A brief.', details: { cast: [{ name: 'VESNA', role: 'Hero' }] } }, 'VESNA: choose the role from the list.'],
      [{ ...wizard, message: 'A brief.', details: { cast: [{ name: 'VESNA', role: 'Lead', from: 70, to: 60 }] } },
        'VESNA: “Appears in the film” runs from 0% to 100%, the start first.'],
      [{ ...wizard, message: 'A brief.', details: { kind: 'Podcast' } }, 'Choose from the list for “What is it exactly?”.'],
      [{ ...wizard, message: 'A brief.', details: { scope: 'everything' } }, 'Choose from the list for “What do you need from us”.'],
      [{ ...wizard, service: 'ask', message: 'A question.', scriptFileId: pdfId, details: {} }, '“Ask us more” does not take a script PDF.'],
    ];
    for (const [payload, error] of cases) {
      expect(errorOf(await call('designer', 'POST', '/v1/consult/requests', payload)), JSON.stringify(payload)).toEqual([400, error]);
    }
    expect(await count('consult_requests')).toBe(rows);
  });

  it('a call booked from the request needs no query of its own, and is not a second lead', async () => {
    const r = await call('designer', 'POST', '/v1/consult/bookings', { ...book, date: DAY_C, query: '', consultRequestId: wizardId });
    expect(r.statusCode, r.body).toBe(201);
    const id = (r.json() as { id: string }).id;
    const [row] = await owner<{ consult_request_id: string; query: string | null }[]>`select consult_request_id, query from call_requests where id = ${id}::uuid`;
    expect(row).toEqual({ consult_request_id: wizardId, query: null });
    const [leads] = await owner<{ n: number }[]>`select count(*)::int as n from cms_leads where origin_kind = 'call_request' and origin_id = ${id}::uuid`;
    expect(leads?.n).toBe(0);
    const theirs = await call('assistant', 'POST', '/v1/consult/bookings', { ...book, date: DAY_C, time: '12:00', query: '', consultRequestId: wizardId });
    expect(errorOf(theirs)).toEqual([404, 'There is no such request of yours.']);
  });

  it('scripts need a name, and keep his stages; AI services need at least one of his six', async () => {
    const base = { contactName: 'Vesna', contactEmail: 'vesna@bookings.test' };
    expect(errorOf(await call('designer', 'POST', '/v1/consult/requests', { ...base, service: 'scripts', details: {} }))).toEqual([400, 'Name your script first.']);
    const scripts = await call('designer', 'POST', '/v1/consult/requests', {
      ...base, service: 'scripts', productionName: 'Untitled one', message: 'Two sisters return to a hill town.',
      details: { characterNotes: 'Two sisters', world: 'A hill town', beats: 'Arrival, a storm', tone: 'Warm', ideas: '20', genreMix: 'Mixed genres', deliverAs: 'Documents' },
    });
    expect(scripts.statusCode, scripts.body).toBe(201);
    expect(errorOf(await call('designer', 'POST', '/v1/consult/requests', { ...base, service: 'ai', details: {} }))).toEqual([400, 'Select at least one service.']);
    expect(errorOf(await call('designer', 'POST', '/v1/consult/requests', { ...base, service: 'ai', details: { implement: ['magic'] } })))
      .toEqual([400, 'Choose from the list for “Services to implement”.']);
    const ai = await call('designer', 'POST', '/v1/consult/requests', { ...base, service: 'ai', details: { implement: ['design_map', 'scene_research'] } });
    expect(ai.statusCode, ai.body).toBe(201);
    const [row] = await owner<{ message: string | null; details: unknown }[]>`select message, details from consult_requests where id = ${(ai.json() as { id: string }).id}::uuid`;
    expect(row).toEqual({ message: null, details: { implement: ['design_map', 'scene_research'] } });
  });

  it('his CMS lists the requests and bookings, and opens a script with a minute’s link — audited, never for a role without Leads', async () => {
    const listed = await call('support', 'GET', '/v1/admin/cms/consult');
    expect(listed.statusCode, listed.body).toBe(200);
    const body = listed.json() as { hours: unknown; requests: { id: string; kind: string; status: string; title: string; hasScript?: boolean; scope: string; slot?: string; mode?: string }[] };
    expect(body.hours).toEqual({ days: [1, 2, 3, 4, 5, 6], opens: '10:00', closes: '18:00', breakFrom: '13:00', breakTo: '14:00' });
    expect(body.requests.find((x) => x.id === wizardId)).toMatchObject({ kind: 'consult', hasScript: true, scope: 'Design and manufacture', title: 'Working title' });
    const calls = body.requests.filter((x) => x.kind === 'call' && x.mode !== undefined && x.mode !== null);
    expect(calls.length).toBeGreaterThan(0);
    expect(calls.some((x) => x.status === 'Cancelled')).toBe(true);

    const open = await call('support', 'GET', `/v1/admin/cms/consult/${wizardId}/script`);
    expect(open.statusCode, open.body).toBe(200);
    expect(open.json()).toMatchObject({ expiresInSeconds: 60, name: 'Untitled draft.pdf' });
    expect((open.json() as { url: string }).url).toContain('a'.repeat(64));
    const [audit] = await owner<{ n: number }[]>`select count(*)::int as n from admin_audit where action = 'consult.script.open' and target_id = ${wizardId}`;
    expect(audit?.n).toBe(1);
    const none = await owner<{ id: string }[]>`select id from consult_requests where script_file_id is null limit 1`;
    expect(errorOf(await call('support', 'GET', `/v1/admin/cms/consult/${none[0]?.id ?? ''}/script`))).toEqual([404, 'This request has no script attached.']);
    expect((await call('finance', 'GET', `/v1/admin/cms/consult/${wizardId}/script`)).statusCode).toBe(403);
    expect((await call('designer', 'GET', `/v1/admin/cms/consult/${wizardId}/script`)).statusCode).toBe(403);
  });

  it('his CMS sets the call hours — checked whole and audited — and the calendar follows them', async () => {
    const lunch = { days: [1, 2, 3, 4, 5, 6], opens: '10:00', closes: '17:00', breakFrom: '13:00', breakTo: '14:00' };
    expect((await call('finance', 'PUT', '/v1/admin/cms/consult/hours', lunch)).statusCode).toBe(403);
    expect((await call('designer', 'PUT', '/v1/admin/cms/consult/hours', lunch)).statusCode).toBe(403);
    const bad = await call('support', 'PUT', '/v1/admin/cms/consult/hours', { ...lunch, opens: '10:15' });
    expect(bad.statusCode).toBe(400);
    const r = await call('support', 'PUT', '/v1/admin/cms/consult/hours', lunch);
    expect(r.statusCode, r.body).toBe(200);
    expect(r.json()).toMatchObject({ hoursInWords: 'Mon to Sat, 10 AM to 5 PM IST, closed 1 PM to 2 PM' });
    const [audit] = await owner<{ n: number }[]>`select count(*)::int as n from admin_audit where action = 'consult.hours'`;
    expect(audit?.n).toBe(1);
    const times = (await slots(DAY_D)).map((s) => s.time);
    expect(times).toEqual(['10:00', '10:30', '11:00', '11:30', '12:00', '12:30', '14:00', '14:30', '15:00', '15:30', '16:00', '16:30']);
    expect(errorOf(await call('designer', 'POST', '/v1/consult/bookings', { ...book, date: DAY_D, time: '13:00' })))
      .toEqual([400, 'Calls run Mon to Sat, 10 AM to 5 PM IST, closed 1 PM to 2 PM. Pick one of the free times.']);
    const back = await call('support', 'PUT', '/v1/admin/cms/consult/hours', { days: [1, 2, 3, 4, 5, 6], opens: '10:00', closes: '18:00', breakFrom: '13:00', breakTo: '14:00' });
    expect(back.statusCode, back.body).toBe(200);
  });
});
