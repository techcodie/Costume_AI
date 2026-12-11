/**
 * PLANS FOR THE PLATFORM'S ADMINISTRATORS — Update 5, Prompt 11 (D39).
 *
 *   GET  /v1/admin/orgs                       every organisation: plan, status, use
 *   PUT  /v1/admin/orgs/:orgId/plan           set a plan by hand (a grant, not a payment)
 *   POST /v1/admin/orgs/:orgId/trial {days}   extend a trial, or restart an ended one
 *   PUT  /v1/admin/orgs/:orgId/limits         an Enterprise organisation's own limits
 *   GET  /v1/admin/settings                   the company's details and the policies
 *   PUT  /v1/admin/settings/:key {value}      set one (null clears it)
 *   GET  /v1/legal/:doc                       a policy's text, for anyone (no session)
 *
 * Every admin route goes through a SECURITY DEFINER function that checks
 * `users.is_platform_admin` for the acting user, so a member of any studio
 * gets 403 whatever the web shows them (and app.ts refuses them before any
 * body is read, Prompt 16).
 *
 * PROMPT 16: every write here takes a `reason` and calls 0133's reasoned
 * form of its function, which writes one `admin_audit` row with what the
 * organisation or setting was before and after. No reason: 400,
 * REASON_REQUIRED, and nothing changes.
 */
import type { FastifyInstance } from 'fastify';
import type postgres from 'postgres';

import type { DeferredReply, OrgRouteWrapper } from '../app.js';
import type { OrgTx } from '../org-context.js';
import { GST_STATES, GSTIN } from '../billing/gst.js';
import { readPlanNames } from '../billing/catalogue.js';
import { CREDITS_PER_IMAGE, PLAN_KEYS, creditsOf, isPlanKey, limitsFor, type CustomLimits, type PlanKey } from '../billing/plans.js';
import { lapseOf, type Status } from '../billing/state.js';
import { REASON_REQUIRED, readReason, withoutReason } from '../admin/reason.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Run a SECURITY DEFINER function in a savepoint, mapping its refusals to statuses (as research.ts does). */
async function viaFunction<T>(tx: OrgTx, reply: DeferredReply, run: (sp: OrgTx) => Promise<T>): Promise<T | DeferredReply> {
  try {
    return await tx.savepoint((sp) => run(sp as unknown as OrgTx)) as T;
  } catch (error) {
    const e = error as { code?: string; message?: string };
    const status = e.code === '42501' ? 403 : e.code === 'P0002' ? 404 : e.code === '23514' || e.code === '22023' ? 400 : 0;
    if (status === 0) throw error;
    return reply.code(status).send({ error: e.message ?? 'refused' });
  }
}

/** Four whole numbers from 0 to 1,000,000, and nothing else. */
export function readLimits(raw: unknown): CustomLimits | null {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  const keys: (keyof CustomLimits)[] = ['storageGb', 'generations', 'scripts', 'productions'];
  if (Object.keys(r).length !== keys.length) return null;
  const out: Partial<CustomLimits> = {};
  for (const k of keys) {
    const v = r[k];
    if (typeof v !== 'number' || !Number.isInteger(v) || v < 0 || v > 1_000_000) return null;
    out[k] = v;
  }
  return out as CustomLimits;
}

/** What each setting may hold, and the sentence a wrong value gets. */
const SETTINGS: Readonly<Record<string, { label: string; check: (v: string) => string | null }>> = {
  'company.legalName': { label: 'Legal name', check: (v) => (v.length <= 200 ? null : 'The legal name is up to 200 characters.') },
  'company.gstin': { label: 'GSTIN', check: (v) => (GSTIN.test(v) ? null : 'That is not a GSTIN: fifteen characters, starting with the two digits of its state.') },
  'company.state': { label: 'Registered state', check: (v) => (GST_STATES[v] !== undefined ? null : 'Choose the state or union territory from the list.') },
  'company.address': { label: 'Registered address', check: (v) => (v.length <= 500 ? null : 'The address is up to 500 characters.') },
  'legal.terms': { label: 'Terms of service', check: (v) => (v.length <= 100_000 ? null : 'A policy is up to 100,000 characters.') },
  'legal.privacy': { label: 'Privacy policy', check: (v) => (v.length <= 100_000 ? null : 'A policy is up to 100,000 characters.') },
  'legal.refunds': { label: 'Refund policy', check: (v) => (v.length <= 100_000 ? null : 'A policy is up to 100,000 characters.') },
  'legal.cookies': { label: 'Cookie notice', check: (v) => (v.length <= 100_000 ? null : 'A policy is up to 100,000 characters.') },
};

