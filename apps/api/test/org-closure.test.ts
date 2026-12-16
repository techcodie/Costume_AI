/**
 * UPDATE 5 · PROMPT 16d — closing a studio.
 *
 * Pinned:
 *   - owners only, with the studio's name typed and a reason;
 *   - the Razorpay subscription is cancelled FIRST: when Razorpay refuses, or
 *     payments are not set up, nothing else happens;
 *   - the studio turns read-only (export still works), closes fourteen days
 *     on, and every member is mailed;
 *   - a cancelled closure loses nothing, counted table by table;
 *   - on the day (the database's clock), every stored file goes and NO row is
 *     left in any of the organisation's tables, counted table by table —
 *     only the closure's record and, until it is sent, the owner's mail
 *     saying what was removed; then the organisation itself goes.
 */
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import type { RazorpayConfig } from '../src/billing/razorpay.js';
import { TYPE_THE_NAME } from '../src/routes/org-console.js';
import { createS3Storage, ensureBucket } from '../src/storage.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const ORG = 'f9f9f9f9-f9f9-4f9f-8f9f-f9f9f9f9f9f9';
const NEIGHBOUR = 'fafafafa-fafa-4afa-8afa-fafafafafafa';
const NAME = 'Closing Costume Co';
const storage = createS3Storage(TEST_STORAGE);

let app: FastifyInstance;
let owner: postgres.Sql;
let close: () => Promise<void> = async () => {};
let razorpayAnswers = 400;
const cancels: string[] = [];
const who = { owner: '', designer: '' };
let storedKey = '';
let idFileKey = '';
let lawPictureKey = '';

const as = (k: keyof typeof who, method: 'GET' | 'POST' | 'DELETE', url: string, payload?: Record<string, unknown>) => app.inject({
  method, url, headers: { authorization: `Bearer ${app.jwt.sign({ sub: who[k] })}`, 'x-org-id': ORG }, ...(payload === undefined ? {} : { payload }),
});

/** Rows of this organisation in every table that holds an organisation's rows, read from the catalog. */
async function rowsByTable(org: string): Promise<Map<string, number>> {
  const cols = await owner<{ table_name: string; column_name: string }[]>`select table_name, column_name from app.org_owned_columns()`;
  const out = new Map<string, number>();
  for (const c of cols) {
    const [r] = await owner.unsafe<{ n: string }[]>(`select count(*)::text as n from public."${c.table_name}" where "${c.column_name}" = $1`, [org]);
    out.set(c.table_name, (out.get(c.table_name) ?? 0) + Number(r?.n ?? '-1'));
  }
  return out;
}

