/**
 * THE BUDGETING OVERVIEW — preview36's `renderBA` (15868–15880): a row of
 * headline totals, spend against allocation, spend by production, and a card
 * per production with an "over budget" badge.
 *
 * PROPOSAL: `apps/api/**` is Ritik's area. A new route for a screen.
 *
 * ── ONE PRODUCTION, COUNTED ONCE ──
 *
 * A production keeps every draft uploaded to it — a revision is a new script
 * and the old one stays — but its allocation is the production's: every
 * draft's plan takes it from the production's rate card (`budgetFor` reads
 * `currentRateCard` by project). This route used to read one plan per draft and
 * add each into the totals, so a production with two drafts counted its
 * allocation twice and drew two cards, each claiming all of it. Now each
 * production is read once:
 *
 *   allocated                the production's, once
 *   projected, remaining     its CURRENT draft's plan, read through `planView`:
 *   and the split by         the newest draft, in the order
 *   category                 `GET /v1/projects/:id/scripts` lists drafts
 *                            (created_at desc, id desc) — the draft Scene
 *                            Studio and the plan page open
 *   paid so far              every invoice standing on ANY of its drafts, in
 *                            that plan's currency (`invoicedOn`): money paid on
 *                            a production is paid, whichever draft it was
 *                            recorded against
 *
 * So a card carries its current draft's plan page's figures, except paid,
 * which is the production's.
 *
 * ── WHAT EACH FIGURE IS ──
 *
 * Allocated, projected and remaining are the plan's: estimates, and remaining
 * is allocated less projected (the plan page's "Over budget by" when it is
 * negative). Paid so far is invoices — actual money, shown beside the plan and
 * never added to it. Nothing else is read here: no purchase order, no logged
 * expense, no voucher.
 *
 * ── A TOTAL ACROSS PRODUCTIONS SAYS WHAT IT IS MADE OF ──
 *
 * Per currency, never across. A production with no allocation, or whose
 * projection cannot be made, adds nothing to that total, and the total carries
 * how many productions it is from (`allocatedFrom` of `productions`), so a
 * partial sum is never read as a whole one. A plan that could not be read is
 * named and counted (`unreadable`), never dropped.
 *
 * ── OVER BUDGET ──
 *
 * A production is over budget when its projected total is over its allocated
 * budget, or when what was already paid, on every draft, is. With no
 * allocation, or a projection that cannot be made yet, it is neither over nor
 * on track, and says which.
 *
 * ── CATEGORIES ARE THE PLAN'S ──
 *
 * Invoices carry no category, so the split by category is of the current
 * draft's planned lines (before wastage, contingency and tax), summed per
 * currency.
 */
import type { FastifyInstance } from 'fastify';

import type { OrgRouteWrapper } from '../app.js';
import type { OrgTx } from '../org-context.js';
import { CATEGORIES, invoicedOn, planView, type Category } from './budget-plan.js';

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
  /** The production's current draft: the plan read here, and the one its card opens. */
  scriptId: string;
  filename: string | null;
  remainingMinor: number | null;
  /** The invoices in `paidMinor`, on every draft. */
  invoices: number;
  byCategory: Record<Category, number> | null;
  state: PlanState;
}

interface ProductionOut {
  id: string;
  title: string;
  house: string | null;
  /** How many drafts the production holds. Its `paidMinor` is summed across all of them. */
  drafts: number;
  /** Its current draft's plan, with paid across every draft. Null when it has no draft. */
  plan: PlanOut | null;
}

