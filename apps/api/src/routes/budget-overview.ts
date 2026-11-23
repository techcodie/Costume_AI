/**
 * THE BUDGETING OVERVIEW — preview36's `renderBA` (15868–15880): a row of
 * headline totals, spend against allocation, spend by production, and a card
 * per production with an "over budget" badge.
 *
 * PROPOSAL: `apps/api/**` is Ritik's area. A new route for a screen. Every
 * figure is the budget plan's own, read through `planView` once per script, so
 * this screen and a production's plan page cannot disagree.
 *
 * ── WHAT EACH FIGURE IS ──
 *
 * Allocated, projected and remaining are the plan's: estimates, and remaining
 * is allocated less projected (the plan page's "Over budget by" when it is
 * negative). Paid so far is the invoices recorded on the production's budget —
 * actual money, shown beside the plan and never added to it. Nothing else is
 * read here: no purchase order, no logged expense, no voucher.
 *
 * ── A TOTAL ACROSS PRODUCTIONS SAYS WHAT IT IS MADE OF ──
 *
 * Per currency, never across. A plan with no allocation, or one whose
 * projection cannot be made, adds nothing to that total, and the total carries
 * how many plans it is from (`allocatedFrom` of `plans`), so a partial sum is
 * never read as a whole one. A plan that could not be read is named and
 * counted (`unreadable`), never dropped.
 *
 * ── OVER BUDGET ──
 *
 * A plan is over budget when its projected total is over its allocated budget,
 * or when what was already paid is. With no allocation, or a projection that
 * cannot be made yet, it is neither over nor on track, and says which.
 *
 * ── CATEGORIES ARE THE PLAN'S ──
 *
 * Invoices carry no category, so the split by category is of planned lines
 * (before wastage, contingency and tax), summed per currency.
 */
import type { FastifyInstance } from 'fastify';

import type { OrgRouteWrapper } from '../app.js';
import type { OrgTx } from '../org-context.js';
import { CATEGORIES, planView, type Category } from './budget-plan.js';

export type PlanState = 'over' | 'on-track' | 'no-allocation' | 'incomplete' | 'no-plan' | 'unreadable';

interface PlanFigures {
  currency: string | null;
  allocatedMinor: number | null;
  projectedMinor: number | null;
  paidMinor: number;
}

/** The badge a plan earns. The order is the rule: no currency, no allocation, over, cannot project, on track. */
export function planState(p: PlanFigures): Exclude<PlanState, 'unreadable'> {
  if (p.currency === null) return 'no-plan';
  if (p.allocatedMinor === null) return 'no-allocation';
  if ((p.projectedMinor !== null && p.projectedMinor > p.allocatedMinor) || p.paidMinor > p.allocatedMinor) return 'over';
  if (p.projectedMinor === null) return 'incomplete';
  return 'on-track';
}

interface PlanOut extends PlanFigures {
  scriptId: string;
  filename: string | null;
  remainingMinor: number | null;
  invoices: number;
  byCategory: Record<Category, number> | null;
  state: PlanState;
}

interface CurrencyTotal {
  currency: string;
  plans: number;
  allocatedMinor: number;
  allocatedFrom: number;
  projectedMinor: number;
  projectedFrom: number;
  remainingMinor: number;
  remainingFrom: number;
  paidMinor: number;
  /** Paid on the plans that HAVE an allocation, so it can be set against `allocatedMinor` like for like. */
  paidAgainstAllocationMinor: number;
  over: number;
  byCategory: Record<Category, number>;
}

const zeroCategories = (): Record<Category, number> => ({ material: 0, tailoring: 0, sourcing: 0, overhead: 0 });

export function registerBudgetOverview(app: FastifyInstance, orgRoute: OrgRouteWrapper): void {
  app.get('/v1/budget/overview', orgRoute(async ({ tx, request }) => {
    const projects = await tx<{ id: string; title: string; house: string | null }[]>`
      select p.id, p.title, coalesce(h.name, nullif(btrim(p.production_house), '')) as house
      from projects p left join production_houses h on h.id = p.production_house_id
      where p.archived_at is null
      order by p.created_at asc, p.id asc`;
    const scripts = projects.length === 0 ? [] : await tx<{ id: string; project_id: string; filename: string | null }[]>`
      select id, project_id, filename from scripts where project_id = any(${projects.map((p) => p.id)}::uuid[])
      order by created_at asc, id asc`;

    const totals = new Map<string, CurrencyTotal>();
    let unreadable = 0;
    const productions = [];
    for (const p of projects) {
      const plans: PlanOut[] = [];
      for (const s of scripts.filter((x) => x.project_id === p.id)) {
        let view: Awaited<ReturnType<typeof planView>>;
        try {
          view = await tx.savepoint((sp) => planView(sp as unknown as OrgTx, s.id, p.id));
        } catch (error) {
          // Named and counted: a plan that could not be read is not a plan with nothing in it.
          unreadable += 1;
          request.log.warn({ scriptId: s.id, error: error instanceof Error ? error.message : String(error) }, 'budget overview: a plan could not be read');
          plans.push({ scriptId: s.id, filename: s.filename, currency: null, allocatedMinor: null, projectedMinor: null, paidMinor: 0,
            remainingMinor: null, invoices: 0, byCategory: null, state: 'unreadable' });
          continue;
        }
        const t = view.totals;
        const figures: PlanFigures = { currency: t.currency, allocatedMinor: t.allocatedMinor, projectedMinor: t.projectedMinor, paidMinor: view.invoiced.minor };
        const plan: PlanOut = {
          scriptId: s.id, filename: s.filename, ...figures, remainingMinor: t.remainingMinor, invoices: view.invoiced.rows,
          byCategory: { ...t.byCategory }, state: planState(figures),
        };
        plans.push(plan);
        if (plan.currency === null) continue;
        const sum = totals.get(plan.currency) ?? {
          currency: plan.currency, plans: 0, allocatedMinor: 0, allocatedFrom: 0, projectedMinor: 0, projectedFrom: 0,
          remainingMinor: 0, remainingFrom: 0, paidMinor: 0, paidAgainstAllocationMinor: 0, over: 0, byCategory: zeroCategories(),
        };
        sum.plans += 1;
        if (plan.allocatedMinor !== null) { sum.allocatedMinor += plan.allocatedMinor; sum.allocatedFrom += 1; sum.paidAgainstAllocationMinor += plan.paidMinor; }
        if (plan.projectedMinor !== null) { sum.projectedMinor += plan.projectedMinor; sum.projectedFrom += 1; }
        if (plan.remainingMinor !== null) { sum.remainingMinor += plan.remainingMinor; sum.remainingFrom += 1; }
        sum.paidMinor += plan.paidMinor;
        if (plan.state === 'over') sum.over += 1;
        for (const c of CATEGORIES) sum.byCategory[c] += t.byCategory[c];
        totals.set(plan.currency, sum);
      }
      productions.push({ id: p.id, title: p.title, house: p.house, plans });
    }
    return {
      productions,
      totals: [...totals.values()].sort((a, b) => a.currency.localeCompare(b.currency)),
      unreadable,
      basis: 'each production’s budget plan, and the invoices recorded on it',
    };
  }));
}