beforeAll(async () => {
  const server = createServer((req: IncomingMessage, res: ServerResponse) => {
    cancels.push(req.url ?? '');
    if (razorpayAnswers !== 200) { res.writeHead(razorpayAnswers, { 'content-type': 'application/json' }); res.end(JSON.stringify({ error: { description: 'refused by the stand-in' } })); return; }
    res.writeHead(200, { 'content-type': 'application/json' });
    const t = Math.floor(Date.now() / 1000);
    res.end(JSON.stringify({ id: 'sub_Closing1', plan_id: 'plan_Gold', status: 'active', current_start: t - 5 * 86_400, current_end: t + 25 * 86_400 }));
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  close = () => new Promise((resolve) => { server.closeAllConnections(); server.close(() => resolve()); });
  const razorpay: RazorpayConfig = {
    keyId: 'rzp_test_closing', keySecret: 'not-a-real-secret', webhookSecret: null,
    planIds: { plus: 'plan_Plus', gold: 'plan_Gold', platinum: 'plan_Platinum' }, apiBase: origin, checkoutUrl: `${origin}/checkout.js`,
  };
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  await ensureBucket(TEST_STORAGE);
  owner = postgres(OWNER_URL, { max: 2, onnotice: () => {} });
  await owner`insert into orgs (id, org_id, name) values (${ORG}, ${ORG}, ${NAME}), (${NEIGHBOUR}, ${NEIGHBOUR}, 'The Neighbours')`;
  for (const [k, role] of [['owner', 'owner'], ['designer', 'designer']] as const) {
    who[k] = (await owner<{ id: string }[]>`insert into users (email, display_name, email_verified_at) values (${`${k}@closing.test`}, ${`Person ${k}`}, now()) returning id`)[0]?.id ?? '';
    await owner`insert into memberships (org_id, user_id, role) values (${ORG}, ${who[k]}::uuid, ${role})`;
  }
  const n = (await owner<{ id: string }[]>`insert into users (email) values ('next@door.test') returning id`)[0]?.id ?? '';
  await owner`insert into memberships (org_id, user_id, role) values (${NEIGHBOUR}, ${n}::uuid, 'owner')`;
  await owner`insert into projects (org_id, title) values (${NEIGHBOUR}, 'Next door film')`;
  // A studio with some of everything: productions (one archived), characters, a stored file, a lead it published, a discussion decision.
  const p1 = (await owner<{ id: string }[]>`insert into projects (org_id, title) values (${ORG}, 'Film one') returning id`)[0]?.id ?? '';
  await owner`insert into projects (org_id, title, archived_at) values (${ORG}, 'Film two', now())`;
  await owner`insert into characters (org_id, project_id, normalized, canonical_name) values (${ORG}, ${p1}, 'VESNA', 'Vesna')`;
  const sha = '1'.repeat(64);
  storedKey = `orgs/${ORG}/projects/${p1}/${sha}`;
  await storage.put(storedKey, new TextEncoder().encode('kept until the day'), 'image/png');
  await owner`insert into org_files (org_id, project_id, kind, storage_key, sha256, byte_size, content_type, original_name, created_by)
    values (${ORG}, ${p1}, 'picture', ${storedKey}, ${sha}, 18, 'image/png', 'swatch.png', ${who.owner})`;
  // A student's registration (0191) and the identity document it names: both go on the day, with the rest.
  const student = (await owner<{ id: string }[]>`insert into users (email, display_name) values ('student@closing.test', 'Person student') returning id`)[0]?.id ?? '';
  await owner`insert into memberships (org_id, user_id, role) values (${ORG}, ${student}::uuid, 'designer')`;
  const idSha = '2'.repeat(64);
  idFileKey = `student-ids/${ORG}/${student}/${idSha}`;
  await storage.put(idFileKey, new TextEncoder().encode('an identity card'), 'image/png');
  await owner`insert into student_registrations (org_id, student_id, institute, course, year_of_study, mentor_id, interests, goals,
      id_file_storage_key, id_file_sha256, id_file_media_type, id_file_byte_size, id_file_name, adult, status, submitted_at)
    values (${ORG}, ${student}::uuid, 'Closing Institute', 'Costume design', '1st', ${who.owner}::uuid, ${['Theatre']}, ${['Learn']},
      ${idFileKey}, ${idSha}, 'image/png', 16, 'card.png', true, 'pending', now())`;
  await owner`insert into student_join_links (org_id, token_hash, created_by, expires_at) values (${ORG}, ${'3'.repeat(64)}, ${who.owner}, now() + interval '30 days')`;
  // A picture of a design in the Fashion Law Library (0229), stored under its own prefix: it goes on the day too.
  const lawSha = '4'.repeat(64);
  lawPictureKey = `fashion-law/${ORG}/${lawSha}`;
  await storage.put(lawPictureKey, new TextEncoder().encode('a design'), 'image/jpeg');
  await owner`insert into law_images (org_id, user_id, sha256, media_type, bytes, width, height) values (${ORG}, ${student}::uuid, ${lawSha}, 'image/jpeg', 8, 10, 10)`;
  app = await buildServer({ databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 2, storage: TEST_STORAGE, razorpay, publicUrl: 'https://studio.example' });
  await app.ready();
  const lead = await as('owner', 'POST', '/v1/leads', {
    title: 'Tailor for a short', category: 'Tailors', budget: '₹10,000', neededBy: '2026-12-20', place: 'Pune', brief: 'Two suits.',
    needs: 'Suits', deliverables: 'Two suits', contact: { name: 'Owner', role: 'Designer', email: 'owner@closing.test', phone: '+91 22 4000 1234' },
  });
  expect(lead.statusCode, lead.body).toBe(201);
  // A paying studio: the Razorpay subscription must go first.
  await owner`update subscriptions set plan = 'gold', status = 'active', razorpay_subscription_id = 'sub_Closing1', trial_ends_at = null,
              current_period_start = now() - interval '5 days', current_period_end = now() + interval '25 days' where org_id = ${ORG}`;
}, 120_000);

afterAll(async () => {
  await app?.close();
  await owner?.end({ timeout: 5 });
  await close();
});

describe('asking to close', () => {
  it('is for the owner only, with the studio’s name typed and a reason', async () => {
    expect((await as('designer', 'POST', '/v1/org/closure', { confirm: NAME, reason: 'Wrapping up' })).statusCode).toBe(403);
    expect((await as('owner', 'POST', '/v1/org/closure', { confirm: 'closing costume co', reason: 'Wrapping up' })).json().error).toBe(TYPE_THE_NAME);
    expect((await as('owner', 'POST', '/v1/org/closure', { confirm: NAME, reason: 'no' })).statusCode).toBe(400);
  });

  it('when Razorpay refuses to cancel the subscription, nothing else happens', async () => {
    razorpayAnswers = 400;
    const before = await rowsByTable(ORG);
    const r = await as('owner', 'POST', '/v1/org/closure', { confirm: NAME, reason: 'Wrapping up' });
    expect(r.statusCode).toBe(502);
    expect(r.json().error).toMatch(/^Razorpay did not cancel the subscription, so the studio is not closing\./);
    expect(cancels.at(-1)).toBe('/v1/subscriptions/sub_Closing1/cancel');
    expect(await rowsByTable(ORG)).toEqual(before);
    expect((await owner`select 1 from org_closures where org_id = ${ORG}`).length).toBe(0);
  });

  it('cancels the subscription first, then turns the studio read-only for fourteen days and mails every member', async () => {
    razorpayAnswers = 200;
    const r = await as('owner', 'POST', '/v1/org/closure', { confirm: NAME, reason: 'Wrapping up the company' });
    expect(r.statusCode, r.body).toBe(201);
    const [c] = await owner<{ days: number }[]>`select extract(epoch from scheduled_for - requested_at) / 86400 as days from org_closures where org_id = ${ORG}`;
    expect(Number(c?.days)).toBe(14);
    const [sub] = await owner<{ cancel_at_period_end: boolean }[]>`select cancel_at_period_end from subscriptions where org_id = ${ORG}`;
    expect(sub?.cancel_at_period_end).toBe(true);
    const write = await as('owner', 'POST', '/v1/projects', { title: 'Refused while closing' });
    expect(write.statusCode).toBe(402);
    expect(write.json().error).toMatch(/^This studio is closing on .+, so it is read-only: everything can still be viewed and exported/);
    expect((await as('owner', 'POST', '/v1/org/export')).statusCode).toBe(202);
    const mails = await owner<{ to_email: string }[]>`select to_email from mail_outbox where org_id = ${ORG} and subject like ${`${NAME} will close on%`} order by to_email`;
    expect(mails.map((m) => m.to_email)).toEqual(['designer@closing.test', 'owner@closing.test', 'student@closing.test']);
  });
});

describe('cancelling the closure', () => {
  it('loses nothing — every table has at least what it had — and the studio can be worked in again', async () => {
    const before = await rowsByTable(ORG);
    const r = await as('owner', 'DELETE', '/v1/org/closure');
    expect(r.statusCode, r.body).toBe(200);
    expect((r.json() as { planNote: string | null }).planNote).toMatch(/^Your paid plan was cancelled when the closure was asked for, and still ends on /);
    const after = await rowsByTable(ORG);
    const lost = [...before].filter(([t, n]) => (after.get(t) ?? 0) < n).map(([t, n]) => `${t}: ${n} → ${after.get(t) ?? 0}`);
    expect(lost).toEqual([]);
    // Only the mails saying it was cancelled were added.
    const grew = [...after].filter(([t, n]) => n > (before.get(t) ?? 0)).map(([t]) => t);
    expect(grew).toEqual(['mail_outbox']);
    expect((await as('owner', 'POST', '/v1/projects', { title: 'Back at work' })).statusCode).toBe(201);
    expect((await as('owner', 'GET', '/v1/org/closure')).json().closure).toMatchObject({ open: false });
  });
});

describe('the day comes', () => {
  it('deletes every file and every row of the studio, table by table, keeping only its record and the owner’s mail; the neighbours keep theirs', async () => {
    const neighbourBefore = await rowsByTable(NEIGHBOUR);
    expect((await as('owner', 'POST', '/v1/org/closure', { confirm: NAME, reason: 'Wrapping up, for real' })).statusCode).toBe(201);
    // Not due by the database's clock: the job leaves it.
    await app.orgJobs.runClosures();
    expect((await owner`select 1 from org_closures where org_id = ${ORG} and completed_at is null`).length).toBe(1);
    // Counted before the day: what the record and the mail must then say.
    const [{ projects } = { projects: -1 }] = await owner<{ projects: number }[]>`select count(*)::int as projects from projects where org_id = ${ORG}`;
    expect(projects).toBe(3);
    // Prompt 15's activity log is append-only by trigger: a closing studio's rows must still go. There is one here
    // already ("Created the production Back at work", above), and one more written directly to be sure.
    await owner`insert into activity_events (org_id, project_id, actor_user_id, verb, entity_kind, entity_identity, summary)
      select ${ORG}, id, ${who.owner}, 'updated', 'production', id::text, 'Renamed the production' from projects where org_id = ${ORG} limit 1`;
    const [{ activity } = { activity: -1 }] = await owner<{ activity: number }[]>`select count(*)::int as activity from activity_events where org_id = ${ORG}`;
    expect(activity).toBeGreaterThanOrEqual(2);
    // The export asked for while closing is built (the job is shared, so this waits for one already running): its zip
    // is one of the studio's stored files, and the day removes it with the rest. Read first, so the counts below are exact.
    await app.orgJobs.runExports();
    const [zip] = await owner<{ storage_key: string | null; byte_size: number | null }[]>`
      select storage_key, byte_size from org_exports where org_id = ${ORG} and status = 'ready'`;
    expect(zip?.storage_key ?? null, 'the export asked for while closing was not built').not.toBeNull();
    const zipKey = zip?.storage_key ?? '';
    const zipBytes = Number(zip?.byte_size ?? 0);
    expect(await storage.head(zipKey)).not.toBeNull();
    // Make it due (the database's clock decides; fourteen days stay exact).
    await owner`update org_closures set requested_at = now() - interval '14 days 1 minute', scheduled_for = now() - interval '1 minute' where org_id = ${ORG}`;
    await app.orgJobs.runClosures();
    const [c] = await owner<{ completed: boolean; removed: { rows: number; files: number; tables: Record<string, number> } }[]>`
      select completed_at is not null as completed, removed from org_closures where org_id = ${ORG}`;
    expect(c?.completed).toBe(true);
    expect(c?.removed.files).toBe(4);
    expect(c?.removed.tables['law_images']).toBe(1);
    expect(await storage.head(lawPictureKey), 'a Fashion Law Library picture outlived the studio').toBeNull();
    expect(c?.removed.tables['student_registrations']).toBe(1);
    expect(c?.removed.tables['student_join_links']).toBe(1);
    expect(await storage.head(idFileKey), 'a student’s identity document outlived the studio').toBeNull();
    expect(c?.removed.tables['projects']).toBe(projects);
    expect(c?.removed.tables['activity_events']).toBe(activity);
    expect(c?.removed.tables['public_leads']).toBe(1);
    expect(await storage.head(storedKey)).toBeNull();
    expect(await storage.head(zipKey), 'the export zip outlived the studio').toBeNull();
    const left = [...(await rowsByTable(ORG))].filter(([, n]) => n > 0);
    // The owner's mail, until it is sent; nothing else of the studio anywhere.
    expect(left).toEqual([['mail_outbox', 1]]);
    const [mail] = await owner<{ to_email: string; text_body: string }[]>`select to_email, text_body from mail_outbox where org_id = ${ORG}`;
    expect(mail?.to_email).toBe('owner@closing.test');
    expect(mail?.text_body).toContain(`including 3 productions, 0 scripts, 1 characters and 0 costumes; and 4 stored files (${18 + 16 + 8 + zipBytes} bytes).`);
    expect((await owner`select name from orgs where id = ${ORG}`)[0]?.['name']).toBe('Closed studio');
    expect(await rowsByTable(NEIGHBOUR)).toEqual(neighbourBefore);
  });

  it('once the mail has gone, the organisation itself goes; the closure’s record stays', async () => {
    await owner`update mail_outbox set status = 'sent', sent_at = now() where org_id = ${ORG}`;
    await app.orgJobs.runClosures();
    expect((await owner`select 1 from orgs where id = ${ORG}`).length).toBe(0);
    expect([...(await rowsByTable(ORG))].filter(([, n]) => n > 0)).toEqual([]);
    const [c] = await owner<{ purged: boolean; name: string }[]>`select purged_at is not null as purged, org_name as name from org_closures where org_id = ${ORG}`;
    expect(c).toEqual({ purged: true, name: NAME });
  });
});