interface CurrencyTotal {
  currency: string;
  /** Productions whose plan is in this currency: what every `…From` below is out of. */
  productions: number;
  allocatedMinor: number;
  allocatedFrom: number;
  projectedMinor: number;
  projectedFrom: number;
  remainingMinor: number;
  remainingFrom: number;
  paidMinor: number;
  /** Paid on the productions that HAVE an allocation, so it can be set against `allocatedMinor` like for like. */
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
    /*
     * EVERY DRAFT, AND WHICH ONE IS CURRENT: the newest, by `created_at desc,
     * id desc` — the order GET /v1/projects/:id/scripts lists a production's
     * drafts in, whose first row Scene Studio and the plan page open. Marked
     * here rather than taken from a position, so nothing below depends on the
     * order the rows arrive in.
     */
    const scripts = projects.length === 0 ? [] : await tx<{ id: string; project_id: string; filename: string | null; current: boolean }[]>`
      select id, project_id, filename,
             row_number() over (partition by project_id order by created_at desc, id desc) = 1 as current
      from scripts where project_id = any(${projects.map((p) => p.id)}::uuid[])`;

    const totals = new Map<string, CurrencyTotal>();
    let unreadable = 0;
    const productions: ProductionOut[] = [];
    for (const p of projects) {
      const drafts = scripts.filter((s) => s.project_id === p.id);
      const current = drafts.find((s) => s.current);
      const base = { id: p.id, title: p.title, house: p.house, drafts: drafts.length };
      if (current === undefined) {
        productions.push({ ...base, plan: null });
        continue;
      }
      let read: { view: Awaited<ReturnType<typeof planView>>; paid: { minor: number; rows: number } };
      try {
        read = await tx.savepoint(async (sp) => {
          const view = await planView(sp as unknown as OrgTx, current.id, p.id);
          const currency = view.totals.currency;
          // Every draft's invoices, in the current plan's currency. No currency, no plan to set them beside.
          const paid = currency === null
            ? { minor: 0, rows: 0 }
            : await invoicedOn(sp as unknown as OrgTx, drafts.map((d) => d.id), currency);
          return { view, paid };
        });
      } catch (error) {
        // Named and counted: a plan that could not be read is not a plan with nothing in it.
        unreadable += 1;
        request.log.warn({ scriptId: current.id, error: error instanceof Error ? error.message : String(error) }, 'budget overview: a plan could not be read');
        productions.push({ ...base, plan: { scriptId: current.id, filename: current.filename, currency: null, allocatedMinor: null, projectedMinor: null,
          paidMinor: 0, remainingMinor: null, invoices: 0, byCategory: null, state: 'unreadable' } });
        continue;
      }
      const t = read.view.totals;
      const figures: PlanFigures = { currency: t.currency, allocatedMinor: t.allocatedMinor, projectedMinor: t.projectedMinor, paidMinor: read.paid.minor };
      const plan: PlanOut = {
        scriptId: current.id, filename: current.filename, ...figures, remainingMinor: t.remainingMinor, invoices: read.paid.rows,
        byCategory: { ...t.byCategory }, state: planState(figures),
      };
      productions.push({ ...base, plan });
      if (plan.currency === null) continue;
      const sum = totals.get(plan.currency) ?? {
        currency: plan.currency, productions: 0, allocatedMinor: 0, allocatedFrom: 0, projectedMinor: 0, projectedFrom: 0,
        remainingMinor: 0, remainingFrom: 0, paidMinor: 0, paidAgainstAllocationMinor: 0, over: 0, byCategory: zeroCategories(),
      };
      sum.productions += 1;
      if (plan.allocatedMinor !== null) { sum.allocatedMinor += plan.allocatedMinor; sum.allocatedFrom += 1; sum.paidAgainstAllocationMinor += plan.paidMinor; }
      if (plan.projectedMinor !== null) { sum.projectedMinor += plan.projectedMinor; sum.projectedFrom += 1; }
      if (plan.remainingMinor !== null) { sum.remainingMinor += plan.remainingMinor; sum.remainingFrom += 1; }
      sum.paidMinor += plan.paidMinor;
      if (plan.state === 'over') sum.over += 1;
      for (const c of CATEGORIES) sum.byCategory[c] += t.byCategory[c];
      totals.set(plan.currency, sum);
    }
    return {
      productions,
      totals: [...totals.values()].sort((a, b) => a.currency.localeCompare(b.currency)),
      unreadable,
      basis: 'each production’s current draft’s budget plan, and the invoices recorded on any of its drafts',
    };
  }));
}
