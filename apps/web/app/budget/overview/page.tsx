/**
 * Budgeting overview — preview36's `renderBA` (15868–15880, 17766): headline
 * totals, spend against allocation, paid so far by production, and a card per
 * production with an over-budget badge. Every figure is the API's
 * (`/v1/budget/overview`, which reads each production once: its current
 * draft's budget plan, and what was paid on every one of its drafts); a failed
 * read says so and draws no figure. The table, which this page used to be,
 * stays as the charts' table twin, one row per production.
 *
 * It used to read `/v1/scripts/:id/budget`, which carries no totals and no
 * invoices, so every cell of that table could only ever print a dash.
 */
import Link from 'next/link';

import { BudgetTabs } from '../../../components/BudgetTabs';
import { AgainstAllocation, OverviewTiles, PaidByProduction, PlansTable, ProductionCards, type Overview } from '../../../components/BudgetOverview';
import { PageShell } from '../../../components/PageShell';
import { NoSession } from '../../../components/StatePanels';
import { apiFetch, readSession } from '../../../lib/proxy';

export const dynamic = 'force-dynamic';

export default async function BudgetOverview(): Promise<React.ReactElement> {
  const session = await readSession();
  const read = session === null ? null : await apiFetch<Overview>(session, '/v1/budget/overview').catch(() => null);
  const o = read !== null && read.ok ? read.body : null;
  return (
    <PageShell active="budget-overview" title={<><em>Budgeting</em></>} crumb={session === null ? 'Not signed in' : 'Every production’s plan'}>
      {session === null ? <NoSession /> : (<>
        <BudgetTabs active="overview" scriptId={null} />
        <section className="ledger-overview" data-testid="budget-overview" data-state={o === null ? 'unreadable' : 'ready'}>
          {o === null ? <p className="tlib__error" role="alert" data-testid="budget-overview-unreadable">The budgets could not be read. Reload to try again.</p> : (<>
            <OverviewTiles o={o} />
            {o.unreadable > 0
              ? <p className="tlib__error" role="status" data-testid="budget-overview-partial">{o.unreadable} {o.unreadable === 1 ? 'plan' : 'plans'} could not be read; the totals leave {o.unreadable === 1 ? 'it' : 'them'} out.</p>
              : null}
            <div className="ledger-two">
              <section className="tprof__panel" data-testid="budget-against">
                <h3 className="tprof__panel-title">Spend against allocation</h3>
                <AgainstAllocation o={o} />
              </section>
              <section className="tprof__panel" data-testid="budget-by-production">
                <h3 className="tprof__panel-title">Paid so far, by production</h3>
                <PaidByProduction o={o} />
              </section>
            </div>
            <section className="tprof__panel">
              {/* preview36's "Projects — open one for its full budget analytics". */}
              <h3 className="tprof__panel-title">Projects <small className="ledger-sub">— open one for its full budget analytics</small></h3>
              <ProductionCards o={o} current={session.projectId} />
            </section>
            <PlansTable o={o} />
            <p className="ledger-onward"><Link className="button button--ghost button--sm" href="/budget/plan" data-testid="budget-open-calculator">Open the budget calculator →</Link></p>
          </>)}
        </section>
      </>)}
    </PageShell>
  );
}
