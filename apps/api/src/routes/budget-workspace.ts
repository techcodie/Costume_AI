/**
 * THE BUDGET WORKSPACE'S ROUTES — the teacher's Budgeting (2 December 2026).
 *
 * PROPOSAL: `apps/api/**` is Ritik's area. A new page's endpoints; no existing
 * route changes shape.
 *
 * Every write answers with the whole recomputed workspace (budget/workspace.ts),
 * so the page shows exactly what the server would compute next time — it does
 * no money arithmetic of its own. Every field of a write is validated together,
 * so one round trip names every problem.
 *
 * ── THE LOCK ──
 *
 * His lock freezes the plan: costumes, lines, team, misc, levers, tier, months,
 * phasing, buffers, target, allocation and savings goal. It leaves the overrun
 * record open, which is how a locked plan that runs over gets its approval
 * written down. Here the lock is budget_plans' on the current draft, and every
 * frozen write is refused with 409 and who locked it.
 */
import type { FastifyInstance, FastifyRequest } from 'fastify';

import { ARCHIVED_SENTENCE, type DeferredReply, type OrgRouteWrapper } from '../app.js';
import type { OrgTx } from '../org-context.js';
import {
  HEADS, LEVER_HEADS, MISC_CATEGORIES, OVERRUN_STATUSES, PRICE_TIERS, TIER_FACTOR_BPS,
  groupCut, productionOf, readGarments, readSettings, readWorkspace, type Workspace,
} from '../budget/workspace.js';
import { budgetFor } from '../budget/service.js';
import { breakdownKeyOf } from '../breakdown/keys.js';
import { loadBreakdown } from '../scene-dto.js';
import { readLine } from './budget-plan.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CHANGE_KEY = /^c:[^:]+:(p|m|a):[0-9a-z]+$/;
const SCENE_KEY = /^[pma]:[0-9a-z]+$/;
const CURRENCY = /^[A-Z]{3}$/;
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
const MAX_MINOR = 1e14;

type Body = Record<string, unknown>;
type Check = { ok: true } | { ok: false; errors: string[] };

const body = (request: FastifyRequest): Body => (request.body ?? {}) as Body;
const has = (b: Body, k: string): boolean => Object.prototype.hasOwnProperty.call(b, k);

/** Trimmed text within a length, or null when blank and `optional`. */
function text(b: Body, k: string, max: number, errors: string[], optional = false): string | null | undefined {
  if (!has(b, k)) return undefined;
  const v = b[k];
  if (v === null || (typeof v === 'string' && v.trim() === '')) {
    if (optional) return null;
    errors.push(`${k} is required`);
    return undefined;
  }
  if (typeof v !== 'string') { errors.push(`${k} must be text`); return undefined; }
  const t = v.trim();
  if (t.length > max) { errors.push(`${k} must be ${max} characters or fewer`); return undefined; }
  return t;
}

/** A whole number in a range, or null when `nullable` and null was sent. */
function int(b: Body, k: string, min: number, max: number, errors: string[], nullable = false): number | null | undefined {
  if (!has(b, k)) return undefined;
  const v = b[k];
  if (v === null && nullable) return null;
  if (typeof v !== 'number' || !Number.isInteger(v) || v < min || v > max) {
    errors.push(`${k} must be a whole number from ${min} to ${max}${nullable ? ', or null' : ''}`);
    return undefined;
  }
  return v;
}

function oneOf<T extends string>(b: Body, k: string, options: readonly T[], errors: string[], nullable = false): T | null | undefined {
  if (!has(b, k)) return undefined;
  const v = b[k];
  if (v === null && nullable) return null;
  if (typeof v !== 'string' || !(options as readonly string[]).includes(v)) {
    errors.push(`${k} must be one of ${options.join(', ')}${nullable ? ', or null' : ''}`);
    return undefined;
  }
  return v as T;
}

const projectIdOf = (request: FastifyRequest): string | null => {
  const id = (request.params as { id?: string }).id;
  return typeof id === 'string' && UUID.test(id) ? id : null;
};

/**
 * The production's current draft and its lock — the production's own (0145), or one the per-draft plan
 * page set on this draft. Null when the production is not this studio's. An ARCHIVED production is
 * read-only everywhere (0133); budget_lines and budget_plans carry no project_id for its trigger to
 * see, so it is refused here, for every write, in the one sentence the app uses for it.
 */
export async function draftOf(tx: OrgTx, projectId: string): Promise<{ scriptId: string | null; locked: { by: string | null } | null; archived: boolean } | null> {
  const prod = await productionOf(tx, projectId);
  if (prod === null) return null;
  const [own] = await tx<{ locked_at: string | null; email: string | null }[]>`
    select s.locked_at::text, u.email from budget_settings s left join users u on u.id = s.locked_by where s.project_id = ${projectId}::uuid`;
  let locked = own === undefined || own.locked_at === null ? null : { by: own.email };
  if (prod.current !== null && locked === null) {
    const [plan] = await tx<{ locked_at: string | null; email: string | null }[]>`
      select p.locked_at::text, u.email from budget_plans p left join users u on u.id = p.locked_by where p.script_id = ${prod.current.id}::uuid`;
    if (plan !== undefined && plan.locked_at !== null) locked = { by: plan.email };
  }
  return { scriptId: prod.current?.id ?? null, locked, archived: prod.project.archived };
}


export const refuseLocked = (reply: DeferredReply, by: string | null): DeferredReply =>
  reply.code(409).send({ error: 'the budget is locked', detail: `Locked by ${by ?? 'someone'}. Unlock it to change the plan.` });

/** The workspace, re-read after a write. A production that vanished mid-request is impossible here: it was read above. */
async function answer(tx: OrgTx, projectId: string): Promise<Workspace> {
  const ws = await readWorkspace(tx, projectId);
  if (ws === null) throw new Error('impossible: the production was read in this request and is gone');
  return ws;
}

/** The currency every money row of this production is written in: the plan's, else the rate card's, else its own (0145). */
export async function currencyOf(tx: OrgTx, projectId: string, scriptId: string | null): Promise<string | null> {
  if (scriptId !== null) {
    const [p] = await tx<{ currency: string }[]>`select currency from budget_plans where script_id = ${scriptId}::uuid`;
    if (p !== undefined) return p.currency;
  }
  const [r] = await tx<{ currency: string }[]>`
    select currency from rate_cards where project_id = ${projectId}::uuid order by version desc limit 1`;
  if (r !== undefined) return r.currency;
  const [own] = await tx<{ currency: string | null }[]>`select currency from budget_settings where project_id = ${projectId}::uuid`;
  return own?.currency ?? null;
}

/**
 * The draft's plan row, made in the production's currency before the first money is written to it — so
 * the per-draft plan page can never be set up in another currency over lines already written.
 */
async function ensurePlan(tx: OrgTx, orgId: string, userId: string, scriptId: string, currency: string): Promise<void> {
  await tx`insert into budget_plans (script_id, org_id, currency, updated_by)
    values (${scriptId}::uuid, ${orgId}::uuid, ${currency}, ${userId}::uuid) on conflict (script_id) do nothing`;
}

/** The titles of the locked productions priced from a garment: locked on the production, or on the draft holding the costume. */
async function lockedUsers(tx: OrgTx, garmentId: string): Promise<string[]> {
  const rows = await tx<{ title: string }[]>`
    select distinct p.title from budget_costumes c join projects p on p.id = c.project_id
      left join budget_settings s on s.project_id = c.project_id left join budget_plans bp on bp.script_id = c.script_id
    where c.garment_id = ${garmentId}::uuid and (s.locked_at is not null or bp.locked_at is not null)
    order by p.title`;
  return rows.map((r) => r.title);
}

export const NO_CURRENCY = { error: 'this production has no currency yet', detail: 'Set the target budget, with its currency, first.' };

