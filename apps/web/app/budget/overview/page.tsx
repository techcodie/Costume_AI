/**
 * Budgeting overview: every production's allocated budget, projection, paid so
 * far and remaining, read from each script's own budget plan — with the plan's
 * honesty kept: no projection is shown where the plan cannot make one.
 */
import { Why } from '../../../components/Why';
import Link from 'next/link';

import { BudgetTabs } from '../../../components/BudgetTabs';

import { PageShell } from '../../../components/PageShell';
import { NoSession } from '../../../components/StatePanels';
import { money } from '../../../lib/budget-plan';
import { apiFetch, readSession } from '../../../lib/proxy';
import { productionsForPickers } from '../../designer/projects';

export const dynamic = 'force-dynamic';

interface Totals { currency: string | null; projectedMinor: number | null; allocatedMinor: number | null; remainingMinor: number | null }
interface Row { project: string; projectId: string; script: string | null; totals: Totals | null; invoiced: number | null; state: 'ready' | 'no-script' | 'failed' }

export default async function BudgetOverview(): Promise<React.ReactElement> {
  const session = await readSession();
  const rows: Row[] = [];
  if (session !== null) {
    for (const p of await productionsForPickers()) {
      try {
        const scripts = await apiFetch<{ scripts?: { id: string; filename: string | null }[] }>(session, `/v1/projects/${p.id}/scripts?limit=50`);
        if (!scripts.ok) { rows.push({ project: p.title, projectId: p.id, script: null, totals: null, invoiced: null, state: 'failed' }); continue; }
        const list = scripts.body.scripts ?? [];
        if (list.length === 0) { rows.push({ project: p.title, projectId: p.id, script: null, totals: null, invoiced: null, state: 'no-script' }); continue; }
        for (const s of list) {
          const plan = await apiFetch<{ totals?: Totals; invoiced?: { minor: number } }>(session, `/v1/scripts/${s.id}/budget?projectId=${p.id}`);
          rows.push({ project: p.title, projectId: p.id, script: s.filename, totals: plan.ok ? plan.body.totals ?? null : null,
            invoiced: plan.ok ? plan.body.invoiced?.minor ?? null : null, state: plan.ok ? 'ready' : 'failed' });
        }
      } catch {
        rows.push({ project: p.title, projectId: p.id, script: null, totals: null, invoiced: null, state: 'failed' });
      }
    }
  }
  const fig = (v: number | null | undefined, c: string | null): string => (v == null || c === null ? '—' : money(v, c));
  return (
    <PageShell active="budget-overview" title={<><em>Budgeting</em></>} crumb={session === null ? 'Not signed in' : 'Every production’s plan'}>
      {session === null ? <NoSession /> : (<>
        <BudgetTabs active="overview" scriptId={null} />
        <section className="tprof__panel" data-testid="budget-overview">
          <p className="tprof__muted">From each script&rsquo;s Budget Calculator.</p>
          <Why>A dash means the plan has no figure there — no allocation set, or nothing it can project from.</Why>
          <div className="phx__table-wrap">
            <table className="phx__table">
              <thead><tr><th scope="col">Production</th><th scope="col">Allocated</th><th scope="col">Projected</th><th scope="col">Paid so far</th><th scope="col">Remaining</th></tr></thead>
              <tbody>
                {rows.map((r, i) => (
                  <tr key={`${r.projectId}-${r.script ?? i}`} data-testid="budget-row" data-project={r.projectId}>
                    <td>{r.project}{r.script === null ? '' : <span className="tprof__muted"> · {r.script}</span>}{r.projectId === session.projectId ? <> · <Link href="/budget">Plan</Link></> : null}</td>
                    {r.state !== 'ready' ? <td colSpan={4} className="tprof__muted">{r.state === 'no-script' ? 'No script yet' : 'Could not be read'}</td> : (
                      <>
                        <td>{fig(r.totals?.allocatedMinor, r.totals?.currency ?? null)}</td>
                        <td>{fig(r.totals?.projectedMinor, r.totals?.currency ?? null)}</td>
                        <td>{fig(r.invoiced, r.totals?.currency ?? null)}</td>
                        <td>{fig(r.totals?.remainingMinor, r.totals?.currency ?? null)}</td>
                      </>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="tprof__muted">Totals are not added across productions: each production plans in its own currency.</p>
        </section>
      </>)}
    </PageShell>
  );
}
