/**
 * A STUDENT'S REGISTRATION AND ITS APPROVAL (0191; sir's 10 December "Register
 * as Student") — sending one, the guardian rule under 18, the ID file kept as
 * what its bytes say it is, who reads it and who cannot, approve, decline with
 * a reason, sending it again, and a studio whose only owner is the student.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import { APPROVED_IS_FINAL, DECIDED_ALREADY, NOT_YOURS_TO_DECIDE, referenceOf } from '../src/routes/student-registrations.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const ORG = 'e7e7e7e7-e7e7-4e7e-8e7e-e7e7e7e7e7e7';
const OTHER = 'f8f8f8f8-f8f8-4f8f-8f8f-f8f8f8f8f8f8';
const SOLO = 'a9a9a9a9-a9a9-4a9a-8a9a-a9a9a9a9a9a9';

let app: FastifyInstance;
let owner: postgres.Sql;
const who = { owner: '', teacher: '', admin: '', student: '', minor: '', classmate: '', outsider: '', solo: '' };

const as = (sub: string, org = ORG) => ({ authorization: `Bearer ${app.jwt.sign({ sub })}`, 'x-org-id': org });
const call = (method: 'GET' | 'POST' | 'PUT', url: string, payload: unknown, headers: Record<string, string>) =>
  app.inject({ method, url, headers, ...(payload === undefined ? {} : { payload: payload as never }) });

const PDF = Buffer.from('%PDF-1.4\n% a student identity card, drawn for the test\n');
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
const dataUrl = (type: string, bytes: Buffer): string => `data:${type};base64,${bytes.toString('base64')}`;

/** Sir's form, filled in as an adult with a mentor. Each test changes what it is about. */
const form = (over: Record<string, unknown> = {}): Record<string, unknown> => ({
  institute: 'Institute of Design', course: 'BDes Costume Design', yearOfStudy: '3rd', mentorId: who.teacher,
  interests: ['Period costume', 'Film'], goals: ['Learn', 'Build a portfolio'], portfolioUrl: 'instagram.com/a-student',
  adult: true, confirmAccurate: true, agreeContact: true,
  idFile: { dataUrl: dataUrl('application/pdf', PDF), name: 'student-id.pdf' },
  ...over,
});

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  owner = postgres(OWNER_URL, { max: 1, onnotice: () => {} });
  const mk = async (email: string, name: string, persona: string): Promise<string> =>
    (await owner<{ id: string }[]>`insert into users (email, display_name, persona) values (${email}, ${name}, ${persona}) returning id`)[0]?.id ?? '';
  for (const [org, name] of [[ORG, 'Class Studio'], [OTHER, 'Elsewhere'], [SOLO, 'Own Studio']] as const) {
    await owner`select set_config('app.current_org', ${org}, false)`;
    await owner`insert into orgs (id, org_id, name) values (${org}, ${org}, ${name})`;
  }
  who.owner = await mk('owner@reg.test', 'Studio Owner', 'designer');
  who.teacher = await mk('teacher@reg.test', 'Tara Wynn', 'designer');
  who.admin = await mk('admin@reg.test', 'Ari Admin', 'designer');
  who.student = await mk('student@reg.test', 'Sol Reyes', 'student');
  who.minor = await mk('minor@reg.test', 'Mira Young', 'student');
  who.classmate = await mk('classmate@reg.test', 'Ivo Marsh', 'student');
  who.outsider = await mk('outsider@reg.test', 'Out Sider', 'designer');
  who.solo = await mk('solo@reg.test', 'Solo Learner', 'student');
  const member = async (org: string, user: string, role: string): Promise<void> => {
    await owner`select set_config('app.current_org', ${org}, false)`;
    await owner`insert into memberships (org_id, user_id, role) values (${org}, ${user}::uuid, ${role})`;
  };
  await member(ORG, who.owner, 'owner');
  await member(ORG, who.teacher, 'designer');
  await member(ORG, who.admin, 'admin');
  for (const s of [who.student, who.minor, who.classmate]) await member(ORG, s, 'designer');
  await member(OTHER, who.outsider, 'owner');
  await member(SOLO, who.solo, 'owner');
  app = await buildServer({ databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 1, storage: TEST_STORAGE });
  await app.ready();
}, 60_000);

