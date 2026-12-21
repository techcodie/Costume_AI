/**
 * BUDGETING — the teacher's design, from "Production Houses, Budget & Size
 * Universe" (2 December 2026): components/hb/BudgetWorkspace.tsx.
 *
 * His page budgets a PRODUCTION, with a picker between them; the production is
 * `?project=`, or the one this session is working on. It plans the
 * production's newest draft, as the Budgeting overview does. The per-draft plan
 * page that came before it is at /budget/plan, where a line whose costume the
 * script no longer has can still be seen and moved.
 */
import { BudgetWorkspace } from '../../components/hb/BudgetWorkspace';
import { PageShell } from '../../components/PageShell';
import { ApiUnreachable, NoSession } from '../../components/StatePanels';
import { apiFetch, readSession } from '../../lib/proxy';

export const dynamic = 'force-dynamic';

export default async function Budget({ searchParams }: { searchParams: Promise<{ project?: string }> }): Promise<React.ReactElement> {
  const { project } = await searchParams;
  const session = await readSession();
  const title = <>Budget<em>ing</em></>;
  if (session === null) return <PageShell active="budget" title={title} crumb="Not signed in"><NoSession /></PageShell>;
  let projects: { id: string; title: string }[] | null = null;
  try {
    const r = await apiFetch<{ projects: { id: string; title: string }[] }>(session, '/v1/projects/overview');
    projects = r.ok ? r.body.projects.map((p) => ({ id: p.id, title: p.title })) : null;
  } catch {
    projects = null;
  }
  if (projects === null) return <PageShell active="budget" title={title} crumb="Could not be read"><ApiUnreachable what="Budgeting" /></PageShell>;
  const chosen = projects.find((p) => p.id === project) ?? projects.find((p) => p.id === session.projectId) ?? projects[0];
  if (chosen === undefined) {
    return (
      <PageShell active="budget" title={title} crumb="No productions yet">
        <section className="panel panel--empty" data-testid="hb-budget-none"><h2 className="panel__headline">No production to budget yet</h2>
          <p>Create a production, then come back to plan its budget.</p></section>
      </PageShell>
    );
  }
  return (
    <PageShell active="budget" title={title} crumb={chosen.title} bare keepCrumbs named="Budgeting">
      <BudgetWorkspace key={chosen.id} projects={projects} projectId={chosen.id} />
    </PageShell>
  );
}