/** /legal/<doc> → its setting. */
export const LEGAL_DOCS: Readonly<Record<string, { key: string; title: string }>> = {
  terms: { key: 'legal.terms', title: 'Terms of service' },
  privacy: { key: 'legal.privacy', title: 'Privacy policy' },
  refunds: { key: 'legal.refunds', title: 'Refund policy' },
  cookies: { key: 'legal.cookies', title: 'Cookie notice' },
};

export function registerAdminPlans(app: FastifyInstance, orgRoute: OrgRouteWrapper, sql: postgres.Sql): void {
  app.get('/v1/admin/orgs', orgRoute(async ({ tx, request, reply }) => {
    // Prompt 16: the console searches organisations by name.
    const q = String((request.query as { q?: unknown }).q ?? '').trim().toLowerCase();
    const done = await viaFunction(tx, reply, async (sp) => {
      const rows = await sp<{
        org_id: string; org_name: string; source: string; created_at: Date; plan: string; status: string; trial_ends_at: Date | null;
        current_period_end: Date | null; cancel_at_period_end: boolean; scheduled_plan: string | null; custom_limits: CustomLimits | null;
        paying: boolean; members: string; storage_bytes: string; scripts: number; productions: number; generations: number;
      }[]>`select * from app.admin_orgs_overview()`;
      const [unmatched] = await sp<{ n: string }[]>`select app.admin_billing_unmatched()::text as n`;
      return { rows, unmatched: Number(unmatched?.n ?? '0') };
    });
    if (!('rows' in done)) return done;
    const names = await readPlanNames(tx);
    return {
      plans: PLAN_KEYS.map((k) => ({ key: k, name: names[k] })),
      unmatchedWebhooks: done.unmatched,
      orgs: done.rows.filter((r) => q === '' || r.org_name.toLowerCase().includes(q)).map((r) => {
        const stored: PlanKey = isPlanKey(r.plan) ? r.plan : 'plus';
        // A row lags the clock until the studio's next request moves a lapse to Starter (billing/state.ts); show where it stands now.
        const lapsed = lapseOf({
          plan: stored, status: r.status as Status, trialEndsAt: r.trial_ends_at, currentPeriodStart: null, currentPeriodEnd: r.current_period_end,
          cancelAtPeriodEnd: r.cancel_at_period_end, scheduledPlan: null, razorpaySubscriptionId: r.paying ? 'paying' : null, razorpayCustomerId: null,
          customLimits: r.custom_limits, extraStorageGb: null, billingCycle: null,
        }, new Date()) !== null;
        const plan: PlanKey = lapsed ? 'starter' : stored;
        const limits = limitsFor(plan, lapsed ? null : r.custom_limits);
        return {
          orgId: r.org_id, name: r.org_name, sample: r.source === 'demo', createdAt: r.created_at.toISOString(),
          plan: { key: plan, name: names[plan] }, status: lapsed ? 'active' : r.status,
          trialEndsAt: r.trial_ends_at?.toISOString() ?? null, currentPeriodEnd: r.current_period_end?.toISOString() ?? null,
          cancelAtPeriodEnd: r.cancel_at_period_end, scheduledPlan: r.scheduled_plan, paying: r.paying,
          members: Number(r.members),
          limits: { ...limits, credits: creditsOf(limits) },
          usage: { storageBytes: Number(r.storage_bytes), scripts: r.scripts, productions: r.productions, generations: r.generations, credits: r.generations * CREDITS_PER_IMAGE },
        };
      }),
    };
  }));

  app.put('/v1/admin/orgs/:orgId/plan', orgRoute(async ({ tx, request, reply }) => {
    const { orgId } = request.params as { orgId: string };
    if (!UUID.test(orgId)) return reply.code(404).send({ error: 'There is no such organisation.' });
    const reason = readReason(request);
    if (reason === null) return reply.code(400).send({ error: REASON_REQUIRED });
    const body = (request.body ?? {}) as Record<string, unknown>;
    const unknown = Object.keys(body).filter((k) => k !== 'plan' && k !== 'limits' && k !== 'reason');
    if (unknown.length > 0) return reply.code(400).send({ error: `unknown field(s): ${unknown.join(', ')}` });
    const plan = body['plan'];
    if (!isPlanKey(plan)) return reply.code(400).send({ error: `plan must be one of ${PLAN_KEYS.join(', ')}` });
    const limits = plan === 'enterprise' ? readLimits(body['limits']) : null;
    if (plan === 'enterprise' && limits === null) return reply.code(400).send({ error: 'Enterprise needs its limits: storageGb, generations, scripts and productions, each a whole number from 0 to 1,000,000.' });
    if (plan !== 'enterprise' && body['limits'] !== undefined) return reply.code(400).send({ error: 'Only Enterprise has its own limits.' });
    const done = await viaFunction(tx, reply, async (sp) => { await sp`select app.admin_set_plan(${orgId}::uuid, ${plan}, ${limits === null ? null : sp.json(limits as unknown as postgres.JSONValue)}, ${reason})`; return 'ok' as const; });
    return done === 'ok' ? { orgId, plan } : done;
  }));

  app.post('/v1/admin/orgs/:orgId/trial', orgRoute(async ({ tx, request, reply }) => {
    const { orgId } = request.params as { orgId: string };
    if (!UUID.test(orgId)) return reply.code(404).send({ error: 'There is no such organisation.' });
    const reason = readReason(request);
    if (reason === null) return reply.code(400).send({ error: REASON_REQUIRED });
    const days = ((request.body ?? {}) as Record<string, unknown>)['days'];
    if (typeof days !== 'number' || !Number.isInteger(days) || days < 1 || days > 365) return reply.code(400).send({ error: 'A trial is extended by 1 to 365 days.' });
    const done = await viaFunction(tx, reply, async (sp) => {
      const [row] = await sp<{ ends: Date }[]>`select app.admin_extend_trial(${orgId}::uuid, ${days}, ${reason}) as ends`;
      return row;
    });
    if (done === undefined) return reply.code(404).send({ error: 'There is no such organisation.' });
    return 'ends' in done ? { orgId, trialEndsAt: done.ends.toISOString() } : done;
  }));

  app.put('/v1/admin/orgs/:orgId/limits', orgRoute(async ({ tx, request, reply }) => {
    const { orgId } = request.params as { orgId: string };
    if (!UUID.test(orgId)) return reply.code(404).send({ error: 'There is no such organisation.' });
    const reason = readReason(request);
    if (reason === null) return reply.code(400).send({ error: REASON_REQUIRED });
    const limits = readLimits(withoutReason(request.body));
    if (limits === null) return reply.code(400).send({ error: 'Limits are storageGb, generations, scripts and productions, each a whole number from 0 to 1,000,000.' });
    const done = await viaFunction(tx, reply, async (sp) => { await sp`select app.admin_set_custom_limits(${orgId}::uuid, ${sp.json(limits as unknown as postgres.JSONValue)}, ${reason})`; return 'ok' as const; });
    return done === 'ok' ? { orgId, limits } : done;
  }));

  app.get('/v1/admin/settings', orgRoute(async ({ tx, reply }) => {
    // The admin check, through its function: settings are readable by everyone, their editor is not.
    const done = await viaFunction(tx, reply, async (sp) => { await sp`select app.require_plans_admin()`; return 'ok' as const; });
    if (done !== 'ok') return done;
    const rows = await tx<{ key: string; value: unknown; updated_at: Date }[]>`select key, value, updated_at from platform_settings order by key`;
    return {
      states: Object.entries(GST_STATES).map(([code, name]) => ({ code, name })),
      settings: Object.entries(SETTINGS).map(([key, s]) => {
        const row = rows.find((r) => r.key === key);
        return { key, label: s.label, value: typeof row?.value === 'string' ? row.value : null, updatedAt: row?.value == null ? null : row.updated_at.toISOString() };
      }),
    };
  }));

  app.put('/v1/admin/settings/:key', orgRoute(async ({ tx, request, reply }) => {
    const { key } = request.params as { key: string };
    const setting = SETTINGS[key];
    if (setting === undefined) return reply.code(404).send({ error: 'There is no such setting.' });
    const reason = readReason(request);
    if (reason === null) return reply.code(400).send({ error: REASON_REQUIRED });
    const raw = ((request.body ?? {}) as Record<string, unknown>)['value'];
    if (raw !== null && typeof raw !== 'string') return reply.code(400).send({ error: 'value is text, or null to clear it' });
    const value = raw === null || raw.trim() === '' ? null : (key === 'company.gstin' ? raw.trim().toUpperCase() : raw.trim());
    if (value !== null) {
      const wrong = setting.check(value);
      if (wrong !== null) return reply.code(400).send({ error: wrong });
    }
    const done = await viaFunction(tx, reply, async (sp) => { await sp`select app.set_platform_setting(${key}, ${value === null ? null : sp.json(value)}, ${reason})`; return 'ok' as const; });
    return done === 'ok' ? { key, value } : done;
  }));

  /* A policy is public: Razorpay asks for the terms, privacy and refund pages to be reachable by anyone. */
  app.get('/v1/legal/:doc', async (request, reply) => {
    const doc = LEGAL_DOCS[(request.params as { doc: string }).doc];
    if (doc === undefined) return reply.code(404).send({ error: 'There is no such page.' });
    // Through its definer function: platform_settings itself raises without an organisation's context (0128).
    const [row] = await sql<{ value: unknown; updated_at: Date }[]>`select value, updated_at from app.public_policy(${doc.key})`;
    const text = typeof row?.value === 'string' ? row.value : null;
    return { title: doc.title, text, updatedAt: text === null || row === undefined ? null : row.updated_at.toISOString() };
  });
}