afterAll(async () => {
  await app?.close();
  await owner?.end({ timeout: 5 });
});

const outbox = async (to: string): Promise<{ subject: string; text_body: string }[]> =>
  owner<{ subject: string; text_body: string }[]>`select subject, text_body from mail_outbox where to_email = ${to} order by created_at, id`;

let registrationId = '';

describe('sending a registration', () => {
  it('before sending: no registration, the teachers a student may name, and sir’s lists', async () => {
    const r = await call('GET', '/v1/students/registration', undefined, as(who.student));
    expect(r.statusCode, r.body).toBe(200);
    const b = r.json();
    expect(b.registration).toBeNull();
    expect(b.account).toEqual({ name: 'Sol Reyes', email: 'student@reg.test' });
    // Owners, admins and designers who are not students; never the student themself, never a classmate.
    expect((b.teachers as { name: string }[]).map((t) => t.name)).toEqual(['Ari Admin', 'Studio Owner', 'Tara Wynn']);
    expect(b.options.yearsOfStudy).toEqual(['1st', '2nd', '3rd', '4th', 'Postgraduate']);
    expect(b.options.goals).toEqual(['Learn', 'Build a portfolio', 'Find an internship', 'Join the community']);
    // Nobody named yet: the owner decides.
    expect(b.deciders).toEqual([{ id: who.owner, name: 'Studio Owner', as: 'owner' }]);
  });

  it('refuses a registration with no ID file, a bad chip, both confirmations unticked, or a mentor who is not a teacher here', async () => {
    const cases: [Record<string, unknown>, RegExp][] = [
      [form({ idFile: undefined }), /Student ID or admission letter is required/],
      [form({ interests: ['Astrophysics'] }), /Interests is required/],
      [form({ goals: [] }), /What do you want from the studio\? is required/],
      [form({ yearOfStudy: '5th' }), /Year of study is required/],
      [form({ agreeContact: false }), /tick both confirmations/],
      [form({ mentorId: who.classmate }), /mentor from the studio’s teachers/],
      [form({ mentorId: who.outsider }), /mentor from the studio’s teachers/],
      [form({ portfolioUrl: 'not a link' }), /valid link/],
      [form({ extra: 1 }), /unknown field/],
    ];
    for (const [body, said] of cases) {
      const r = await call('PUT', '/v1/students/registration', body, as(who.student));
      expect(r.statusCode, r.body).toBe(400);
      expect(r.json().error).toMatch(said);
    }
    expect((await call('GET', '/v1/students/registration', undefined, as(who.student))).json().registration).toBeNull();
  });

  it('the ID file is kept as what its bytes say: a text file called a PDF, a picture called a PDF and a file over 5 MB are refused', async () => {
    const send = (idFile: unknown) => call('PUT', '/v1/students/registration', form({ idFile }), as(who.student));
    const text = await send({ dataUrl: dataUrl('application/pdf', Buffer.from('<html>not a pdf</html>')), name: 'id.pdf' });
    expect(text.statusCode).toBe(400);
    expect(text.json().error).toMatch(/not a PDF, JPG, PNG or WebP/);
    const lying = await send({ dataUrl: dataUrl('application/pdf', PNG), name: 'id.pdf' });
    expect(lying.statusCode).toBe(400);
    expect(lying.json().error).toBe('The file was sent as application/pdf, but its contents are image/png.');
    const big = Buffer.concat([PDF, Buffer.alloc(5 * 1024 * 1024)]);
    const huge = await send({ dataUrl: dataUrl('application/pdf', big), name: 'id.pdf' });
    expect(huge.statusCode, huge.body).toBe(400);
    expect(huge.json().error).toMatch(/5 MB at most/);
  });

  it('sends it: pending, a reference from its own id, the portfolio given its https://, and the named teacher is told', async () => {
    const r = await call('PUT', '/v1/students/registration', form(), as(who.student));
    expect(r.statusCode, r.body).toBe(200);
    const reg = r.json().registration;
    registrationId = reg.id as string;
    expect(reg).toMatchObject({
      status: 'pending', reference: referenceOf(registrationId), institute: 'Institute of Design', yearOfStudy: '3rd',
      mentor: { id: who.teacher, name: 'Tara Wynn' }, portfolioUrl: 'https://instagram.com/a-student', adult: true, guardian: null,
      idFile: { name: 'student-id.pdf', mediaType: 'application/pdf', byteSize: PDF.length }, decidedAt: null, declineReason: null,
    });
    expect(r.json().deciders.map((d: { name: string; as: string }) => `${d.name}:${d.as}`)).toEqual(['Tara Wynn:teacher', 'Studio Owner:owner']);
    const mail = await outbox('teacher@reg.test');
    expect(mail).toHaveLength(1);
    expect(mail[0]?.subject).toBe('Sol Reyes sent their student registration');
    // The owner is not mailed when a teacher was named.
    expect(await outbox('owner@reg.test')).toHaveLength(0);
  });
});

