/**
 * THE PLATFORM CONSOLE — Update 5, Prompt 16b (D39, D58).
 *
 *   GET    /v1/admin/overview                      counts read now: organisations by plan and state, people, paying, open queues
 *   GET    /v1/admin/orgs/:orgId                   one organisation: plan, trial, use, members (names and roles only), productions, exports, closure
 *   POST   /v1/admin/orgs/:orgId/read-only         {on, reason}   impose or lift read-only
 *   GET    /v1/admin/closures                      every closure, scheduled first
 *   DELETE /v1/admin/orgs/:orgId/closure?reason=   cancel a scheduled closure (never schedule one: 16d)
 *   GET    /v1/admin/people?q=                     search by name or email
 *   GET    /v1/admin/people/:userId                verification, sessions, organisations
 *   POST   /v1/admin/people/:userId/disable        {reason}       they cannot sign in; every session ends
 *   POST   /v1/admin/people/:userId/enable         {reason}
 *   DELETE /v1/admin/people/:userId/sessions/:sessionId?reason=
 *   GET    /v1/admin/care-queue                    care messages and call requests (Prompt 7)
 *   POST   /v1/admin/care-queue/:kind/:id/handled  {reason}
 *   GET    /v1/admin/announcement                  PUT {text, level, from, until, reason}   DELETE ?reason=
 *                                                   (0169: these act on sir's list of announcements — see below)
 *   GET    /v1/admin/features                      PUT /v1/admin/features/:key {on, reason}
 *   GET    /v1/admin/health                        each check, its seven days, the incidents (16f)
 *   GET    /v1/admin/backups                       the last 14 backup runs
 *   GET    /v1/admin/audit?action=&targetKind=&targetId=
 *
 * and, for every member:
 *
 *   GET    /v1/features                            every switch in FEATURE_KEYS (no session needed: the sign-up page reads it)
 *   GET    /v1/announcement                        the announcements for today, and which this person dismissed
 *   POST   /v1/announcement/dismiss                {id}
 *
 * Every read and write goes through a SECURITY DEFINER function of 0133 that
 * requires a platform administrator; app.ts refuses everyone else first.
 * Every write carries a reason and writes one `admin_audit` row. Organisations
 * are shown as counts and names — never their work — and there is no way to
 * act as another person (D58).
 */
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type postgres from 'postgres';

import type { OrgRouteWrapper } from '../app.js';
import { FEATURE_KEYS, FEATURE_NAMES, isFeatureKey } from '../admin/features.js';
import { REASON_REQUIRED, readReason, viaAdmin } from '../admin/reason.js';
import type { SessionCache } from '../auth/session.js';
import { entryOf, namesOf, readCatalogue } from '../billing/catalogue.js';
import { isPaidPlan, isPlanKey } from '../billing/plans.js';
import { cms, isReply } from './cms.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

export const ANNOUNCEMENT_MAX = 200;
/** How many dismissed announcements a person's preference remembers (newest kept). */
const DISMISSED_KEPT = 100;

/** One of sir's announcements as a member reads it (app.site_notices, 0169). */
interface Notice { id: string; title: string; text: string; kind: 'Info' | 'New' | 'Promo' | 'Beta'; from: string | null; until: string | null }

