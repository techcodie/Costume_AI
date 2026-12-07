/**
 * UPDATE 5 · PROMPT 16b — the platform console (D39, D58).
 *
 * Pinned:
 *   - every /v1/admin route answers 403 to the owner of an ordinary studio,
 *     by a walk of the routes as registered (like Prompt 6's guest walk),
 *     whatever is sent;
 *   - every platform action writes exactly ONE admin_audit row, with its
 *     reason; an action with no reason answers 400 with one sentence and
 *     writes nothing;
 *   - a disabled person cannot sign in (the same body as a wrong password)
 *     and their open session is refused at once;
 *   - read-only imposed by the platform team refuses a studio's writes with
 *     its sentence, and lifting it lets them through;
 *   - the overview's counts equal counts read here, before the call;
 *   - there is no route that signs in as somebody else.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import postgres from 'postgres';

import { migrate, resetSchema } from '@costume/db';

import { buildServer } from '../src/app.js';
import { CONSOLE_REFUSED, REASON_REQUIRED } from '../src/admin/reason.js';
import { REFUSED } from '../src/routes/auth.js';
import { APP_URL, OWNER_URL } from './db-url.js';
import { TEST_STORAGE } from './s3-url.js';

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
const PASSWORD = 'pleated organza hem 42';
const HOME = 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1';
const STUDIO = 'f2f2f2f2-f2f2-4f2f-8f2f-f2f2f2f2f2f2';
const OTHER = 'f3f3f3f3-f3f3-4f3f-8f3f-f3f3f3f3f3f3';
const NIL = '00000000-0000-4000-8000-000000000000';

let app: FastifyInstance;
let owner: postgres.Sql;
let clock = Date.now();
const who: Record<'admin' | 'owner' | 'member' | 'poster', { id: string; org: string }> = {
  admin: { id: '', org: HOME }, owner: { id: '', org: STUDIO }, member: { id: '', org: STUDIO }, poster: { id: '', org: OTHER },
};

type Method = 'GET' | 'POST' | 'PUT' | 'DELETE';
const as = (k: keyof typeof who, method: Method, url: string, payload?: Record<string, unknown>) => app.inject({
  method, url, headers: { authorization: `Bearer ${app.jwt.sign({ sub: who[k].id })}`, 'x-org-id': who[k].org },
  ...(payload === undefined ? {} : { payload }),
});
const one = async (q: Promise<{ id: string }[]>): Promise<string> => (await q)[0]?.id ?? '';
const auditCount = async (): Promise<number> => Number((await owner<{ n: string }[]>`select count(*)::text as n from admin_audit`)[0]?.n ?? '-1');

beforeAll(async () => {
  await resetSchema(OWNER_URL);
  await migrate(OWNER_URL);
  owner = postgres(OWNER_URL, { max: 2, onnotice: () => {} });
  await owner`insert into orgs (id, org_id, name) values (${HOME}, ${HOME}, 'Platform Home'), (${STUDIO}, ${STUDIO}, 'Customer Studio'), (${OTHER}, ${OTHER}, 'Poster Studio')`;
  for (const [k, role, admin] of [['admin', 'owner', true], ['owner', 'owner', false], ['member', 'designer', false], ['poster', 'owner', false]] as const) {
    who[k].id = await one(owner<{ id: string }[]>`insert into users (email, display_name, is_platform_admin, email_verified_at)
      values (${`${k}@console.test`}, ${`Person ${k}`}, ${admin}, now()) returning id`);
    await owner`insert into memberships (org_id, user_id, role) values (${who[k].org}, ${who[k].id}::uuid, ${role})`;
  }
  app = await buildServer({
    databaseUrl: APP_URL, jwtSecret: JWT_SECRET, poolSize: 2, storage: TEST_STORAGE,
    throttle: { trustedProxyHops: 0 }, now: () => clock, publicUrl: 'https://studio.example',
  });
  await app.ready();
}, 120_000);

afterAll(async () => {
  await app?.close();
  await owner?.end({ timeout: 5 });
});

describe('only platform administrators reach the console', () => {
  it('every /v1/admin route, as registered, answers the owner of an ordinary studio 403 — whatever is sent', async () => {
    const routes = app.registeredRoutes.filter((r) => r.url === '/v1/admin' || r.url.startsWith('/v1/admin/'));
    // Not a fixed list: a route added later is walked too. A floor so an empty walk cannot pass.
    expect(routes.length).toBeGreaterThanOrEqual(35);
    const answers: string[] = [];
    for (const r of routes) {
      const url = r.url.replace(/:[A-Za-z]+/g, NIL);
      const res = await as('owner', r.method as Method, url, r.method === 'GET' || r.method === 'DELETE' ? undefined : { reason: 'Trying my luck' });
      if (res.statusCode !== 403 || (res.json() as { error?: string }).error !== CONSOLE_REFUSED) answers.push(`${r.method} ${r.url} → ${res.statusCode} ${res.body.slice(0, 120)}`);
    }
    expect(answers, 'admin routes that did not refuse an ordinary owner').toEqual([]);
  });

  it('and the same walk lets the administrator through (no 403 anywhere)', async () => {
    const routes = app.registeredRoutes.filter((r) => r.url.startsWith('/v1/admin/') && r.method === 'GET' && !r.url.includes(':'));
    expect(routes.length).toBeGreaterThanOrEqual(10);
    for (const r of routes) {
      const res = await as('admin', 'GET', r.url);
      expect(res.statusCode, `${r.url}: ${res.body.slice(0, 200)}`).toBe(200);
    }
  });

  it('there is no way to act as another person (D58): no route signs in as, impersonates or switches to a user', async () => {
    const suspicious = app.registeredRoutes.filter((r) => /impersonat|sign-?in-?as|log-?in-?as|act-?as|become|switch-?user|sudo/i.test(r.url));
    expect(app.registeredRoutes.length).toBeGreaterThan(300);
    expect(suspicious).toEqual([]);
  });
});

describe('every platform action is in the audit log, once, with its reason', () => {
  let publicLead = '';
  let reportId = '';
  let sessionId = '';
  let careId = '';
  let consultId = '';
  let callId = '';
  let videoId = '';
  let secondVideo = '';
  /** The announcement the console's PUT adds, read from its answer: its id is the audit row's target. */
  let noticeId = '';

  beforeAll(async () => {
    // A lead to hide and another to report and dismiss, made the way a studio makes them.
    const lead = { title: 'Embroiderer for a period film', category: 'Tailors', budget: '₹30,000', neededBy: '2026-12-20', place: 'Kolkata',
      brief: 'Zardozi on four jackets.', needs: 'Zardozi', deliverables: 'Four jackets', contact: { name: 'Lead', role: 'Designer', email: 'lead@poster.test', phone: '+91 22 4000 1234' } };
    const a = await as('poster', 'POST', '/v1/leads', lead);
    expect(a.statusCode, a.body).toBe(201);
    publicLead = (a.json() as { publicId: string }).publicId;
    const b = await as('poster', 'POST', '/v1/leads', { ...lead, title: 'Dyer for a period film' });
    const reported = (b.json() as { publicId: string }).publicId;
    const rep = await as('owner', 'POST', '/v1/reports', { kind: 'lead', id: reported, reason: 'spam' });
    expect(rep.statusCode, rep.body).toBe(201);
    reportId = (rep.json() as { id: string }).id;
    sessionId = await one(owner<{ id: string }[]>`select app.auth_session_start(${who.owner.id}::uuid, ${STUDIO}::uuid, ${'e'.repeat(64)}, 'test') as id`);
    careId = await one(owner<{ id: string }[]>`insert into care_messages (org_id, user_id, subject, body) values (${STUDIO}, ${who.owner.id}, 'Invoices', 'Where is my invoice?') returning id`);
    // 0152: a Consult us request to move, and a call to confirm.
    consultId = await one(owner<{ id: string }[]>`insert into consult_requests (org_id, user_id, service, message, contact_name, contact_email)
      values (${STUDIO}, ${who.owner.id}, 'ask', 'Do you train assistants?', 'Owner', 'owner@console.test') returning id`);
    callId = await one(owner<{ id: string }[]>`insert into call_requests (org_id, user_id, topic, on_date, at_time, minutes, time_zone, name, email)
      values (${STUDIO}, ${who.owner.id}, 'Support', '2026-12-10', '11:30', 15, 'Asia/Kolkata', 'Owner', 'owner@console.test') returning id`);
    await owner`insert into org_closures (org_id, org_name, requested_by, reason, requested_at, scheduled_for)
      values (${OTHER}, 'Poster Studio', ${who.poster.id}, 'Wrapping up', now(), now() + interval '14 days')`;
    for (const n of [1, 2]) {
      const sha = `${'d'.repeat(63)}${n}`;
      const f = await one(owner<{ id: string }[]>`insert into org_files (org_id, kind, storage_key, sha256, byte_size, content_type, original_name, created_by)
        values (${HOME}, 'video', ${`orgs/${HOME}/projects/org/${sha}`}, ${sha}, 1000, 'video/mp4', 'walkthrough.mp4', ${who.admin.id}) returning id`);
      const v = await one(owner<{ id: string }[]>`insert into training_videos (file_id, title, duration_seconds, position_key, created_by, updated_by)
        values (${f}, ${`Video ${n}`}, 60, ${`p00000${n}`}, ${who.admin.id}, ${who.admin.id}) returning id`);
      if (n === 1) videoId = v; else secondVideo = v;
    }
  });

  const actions: { name: string; action: string; target: () => string; call: (reason: string | undefined) => Promise<{ statusCode: number; body: string }> }[] = [
    { name: 'set a plan', action: 'org.plan.set', target: () => STUDIO, call: (r) => as('admin', 'PUT', `/v1/admin/orgs/${STUDIO}/plan`, { plan: 'gold', ...(r === undefined ? {} : { reason: r }) }) },
    { name: 'extend a trial', action: 'org.trial.extend', target: () => STUDIO, call: (r) => as('admin', 'POST', `/v1/admin/orgs/${STUDIO}/trial`, { days: 7, ...(r === undefined ? {} : { reason: r }) }) },
    { name: 'set Enterprise', action: 'org.plan.set', target: () => STUDIO, call: (r) => as('admin', 'PUT', `/v1/admin/orgs/${STUDIO}/plan`, { plan: 'enterprise', limits: { storageGb: 100, generations: 1000, scripts: 100, productions: 20 }, ...(r === undefined ? {} : { reason: r }) }) },
    { name: 'set Enterprise limits', action: 'org.limits.set', target: () => STUDIO, call: (r) => as('admin', 'PUT', `/v1/admin/orgs/${STUDIO}/limits`, { storageGb: 100, generations: 1000, scripts: 100, productions: 30, ...(r === undefined ? {} : { reason: r }) }) },
    { name: 'set a company detail', action: 'setting.set', target: () => 'company.legalName', call: (r) => as('admin', 'PUT', '/v1/admin/settings/company.legalName', { value: 'Console Test Private Limited', ...(r === undefined ? {} : { reason: r }) }) },
    { name: 'set the care hours', action: 'setting.set', target: () => 'care.hours', call: (r) => as('admin', 'PUT', '/v1/admin/care/care.hours', { value: 'Mon–Fri · 9 am – 6 pm IST', ...(r === undefined ? {} : { reason: r }) }) },
    { name: 'set an AI cap', action: 'org.ai_budget.set', target: () => STUDIO, call: (r) => as('admin', 'PUT', `/v1/admin/ai-budgets/${STUDIO}`, { capUsd: 25, ...(r === undefined ? {} : { reason: r }) }) },
    { name: 'impose read-only', action: 'org.read_only.impose', target: () => STUDIO, call: (r) => as('admin', 'POST', `/v1/admin/orgs/${STUDIO}/read-only`, { on: true, ...(r === undefined ? {} : { reason: r }) }) },
    { name: 'lift read-only', action: 'org.read_only.lift', target: () => STUDIO, call: (r) => as('admin', 'POST', `/v1/admin/orgs/${STUDIO}/read-only`, { on: false, ...(r === undefined ? {} : { reason: r }) }) },
    { name: 'disable a person', action: 'user.disable', target: () => who.member.id, call: (r) => as('admin', 'POST', `/v1/admin/people/${who.member.id}/disable`, r === undefined ? {} : { reason: r }) },
    { name: 'enable a person', action: 'user.enable', target: () => who.member.id, call: (r) => as('admin', 'POST', `/v1/admin/people/${who.member.id}/enable`, r === undefined ? {} : { reason: r }) },
    { name: 'end a session', action: 'user.session.revoke', target: () => sessionId, call: (r) => as('admin', 'DELETE', `/v1/admin/people/${who.owner.id}/sessions/${sessionId}${r === undefined ? '' : `?reason=${encodeURIComponent(r)}`}`) },
    // 0169: the console's announcement routes act on sir's list (routes/admin-console.ts), still with a reason.
    { name: 'set the announcement', action: 'notice.create', target: () => noticeId, call: async (r) => {
      const res = await as('admin', 'PUT', '/v1/admin/announcement', { text: 'Maintenance on Sunday', level: 'info', from: '2026-01-01', until: '2099-12-31', ...(r === undefined ? {} : { reason: r }) });
      if (res.statusCode < 300) noticeId = (res.json() as { announcement: { id: string } }).announcement.id;
      return res;
    } },
    { name: 'clear the announcement', action: 'notice.clear', target: () => 'announcements', call: (r) => as('admin', 'DELETE', `/v1/admin/announcement${r === undefined ? '' : `?reason=${encodeURIComponent(r)}`}`) },
    { name: 'switch a feature off', action: 'feature.set', target: () => 'feature.aiText', call: (r) => as('admin', 'PUT', '/v1/admin/features/aiText', { on: false, ...(r === undefined ? {} : { reason: r }) }) },
    { name: 'switch it on again', action: 'feature.set', target: () => 'feature.aiText', call: (r) => as('admin', 'PUT', '/v1/admin/features/aiText', { on: true, ...(r === undefined ? {} : { reason: r }) }) },
    { name: 'mark a care message handled', action: 'care.handled', target: () => careId, call: (r) => as('admin', 'POST', `/v1/admin/care-queue/care_message/${careId}/handled`, r === undefined ? {} : { reason: r }) },
    { name: 'move a consult request', action: 'consult.status', target: () => consultId, call: (r) => as('admin', 'POST', `/v1/admin/consult-queue/${consultId}/status`, { status: 'in_progress', ...(r === undefined ? {} : { reason: r }) }) },
    { name: 'confirm a call', action: 'care.call.decide', target: () => callId, call: (r) => as('admin', 'POST', `/v1/admin/care-queue/call_request/${callId}/decision`, { decision: 'confirmed', ...(r === undefined ? {} : { reason: r }) }) },
    { name: 'cancel a scheduled closure', action: 'org.closure.cancel', target: () => OTHER, call: (r) => as('admin', 'DELETE', `/v1/admin/orgs/${OTHER}/closure${r === undefined ? '' : `?reason=${encodeURIComponent(r)}`}`) },
    { name: 'hide a published lead', action: 'lead.hide', target: () => publicLead, call: (r) => as('admin', 'POST', '/v1/admin/moderation/hide', { kind: 'lead', id: publicLead, ...(r === undefined ? {} : { reason: r }) }) },
    { name: 'dismiss a report', action: 'report.dismiss', target: () => reportId, call: (r) => as('admin', 'POST', `/v1/admin/moderation/${reportId}/dismiss`, r === undefined ? {} : { reason: r }) },
    { name: 'edit a training video', action: 'training.update', target: () => videoId, call: (r) => as('admin', 'PUT', `/v1/admin/training-videos/${videoId}`, { title: 'Getting started', description: null, published: true, ...(r === undefined ? {} : { reason: r }) }) },
    { name: 'order the training videos', action: 'training.order', target: () => 'all', call: (r) => as('admin', 'PUT', '/v1/admin/training-videos/order', { ids: [secondVideo, videoId], ...(r === undefined ? {} : { reason: r }) }) },
    { name: 'remove a training video', action: 'training.remove', target: () => secondVideo, call: (r) => as('admin', 'DELETE', `/v1/admin/training-videos/${secondVideo}${r === undefined ? '' : `?reason=${encodeURIComponent(r)}`}`) },
  ];

  it.each(actions.map((a) => [a.name, a] as const))('%s: no reason is 400 and writes nothing; with one, exactly one row with it', async (_name, a) => {
    const before = await auditCount();
    const refused = await a.call(undefined);
    expect(refused.statusCode, refused.body).toBe(400);
    expect((JSON.parse(refused.body) as { error: string }).error).toBe(REASON_REQUIRED);
    // Two characters after trimming is not a reason either.
    const tooShort = await a.call('  ok ');
    expect(tooShort.statusCode, tooShort.body).toBe(400);
    expect(await auditCount()).toBe(before);
    const reason = `Agreed with the studio — ${a.name}`;
    const done = await a.call(reason);
    expect(done.statusCode, done.body).toBeLessThan(300);
    expect(await auditCount()).toBe(before + 1);
    const [row] = await owner<{ action: string; reason: string; target_id: string; actor_user_id: string }[]>`
      select action, reason, target_id, actor_user_id from admin_audit order by created_at desc, id desc limit 1`;
    expect(row).toEqual({ action: a.action, reason, target_id: a.target(), actor_user_id: who.admin.id });
  });

  it('the log reads back through the console, filtered by action', async () => {
    const r = await as('admin', 'GET', '/v1/admin/audit?action=org.read_only');
    expect(r.statusCode, r.body).toBe(200);
    const entries = (r.json() as { entries: { action: string; reason: string }[] }).entries;
    expect(entries.map((e) => e.action).sort()).toEqual(['org.read_only.impose', 'org.read_only.lift']);
  });
});

