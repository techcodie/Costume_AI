/**
 * THE BUDGET PLAN — line items per costume. Migration 0092.
 *
 * PROPOSAL: `apps/api/**` is Ritik's area.
 *
 * The prototype's Budget Calculator plans a wardrobe line by line: material,
 * tailoring, sourcing, overhead, quantity × rate, then wastage, contingency and
 * tax on top, against the producer's allocated budget. The rate card's tier
 * figure stays the estimate for every costume nobody has planned yet, so the
 * projection covers the whole wardrobe from the first day and gets sharper as
 * costumes are planned.
 *
 * ── A COSTUME, NOT A SCENE ──
 *
 * A costume is made once and worn across scenes, so a line belongs to a costume.
 * Lines anchor on the costume's change key — where the change begins — the
 * anchor `wardrobe_spend` uses, which a re-parse does not orphan. A line whose
 * key no longer resolves (a span was re-cut) is COLLECTED AND NAMED, never
 * re-keyed silently: "this line belonged to a costume that no longer exists"
 * and "this costume has no lines" send a person to different places.
 *
 * ── THREE NUMBERS THAT ARE NEVER ADDED TOGETHER WRONGLY ──
 *
 * Planned lines and the rate card's tier figures are both ESTIMATES in the
 * plan's currency, so a projection may add them — and says, costume by
 * costume, which one each figure is. Invoiced money (`wardrobe_spend`) is shown
 * beside them as what was actually paid and is never added to either. API spend
 * (USD, org-wide) is not read here at all. See docs/wardrobe-spend.md §3.
 *
 * ── NOTHING HERE IS WRITTEN BY A MODEL ──
 *
 * A person types every line; no rate is defaulted.
 */
import type { FastifyInstance, FastifyRequest } from 'fastify';

import type { DeferredReply, OrgRouteWrapper } from '../app.js';
import type { OrgTx } from '../org-context.js';
import { budgetFor } from '../budget/service.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CHANGE_KEY = /^c:[^:]+:(p|m|a):[0-9a-z]+$/;

export const CATEGORIES = ['material', 'tailoring', 'sourcing', 'overhead'] as const;
export type Category = (typeof CATEGORIES)[number];
export const UNITS = ['m', 'pc', 'set', 'pair', 'lot', 'day', 'hr'] as const;

/** 50%: a buffer above this is a typo, not a plan. */
const MAX_BPS = 5000;
const TEXT_MAX = 200;
const NOTE_MAX = 500;
const QUANTITY_MAX = 100_000;

function requireProjectId(request: FastifyRequest): string | null {
  const query = request.query as { projectId?: string };
  if (typeof query.projectId !== 'string' || !UUID.test(query.projectId)) return null;
  return query.projectId;
}

async function scriptInProject(
  tx: OrgTx, scriptId: string, projectId: string,
): Promise<{ id: string; project_id: string } | null> {
  const rows = await tx<{ id: string; project_id: string }[]>`
    select id, project_id from scripts where id = ${scriptId}::uuid and project_id = ${projectId}::uuid`;
  return rows[0] ?? null;
}

interface PlanRow {
  currency: string;
  wastage_bps: number;
  contingency_bps: number;
  tax_bps: number;
  locked_at: Date | string | null;
  locked_by_email: string | null;
  updated_at: Date | string;
}

async function readPlan(tx: OrgTx, scriptId: string): Promise<PlanRow | null> {
  const rows = await tx<PlanRow[]>`
    select p.currency, p.wastage_bps, p.contingency_bps, p.tax_bps, p.locked_at,
           u.email as locked_by_email, p.updated_at
    from budget_plans p left join users u on u.id = p.locked_by
    where p.script_id = ${scriptId}::uuid`;
  return rows[0] ?? null;
}

interface LineRow {
  id: string;
  change_key: string;
  category: Category;
  description: string;
  supplier: string | null;
  quantity: string;
  unit: string;
  unit_rate_minor: string;
  currency: string;
  note: string | null;
  created_at: Date | string;
  updated_at: Date | string;
}