describe('under 18', () => {
  const minorForm = (over: Record<string, unknown> = {}) => form({ adult: false, mentorId: null, guardianName: 'Rhea Young',
    guardianEmail: 'rhea@family.test', guardianConsent: true, ...over });

  it('REFUSES a registration without the guardian’s name, an email or phone, or their consent', async () => {
    const cases: [Record<string, unknown>, RegExp][] = [
      [minorForm({ guardianName: undefined }), /guardian’s full name is required/],
      [minorForm({ guardianName: '   ' }), /guardian’s full name is required/],
      [minorForm({ guardianEmail: undefined }), /guardian’s e-mail or phone/],
      [minorForm({ guardianConsent: false }), /guardian’s consent is required/],
      [minorForm({ guardianConsent: undefined }), /guardian’s consent is required/],
      [minorForm({ guardianEmail: 'nope' }), /valid e-mail for your guardian/],
      [minorForm({ guardianEmail: undefined, guardianPhone: 'call me' }), /guardian’s phone with digits/],
      [form({ adult: undefined }), /18 or older/],
    ];
    for (const [body, said] of cases) {
      const r = await call('PUT', '/v1/students/registration', body, as(who.minor));
      expect(r.statusCode, r.body).toBe(400);
      expect(r.json().error).toMatch(said);
    }
    expect((await call('GET', '/v1/students/registration', undefined, as(who.minor))).json().registration).toBeNull();
  });

  it('accepts one with a guardian’s name, a phone and consent, records when consent was given, and tells the owner', async () => {
    const r = await call('PUT', '/v1/students/registration', minorForm({ guardianEmail: null, guardianPhone: '+91 98200 00000',
      idFile: { dataUrl: dataUrl('image/png', PNG), name: 'C:\\photos\\admission-letter.png' } }), as(who.minor));
    expect(r.statusCode, r.body).toBe(200);
    const reg = r.json().registration;
    expect(reg).toMatchObject({ adult: false, mentor: null, guardian: { name: 'Rhea Young', email: null, phone: '+91 98200 00000' },
      idFile: { name: 'admission-letter.png', mediaType: 'image/png' } });
    expect(Date.parse(reg.guardian.consentAt as string)).not.toBeNaN();
    // No teacher named: the owner decides, and is told.
    expect(await outbox('owner@reg.test')).toHaveLength(1);
  });

  it('the database refuses it too, whatever the API does: an under-18 row with no guardian is a check violation', async () => {
    const [row] = await owner<{ id: string }[]>`select id from student_registrations where student_id = ${who.minor}::uuid`;
    let caught: { code?: string; constraint_name?: string } | undefined;
    try {
      await owner`update student_registrations set guardian_name = null where id = ${row?.id ?? ''}::uuid`;
    } catch (error) {
      caught = error as typeof caught;
    }
    expect(caught?.code).toBe('23514');
    expect(caught?.constraint_name).toBe('student_registrations_guardian_when_minor');
  });
});