describe('a disabled person', () => {
  it('cannot sign in — the answer is the wrong password’s, word for word — and their open session is refused', async () => {
    clock += 60_000;
    const signed = await app.inject({ method: 'POST', url: '/v1/auth/signup', payload: { persona: 'designer', name: 'Dee Sable', email: 'dee@console.test', password: PASSWORD, answers: {} } });
    expect(signed.statusCode, signed.body).toBe(201);
    const s = signed.json() as { token: string; orgId: string };
    const userId = (await owner<{ id: string }[]>`select id from users where email = 'dee@console.test'`)[0]?.id ?? '';
    const me = () => app.inject({ method: 'GET', url: '/v1/me', headers: { authorization: `Bearer ${s.token}`, 'x-org-id': s.orgId } });
    expect((await me()).statusCode).toBe(200);
    clock += 60_000;
    const wrong = await app.inject({ method: 'POST', url: '/v1/auth/login', payload: { email: 'dee@console.test', password: 'not the password at all' } });
    expect(wrong.statusCode).toBe(401);
    const d = await as('admin', 'POST', `/v1/admin/people/${userId}/disable`, { reason: 'Payment fraud report' });
    expect(d.statusCode, d.body).toBe(200);
    expect((d.json() as { sessionsEnded: number }).sessionsEnded).toBe(1);
    clock += 60_000;
    const refused = await app.inject({ method: 'POST', url: '/v1/auth/login', payload: { email: 'dee@console.test', password: PASSWORD } });
    expect(refused.statusCode).toBe(401);
    expect(refused.body).toBe(wrong.body);
    expect(refused.json()).toEqual(REFUSED);
    // The token from before names a session that is now revoked: refused on the very next request.
    expect((await me()).statusCode).toBe(401);
    // And enabling lets them sign in again with their own password.
    await as('admin', 'POST', `/v1/admin/people/${userId}/enable`, { reason: 'Report was mistaken' });
    clock += 60_000;
    expect((await app.inject({ method: 'POST', url: '/v1/auth/login', payload: { email: 'dee@console.test', password: PASSWORD } })).statusCode).toBe(200);
  });

  it('an administrator cannot disable their own account', async () => {
    const r = await as('admin', 'POST', `/v1/admin/people/${who.admin.id}/disable`, { reason: 'Testing myself' });
    expect(r.statusCode).toBe(400);
    expect((r.json() as { error: string }).error).toBe('You cannot disable your own account.');
  });
});