const iso = (v: Date | string): string => (v instanceof Date ? v.toISOString() : String(v));

/**
 * quantity × rate in minor units, rounded once, here. Quantity has two decimal
 * places and the rate is a whole number of paise, so the product is exact
 * before the rounding and the rounding is the only approximation anywhere.
 */
export function lineTotal(quantity: number, unitRateMinor: number): number {
  return Math.round(quantity * unitRateMinor);
}

function toLine(r: LineRow) {
  const quantity = Number(r.quantity);
  const unitRateMinor = Number(r.unit_rate_minor);
  return {
    id: r.id,
    changeKey: r.change_key,
    category: r.category,
    description: r.description,
    supplier: r.supplier,
    quantity,
    unit: r.unit,
    unitRateMinor,
    totalMinor: lineTotal(quantity, unitRateMinor),
    currency: r.currency,
    note: r.note,
    createdAt: iso(r.created_at),
    updatedAt: iso(r.updated_at),
  };
}
type Line = ReturnType<typeof toLine>;

/**
 * The buffers, in the order a budget is built: wastage on materials only
 * (fabric is what gets cut wrong), contingency on everything so far, tax on
 * everything above it. Each is floored to a whole minor unit, as the rate
 * card's own buffer is, so the parts always add up to the total exactly.
 */
export function applyBuffers(
  byCategory: Record<Category, number>,
  bps: { wastage: number; contingency: number; tax: number },
): { subtotal: number; wastage: number; contingency: number; tax: number; total: number } {
  const subtotal = CATEGORIES.reduce((n, c) => n + byCategory[c], 0);
  const wastage = Math.floor((byCategory.material * bps.wastage) / 10000);
  const contingency = Math.floor(((subtotal + wastage) * bps.contingency) / 10000);
  const tax = Math.floor(((subtotal + wastage + contingency) * bps.tax) / 10000);
  return { subtotal, wastage, contingency, tax, total: subtotal + wastage + contingency + tax };
}

/**
 * What was actually paid on these drafts, in one currency: every invoice still
 * standing — not superseded by a correction, not voided.
 *
 * The one spelling of that rule. The plan page reads one draft through it; the
 * Budgeting overview reads every draft of a production through it, because
 * money paid on a production is paid whichever draft it was recorded against.
 */
export async function invoicedOn(
  tx: OrgTx, scriptIds: readonly string[], currency: string,
): Promise<{ minor: number; rows: number }> {
  if (scriptIds.length === 0) return { minor: 0, rows: 0 };
  const [row] = await tx<{ total: string; rows: number }[]>`
    select coalesce(sum(amount_minor), 0)::text as total, count(*)::int as rows
    from wardrobe_spend
    where script_id = any(${scriptIds}::uuid[]) and superseded_by is null and voided_reason is null
      and currency = ${currency}`;
  // An aggregate with no GROUP BY always returns one row; "nothing paid" from no row would be a guess.
  if (row === undefined) throw new Error('impossible: the invoice sum returned no row');
  return { minor: Number(row.total), rows: row.rows };
}

/**
 * The whole plan for one script, computed once and returned as one object.
 * Exported for the Budgeting overview (routes/budget-overview.ts), which reads
 * each production's current draft through this, so the overview and that
 * draft's plan page cannot disagree about anything but what was paid — which
 * the overview sums across every draft (see `invoicedOn`).
 */
export async function planView(tx: OrgTx, scriptId: string, projectId: string) {
  return (await planViewWithBreakdown(tx, scriptId, projectId)).view;
}

/**
 * The plan, and the breakdown it was computed from: the scenes and the cast
 * standing. The budget workspace (budget/workspace.ts) reads all three, and
 * deriving the breakdown twice in one request would be the slowest thing it did.
 */