describe('who reads a registration and its ID file', () => {
  it('the student opens their own file, and the bytes are the ones they sent', async () => {
    const r = await call('GET', '/v1/students/registration/id-file', undefined, as(who.student));
    expect(r.statusCode, r.body).toBe(200);
    const got = await fetch(r.json().url as string);
    expect(got.status).toBe(200);
    expect(Buffer.from(await got.arrayBuffer()).equals(PDF)).toBe(true);
  });

  it('the named teacher sees it in their queue and opens the file — and the look is written in the audit log', async () => {
    const q = await call('GET', '/v1/students/registrations?status=pending', undefined, as(who.teacher));
    expect(q.statusCode, q.body).toBe(200);
    const regs = q.json().registrations as { id: string; canDecide: boolean; decideAs: string; student: { name: string } }[];
    // The teacher sees the one naming them, not the minor's, which named nobody.
    expect(regs.map((x) => x.id)).toEqual([registrationId]);
    expect(regs[0]).toMatchObject({ canDecide: true, decideAs: 'teacher', student: { name: 'Sol Reyes' } });
    const f = await call('GET', `/v1/students/registrations/${registrationId}/id-file`, undefined, as(who.teacher));
    expect(f.statusCode, f.body).toBe(200);
    expect(Buffer.from(await (await fetch(f.json().url as string)).arrayBuffer()).equals(PDF)).toBe(true);
    const [audit] = await owner<{ n: number }[]>`select count(*)::int as n from audit_events
      where action = 'student.id_file.url' and target_id = ${registrationId} and actor_user_id = ${who.teacher}::uuid`;
    expect(audit?.n).toBe(1);
  });

  it('the owner sees every one in the studio and opens the file', async () => {
    const q = (await call('GET', '/v1/students/registrations', undefined, as(who.owner))).json().registrations as { student: { name: string }; canDecide: boolean; decideAs: string }[];
    expect(q.map((x) => x.student.name).sort()).toEqual(['Mira Young', 'Sol Reyes']);
    expect(q.every((x) => x.canDecide && x.decideAs === 'owner')).toBe(true);
    expect((await call('GET', `/v1/students/registrations/${registrationId}/id-file`, undefined, as(who.owner))).statusCode).toBe(200);
  });

  it('A CLASSMATE, AN ADMIN WHO IS NOT THE OWNER, AND ANOTHER STUDIO READ NOTHING — the row and its file are a 404', async () => {
    for (const [user, org] of [[who.classmate, ORG], [who.admin, ORG], [who.outsider, OTHER]] as const) {
      expect((await call('GET', '/v1/students/registrations', undefined, as(user, org))).json().registrations, `${user} saw a registration`).toEqual([]);
      const f = await call('GET', `/v1/students/registrations/${registrationId}/id-file`, undefined, as(user, org));
      expect(f.statusCode, `${user} reached the ID file`).toBe(404);
    }
    // A classmate has no registration of their own, so no file to open either.
    expect((await call('GET', '/v1/students/registration/id-file', undefined, as(who.classmate))).statusCode).toBe(404);
  });

  it('the student does not open their file through the deciding side: it is not theirs to decide', async () => {
    const f = await call('GET', `/v1/students/registrations/${registrationId}/id-file`, undefined, as(who.student));
    expect(f.statusCode).toBe(403);
    expect(f.json().error).toBe(NOT_YOURS_TO_DECIDE);
  });
});