describe('read-only imposed by the platform team', () => {
  it('refuses the studio’s writes with its sentence, keeps reads, and lifting it lets writes through', async () => {
    expect((await as('admin', 'POST', `/v1/admin/orgs/${STUDIO}/read-only`, { on: true, reason: 'Chargeback under review' })).statusCode).toBe(200);
    const w = await as('owner', 'POST', '/v1/projects', { title: 'Refused while held' });
    expect(w.statusCode).toBe(402);
    expect((w.json() as { error: string }).error).toBe('The CostumeAI team has made this studio read-only: everything can still be viewed and exported, and nothing new can be made. Write to Customer care to ask why.');
    expect((await as('owner', 'GET', '/v1/projects')).statusCode).toBe(200);
    const usage = (await as('owner', 'GET', '/v1/usage')).json() as { readOnly: boolean; hold: string | null };
    expect(usage).toMatchObject({ readOnly: true, hold: 'imposed' });
    const again = await as('admin', 'POST', `/v1/admin/orgs/${STUDIO}/read-only`, { on: true, reason: 'Twice' });
    expect((again.json() as { error: string }).error).toBe('The platform team has already made this studio read-only.');
    expect((await as('admin', 'POST', `/v1/admin/orgs/${STUDIO}/read-only`, { on: false, reason: 'Chargeback resolved' })).statusCode).toBe(200);
    expect((await as('owner', 'POST', '/v1/projects', { title: 'Allowed again' })).statusCode).toBe(201);
  });
});