export async function planViewWithBreakdown(tx: OrgTx, scriptId: string, projectId: string) {
  const { costumes, budget, rateCard, scenes, cast } = await budgetFor(tx, { scriptId, projectId });
  const plan = await readPlan(tx, scriptId);
  const lineRows = await tx<LineRow[]>`
    select id, change_key, category, description, supplier, quantity::text, unit,
           unit_rate_minor::text, currency, note, created_at, updated_at
    from budget_lines where script_id = ${scriptId}::uuid
      -- The script's own costumes. A line on a costume a person added (0145) is the budget workspace's.
      and change_key is not null
    order by created_at asc, id asc`;
  const lines = lineRows.map(toLine);

  const currency = plan?.currency ?? rateCard?.currency ?? null;
  const invoiced = currency === null ? { minor: 0, rows: 0 } : await invoicedOn(tx, [scriptId], currency);

  const live = new Set(costumes.map((c) => c.changeKey));
  const sceneById = new Map(scenes.map((s) => [s.id, s]));
  const estimateById = new Map(
    budget.status === 'ok' ? budget.costumes.map((c) => [c.costumeId, c] as const) : [],
  );
  // The tier figure only stands in for a costume when it is in the plan's currency.
  const tierUsable = budget.status === 'ok' && (plan === null || budget.currency === plan.currency);

  const linesByKey = new Map<string, Line[]>();
  for (const l of lines) {
    if (!live.has(l.changeKey)) continue;
    linesByKey.set(l.changeKey, [...(linesByKey.get(l.changeKey) ?? []), l]);
  }

  const byCategory: Record<Category, number> = { material: 0, tailoring: 0, sourcing: 0, overhead: 0 };
  let unplannedEstimate = 0;
  let unplannedUnpriced = 0;
  const costumeViews = costumes.map((c) => {
    const own = linesByKey.get(c.changeKey) ?? [];
    for (const l of own) byCategory[l.category] += l.totalMinor;
    const estimate = estimateById.get(c.id);
    if (own.length === 0) {
      if (tierUsable && estimate !== undefined) unplannedEstimate += estimate.total;
      else unplannedUnpriced += 1;
    }
    const first = sceneById.get(c.sceneRowIds[0] ?? '');
    return {
      costumeId: c.id,
      changeKey: c.changeKey,
      character: c.character,
      sceneCount: c.sceneRowIds.length,
      /** The heading of the scene the costume starts in. A label, not an identity. */
      startsIn: first?.slug ?? null,
      tier: estimate?.tier ?? null,
      rateCardEstimateMinor: tierUsable && estimate !== undefined ? estimate.total : null,
      lines: own,
      plannedMinor: own.length === 0 ? null : own.reduce((n, l) => n + l.totalMinor, 0),
    };
  });

  const orphans = lines.filter((l) => !live.has(l.changeKey));
  const bps = {
    wastage: plan?.wastage_bps ?? 0,
    contingency: plan?.contingency_bps ?? 0,
    tax: plan?.tax_bps ?? 0,
  };
  const planned = applyBuffers(byCategory, bps);
  const costumesPlanned = costumeViews.filter((c) => c.lines.length > 0).length;
  const unplanned = costumeViews.length - costumesPlanned;

  /*
   * THE PROJECTION IS NULL WHEN IT WOULD BE A GUESS. An unplanned costume with
   * no usable tier figure has no estimate at all; adding nothing for it would
   * present an incomplete total as a complete one.
   */
  const projected = unplannedUnpriced > 0 ? null : planned.total + unplannedEstimate;
  const allocated = rateCard !== null && rateCard.totalBudget !== null
    && (plan === null || rateCard.currency === plan.currency)
    ? rateCard.totalBudget : null;

  const view = {
    scriptId,
    /** Every figure below is an ESTIMATE, scoped to this script. */
    kind: 'estimate' as const,
    scope: 'script' as const,
    categories: CATEGORIES,
    units: UNITS,
    plan: plan === null ? null : {
      currency: plan.currency,
      wastageBps: plan.wastage_bps,
      contingencyBps: plan.contingency_bps,
      taxBps: plan.tax_bps,
      lockedAt: plan.locked_at === null ? null : iso(plan.locked_at),
      lockedBy: plan.locked_by_email,
      updatedAt: iso(plan.updated_at),
    },
    rateCard: rateCard === null ? null : {
      version: rateCard.version,
      currency: rateCard.currency,
      source: rateCard.source,
      totalBudgetMinor: rateCard.totalBudget,
      /** The cannot-estimate reason, when the tier figures are unavailable. */
      estimateStatus: budget.status,
    },
    costumes: costumeViews,
    /** Lines whose costume no longer begins anywhere. In NO total below. */
    orphanLines: orphans,
    totals: {
      currency,
      byCategory,
      ...planned,
      costumesTotal: costumeViews.length,
      costumesPlanned,
      /** Rate-card figures standing in for the costumes nobody has planned yet. */
      unplannedEstimateMinor: unplannedUnpriced > 0 ? null : unplannedEstimate,
      /** Unplanned costumes with no tier figure either. Counted, never priced at zero. */
      costumesUnpriced: unplannedUnpriced,
      costumesUnplanned: unplanned,
      projectedMinor: projected,
      allocatedMinor: allocated,
      remainingMinor: allocated === null || projected === null ? null : allocated - projected,
    },
    /** ACTUAL money, beside the plan and never added to it. */
    invoiced: {
      kind: 'actual' as const,
      minor: invoiced.minor,
      rows: invoiced.rows,
    },
  };
  return { view, scenes, cast, costumes };
}