describe('approve and decline', () => {
  it('nobody but the named teacher or the owner decides: a classmate gets a 404, the student a 403', async () => {
    expect((await call('POST', `/v1/students/registrations/${registrationId}/approve`, {}, as(who.classmate))).statusCode).toBe(404);
    expect((await call('POST', `/v1/students/registrations/${registrationId}/approve`, {}, as(who.admin))).statusCode).toBe(404);
    const self = await call('POST', `/v1/students/registrations/${registrationId}/approve`, {}, as(who.student));
    expect(self.statusCode).toBe(403);
    expect((await call('GET', '/v1/students/registration', undefined, as(who.student))).json().registration.status).toBe('pending');
  });

  it('the teacher approves; it is decided once; the student reads who approved it, is told, and cannot change it any more', async () => {
    const a = await call('POST', `/v1/students/registrations/${registrationId}/approve`, {}, as(who.teacher));
    expect(a.statusCode, a.body).toBe(200);
    expect(a.json().registration).toMatchObject({ status: 'approved', decidedBy: 'Tara Wynn', declineReason: null });
    const again = await call('POST', `/v1/students/registrations/${registrationId}/decline`, { reason: 'Changed my mind' }, as(who.owner));
    expect(again.statusCode).toBe(409);
    expect(again.json().error).toBe(DECIDED_ALREADY);
    const mine = (await call('GET', '/v1/students/registration', undefined, as(who.student))).json().registration;
    expect(mine).toMatchObject({ status: 'approved', decidedBy: 'Tara Wynn' });
    expect((await outbox('student@reg.test')).map((m) => m.subject)).toEqual(['Your student registration with Class Studio is approved']);
    const edit = await call('PUT', '/v1/students/registration', form({ course: 'Something else' }), as(who.student));
    expect(edit.statusCode).toBe(409);
    expect(edit.json().error).toBe(APPROVED_IS_FINAL);
  });

  it('the owner declines with a reason the student reads; the student corrects it and sends it again, keeping the file', async () => {
    const [mira] = (await call('GET', '/v1/students/registrations?status=pending', undefined, as(who.owner))).json().registrations as { id: string }[];
    expect(mira).toBeDefined();
    const id = mira?.id ?? '';
    const bare = await call('POST', `/v1/students/registrations/${id}/decline`, { reason: '  ' }, as(who.owner));
    expect(bare.statusCode).toBe(400);
    expect(bare.json().error).toMatch(/Say why it is declined/);
    // The teacher was not named on this one, so it is not theirs to see.
    expect((await call('POST', `/v1/students/registrations/${id}/decline`, { reason: 'x' }, as(who.teacher))).statusCode).toBe(404);
    const d = await call('POST', `/v1/students/registrations/${id}/decline`, { reason: 'The admission letter is cut off; send the whole page.' }, as(who.owner));
    expect(d.statusCode, d.body).toBe(200);
    const seen = (await call('GET', '/v1/students/registration', undefined, as(who.minor))).json().registration;
    expect(seen).toMatchObject({ status: 'declined', decidedBy: 'Studio Owner', declineReason: 'The admission letter is cut off; send the whole page.' });
    expect((await outbox('minor@reg.test'))[0]?.text_body).toContain('The admission letter is cut off; send the whole page.');

    const again = await call('PUT', '/v1/students/registration', form({ adult: false, mentorId: who.teacher, guardianName: 'Rhea Young',
      guardianPhone: '+91 98200 00000', guardianConsent: true, idFile: undefined, course: 'BDes Costume Design (2nd year)' }), as(who.minor));
    expect(again.statusCode, again.body).toBe(200);
    expect(again.json().registration).toMatchObject({ id, status: 'pending', decidedBy: null, decidedAt: null, declineReason: null,
      course: 'BDes Costume Design (2nd year)', idFile: { name: 'admission-letter.png' }, mentor: { name: 'Tara Wynn' } });
    // Consent given before is kept with its first moment.
    expect(again.json().registration.guardian.consentAt).toBe(seen.guardian.consentAt);
    // Named now, the teacher sees it.
    expect(((await call('GET', '/v1/students/registrations?status=pending', undefined, as(who.teacher))).json().registrations as { id: string }[]).map((x) => x.id)).toEqual([id]);
  });

  it('a studio whose only owner is the student: nobody can decide it, and the student cannot approve their own', async () => {
    const r = await call('PUT', '/v1/students/registration', form({ mentorId: null }), as(who.solo, SOLO));
    expect(r.statusCode, r.body).toBe(200);
    expect(r.json().deciders).toEqual([]);
    expect((await call('GET', '/v1/students/registrations', undefined, as(who.solo, SOLO))).json().registrations).toEqual([]);
    const self = await call('POST', `/v1/students/registrations/${r.json().registration.id as string}/approve`, {}, as(who.solo, SOLO));
    expect(self.statusCode).toBe(403);
  });
});