export function registerBudgetWorkspace(app: FastifyInstance, orgRoute: OrgRouteWrapper): void {
  /** GET /v1/projects/:id/budget-workspace — the production's whole budget, computed. */
  app.get('/v1/projects/:id/budget-workspace', orgRoute(async ({ tx, request, reply }) => {
    const projectId = projectIdOf(request);
    if (projectId === null) return reply.code(400).send({ error: 'project id must be a uuid' });
    const ws = await readWorkspace(tx, projectId);
    if (ws === null) return reply.code(404).send({ error: 'production not found' });
    return ws;
  }));

  /**
   * GET /v1/budget/workspaces — every live production's headline figures, for
   * the house directory: computed by the same function as the workspace, so a
   * card and the budget it opens cannot disagree. A production whose budget
   * could not be read is reported as unreadable, never as zero.
   */
  app.get('/v1/budget/workspaces', orgRoute(async ({ tx, request }) => {
    const projects = await tx<{ id: string }[]>`select id from projects where archived_at is null order by created_at asc, id asc`;
    const out = [];
    for (const p of projects) {
      try {
        const ws = await tx.savepoint(async (sp) => readWorkspace(sp as unknown as OrgTx, p.id));
        if (ws === null) continue;
        const t = ws.computed.totals;
        out.push({
          projectId: p.id, readable: true, currency: ws.currency, targetMinor: ws.target.minor, totalMinor: t.totalMinor, paidMinor: t.paidMinor,
          costumesMinor: t.costumesMinor + t.wastageMinor, teamMinor: t.teamMinor, miscMinor: t.miscMinor,
          costumes: ws.costumes.length, costumesUnpriced: t.costumesUnpriced, characters: ws.characters.length, scenes: ws.scenes.length,
          invoices: ws.invoices, hasScript: ws.script !== null,
          // The teacher's character cards and "Wardrobe budget by character": each character's priced costumes
          // summed, the unpriced ones counted rather than guessed, and the cast standing the plan prices by.
          byCharacter: ws.characters.map((ch) => {
            const mine = ws.costumes.filter((c) => c.character === ch.name);
            return {
              name: ch.name, standing: ch.standing,
              plannedMinor: mine.filter((c) => c.price.source !== 'unpriced').reduce((a, c) => a + c.price.totalMinor, 0),
              costumes: mine.length, unpriced: mine.filter((c) => c.price.source === 'unpriced').length,
            };
          }),
          byGarmentKind: Object.entries(ws.costumes.reduce<Record<string, number>>((m, c) => {
            const kind = ws.garments.find((g) => g.id === c.garmentId)?.kind ?? null;
            if (kind !== null) m[kind] = (m[kind] ?? 0) + c.price.totalMinor;
            return m;
          }, {})).map(([kind, minor]) => ({ kind, minor })),
        });
      } catch (error) {
        request.log.warn({ projectId: p.id, error: error instanceof Error ? error.message : String(error) }, 'budget workspaces: a production could not be read');
        out.push({ projectId: p.id, readable: false });
      }
    }
    return { productions: out };
  }));

  /**
   * PUT /v1/projects/:id/budget-target — his Target budget, the production's
   * allocation. A new rate-card version supersedes the last (rate cards are
   * versioned, never edited), carrying every other figure over. The first
   * names the currency; nothing here converts one, so it is fixed after that.
   */
  app.put('/v1/projects/:id/budget-target', orgRoute(async ({ tx, membership, request, reply }) => {
    const projectId = projectIdOf(request);
    if (projectId === null) return reply.code(400).send({ error: 'project id must be a uuid' });
    const d = await draftOf(tx, projectId);
    if (d === null) return reply.code(404).send({ error: 'production not found' });
    if (d.archived) return reply.code(409).send({ error: ARCHIVED_SENTENCE });
    if (d.locked !== null) return refuseLocked(reply, d.locked.by);
    const b = body(request);
    const errors: string[] = [];
    const target = b['targetMinor'];
    if (target !== null && (typeof target !== 'number' || !Number.isSafeInteger(target) || target < 0 || target > MAX_MINOR)) {
      errors.push('targetMinor must be a whole, non-negative number of minor units, or null');
    }
    const wanted = b['currency'];
    if (wanted !== undefined && (typeof wanted !== 'string' || !CURRENCY.test(wanted))) errors.push('currency must be a three-letter code, like INR');
    if (errors.length > 0) return reply.code(400).send({ error: errors.join('; '), errors });
    const [last] = await tx<{ currency: string }[]>`
      select currency from rate_cards where project_id = ${projectId}::uuid order by version desc limit 1`;
    const fixed = await currencyOf(tx, projectId, d.scriptId);
    if (typeof wanted === 'string' && fixed !== null && wanted !== fixed) {
      return reply.code(409).send({ error: 'the currency is fixed', detail: `This production budgets in ${fixed}; nothing here converts currencies.` });
    }
    if (last === undefined) {
      /*
       * NO RATE CARD: the target is the production's own (0145). A rate card is never made just to hold
       * one — its standing rates would be zero, and the estimator prices a costume at zero on a zero rate.
       */
      const currency = fixed ?? (typeof wanted === 'string' ? wanted : null);
      if (currency === null) return reply.code(400).send({ error: 'currency is required to set the first target', errors: ['currency is required'] });
      await tx`insert into budget_settings (project_id, org_id, updated_by) values (${projectId}::uuid, ${membership.orgId}::uuid, ${membership.userId}::uuid)
        on conflict (project_id) do nothing`;
      await tx`update budget_settings set currency = ${currency}, target_minor = ${target as number | null},
          updated_by = ${membership.userId}::uuid, updated_at = now()
        where project_id = ${projectId}::uuid`;
    } else {
      // A rate card IS the target: a new version supersedes the last, every figure carried, typed by a person.
      try {
        await tx.savepoint(async (sp) => {
          await sp`
            insert into rate_cards (org_id, project_id, version, currency, costume_principal, costume_supporting, costume_incidental,
              principal_count, buffer_bps, total_budget, shoot_eighths_per_day, source, created_by)
            select org_id, project_id, version + 1, currency, costume_principal, costume_supporting, costume_incidental,
              principal_count, buffer_bps, ${target as number | null}, shoot_eighths_per_day, 'user', ${membership.userId}::uuid
            from rate_cards where project_id = ${projectId}::uuid order by version desc limit 1`;
        });
      } catch (error) {
        if ((error as { code?: string }).code === '23505') {
          return reply.code(409).send({ error: 'the rate card changed at the same moment', detail: 'Someone else saved it just now. Try again.' });
        }
        throw error;
      }
    }
    return answer(tx, projectId);
  }));

  /** PUT /v1/projects/:id/budget-settings — tier, savings goal, months, phasing, allocation, overrun. Any subset. */
  app.put('/v1/projects/:id/budget-settings', orgRoute(async ({ tx, membership, request, reply }) => {
    const projectId = projectIdOf(request);
    if (projectId === null) return reply.code(400).send({ error: 'project id must be a uuid' });
    const d = await draftOf(tx, projectId);
    if (d === null) return reply.code(404).send({ error: 'production not found' });
    if (d.archived) return reply.code(409).send({ error: ARCHIVED_SENTENCE });
    const b = body(request);
    const errors: string[] = [];
    const tier = oneOf(b, 'priceTier', PRICE_TIERS, errors, true);
    const goal = int(b, 'savingsGoalBps', 0, 10000, errors, true);
    const months = int(b, 'months', 1, 36, errors, true);
    let start: string | null | undefined;
    if (has(b, 'startMonth')) {
      const v = b['startMonth'];
      if (v === null) start = null;
      else if (typeof v === 'string' && MONTH.test(v)) start = `${v}-01`;
      else errors.push('startMonth must be YYYY-MM, or null');
    }
    let phase: number[] | undefined;
    if (has(b, 'phaseBps')) {
      const v = b['phaseBps'];
      if (!Array.isArray(v) || v.length > 36 || !v.every((x) => typeof x === 'number' && Number.isInteger(x) && x >= 0 && x <= 10000)) {
        errors.push('phaseBps must be up to 36 whole numbers from 0 to 10000');
      } else phase = v as number[];
    }
    const alloc: Partial<Record<(typeof HEADS)[number], number | null>> = {};
    if (has(b, 'alloc')) {
      const a = b['alloc'];
      if (typeof a !== 'object' || a === null || Array.isArray(a)) errors.push('alloc must be an object of heads');
      else for (const h of HEADS) {
        const v = int(a as Body, h, 0, 10000, errors, true);
        if (v !== undefined) alloc[h] = v;
      }
    }
    let overrun: { status?: string | null; approved?: number | null; approver?: string | null; reason?: string | null } | undefined;
    if (has(b, 'overrun')) {
      const o = b['overrun'];
      if (typeof o !== 'object' || o === null || Array.isArray(o)) errors.push('overrun must be an object');
      else {
        const ob = o as Body;
        overrun = {};
        const st = oneOf(ob, 'status', OVERRUN_STATUSES, errors, true);
        if (st !== undefined) overrun.status = st;
        if (has(ob, 'approvedMinor')) {
          const v = ob['approvedMinor'];
          if (v === null) overrun.approved = null;
          else if (typeof v === 'number' && Number.isSafeInteger(v) && v >= 0 && v <= MAX_MINOR) overrun.approved = v;
          else errors.push('overrun.approvedMinor must be a whole, non-negative number of minor units, or null');
        }
        const ap = text(ob, 'approver', 120, errors, true);
        if (ap !== undefined) overrun.approver = ap;
        const re = text(ob, 'reason', 2000, errors, true);
        if (re !== undefined) overrun.reason = re;
      }
    }
    if (errors.length > 0) return reply.code(400).send({ error: errors.join('; '), errors });
    const frozen = tier !== undefined || goal !== undefined || months !== undefined || start !== undefined || phase !== undefined
      || Object.keys(alloc).length > 0;
    if (frozen && d.locked !== null) return refuseLocked(reply, d.locked.by);

    await tx`insert into budget_settings (project_id, org_id, updated_by) values (${projectId}::uuid, ${membership.orgId}::uuid, ${membership.userId}::uuid)
      on conflict (project_id) do nothing`;
    const set = async (column: string, value: unknown): Promise<void> => {
      await tx`update budget_settings set ${tx(column)} = ${value as string}, updated_by = ${membership.userId}::uuid, updated_at = now()
        where project_id = ${projectId}::uuid`;
    };
    if (tier !== undefined) await set('price_tier', tier);
    if (goal !== undefined) await set('savings_goal_bps', goal);
    if (months !== undefined) await set('months', months);
    if (start !== undefined) await set('start_month', start);
    if (phase !== undefined) {
      await tx`update budget_settings set phase_bps = ${tx.array(phase)}::integer[], updated_by = ${membership.userId}::uuid, updated_at = now()
        where project_id = ${projectId}::uuid`;
    }
    for (const [h, v] of Object.entries(alloc)) await set(`alloc_${h}_bps`, v);
    if (overrun !== undefined) {
      if (overrun.status !== undefined) await set('overrun_status', overrun.status);
      if (overrun.approved !== undefined) await set('overrun_approved_minor', overrun.approved);
      if (overrun.approver !== undefined) await set('overrun_approver', overrun.approver);
      if (overrun.reason !== undefined) await set('overrun_reason', overrun.reason);
    }
    return answer(tx, projectId);
  }));

  /**
   * PUT /v1/projects/:id/budget-buffers — wastage, contingency and tax, on the
   * current draft's plan (set up here, in the production's currency, if the
   * draft has none yet).
   */
  app.put('/v1/projects/:id/budget-buffers', orgRoute(async ({ tx, membership, request, reply }) => {
    const projectId = projectIdOf(request);
    if (projectId === null) return reply.code(400).send({ error: 'project id must be a uuid' });
    const d = await draftOf(tx, projectId);
    if (d === null) return reply.code(404).send({ error: 'production not found' });
    if (d.archived) return reply.code(409).send({ error: ARCHIVED_SENTENCE });
    if (d.scriptId === null) return reply.code(409).send({ error: 'there is no script yet', detail: 'Upload a script to plan its costumes.' });
    if (d.locked !== null) return refuseLocked(reply, d.locked.by);
    const b = body(request);
    const errors: string[] = [];
    const w = int(b, 'wastageBps', 0, 5000, errors);
    const c = int(b, 'contingencyBps', 0, 5000, errors);
    const t = int(b, 'taxBps', 0, 5000, errors);
    if (errors.length > 0) return reply.code(400).send({ error: errors.join('; '), errors });
    const currency = await currencyOf(tx, projectId, d.scriptId);
    if (currency === null) return reply.code(409).send(NO_CURRENCY);
    await ensurePlan(tx, membership.orgId, membership.userId, d.scriptId, currency);
    await tx`update budget_plans set
        wastage_bps = coalesce(${w ?? null}::int, wastage_bps), contingency_bps = coalesce(${c ?? null}::int, contingency_bps),
        tax_bps = coalesce(${t ?? null}::int, tax_bps), updated_by = ${membership.userId}::uuid, updated_at = now()
      where script_id = ${d.scriptId}::uuid`;
    return answer(tx, projectId);
  }));

  /**
   * POST /v1/projects/:id/budget-lock { locked } — his Lock budget / Unlock. The lock is the production's
   * (a new draft does not unlock it), mirrored onto the current draft's plan, which the per-draft plan
   * page reads; unlocking clears both.
   */
  app.post('/v1/projects/:id/budget-lock', orgRoute(async ({ tx, membership, request, reply }) => {
    const projectId = projectIdOf(request);
    if (projectId === null) return reply.code(400).send({ error: 'project id must be a uuid' });
    const d = await draftOf(tx, projectId);
    if (d === null) return reply.code(404).send({ error: 'production not found' });
    if (d.archived) return reply.code(409).send({ error: ARCHIVED_SENTENCE });
    const want = body(request)['locked'];
    if (typeof want !== 'boolean') return reply.code(400).send({ error: 'locked must be true or false' });
    await tx`insert into budget_settings (project_id, org_id, updated_by) values (${projectId}::uuid, ${membership.orgId}::uuid, ${membership.userId}::uuid)
      on conflict (project_id) do nothing`;
    if (want) {
      await tx`update budget_settings set locked_at = now(), locked_by = ${membership.userId}::uuid, updated_by = ${membership.userId}::uuid, updated_at = now()
        where project_id = ${projectId}::uuid and locked_at is null`;
    } else {
      await tx`update budget_settings set locked_at = null, locked_by = null, updated_by = ${membership.userId}::uuid, updated_at = now()
        where project_id = ${projectId}::uuid`;
    }
    if (d.scriptId !== null) {
      const currency = await currencyOf(tx, projectId, d.scriptId);
      if (currency !== null) await ensurePlan(tx, membership.orgId, membership.userId, d.scriptId, currency);
      if (want) {
        await tx`update budget_plans set locked_at = now(), locked_by = ${membership.userId}::uuid, updated_by = ${membership.userId}::uuid, updated_at = now()
          where script_id = ${d.scriptId}::uuid and locked_at is null`;
      } else {
        await tx`update budget_plans set locked_at = null, locked_by = null, updated_by = ${membership.userId}::uuid, updated_at = now()
          where script_id = ${d.scriptId}::uuid`;
      }
    }
    return answer(tx, projectId);
  }));

  // ── costumes ──────────────────────────────────────────────────────────────

  /** A costume of this production's current draft, by the UI's identity (`k:<change key>` or `b:<row id>`). */
  async function costumeOf(tx: OrgTx, projectId: string, scriptId: string, id: unknown): Promise<
    { kind: 'script'; changeKey: string; rowId: string | null } | { kind: 'added'; rowId: string } | null> {
    if (typeof id !== 'string') return null;
    if (id.startsWith('k:')) {
      const changeKey = id.slice(2);
      if (!CHANGE_KEY.test(changeKey)) return null;
      // Alive in the script now: the costumes the plan derives (one derivation, not a whole workspace).
      const { costumes } = await budgetFor(tx, { scriptId, projectId });
      if (!costumes.some((c) => c.changeKey === changeKey)) return null;
      const [row] = await tx<{ id: string }[]>`select id from budget_costumes where script_id = ${scriptId}::uuid and change_key = ${changeKey}`;
      return { kind: 'script', changeKey, rowId: row?.id ?? null };
    }
    if (id.startsWith('b:') && UUID.test(id.slice(2))) {
      const [row] = await tx<{ id: string }[]>`
        select id from budget_costumes where id = ${id.slice(2)}::uuid and script_id = ${scriptId}::uuid and change_key is null`;
      return row === undefined ? null : { kind: 'added', rowId: row.id };
    }
    return null;
  }

  /**
   * Validates a costume's editable fields: label, garment, quantity, and (for an added one) character and scenes.
   * A scene is named by its DERIVED key, and only a key the draft's breakdown has now is taken — or one the
   * costume already holds, so a costume whose scene a later re-parse merged away can still be edited. A key
   * nobody can resolve would be stored as a scene the costume "is in" and then silently drawn as no scene.
   */
  async function readCostume(tx: OrgTx, b: Body, added: boolean, creating: boolean, scriptId: string, held: readonly string[] = []): Promise<
    { ok: true; v: { label?: string | null; garmentId?: string | null; quantity?: number; character?: string; sceneKeys?: string[] } } | { ok: false; errors: string[] }> {
    const errors: string[] = [];
    const v: { label?: string | null; garmentId?: string | null; quantity?: number; character?: string; sceneKeys?: string[] } = {};
    const label = text(b, 'label', 200, errors, true);
    if (label !== undefined) v.label = label;
    if (has(b, 'garmentId')) {
      const g = b['garmentId'];
      if (g === null) v.garmentId = null;
      else if (typeof g !== 'string' || !UUID.test(g)) errors.push('garmentId must be a rate card garment, or null');
      else {
        const [row] = await tx<{ id: string }[]>`select id from budget_garments where id = ${g}::uuid`;
        if (row === undefined) errors.push('garmentId is not on this studio\'s rate card');
        else v.garmentId = g;
      }
    }
    const q = int(b, 'quantity', 1, 10000, errors);
    if (q !== undefined && q !== null) v.quantity = q;
    if (added) {
      const ch = text(b, 'character', 120, errors);
      if (ch !== undefined && ch !== null) v.character = ch;
      else if (creating && !has(b, 'character')) errors.push('character is required');
      if (has(b, 'sceneKeys')) {
        const s = b['sceneKeys'];
        if (!Array.isArray(s) || s.length > 2000 || !s.every((k) => typeof k === 'string' && SCENE_KEY.test(k))) {
          errors.push('sceneKeys must be scene keys (p:, m: or a:)');
        } else {
          const keys = [...new Set(s as string[])];
          const fresh = keys.filter((k) => !held.includes(k));
          if (fresh.length > 0) {
            const live = new Set((await loadBreakdown(tx, scriptId)).scenes.map(breakdownKeyOf));
            const unknown = fresh.filter((k) => !live.has(k));
            if (unknown.length > 0) {
              errors.push(`sceneKeys names ${unknown.length} scene${unknown.length === 1 ? '' : 's'} this draft does not have: ${unknown.slice(0, 5).join(', ')}${unknown.length > 5 ? ', …' : ''}`);
            }
          }
          v.sceneKeys = keys;
        }
      }
    } else if (has(b, 'character') || has(b, 'sceneKeys')) {
      errors.push('a costume from the script takes its character and scenes from the script');
    }
    return errors.length > 0 ? { ok: false, errors } : { ok: true, v };
  }

  /** POST /v1/projects/:id/budget-costumes — his "+ Costume for …": a costume a person adds (a group's sets). */
  app.post('/v1/projects/:id/budget-costumes', orgRoute(async ({ tx, membership, request, reply }) => {
    const projectId = projectIdOf(request);
    if (projectId === null) return reply.code(400).send({ error: 'project id must be a uuid' });
    const d = await draftOf(tx, projectId);
    if (d === null) return reply.code(404).send({ error: 'production not found' });
    if (d.archived) return reply.code(409).send({ error: ARCHIVED_SENTENCE });
    if (d.scriptId === null) return reply.code(409).send({ error: 'there is no script yet', detail: 'Upload a script to plan its costumes.' });
    if (d.locked !== null) return refuseLocked(reply, d.locked.by);
    const read = await readCostume(tx, body(request), true, true, d.scriptId);
    if (!read.ok) return reply.code(400).send({ error: read.errors.join('; '), errors: read.errors });
    const v = read.v;
    await tx`insert into budget_costumes (org_id, project_id, script_id, character_name, label, garment_id, quantity, scene_keys, created_by)
      values (${membership.orgId}::uuid, ${projectId}::uuid, ${d.scriptId}::uuid, ${v.character ?? ''}, ${v.label ?? null},
        ${v.garmentId ?? null}, ${v.quantity ?? 1}, ${tx.array(v.sceneKeys ?? [])}::text[], ${membership.userId}::uuid)`;
    return reply.code(201).send(await answer(tx, projectId));
  }));

  /** PATCH /v1/projects/:id/budget-costumes/:costume — a costume's name, garment, sets, and (added) scenes. */
  app.patch('/v1/projects/:id/budget-costumes/:costume', orgRoute(async ({ tx, membership, request, reply }) => {
    const projectId = projectIdOf(request);
    if (projectId === null) return reply.code(400).send({ error: 'project id must be a uuid' });
    const d = await draftOf(tx, projectId);
    if (d === null || d.scriptId === null) return reply.code(404).send({ error: 'costume not found' });
    if (d.archived) return reply.code(409).send({ error: ARCHIVED_SENTENCE });
    const c = await costumeOf(tx, projectId, d.scriptId, (request.params as { costume: string }).costume);
    if (c === null) return reply.code(404).send({ error: 'costume not found' });
    if (d.locked !== null) return refuseLocked(reply, d.locked.by);
    const [heldRow] = c.kind === 'added'
      ? await tx<{ scene_keys: string[] }[]>`select scene_keys from budget_costumes where id = ${c.rowId}::uuid` : [];
    const read = await readCostume(tx, body(request), c.kind === 'added', false, d.scriptId, heldRow?.scene_keys ?? []);
    if (!read.ok) return reply.code(400).send({ error: read.errors.join('; '), errors: read.errors });
    const v = read.v;
    let rowId = c.rowId;
    if (rowId === null && c.kind === 'script') {
      // Two first edits at once make one row, not a unique violation (budget_costumes_change_once).
      await tx`insert into budget_costumes (org_id, project_id, script_id, change_key, created_by)
        values (${membership.orgId}::uuid, ${projectId}::uuid, ${d.scriptId}::uuid, ${c.changeKey}, ${membership.userId}::uuid)
        on conflict (script_id, change_key) where change_key is not null do nothing`;
      const [row] = await tx<{ id: string }[]>`select id from budget_costumes where script_id = ${d.scriptId}::uuid and change_key = ${c.changeKey}`;
      rowId = row?.id ?? null;
    }
    if (rowId === null) throw new Error('impossible: a costume row was just written and has no id');
    if (v.label !== undefined) await tx`update budget_costumes set label = ${v.label}, updated_at = now() where id = ${rowId}::uuid`;
    if (v.garmentId !== undefined) await tx`update budget_costumes set garment_id = ${v.garmentId}, updated_at = now() where id = ${rowId}::uuid`;
    if (v.quantity !== undefined) await tx`update budget_costumes set quantity = ${v.quantity}, updated_at = now() where id = ${rowId}::uuid`;
    if (v.character !== undefined) await tx`update budget_costumes set character_name = ${v.character}, updated_at = now() where id = ${rowId}::uuid`;
    if (v.sceneKeys !== undefined) {
      await tx`update budget_costumes set scene_keys = ${tx.array(v.sceneKeys)}::text[], updated_at = now() where id = ${rowId}::uuid`;
    }
    return answer(tx, projectId);
  }));

  /**
   * DELETE /v1/projects/:id/budget-costumes/:costume — an added costume goes,
   * with its lines; a costume from the script cannot (the script has it), so
   * this clears what the budget said about it: garment, sets, name and lines.
   */
  app.delete('/v1/projects/:id/budget-costumes/:costume', orgRoute(async ({ tx, request, reply }) => {
    const projectId = projectIdOf(request);
    if (projectId === null) return reply.code(400).send({ error: 'project id must be a uuid' });
    const d = await draftOf(tx, projectId);
    if (d === null || d.scriptId === null) return reply.code(404).send({ error: 'costume not found' });
    if (d.archived) return reply.code(409).send({ error: ARCHIVED_SENTENCE });
    const c = await costumeOf(tx, projectId, d.scriptId, (request.params as { costume: string }).costume);
    if (c === null) return reply.code(404).send({ error: 'costume not found' });
    if (d.locked !== null) return refuseLocked(reply, d.locked.by);
    if (c.kind === 'added') await tx`delete from budget_costumes where id = ${c.rowId}::uuid`;
    else {
      if (c.rowId !== null) await tx`delete from budget_costumes where id = ${c.rowId}::uuid`;
      await tx`delete from budget_lines where script_id = ${d.scriptId}::uuid and change_key = ${c.changeKey}`;
    }
    return answer(tx, projectId);
  }));

  // ── lines ─────────────────────────────────────────────────────────────────

  /** POST /v1/projects/:id/budget-lines { costume, ...line } — a planned line on either kind of costume. */
  app.post('/v1/projects/:id/budget-lines', orgRoute(async ({ tx, membership, request, reply }) => {
    const projectId = projectIdOf(request);
    if (projectId === null) return reply.code(400).send({ error: 'project id must be a uuid' });
    const d = await draftOf(tx, projectId);
    if (d === null || d.scriptId === null) return reply.code(404).send({ error: 'costume not found' });
    if (d.archived) return reply.code(409).send({ error: ARCHIVED_SENTENCE });
    const b = body(request);
    const c = await costumeOf(tx, projectId, d.scriptId, b['costume']);
    if (c === null) return reply.code(404).send({ error: 'costume not found' });
    if (d.locked !== null) return refuseLocked(reply, d.locked.by);
    const read = readLine(b, false);
    if (!read.ok) return reply.code(400).send({ error: read.errors.join('; '), errors: read.errors });
    const currency = await currencyOf(tx, projectId, d.scriptId);
    if (currency === null) return reply.code(409).send(NO_CURRENCY);
    await ensurePlan(tx, membership.orgId, membership.userId, d.scriptId, currency);
    const l = read.value;
    await tx`insert into budget_lines (org_id, script_id, change_key, budget_costume_id, category, description, supplier, quantity, unit,
        unit_rate_minor, currency, note, created_by)
      values (${membership.orgId}::uuid, ${d.scriptId}::uuid, ${c.kind === 'script' ? c.changeKey : null}, ${c.kind === 'added' ? c.rowId : null},
        ${l.category ?? 'material'}, ${l.description ?? ''}, ${l.supplier ?? null}, ${l.quantity ?? 1}, ${l.unit ?? 'pc'},
        ${l.unitRateMinor ?? 0}, ${currency}, ${l.note ?? null}, ${membership.userId}::uuid)`;
    return reply.code(201).send(await answer(tx, projectId));
  }));

  /** PATCH /v1/projects/:id/budget-lines/:line — any of a line's fields. */
  app.patch('/v1/projects/:id/budget-lines/:line', orgRoute(async ({ tx, request, reply }) => {
    const projectId = projectIdOf(request);
    if (projectId === null) return reply.code(400).send({ error: 'project id must be a uuid' });
    const lineId = (request.params as { line: string }).line;
    if (!UUID.test(lineId)) return reply.code(400).send({ error: 'line id must be a uuid' });
    const d = await draftOf(tx, projectId);
    if (d === null || d.scriptId === null) return reply.code(404).send({ error: 'line not found' });
    if (d.archived) return reply.code(409).send({ error: ARCHIVED_SENTENCE });
    const [line] = await tx<{ id: string }[]>`select id from budget_lines where id = ${lineId}::uuid and script_id = ${d.scriptId}::uuid`;
    if (line === undefined) return reply.code(404).send({ error: 'line not found' });
    if (d.locked !== null) return refuseLocked(reply, d.locked.by);
    const read = readLine(body(request), true);
    if (!read.ok) return reply.code(400).send({ error: read.errors.join('; '), errors: read.errors });
    const l = read.value;
    const cols: Record<string, unknown> = {};
    if (l.category !== undefined) cols['category'] = l.category;
    if (l.description !== undefined) cols['description'] = l.description;
    if (l.supplier !== undefined) cols['supplier'] = l.supplier;
    if (l.quantity !== undefined) cols['quantity'] = l.quantity;
    if (l.unit !== undefined) cols['unit'] = l.unit;
    if (l.unitRateMinor !== undefined) cols['unit_rate_minor'] = l.unitRateMinor;
    if (l.note !== undefined) cols['note'] = l.note;
    if (Object.keys(cols).length > 0) {
      await tx`update budget_lines set ${tx(cols as Record<string, string>)}, updated_at = now() where id = ${lineId}::uuid`;
    }
    return answer(tx, projectId);
  }));

  app.delete('/v1/projects/:id/budget-lines/:line', orgRoute(async ({ tx, request, reply }) => {
    const projectId = projectIdOf(request);
    if (projectId === null) return reply.code(400).send({ error: 'project id must be a uuid' });
    const lineId = (request.params as { line: string }).line;
    if (!UUID.test(lineId)) return reply.code(400).send({ error: 'line id must be a uuid' });
    const d = await draftOf(tx, projectId);
    if (d === null || d.scriptId === null) return reply.code(404).send({ error: 'line not found' });
    if (d.archived) return reply.code(409).send({ error: ARCHIVED_SENTENCE });
    const [line] = await tx<{ id: string }[]>`select id from budget_lines where id = ${lineId}::uuid and script_id = ${d.scriptId}::uuid`;
    if (line === undefined) return reply.code(404).send({ error: 'line not found' });
    if (d.locked !== null) return refuseLocked(reply, d.locked.by);
    await tx`delete from budget_lines where id = ${lineId}::uuid`;
    return answer(tx, projectId);
  }));

  /**
   * POST /v1/projects/:id/budget-lines/fill { costume } — his "Fill from rate
   * card": the costume's garment as four lines (materials, tailoring, sourcing,
   * overhead) at the tier, which a person then edits. Replaces its lines.
   * POST .../reset { costume } — his "Reset to rate card": the lines go.
   */
  for (const action of ['fill', 'reset'] as const) {
    app.post(`/v1/projects/:id/budget-lines/${action}`, orgRoute(async ({ tx, membership, request, reply }) => {
      const projectId = projectIdOf(request);
      if (projectId === null) return reply.code(400).send({ error: 'project id must be a uuid' });
      const d = await draftOf(tx, projectId);
      if (d === null || d.scriptId === null) return reply.code(404).send({ error: 'costume not found' });
      if (d.archived) return reply.code(409).send({ error: ARCHIVED_SENTENCE });
      const c = await costumeOf(tx, projectId, d.scriptId, body(request)['costume']);
      if (c === null) return reply.code(404).send({ error: 'costume not found' });
      if (d.locked !== null) return refuseLocked(reply, d.locked.by);
      // The costume's own garment and sets, read directly: one recomputation, at the end, not three.
      const [spec] = c.rowId === null ? [] : await tx<{ garment_id: string | null; quantity: number }[]>`
        select garment_id, quantity from budget_costumes where id = ${c.rowId}::uuid`;
      const quantity = spec?.quantity ?? 1;
      const garments = await readGarments(tx);
      const garment = garments.find((g) => g.id === (spec?.garment_id ?? null));
      const currency = await currencyOf(tx, projectId, d.scriptId);
      if (action === 'fill' && (garment === undefined || currency === null || garment.currency !== currency)) {
        return reply.code(409).send({ error: 'no garment to fill from', detail: 'Choose a garment from the rate card, in this production\'s currency, first.' });
      }
      const anchor = c.kind === 'script' ? tx`change_key = ${c.changeKey}` : tx`budget_costume_id = ${c.rowId}::uuid`;
      await tx`delete from budget_lines where script_id = ${d.scriptId}::uuid and ${anchor}`;
      if (action === 'fill' && garment !== undefined && currency !== null) {
        await ensurePlan(tx, membership.orgId, membership.userId, d.scriptId, currency);
        const settings = await readSettings(tx, projectId);
        const factor = TIER_FACTOR_BPS[settings.priceTier ?? 'standard'];
        const rows: [string, number, string][] = [
          ['material', garment.materialMinor, 'Fabric & materials'], ['tailoring', garment.tailoringMinor, 'Cutting & stitching'],
          ['sourcing', garment.sourcingMinor, 'Rental / purchase'], ['overhead', garment.overheadMinor, 'Fittings & handling'],
        ];
        for (const [category, rate, what] of rows.filter((r) => r[1] > 0)) {
          await tx`insert into budget_lines (org_id, script_id, change_key, budget_costume_id, category, description, quantity, unit,
              unit_rate_minor, currency, created_by)
            values (${membership.orgId}::uuid, ${d.scriptId}::uuid, ${c.kind === 'script' ? c.changeKey : null},
              ${c.kind === 'added' ? c.rowId : null}, ${category}, ${`${garment.name} — ${what}`.slice(0, 200)}, ${quantity}, 'set',
              ${Math.round((rate * factor) / 10000)}, ${currency}, ${membership.userId}::uuid)`;
        }
      }
      return answer(tx, projectId);
    }));
  }

  // ── the rate card (studio-wide) ───────────────────────────────────────────

  function readGarment(b: Body, creating: boolean): { ok: true; v: Record<string, unknown> } | { ok: false; errors: string[] } {
    const errors: string[] = [];
    const v: Record<string, unknown> = {};
    const name = text(b, 'name', 120, errors);
    if (name !== undefined) v['name'] = name; else if (creating && !has(b, 'name')) errors.push('name is required');
    const kind = text(b, 'kind', 60, errors);
    if (kind !== undefined) v['kind'] = kind; else if (creating && !has(b, 'kind')) errors.push('kind is required');
    for (const [k, col] of [['materialMinor', 'material_minor'], ['tailoringMinor', 'tailoring_minor'], ['sourcingMinor', 'sourcing_minor'], ['overheadMinor', 'overhead_minor']] as const) {
      if (!has(b, k)) { if (creating) errors.push(`${k} is required`); continue; }
      const x = b[k];
      if (typeof x !== 'number' || !Number.isSafeInteger(x) || x < 0 || x > MAX_MINOR) errors.push(`${k} must be a whole, non-negative number of minor units`);
      else v[col] = x;
    }
    const pieces = int(b, 'pieces', 1, 100, errors);
    if (pieces !== undefined && pieces !== null) v['pieces'] = pieces;
    return errors.length > 0 ? { ok: false, errors } : { ok: true, v };
  }

  /** The production whose workspace a rate-card write answers with (`?projectId=`), checked. */
  async function viaProject(tx: OrgTx, request: FastifyRequest): Promise<string | null> {
    const id = (request.query as { projectId?: string }).projectId;
    if (typeof id !== 'string' || !UUID.test(id)) return null;
    return (await productionOf(tx, id)) === null ? null : id;
  }

  /** POST /v1/budget-garments?projectId= — a garment on the studio's rate card, in that production's currency. */
  app.post('/v1/budget-garments', orgRoute(async ({ tx, membership, request, reply }) => {
    const projectId = await viaProject(tx, request);
    if (projectId === null) return reply.code(400).send({ error: 'projectId must name a production of this studio' });
    const read = readGarment(body(request), true);
    if (!read.ok) return reply.code(400).send({ error: read.errors.join('; '), errors: read.errors });
    const d = await draftOf(tx, projectId);
    const currency = await currencyOf(tx, projectId, d?.scriptId ?? null);
    if (currency === null) return reply.code(409).send(NO_CURRENCY);
    const v = read.v;
    const [next] = await tx<{ n: number }[]>`select coalesce(max(position) + 1, 0)::int as n from budget_garments`;
    // The name is unique per studio, case and spacing aside (budget_garments_name_once): a second, or a
    // simultaneous, one is a 409 naming the garment already there — never a 500.
    const [made] = await tx<{ id: string }[]>`insert into budget_garments (org_id, name, kind, currency, material_minor, tailoring_minor, sourcing_minor, overhead_minor, pieces, position, created_by)
      values (${membership.orgId}::uuid, ${v['name'] as string}, ${v['kind'] as string}, ${currency}, ${v['material_minor'] as number},
        ${v['tailoring_minor'] as number}, ${v['sourcing_minor'] as number}, ${v['overhead_minor'] as number}, ${(v['pieces'] as number | undefined) ?? 1},
        ${next?.n ?? 0}, ${membership.userId}::uuid)
      on conflict (org_id, lower(btrim(name))) do nothing returning id`;
    if (made === undefined) {
      const [dupe] = await tx<{ id: string }[]>`select id from budget_garments where lower(btrim(name)) = lower(btrim(${v['name'] as string}))`;
      return reply.code(409).send({ error: 'that garment is on the rate card already', id: dupe?.id ?? null });
    }
    return reply.code(201).send(await answer(tx, projectId));
  }));

  app.patch('/v1/budget-garments/:garment', orgRoute(async ({ tx, request, reply }) => {
    const projectId = await viaProject(tx, request);
    if (projectId === null) return reply.code(400).send({ error: 'projectId must name a production of this studio' });
    const id = (request.params as { garment: string }).garment;
    if (!UUID.test(id)) return reply.code(400).send({ error: 'garment id must be a uuid' });
    const [g] = await tx<{ id: string }[]>`select id from budget_garments where id = ${id}::uuid`;
    if (g === undefined) return reply.code(404).send({ error: 'garment not found' });
    const read = readGarment(body(request), false);
    if (!read.ok) return reply.code(400).send({ error: read.errors.join('; '), errors: read.errors });
    /*
     * A LOCKED BUDGET PRICED FROM THIS GARMENT MUST NOT MOVE. The rate card is the studio's and is edited
     * in place, so changing a price here would change a locked production's total under its lock.
     */
    const prices = ['material_minor', 'tailoring_minor', 'sourcing_minor', 'overhead_minor', 'pieces'].some((k) => k in read.v);
    if (prices) {
      const locked = await lockedUsers(tx, id);
      if (locked.length > 0) {
        return reply.code(409).send({ error: 'a locked budget is priced from this garment',
          detail: `${locked.join(', ')} ${locked.length === 1 ? 'is' : 'are'} locked. Unlock ${locked.length === 1 ? 'it' : 'them'} to change this garment's prices.` });
      }
    }
    if (Object.keys(read.v).length > 0) {
      try {
        await tx.savepoint(async (sp) => { await sp`update budget_garments set ${sp(read.v as Record<string, string>)}, updated_at = now() where id = ${id}::uuid`; });
      } catch (error) {
        if ((error as { code?: string }).code !== '23505') throw error;
        const [dupe] = await tx<{ id: string }[]>`select id from budget_garments where lower(btrim(name)) = lower(btrim(${read.v['name'] as string})) and id <> ${id}::uuid`;
        return reply.code(409).send({ error: 'that garment is on the rate card already', id: dupe?.id ?? null });
      }
    }
    return answer(tx, projectId);
  }));

  /**
   * DELETE /v1/budget-garments/:garment?projectId= — refused while a costume a person can reach is priced
   * by it: one of a production's current draft that the script still has, or one a person added there.
   * Choices left on an older draft, or on a costume the script no longer derives, cannot be reached to
   * be changed, so they do not keep the garment: their garment is cleared, and the answer counts them.
   */
  app.delete('/v1/budget-garments/:garment', orgRoute(async ({ tx, request, reply }) => {
    const projectId = await viaProject(tx, request);
    if (projectId === null) return reply.code(400).send({ error: 'projectId must name a production of this studio' });
    const id = (request.params as { garment: string }).garment;
    if (!UUID.test(id)) return reply.code(400).send({ error: 'garment id must be a uuid' });
    const [g] = await tx<{ id: string }[]>`select id from budget_garments where id = ${id}::uuid`;
    if (g === undefined) return reply.code(404).send({ error: 'garment not found' });
    const rows = await tx<{ id: string; project_id: string; script_id: string; change_key: string | null; current: boolean }[]>`
      select c.id, c.project_id, c.script_id, c.change_key,
             c.script_id = (select s.id from scripts s where s.project_id = c.project_id order by s.created_at desc, s.id desc limit 1) as current
      from budget_costumes c where c.garment_id = ${id}::uuid`;
    const reachable: string[] = [];
    const unreachable: string[] = [];
    const liveByScript = new Map<string, Set<string>>();
    for (const r of rows) {
      if (!r.current) { unreachable.push(r.id); continue; }
      if (r.change_key === null) { reachable.push(r.id); continue; }
      let live = liveByScript.get(r.script_id);
      if (live === undefined) {
        live = new Set((await budgetFor(tx, { scriptId: r.script_id, projectId: r.project_id })).costumes.map((c) => c.changeKey));
        liveByScript.set(r.script_id, live);
      }
      (live.has(r.change_key) ? reachable : unreachable).push(r.id);
    }
    if (reachable.length > 0) {
      return reply.code(409).send({ error: 'the garment is in use',
        detail: `${reachable.length} costume${reachable.length === 1 ? '' : 's'} use it. Choose another garment for them first.`, used: reachable.length });
    }
    if (unreachable.length > 0) await tx`update budget_costumes set garment_id = null, updated_at = now() where id = any(${unreachable}::uuid[])`;
    await tx`delete from budget_garments where id = ${id}::uuid`;
    return { ...(await answer(tx, projectId)), clearedStale: unreachable.length };
  }));

  // ── team, misc and levers (per production) ────────────────────────────────

  function readTeam(b: Body, creating: boolean): Check & { v?: Record<string, unknown> } {
    const errors: string[] = [];
    const v: Record<string, unknown> = {};
    const role = text(b, 'role', 120, errors);
    if (role !== undefined) v['role'] = role; else if (creating && !has(b, 'role')) errors.push('role is required');
    const n = int(b, 'headCount', 1, 1000, errors);
    if (n !== undefined && n !== null) v['head_count'] = n;
    const pay = oneOf(b, 'pay', ['month', 'day'] as const, errors);
    if (pay !== undefined && pay !== null) v['pay'] = pay; else if (creating && !has(b, 'pay')) errors.push('pay is required');
    if (has(b, 'rateMinor')) {
      const r = b['rateMinor'];
      if (typeof r !== 'number' || !Number.isSafeInteger(r) || r < 0 || r > MAX_MINOR) errors.push('rateMinor must be a whole, non-negative number of minor units');
      else v['rate_minor'] = r;
    } else if (creating && !has(b, 'rateMinor')) errors.push('rateMinor is required');
    if (has(b, 'days')) {
      const x = b['days'];
      if (x === null) v['days'] = null;
      else if (typeof x !== 'number' || !Number.isFinite(x) || x < 0 || x > 3650 || Math.round(x * 10) !== x * 10) errors.push('days must be from 0 to 3650, in tenths, or null');
      else v['days'] = x;
    }
    const alloc = int(b, 'allocationBps', 0, 10000, errors);
    if (alloc !== undefined && alloc !== null) v['allocation_bps'] = alloc;
    const from = int(b, 'fromMonth', 1, 36, errors);
    if (from !== undefined && from !== null) v['from_month'] = from; else if (creating && !has(b, 'fromMonth')) errors.push('fromMonth is required');
    const to = int(b, 'toMonth', 1, 36, errors);
    if (to !== undefined && to !== null) v['to_month'] = to; else if (creating && !has(b, 'toMonth')) errors.push('toMonth is required');
    return errors.length > 0 ? { ok: false, errors } : { ok: true, v };
  }

  function readMisc(b: Body, creating: boolean): Check & { v?: Record<string, unknown> } {
    const errors: string[] = [];
    const v: Record<string, unknown> = {};
    const month = int(b, 'month', 1, 36, errors);
    if (month !== undefined && month !== null) v['month'] = month; else if (creating && !has(b, 'month')) errors.push('month is required');
    const cat = oneOf(b, 'category', MISC_CATEGORIES, errors);
    if (cat !== undefined && cat !== null) v['category'] = cat; else if (creating && !has(b, 'category')) errors.push('category is required');
    const desc = text(b, 'description', 200, errors);
    if (desc !== undefined) v['description'] = desc; else if (creating && !has(b, 'description')) errors.push('description is required');
    const vendor = text(b, 'vendor', 200, errors, true);
    if (vendor !== undefined) v['vendor'] = vendor;
    if (has(b, 'amountMinor')) {
      const a = b['amountMinor'];
      if (typeof a !== 'number' || !Number.isSafeInteger(a) || a < 0 || a > MAX_MINOR) errors.push('amountMinor must be a whole, non-negative number of minor units');
      else v['amount_minor'] = a;
    } else if (creating && !has(b, 'amountMinor')) errors.push('amountMinor is required');
    return errors.length > 0 ? { ok: false, errors } : { ok: true, v };
  }

  function readLever(b: Body, creating: boolean): Check & { v?: Record<string, unknown> } {
    const errors: string[] = [];
    const v: Record<string, unknown> = {};
    const name = text(b, 'name', 120, errors);
    if (name !== undefined) v['name'] = name; else if (creating && !has(b, 'name')) errors.push('name is required');
    const head = oneOf(b, 'appliesTo', LEVER_HEADS, errors);
    if (head !== undefined && head !== null) v['applies_to'] = head; else if (creating && !has(b, 'appliesTo')) errors.push('appliesTo is required');
    const saving = int(b, 'savingBps', 0, 10000, errors);
    if (saving !== undefined && saving !== null) v['saving_bps'] = saving; else if (creating && !has(b, 'savingBps')) errors.push('savingBps is required');
    if (has(b, 'enabled')) {
      if (typeof b['enabled'] !== 'boolean') errors.push('enabled must be true or false');
      else v['enabled'] = b['enabled'];
    }
    return errors.length > 0 ? { ok: false, errors } : { ok: true, v };
  }

  const TABLES = {
    team: { table: 'budget_team', read: readTeam, money: true, ordered: true },
    misc: { table: 'budget_misc', read: readMisc, money: true, ordered: false },
    levers: { table: 'budget_levers', read: readLever, money: false, ordered: true },
  } as const;

  for (const [path, spec] of Object.entries(TABLES)) {
    app.post(`/v1/projects/:id/budget-${path}`, orgRoute(async ({ tx, membership, request, reply }) => {
      const projectId = projectIdOf(request);
      if (projectId === null) return reply.code(400).send({ error: 'project id must be a uuid' });
      const d = await draftOf(tx, projectId);
      if (d === null) return reply.code(404).send({ error: 'production not found' });
      if (d.archived) return reply.code(409).send({ error: ARCHIVED_SENTENCE });
      if (d.locked !== null) return refuseLocked(reply, d.locked.by);
      const read = spec.read(body(request), true);
      if (!read.ok) return reply.code(400).send({ error: read.errors.join('; '), errors: read.errors });
      const v = { ...(read.v ?? {}) };
      if (path === 'team') {
        const shape = teamShape(v);
        if (shape !== null) return reply.code(400).send({ error: shape, errors: [shape] });
      }
      if (spec.money) {
        const currency = await currencyOf(tx, projectId, d.scriptId);
        if (currency === null) return reply.code(409).send(NO_CURRENCY);
        v['currency'] = currency;
      }
      if (spec.ordered) {
        const [next] = await tx<{ n: number }[]>`select coalesce(max(position) + 1, 0)::int as n from ${tx(spec.table)} where project_id = ${projectId}::uuid`;
        v['position'] = next?.n ?? 0;
      }
      await tx`insert into ${tx(spec.table)} ${tx({ ...v, org_id: membership.orgId, project_id: projectId, created_by: membership.userId } as Record<string, string>)}`;
      return reply.code(201).send(await answer(tx, projectId));
    }));

    app.patch(`/v1/projects/:id/budget-${path}/:row`, orgRoute(async ({ tx, request, reply }) => {
      const projectId = projectIdOf(request);
      if (projectId === null) return reply.code(400).send({ error: 'project id must be a uuid' });
      const rowId = (request.params as { row: string }).row;
      if (!UUID.test(rowId)) return reply.code(400).send({ error: 'row id must be a uuid' });
      const d = await draftOf(tx, projectId);
      if (d === null) return reply.code(404).send({ error: 'production not found' });
      if (d.archived) return reply.code(409).send({ error: ARCHIVED_SENTENCE });
      const [row] = await tx<Record<string, unknown>[]>`select * from ${tx(spec.table)} where id = ${rowId}::uuid and project_id = ${projectId}::uuid`;
      if (row === undefined) return reply.code(404).send({ error: 'row not found' });
      if (d.locked !== null) return refuseLocked(reply, d.locked.by);
      const read = spec.read(body(request), false);
      if (!read.ok) return reply.code(400).send({ error: read.errors.join('; '), errors: read.errors });
      const v = read.v ?? {};
      if (path === 'team') {
        // Checked against the row as it will be: switching to a day rate needs its days, a month rate drops them.
        const next = { ...row, ...v };
        if (v['pay'] === 'month') { next['days'] = null; v['days'] = null; }
        const shape = teamShape(next);
        if (shape !== null) return reply.code(400).send({ error: shape, errors: [shape] });
      }
      if (Object.keys(v).length > 0) {
        await tx`update ${tx(spec.table)} set ${tx(v as Record<string, string>)}, updated_at = now() where id = ${rowId}::uuid`;
      }
      return answer(tx, projectId);
    }));

    app.delete(`/v1/projects/:id/budget-${path}/:row`, orgRoute(async ({ tx, request, reply }) => {
      const projectId = projectIdOf(request);
      if (projectId === null) return reply.code(400).send({ error: 'project id must be a uuid' });
      const rowId = (request.params as { row: string }).row;
      if (!UUID.test(rowId)) return reply.code(400).send({ error: 'row id must be a uuid' });
      const d = await draftOf(tx, projectId);
      if (d === null) return reply.code(404).send({ error: 'production not found' });
      if (d.archived) return reply.code(409).send({ error: ARCHIVED_SENTENCE });
      const [row] = await tx<{ id: string }[]>`select id from ${tx(spec.table)} where id = ${rowId}::uuid and project_id = ${projectId}::uuid`;
      if (row === undefined) return reply.code(404).send({ error: 'row not found' });
      if (d.locked !== null) return refuseLocked(reply, d.locked.by);
      await tx`delete from ${tx(spec.table)} where id = ${rowId}::uuid`;
      return answer(tx, projectId);
    }));
  }

  /**
   * POST /v1/projects/:id/budget-apply { key } — his "Apply" on a way to close
   * the gap. The suggestion is recomputed here, so an Apply on one that no
   * longer stands (another person already applied it) is refused, not repeated.
   */
  app.post('/v1/projects/:id/budget-apply', orgRoute(async ({ tx, membership, request, reply }) => {
    const projectId = projectIdOf(request);
    if (projectId === null) return reply.code(400).send({ error: 'project id must be a uuid' });
    const d = await draftOf(tx, projectId);
    if (d === null) return reply.code(404).send({ error: 'production not found' });
    if (d.archived) return reply.code(409).send({ error: ARCHIVED_SENTENCE });
    if (d.locked !== null) return refuseLocked(reply, d.locked.by);
    const key = body(request)['key'];
    const ws = await answer(tx, projectId);
    const s = ws.computed.suggestions.find((x) => x.key === key);
    if (s === undefined) return reply.code(409).send({ error: 'that suggestion no longer applies', detail: 'The plan changed; the list has been refreshed.' });
    if (s.apply === null) return reply.code(400).send({ error: 'that suggestion is advice, not something to apply' });
    const a = s.apply;
    if (a.kind === 'lever') await tx`update budget_levers set enabled = true, updated_at = now() where id = ${a.leverId}::uuid and project_id = ${projectId}::uuid`;
    else if (a.kind === 'tier') {
      await tx`insert into budget_settings (project_id, org_id, updated_by) values (${projectId}::uuid, ${membership.orgId}::uuid, ${membership.userId}::uuid)
        on conflict (project_id) do nothing`;
      await tx`update budget_settings set price_tier = ${a.to}, updated_by = ${membership.userId}::uuid, updated_at = now() where project_id = ${projectId}::uuid`;
    } else if (a.kind === 'contingency') {
      if (d.scriptId === null) throw new Error('impossible: a contingency suggestion with no draft');
      await tx`update budget_plans set contingency_bps = ${a.toBps}, updated_by = ${membership.userId}::uuid, updated_at = now() where script_id = ${d.scriptId}::uuid`;
    } else {
      // Exactly what the suggestion offered: groupCut is the one place both read it from.
      const prices = Object.fromEntries(ws.costumes.map((c) => [c.id, c.price]));
      for (const cut of groupCut(ws, prices)) {
        if (cut.budgetCostumeId === null) throw new Error(`impossible: group costume ${cut.id} has sets but no row holding them`);
        await tx`update budget_costumes set quantity = ${cut.to}, updated_at = now() where id = ${cut.budgetCostumeId}::uuid`;
      }
    }
    return answer(tx, projectId);
  }));
}

/** A team row's pay shape, as 0145's CHECK states it, said in words before the database refuses it. */
function teamShape(v: Record<string, unknown>): string | null {
  if (v['pay'] === 'day' && (v['days'] === null || v['days'] === undefined)) return 'a day rate needs its number of days';
  if (v['pay'] === 'month' && v['days'] !== null && v['days'] !== undefined) return 'a monthly role takes no days';
  const from = v['from_month'];
  const to = v['to_month'];
  if (typeof from === 'number' && typeof to === 'number' && to < from) return 'toMonth must not come before fromMonth';
  return null;
}