// ── input ────────────────────────────────────────────────────────────────────

function optionalText(body: Record<string, unknown>, key: string): string | null | 'bad' {
  const v = body[key];
  if (v === undefined || v === null) return null;
  if (typeof v !== 'string') return 'bad';
  const t = v.trim();
  return t === '' ? null : t;
}

export interface LineInput {
  category: Category;
  description: string;
  supplier: string | null;
  quantity: number;
  unit: string;
  unitRateMinor: number;
  note: string | null;
}

/** Every field of a line, validated together so one round trip names every problem. Shared with the budget workspace. */
export function readLine(
  body: Record<string, unknown>, partial: boolean,
): { ok: true; value: Partial<LineInput> } | { ok: false; errors: string[] } {
  const errors: string[] = [];
  const value: Partial<LineInput> = {};
  const has = (k: string): boolean => !partial || k in body;

  if (has('category')) {
    const c = body['category'];
    if (typeof c !== 'string' || !(CATEGORIES as readonly string[]).includes(c)) {
      errors.push(`category must be one of ${CATEGORIES.join(', ')}`);
    } else value.category = c as Category;
  }
  if (has('description')) {
    const d = optionalText(body, 'description');
    if (d === 'bad' || d === null) errors.push('description is required');
    else if (d.length > TEXT_MAX) errors.push(`description must be ${TEXT_MAX} characters or fewer`);
    else value.description = d;
  }
  if (has('supplier')) {
    const s = optionalText(body, 'supplier');
    if (s === 'bad') errors.push('supplier must be a string');
    else if (s !== null && s.length > TEXT_MAX) errors.push(`supplier must be ${TEXT_MAX} characters or fewer`);
    else value.supplier = s;
  }
  if (has('quantity')) {
    const q = body['quantity'];
    const n = typeof q === 'number' ? q : Number(typeof q === 'string' ? q.trim() : Number.NaN);
    if (!Number.isFinite(n) || n <= 0) errors.push('quantity must be a number above zero');
    else if (n > QUANTITY_MAX) errors.push(`quantity must be ${QUANTITY_MAX} or less`);
    else if (Math.round(n * 100) / 100 !== n) errors.push('quantity has at most two decimal places');
    else value.quantity = n;
  }
  if (has('unit')) {
    const u = body['unit'];
    if (typeof u !== 'string' || !(UNITS as readonly string[]).includes(u)) {
      errors.push(`unit must be one of ${UNITS.join(', ')}`);
    } else value.unit = u;
  }
  if (has('unitRateMinor')) {
    const r = body['unitRateMinor'];
    if (typeof r !== 'number' || !Number.isSafeInteger(r) || r < 0) {
      errors.push('unitRateMinor must be a whole, non-negative number of minor units (paise)');
    } else value.unitRateMinor = r;
  }
  if (has('note')) {
    const n = optionalText(body, 'note');
    if (n === 'bad') errors.push('note must be a string');
    else if (n !== null && n.length > NOTE_MAX) errors.push(`note must be ${NOTE_MAX} characters or fewer`);
    else value.note = n;
  }
  return errors.length > 0 ? { ok: false, errors } : { ok: true, value };
}