describe('the overview', () => {
  it('counts what is there now, read here first', async () => {
    const [c] = await owner<{ orgs: string; people: string; verified: string; care: string; reports: string }[]>`
      select (select count(*) from orgs o join subscriptions s on s.org_id = o.id)::text as orgs,
             (select count(*) from users)::text as people,
             (select count(*) from users where email_verified_at is not null)::text as verified,
             (select count(*) from care_messages where handled_at is null)::text as care,
             (select count(*) from moderation_reports where status = 'open')::text as reports`;
    const r = await as('admin', 'GET', '/v1/admin/overview');
    expect(r.statusCode, r.body).toBe(200);
    const o = r.json() as { orgs: { count: number }[]; people: { total: number; verified: number }; open: { careMessages: number; moderationReports: number } };
    expect(o.orgs.length).toBeGreaterThan(0);
    expect(o.orgs.reduce((n, x) => n + x.count, 0)).toBe(Number(c?.orgs));
    expect(o.people.total).toBe(Number(c?.people));
    expect(o.people.verified).toBe(Number(c?.verified));
    expect(o.open.careMessages).toBe(Number(c?.care));
    expect(o.open.moderationReports).toBe(Number(c?.reports));
  });

  it('shows one organisation as counts and names: members by name and role, never an email', async () => {
    const r = await as('admin', 'GET', `/v1/admin/orgs/${STUDIO}`);
    expect(r.statusCode, r.body).toBe(200);
    const org = (r.json() as { org: { members: { name: string; role: string }[]; productions: { active: number } } }).org;
    expect(org.members.map((m) => m.role).sort()).toEqual(['designer', 'owner']);
    expect(r.body).not.toContain('@console.test');
  });
});