/** A calendar date that exists, written YYYY-MM-DD. */
function realDate(value: unknown): value is string {
  if (typeof value !== 'string' || !DATE.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

/** Today in India, where the company keeps its hours: the banner's dates are IST calendar days. */
export function todayInIndia(now: Date): string {
  return new Date(now.getTime() + 330 * 60_000).toISOString().slice(0, 10);
}

/**
 * The announcements this person dismissed. Before 0169 the preference held the one banner's id; since, a list.
 * Both are read, so a banner dismissed before the move stays dismissed (0169 kept its id).
 */
function dismissedIds(value: unknown): string[] {
  if (typeof value === 'string') return [value];
  return Array.isArray(value) ? value.filter((x): x is string => typeof x === 'string') : [];
}

export function registerAdminConsole(app: FastifyInstance, orgRoute: OrgRouteWrapper, sql: postgres.Sql, options: {
  sessions: SessionCache;
  now?: () => Date;
}): void {
  const now = options.now ?? (() => new Date());

  app.get('/v1/admin/overview', orgRoute(async ({ tx, reply }) => {
    const done = await viaAdmin(tx, reply, async (sp) => (await sp<{ v: OverviewRow }[]>`select app.admin_overview() as v`)[0]?.v);
    if (done === undefined || !('people' in done)) return done ?? reply.code(500).send({ error: 'The overview could not be read.' });
    // A paid plan's price is the catalogue's today (0192), a yearly one a twelfth of its year; Enterprise is priced per
    // agreement, so it is counted, not totalled.
    const catalogue = await readCatalogue(tx);
    const names = namesOf(catalogue);
    const cycles = await viaAdmin(tx, reply, async (sp) => sp<{ plan: string; cycle: string; n: string }[]>`select plan, cycle, n::text from app.admin_paying_cycles()`);
    if (!Array.isArray(cycles)) return cycles;
    const totals: Record<string, number> = {};
    let unpriced = 0;
    for (const c of cycles) {
      if (isPaidPlan(c.plan)) {
        const e = entryOf(catalogue, c.plan);
        const monthlyMinor = c.cycle === 'yearly' ? Math.round(e.yearlyMinor / 12) : e.monthlyMinor;
        totals['INR'] = (totals['INR'] ?? 0) + (monthlyMinor * Number(c.n)) / 100;
      } else unpriced += Number(c.n);
    }
    return {
      orgs: done.orgs.map((o) => ({ plan: o.plan, planName: isPlanKey(o.plan) ? names[o.plan] : o.plan, state: o.state, count: Number(o.count) })),
      people: done.people,
      paying: {
        byPlan: done.paying.map((p) => ({ plan: p.plan, planName: isPlanKey(p.plan) ? names[p.plan] : p.plan, count: Number(p.count) })),
        monthlyTotal: Object.entries(totals).map(([currency, amount]) => ({ currency, amount, gst: 'before GST' })),
        unpriced,
      },
      open: done.open,
    };
  }));

  app.get('/v1/admin/orgs/:orgId', orgRoute(async ({ tx, request, reply }) => {
    const { orgId } = request.params as { orgId: string };
    if (!UUID.test(orgId)) return reply.code(404).send({ error: 'There is no such organisation.' });
    const done = await viaAdmin(tx, reply, async (sp) => (await sp<{ v: Record<string, unknown> }[]>`select app.admin_org_detail(${orgId}::uuid) as v`)[0]?.v);
    if (done === undefined) return reply.code(404).send({ error: 'There is no such organisation.' });
    return 'orgId' in done ? { org: done } : done;
  }));

  app.post('/v1/admin/orgs/:orgId/read-only', orgRoute(async ({ tx, request, reply }) => {
    const { orgId } = request.params as { orgId: string };
    if (!UUID.test(orgId)) return reply.code(404).send({ error: 'There is no such organisation.' });
    const reason = readReason(request);
    if (reason === null) return reply.code(400).send({ error: REASON_REQUIRED });
    const on = (request.body as { on?: unknown } | null)?.on;
    if (typeof on !== 'boolean') return reply.code(400).send({ error: 'Say whether to impose read-only (true) or lift it (false).' });
    const done = await viaAdmin(tx, reply, async (sp) => { await sp`select app.admin_set_read_only(${orgId}::uuid, ${on}, ${reason})`; return 'ok' as const; });
    return done === 'ok' ? { orgId, readOnlyImposed: on } : done;
  }));

  app.get('/v1/admin/closures', orgRoute(async ({ tx, reply }) => {
    const done = await viaAdmin(tx, reply, async (sp) => (await sp<{ v: unknown[] }[]>`select app.admin_closures() as v`)[0]?.v ?? []);
    return Array.isArray(done) ? { closures: done } : done;
  }));

  app.delete('/v1/admin/orgs/:orgId/closure', orgRoute(async ({ tx, request, reply }) => {
    const { orgId } = request.params as { orgId: string };
    if (!UUID.test(orgId)) return reply.code(404).send({ error: 'That studio has no closure waiting.' });
    const reason = readReason(request);
    if (reason === null) return reply.code(400).send({ error: REASON_REQUIRED });
    const done = await viaAdmin(tx, reply, async (sp) => { await sp`select app.admin_cancel_closure(${orgId}::uuid, ${reason})`; return 'ok' as const; });
    return done === 'ok' ? { orgId, cancelled: true } : done;
  }));

  app.get('/v1/admin/people', orgRoute(async ({ tx, request, reply }) => {
    const q = String((request.query as { q?: unknown }).q ?? '').slice(0, 200);
    const done = await viaAdmin(tx, reply, async (sp) => (await sp<{ v: unknown[] }[]>`select app.admin_people(${q}) as v`)[0]?.v ?? []);
    return Array.isArray(done) ? { people: done } : done;
  }));

  app.get('/v1/admin/people/:userId', orgRoute(async ({ tx, request, reply }) => {
    const { userId } = request.params as { userId: string };
    if (!UUID.test(userId)) return reply.code(404).send({ error: 'There is no such person.' });
    const done = await viaAdmin(tx, reply, async (sp) => (await sp<{ v: Record<string, unknown> }[]>`select app.admin_person(${userId}::uuid) as v`)[0]?.v);
    if (done === undefined) return reply.code(404).send({ error: 'There is no such person.' });
    return 'userId' in done ? { person: done } : done;
  }));

  /** The person's live session ids, so this process stops honouring them at once rather than within the minute. */
  async function liveSessions(tx: Parameters<Parameters<OrgRouteWrapper>[0]>[0]['tx'], userId: string): Promise<string[]> {
    const [row] = await tx<{ v: { sessions?: { sessionId: string }[] } | null }[]>`select app.admin_person(${userId}::uuid) as v`;
    return (row?.v?.sessions ?? []).map((s) => s.sessionId);
  }

  app.post('/v1/admin/people/:userId/disable', orgRoute(async ({ tx, request, reply }) => {
    const { userId } = request.params as { userId: string };
    if (!UUID.test(userId)) return reply.code(404).send({ error: 'There is no such person.' });
    const reason = readReason(request);
    if (reason === null) return reply.code(400).send({ error: REASON_REQUIRED });
    const done = await viaAdmin(tx, reply, async (sp) => {
      const sids = await liveSessions(sp, userId);
      const [row] = await sp<{ ended: number }[]>`select app.admin_disable_user(${userId}::uuid, ${reason}) as ended`;
      return { ended: row?.ended ?? 0, sids };
    });
    if (!('sids' in done)) return done;
    for (const sid of done.sids) options.sessions.forget(sid);
    return { userId, disabled: true, sessionsEnded: done.ended };
  }));

  app.post('/v1/admin/people/:userId/enable', orgRoute(async ({ tx, request, reply }) => {
    const { userId } = request.params as { userId: string };
    if (!UUID.test(userId)) return reply.code(404).send({ error: 'There is no such person.' });
    const reason = readReason(request);
    if (reason === null) return reply.code(400).send({ error: REASON_REQUIRED });
    const done = await viaAdmin(tx, reply, async (sp) => { await sp`select app.admin_enable_user(${userId}::uuid, ${reason})`; return 'ok' as const; });
    return done === 'ok' ? { userId, disabled: false } : done;
  }));

  app.delete('/v1/admin/people/:userId/sessions/:sessionId', orgRoute(async ({ tx, request, reply }) => {
    const { userId, sessionId } = request.params as { userId: string; sessionId: string };
    if (!UUID.test(userId) || !UUID.test(sessionId)) return reply.code(404).send({ error: 'That session has already ended.' });
    const reason = readReason(request);
    if (reason === null) return reply.code(400).send({ error: REASON_REQUIRED });
    const done = await viaAdmin(tx, reply, async (sp) => {
      const sids = await liveSessions(sp, userId);
      // Only a session of THIS person: anything else is "already ended" to this route, and nothing is revoked.
      if (!sids.includes(sessionId)) {
        const e = new Error('That session has already ended.') as Error & { code: string };
        e.code = 'P0002';
        throw e;
      }
      await sp`select app.admin_revoke_session(${sessionId}::uuid, ${reason})`;
      return 'ok' as const;
    });
    if (done !== 'ok') return done;
    options.sessions.forget(sessionId);
    return reply.code(204).send(undefined);
  }));

  app.get('/v1/admin/care-queue', orgRoute(async ({ tx, reply }) => {
    const done = await viaAdmin(tx, reply, async (sp) => (await sp<{ v: { messages: unknown[]; calls: unknown[] } }[]>`select app.admin_care_queue() as v`)[0]?.v);
    if (done === undefined) return reply.code(500).send({ error: 'The care queue could not be read.' });
    return 'messages' in done ? done : done;
  }));

  app.post('/v1/admin/care-queue/:kind/:id/handled', orgRoute(async ({ tx, request, reply }) => {
    const { kind, id } = request.params as { kind: string; id: string };
    if ((kind !== 'care_message' && kind !== 'call_request') || !UUID.test(id)) return reply.code(404).send({ error: 'There is no such open message.' });
    const reason = readReason(request);
    if (reason === null) return reply.code(400).send({ error: REASON_REQUIRED });
    const done = await viaAdmin(tx, reply, async (sp) => { await sp`select app.admin_mark_care_handled(${kind}, ${id}::uuid, ${reason})`; return 'ok' as const; });
    return done === 'ok' ? { id, handled: true } : done;
  }));

  /*
   * ── THE ANNOUNCEMENTS (0169) ──
   *
   * Sir's list (Menus and pages → Announcements, routes/cms-site.ts) replaced
   * the one banner. These three older console routes are kept so a caller of
   * them still works, and act on his list, each with its reason audited as
   * before: PUT adds an announcement at the top of the list (sir's kind Info;
   * an old 'warning' has no kind of his and is kept as Info), shown between its
   * dates; DELETE switches every announcement off; GET reads the one at the top
   * that is switched on, in the old shape.
   */
  app.get('/v1/admin/announcement', orgRoute(async ({ tx, request, reply }) => {
    const done = await cms(tx, request, reply, async (sp) => (await sp<{ v: unknown }[]>`select app.cms_notice_first() as v`)[0]?.v ?? null);
    return isReply(done) ? done : { announcement: done, max: ANNOUNCEMENT_MAX };
  }));

  app.put('/v1/admin/announcement', orgRoute(async ({ tx, request, reply }) => {
    const reason = readReason(request);
    if (reason === null) return reply.code(400).send({ error: REASON_REQUIRED });
    const b = (request.body ?? {}) as Record<string, unknown>;
    const text = typeof b['text'] === 'string' ? b['text'].trim() : '';
    if (text === '' || text.length > ANNOUNCEMENT_MAX) return reply.code(400).send({ error: `The announcement is 1 to ${ANNOUNCEMENT_MAX} characters.` });
    if (b['level'] !== 'info' && b['level'] !== 'warning') return reply.code(400).send({ error: 'Choose a level: info or warning.' });
    const from = b['from'], until = b['until'];
    if (!realDate(from) || !realDate(until)) return reply.code(400).send({ error: 'Give the dates it shows from and until, as dates.' });
    if (from > until) return reply.code(400).send({ error: 'It cannot end before it starts.' });
    const done = await cms(tx, request, reply, async (sp) =>
      (await sp<{ id: string }[]>`select app.cms_notice_create(${text}, '', 'Info', ${from}::date, ${until}::date, ${reason}) as id`)[0]?.id ?? '');
    return isReply(done) ? done : { announcement: { id: done, text, level: 'info', from, until } };
  }));

  app.delete('/v1/admin/announcement', orgRoute(async ({ tx, request, reply }) => {
    const reason = readReason(request);
    if (reason === null) return reply.code(400).send({ error: REASON_REQUIRED });
    const done = await cms(tx, request, reply, (sp) => sp`select app.cms_notices_clear(${reason})`);
    return isReply(done) ? done : { announcement: null };
  }));

  /*
   * What a member sees at the top of the Studio: every announcement switched
   * on and inside its dates today (India's calendar), each saying whether this
   * person dismissed it. `announcement` is the one at the top, in the shape
   * this route had before the list, for a caller that reads only one.
   */
  app.get('/v1/announcement', orgRoute(async ({ tx, membership }) => {
    const [row] = await tx<{ v: Notice[] }[]>`select app.site_notices(${todayInIndia(now())}::date) as v`;
    const [d] = await tx<{ value: unknown }[]>`
      select value from user_preferences where user_id = ${membership.userId}::uuid and key = 'announcement.dismissed'`;
    const gone = new Set(dismissedIds(d?.value));
    const announcements = (row?.v ?? []).map((n) => ({ id: n.id, title: n.title, text: n.text, kind: n.kind, dismissed: gone.has(n.id) }));
    const top = (row?.v ?? [])[0];
    return {
      announcement: top === undefined ? null : { id: top.id, text: top.title, level: 'info', from: top.from, until: top.until, dismissed: gone.has(top.id) },
      announcements,
    };
  }));

  app.post('/v1/announcement/dismiss', orgRoute(async ({ tx, membership, request, reply }) => {
    const id = (request.body as { id?: unknown } | null)?.id;
    if (typeof id !== 'string' || !UUID.test(id)) return reply.code(400).send({ error: 'Name the announcement to dismiss.' });
    const [d] = await tx<{ value: unknown }[]>`
      select value from user_preferences where user_id = ${membership.userId}::uuid and key = 'announcement.dismissed'`;
    const kept = [...dismissedIds(d?.value).filter((x) => x !== id), id].slice(-DISMISSED_KEPT);
    await tx`insert into user_preferences (org_id, user_id, key, value, created_by)
             values (${membership.orgId}::uuid, ${membership.userId}::uuid, 'announcement.dismissed', ${JSON.stringify(kept)}::text::jsonb, ${membership.userId}::uuid)
             on conflict (org_id, user_id, key) do update set value = excluded.value, updated_at = now()`;
    return { dismissed: id };
  }));

  /* ── feature switches (16e) ── */
  app.get('/v1/admin/features', orgRoute(async ({ tx, reply }) => {
    const allowed = await viaAdmin(tx, reply, async (sp) => { await sp`select app.require_console_admin()`; return 'ok' as const; });
    if (allowed !== 'ok') return allowed;
    const rows = await tx<{ key: string; value: boolean; updated_at: Date }[]>`
      select substring(key from 9) as key, (value)::text = 'true' as value, updated_at from platform_settings where key like 'feature.%'`;
    return {
      features: FEATURE_KEYS.map((k) => {
        const row = rows.find((r) => r.key === k);
        if (row === undefined) throw new Error(`impossible: the switch feature.${k} is not seeded (0133)`);
        return { key: k, name: FEATURE_NAMES[k], on: row.value, updatedAt: row.updated_at.toISOString() };
      }),
    };
  }));

  app.put('/v1/admin/features/:key', orgRoute(async ({ tx, request, reply }) => {
    const { key } = request.params as { key: string };
    if (!isFeatureKey(key)) return reply.code(404).send({ error: 'There is no such switch.' });
    const reason = readReason(request);
    if (reason === null) return reply.code(400).send({ error: REASON_REQUIRED });
    const on = (request.body as { on?: unknown } | null)?.on;
    if (typeof on !== 'boolean') return reply.code(400).send({ error: 'Say whether the switch is on (true) or off (false).' });
    const done = await viaAdmin(tx, reply, async (sp) => { await sp`select app.set_platform_setting(${`feature.${key}`}, ${sp.json(on)}, ${reason})`; return 'ok' as const; });
    return done === 'ok' ? { key, on } : done;
  }));

  /* No session: the sign-up page shows "turned off" before anyone has an account. States only. */
  app.get('/v1/features', async (_request: FastifyRequest, reply: FastifyReply) => {
    const rows = await sql<{ key: string; value: boolean }[]>`select key, value from app.features()`;
    const features: Record<string, boolean> = {};
    for (const k of FEATURE_KEYS) features[k] = rows.find((r) => r.key === k)?.value ?? true;
    return reply.header('cache-control', 'no-store').send({ features });
  });

  /* ── health, backups and the audit log ── */
  app.get('/v1/admin/health', orgRoute(async ({ tx, reply }) => {
    const done = await viaAdmin(tx, reply, async (sp) => (await sp<{ v: { latest: unknown[] } }[]>`select app.admin_health() as v`)[0]?.v);
    if (done === undefined) return reply.code(500).send({ error: 'Health could not be read.' });
    return done;
  }));

  app.get('/v1/admin/backups', orgRoute(async ({ tx, reply }) => {
    const done = await viaAdmin(tx, reply, async (sp) => (await sp<{ v: unknown[] }[]>`select app.admin_backups() as v`)[0]?.v ?? []);
    return Array.isArray(done) ? { backups: done } : done;
  }));

  app.get('/v1/admin/audit', orgRoute(async ({ tx, request, reply }) => {
    const q = request.query as { action?: unknown; targetKind?: unknown; targetId?: unknown; limit?: unknown };
    const text = (v: unknown): string | null => (typeof v === 'string' && v.trim() !== '' ? v.trim().slice(0, 200) : null);
    const limit = Number.parseInt(String(q.limit ?? '200'), 10);
    const done = await viaAdmin(tx, reply, async (sp) => (await sp<{ v: unknown[] }[]>`
      select app.admin_audit_log(${text(q.action)}, ${text(q.targetKind)}, ${text(q.targetId)}, ${Number.isFinite(limit) ? limit : 200}) as v`)[0]?.v ?? []);
    return Array.isArray(done) ? { entries: done } : done;
  }));
}

interface OverviewRow {
  orgs: { plan: string; state: string; count: number }[];
  people: { total: number; verified: number; disabled: number; activeLast7Days: number; signUpsLast7Days: number };
  paying: { plan: string; count: number }[];
  open: { careMessages: number; callRequests: number; moderationReports: number; healthIncidents: number; closuresScheduled: number };
}