/** The keys of every costume this script derives right now. */
async function liveKeys(tx: OrgTx, scriptId: string, projectId: string): Promise<Set<string>> {
  const { costumes } = await budgetFor(tx, { scriptId, projectId });
  return new Set(costumes.map((c) => c.changeKey));
}

function locked(reply: DeferredReply, plan: PlanRow): DeferredReply {
  return reply.code(409).send({
    error: 'the budget is locked',
    detail: `Locked by ${plan.locked_by_email ?? 'someone'}. Unlock it to change the plan.`,
  });
}

// ── routes ───────────────────────────────────────────────────────────────────

export function registerBudgetPlan(app: FastifyInstance, orgRoute: OrgRouteWrapper): void {
  /** GET /v1/scripts/:id/budget-plan?projectId= — the whole plan, totals included. */
  app.get('/v1/scripts/:id/budget-plan', orgRoute(async ({ tx, request, reply }) => {
    const scriptId = (request.params as { id: string }).id;
    if (!UUID.test(scriptId)) return reply.code(400).send({ error: 'script id must be a uuid' });
    const projectId = requireProjectId(request);
    if (projectId === null) return reply.code(400).send({ error: 'projectId query parameter is required and must be a uuid' });
    if ((await scriptInProject(tx, scriptId, projectId)) === null) {
      return reply.code(404).send({ error: 'script not found' });
    }
    return planView(tx, scriptId, projectId);
  }));

  /**
   * PUT /v1/scripts/:id/budget-plan?projectId= — set up the plan, or change its
   * buffers. The currency is required to set up and fixed once lines exist:
   * nothing here converts currencies, so changing it under existing lines would
   * relabel every amount without changing a digit.
   */
  app.put('/v1/scripts/:id/budget-plan', orgRoute(async ({ tx, membership, request, reply }) => {
    const scriptId = (request.params as { id: string }).id;
    if (!UUID.test(scriptId)) return reply.code(400).send({ error: 'script id must be a uuid' });
    const projectId = requireProjectId(request);
    if (projectId === null) return reply.code(400).send({ error: 'projectId query parameter is required and must be a uuid' });
    if ((await scriptInProject(tx, scriptId, projectId)) === null) {
      return reply.code(404).send({ error: 'script not found' });
    }
    const body = (request.body ?? {}) as Record<string, unknown>;
    const existing = await readPlan(tx, scriptId);
    if (existing !== null && existing.locked_at !== null) return locked(reply, existing);

    const errors: string[] = [];
    const bps: Record<'wastageBps' | 'contingencyBps' | 'taxBps', number> = {
      wastageBps: existing?.wastage_bps ?? 0,
      contingencyBps: existing?.contingency_bps ?? 0,
      taxBps: existing?.tax_bps ?? 0,
    };
    for (const key of ['wastageBps', 'contingencyBps', 'taxBps'] as const) {
      if (!(key in body)) continue;
      const v = body[key];
      if (typeof v !== 'number' || !Number.isInteger(v) || v < 0 || v > MAX_BPS) {
        errors.push(`${key} must be a whole number of basis points from 0 to ${MAX_BPS} (500 = 5%)`);
      } else bps[key] = v;
    }

    let currency = existing?.currency ?? null;
    if ('currency' in body) {
      const c = body['currency'];
      if (typeof c !== 'string' || !/^[A-Z]{3}$/.test(c)) {
        errors.push('currency must be a three-letter code, such as INR');
      } else if (existing !== null && c !== existing.currency) {
        const [count] = await tx<{ n: number }[]>`
          select count(*)::int as n from budget_lines where script_id = ${scriptId}::uuid`;
        if ((count?.n ?? 0) > 0) {
          return reply.code(409).send({
            error: 'the currency is fixed once lines exist',
            detail: 'Nothing here converts currencies, so changing it would relabel every amount without changing a digit.',
          });
        }
        currency = c;
      } else if (existing === null) {
        // No plan yet, but lines (the budget workspace writes them in the production's currency): a plan
        // in another currency would relabel them. Same refusal, same reason.
        const [other] = await tx<{ n: number }[]>`
          select count(*)::int as n from budget_lines where script_id = ${scriptId}::uuid and currency <> ${c}`;
        if ((other?.n ?? 0) > 0) {
          return reply.code(409).send({
            error: 'the currency is fixed once lines exist',
            detail: 'Nothing here converts currencies, so changing it would relabel every amount without changing a digit.',
          });
        }
        currency = c;
      } else currency = c;
    }
    if (currency === null) errors.push('currency is required to set up the plan');
    if (errors.length > 0 || currency === null) {
      return reply.code(400).send({ error: 'invalid plan', detail: errors });
    }

    await tx`
      insert into budget_plans (script_id, org_id, currency, wastage_bps, contingency_bps, tax_bps, updated_by)
      values (${scriptId}::uuid, ${membership.orgId}::uuid, ${currency}, ${bps.wastageBps},
              ${bps.contingencyBps}, ${bps.taxBps}, ${membership.userId}::uuid)
      on conflict (script_id) do update set
        currency = excluded.currency, wastage_bps = excluded.wastage_bps,
        contingency_bps = excluded.contingency_bps, tax_bps = excluded.tax_bps,
        updated_by = excluded.updated_by, updated_at = now()`;
    return planView(tx, scriptId, projectId);
  }));

  /** POST /v1/scripts/:id/budget-plan/lock?projectId= {locked} — lock or unlock, attributed. */
  app.post('/v1/scripts/:id/budget-plan/lock', orgRoute(async ({ tx, membership, request, reply }) => {
    const scriptId = (request.params as { id: string }).id;
    if (!UUID.test(scriptId)) return reply.code(400).send({ error: 'script id must be a uuid' });
    const projectId = requireProjectId(request);
    if (projectId === null) return reply.code(400).send({ error: 'projectId query parameter is required and must be a uuid' });
    if ((await scriptInProject(tx, scriptId, projectId)) === null) {
      return reply.code(404).send({ error: 'script not found' });
    }
    const want = (request.body as { locked?: unknown } | null)?.locked;
    if (typeof want !== 'boolean') return reply.code(400).send({ error: 'locked must be true or false' });
    if ((await readPlan(tx, scriptId)) === null) {
      return reply.code(409).send({ error: 'there is no plan yet', detail: 'Set the plan up before locking it.' });
    }
    if (want) {
      await tx`
        update budget_plans set locked_at = now(), locked_by = ${membership.userId}::uuid,
          updated_by = ${membership.userId}::uuid, updated_at = now()
        where script_id = ${scriptId}::uuid and locked_at is null`;
    } else {
      await tx`
        update budget_plans set locked_at = null, locked_by = null,
          updated_by = ${membership.userId}::uuid, updated_at = now()
        where script_id = ${scriptId}::uuid`;
    }
    return planView(tx, scriptId, projectId);
  }));

  /** POST /v1/scripts/:id/budget-lines?projectId= — one planned line on one costume. */
  app.post('/v1/scripts/:id/budget-lines', orgRoute(async ({ tx, membership, request, reply }) => {
    const scriptId = (request.params as { id: string }).id;
    if (!UUID.test(scriptId)) return reply.code(400).send({ error: 'script id must be a uuid' });
    const projectId = requireProjectId(request);
    if (projectId === null) return reply.code(400).send({ error: 'projectId query parameter is required and must be a uuid' });
    if ((await scriptInProject(tx, scriptId, projectId)) === null) {
      return reply.code(404).send({ error: 'script not found' });
    }
    const plan = await readPlan(tx, scriptId);
    if (plan === null) {
      return reply.code(409).send({ error: 'there is no plan yet', detail: 'Choose the plan’s currency first.' });
    }
    if (plan.locked_at !== null) return locked(reply, plan);

    const body = (request.body ?? {}) as Record<string, unknown>;
    if ('createdBy' in body) return reply.code(400).send({ error: 'attribution is not an input' });
    const changeKey = typeof body['changeKey'] === 'string' ? body['changeKey'] : '';
    if (!CHANGE_KEY.test(changeKey)) {
      return reply.code(400).send({ error: 'changeKey must be a costume change key (c:CHARACTER:<scene key>)' });
    }
    const read = readLine(body, false);
    if (!read.ok) return reply.code(400).send({ error: 'invalid line', detail: read.errors });
    if (!(await liveKeys(tx, scriptId, projectId)).has(changeKey)) {
      return reply.code(409).send({
        error: 'no costume begins there',
        detail: 'That costume no longer exists in this script — most likely its span was re-cut. Reload the plan.',
      });
    }
    const v = read.value as LineInput;
    const [row] = await tx<{ id: string }[]>`
      insert into budget_lines (org_id, script_id, change_key, category, description, supplier,
                                quantity, unit, unit_rate_minor, currency, note, created_by)
      values (${membership.orgId}::uuid, ${scriptId}::uuid, ${changeKey}, ${v.category},
              ${v.description}, ${v.supplier}, ${v.quantity}, ${v.unit}, ${v.unitRateMinor},
              ${plan.currency}, ${v.note}, ${membership.userId}::uuid)
      returning id`;
    if (row === undefined) throw new Error('impossible: the line insert returned no row');
    return reply.code(201).send({ lineId: row.id, plan: await planView(tx, scriptId, projectId) });
  }));

  /**
   * PATCH /v1/scripts/:id/budget-lines/:lineId?projectId= — change any field,
   * or move the line to another costume (how an orphaned line is rescued).
   */
  app.patch('/v1/scripts/:id/budget-lines/:lineId', orgRoute(async ({ tx, request, reply }) => {
    const { id: scriptId, lineId } = request.params as { id: string; lineId: string };
    if (!UUID.test(scriptId) || !UUID.test(lineId)) return reply.code(400).send({ error: 'ids must be uuids' });
    const projectId = requireProjectId(request);
    if (projectId === null) return reply.code(400).send({ error: 'projectId query parameter is required and must be a uuid' });
    if ((await scriptInProject(tx, scriptId, projectId)) === null) {
      return reply.code(404).send({ error: 'script not found' });
    }
    const plan = await readPlan(tx, scriptId);
    if (plan !== null && plan.locked_at !== null) return locked(reply, plan);
    const [existing] = await tx<{ id: string }[]>`
      select id from budget_lines where id = ${lineId}::uuid and script_id = ${scriptId}::uuid
        and change_key is not null -- a line on a costume a person added is the budget workspace's (0145)`;
    if (existing === undefined) return reply.code(404).send({ error: 'line not found' });

    const body = (request.body ?? {}) as Record<string, unknown>;
    const read = readLine(body, true);
    if (!read.ok) return reply.code(400).send({ error: 'invalid line', detail: read.errors });
    let changeKey: string | null = null;
    if ('changeKey' in body) {
      const k = typeof body['changeKey'] === 'string' ? body['changeKey'] : '';
      if (!CHANGE_KEY.test(k)) return reply.code(400).send({ error: 'changeKey must be a costume change key' });
      if (!(await liveKeys(tx, scriptId, projectId)).has(k)) {
        return reply.code(409).send({ error: 'no costume begins there' });
      }
      changeKey = k;
    }
    const v = read.value;
    await tx`
      update budget_lines set
        category = coalesce(${v.category ?? null}, category),
        description = coalesce(${v.description ?? null}, description),
        supplier = case when ${'supplier' in body} then ${v.supplier ?? null} else supplier end,
        quantity = coalesce(${v.quantity ?? null}::numeric, quantity),
        unit = coalesce(${v.unit ?? null}, unit),
        unit_rate_minor = coalesce(${v.unitRateMinor ?? null}::bigint, unit_rate_minor),
        note = case when ${'note' in body} then ${v.note ?? null} else note end,
        change_key = coalesce(${changeKey}, change_key),
        updated_at = now()
      where id = ${lineId}::uuid`;
    return { lineId, plan: await planView(tx, scriptId, projectId) };
  }));

  /** DELETE /v1/scripts/:id/budget-lines/:lineId?projectId= */
  app.delete('/v1/scripts/:id/budget-lines/:lineId', orgRoute(async ({ tx, request, reply }) => {
    const { id: scriptId, lineId } = request.params as { id: string; lineId: string };
    if (!UUID.test(scriptId) || !UUID.test(lineId)) return reply.code(400).send({ error: 'ids must be uuids' });
    const projectId = requireProjectId(request);
    if (projectId === null) return reply.code(400).send({ error: 'projectId query parameter is required and must be a uuid' });
    if ((await scriptInProject(tx, scriptId, projectId)) === null) {
      return reply.code(404).send({ error: 'script not found' });
    }
    const plan = await readPlan(tx, scriptId);
    if (plan !== null && plan.locked_at !== null) return locked(reply, plan);
    const removed = await tx<{ id: string }[]>`
      delete from budget_lines where id = ${lineId}::uuid and script_id = ${scriptId}::uuid and change_key is not null returning id`;
    if (removed[0] === undefined) return reply.code(404).send({ error: 'line not found' });
    return { lineId, plan: await planView(tx, scriptId, projectId) };
  }));

  /**
   * POST /v1/scripts/:id/budget-lines/copy?projectId= {fromChangeKey, toChangeKey}
   *
   * The prototype's "Duplicate": two background characters in the same kind of
   * look are planned once. Copies every line; the target keeps what it had.
   */
  app.post('/v1/scripts/:id/budget-lines/copy', orgRoute(async ({ tx, membership, request, reply }) => {
    const scriptId = (request.params as { id: string }).id;
    if (!UUID.test(scriptId)) return reply.code(400).send({ error: 'script id must be a uuid' });
    const projectId = requireProjectId(request);
    if (projectId === null) return reply.code(400).send({ error: 'projectId query parameter is required and must be a uuid' });
    if ((await scriptInProject(tx, scriptId, projectId)) === null) {
      return reply.code(404).send({ error: 'script not found' });
    }
    const plan = await readPlan(tx, scriptId);
    if (plan === null) return reply.code(409).send({ error: 'there is no plan yet' });
    if (plan.locked_at !== null) return locked(reply, plan);
    const body = (request.body ?? {}) as Record<string, unknown>;
    const from = typeof body['fromChangeKey'] === 'string' ? body['fromChangeKey'] : '';
    const to = typeof body['toChangeKey'] === 'string' ? body['toChangeKey'] : '';
    if (!CHANGE_KEY.test(from) || !CHANGE_KEY.test(to)) {
      return reply.code(400).send({ error: 'fromChangeKey and toChangeKey must be costume change keys' });
    }
    if (from === to) return reply.code(400).send({ error: 'a costume cannot be copied onto itself' });
    const keys = await liveKeys(tx, scriptId, projectId);
    if (!keys.has(from) || !keys.has(to)) return reply.code(409).send({ error: 'no costume begins there' });

    const copied = await tx<{ id: string }[]>`
      insert into budget_lines (org_id, script_id, change_key, category, description, supplier,
                                quantity, unit, unit_rate_minor, currency, note, created_by)
      select org_id, script_id, ${to}, category, description, supplier,
             quantity, unit, unit_rate_minor, currency, note, ${membership.userId}::uuid
      from budget_lines where script_id = ${scriptId}::uuid and change_key = ${from}
      order by created_at asc, id asc
      returning id`;
    if (copied.length === 0) return reply.code(409).send({ error: 'that costume has no lines to copy' });
    return { copied: copied.length, plan: await planView(tx, scriptId, projectId) };
  }));
}