describe('the announcement', () => {
  /*
   * 0169: sir's list replaced the one banner, and the console's PUT adds to it rather than replacing what was
   * there. `announcement` is the one at the top of what a member sees; `announcements` is all of it.
   */
  interface Seen { announcement: { id: string; text: string; dismissed: boolean } | null; announcements: { id: string; title: string; dismissed: boolean }[] }
  it('shows to every member while today is inside its dates, and each person can dismiss it', async () => {
    const put = await as('admin', 'PUT', '/v1/admin/announcement', { text: 'New feature: export everything', level: 'info', from: '2026-01-01', until: '2099-12-31', reason: 'Launch note' });
    const id = (put.json() as { announcement: { id: string } }).announcement.id;
    const seen = (await as('member', 'GET', '/v1/announcement')).json() as Seen;
    expect(seen.announcement).toMatchObject({ id, text: 'New feature: export everything', dismissed: false });
    expect(seen.announcements.find((a) => a.id === id)).toMatchObject({ title: 'New feature: export everything', dismissed: false });
    expect((await as('member', 'POST', '/v1/announcement/dismiss', { id })).statusCode).toBe(200);
    expect(((await as('member', 'GET', '/v1/announcement')).json() as Seen).announcement).toMatchObject({ id, dismissed: true });
    // Another person has not dismissed it.
    expect(((await as('owner', 'GET', '/v1/announcement')).json() as Seen).announcement).toMatchObject({ id, dismissed: false });
    // Outside its dates it is not shown at all: the one before it stays at the top.
    const old = ((await as('admin', 'PUT', '/v1/admin/announcement', { text: 'Old news', level: 'warning', from: '2020-01-01', until: '2020-01-02', reason: 'Back-dated test' })).json() as { announcement: { id: string } }).announcement.id;
    const after = (await as('member', 'GET', '/v1/announcement')).json() as Seen;
    expect(after.announcements.some((a) => a.id === old)).toBe(false);
    expect(after.announcement?.id).toBe(id);
  });

  it('refuses text over 200 characters and an end before the start', async () => {
    expect((await as('admin', 'PUT', '/v1/admin/announcement', { text: 'x'.repeat(201), level: 'info', from: '2026-01-01', until: '2026-01-02', reason: 'Too long' })).statusCode).toBe(400);
    expect((await as('admin', 'PUT', '/v1/admin/announcement', { text: 'Backwards', level: 'info', from: '2026-01-03', until: '2026-01-02', reason: 'Backwards' })).statusCode).toBe(400);
  });
});
