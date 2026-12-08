/**
 * PLAN A COLLECTION FOR A MOVIE (My Space) — the teacher's 7 December 2026
 * page, redrawn in his new markup (components/plan/CollectionStudio.tsx), on
 * the API's rows (0160; apps/api/src/routes/collection-plans.ts) and what
 * Scene Studio passed over and the saved collections (0178). His 4 December
 * panel (components/plan/CollectionPlan.tsx) is no longer drawn: his 7
 * December stylesheet dropped its layout.
 *
 * `?project=` chooses the production, as his page's own picker does; without
 * it, the production the session is in. Choosing one here reads it; it does
 * not switch the session.
 */
import Link from 'next/link';

import { PageShell } from '../../components/PageShell';
import { ApiUnreachable, NoSession } from '../../components/StatePanels';
import { CollectionStudio } from '../../components/plan/CollectionStudio';
import { StudioIcon } from '../../components/studio/StudioIcon';
import type { PlanAnswer } from '../../lib/collection-plan';
import { apiFetch, readSession } from '../../lib/proxy';

export const dynamic = 'force-dynamic';

const TITLE = 'Plan a collection for a movie';

export default async function Page({ searchParams }: { searchParams: Promise<{ project?: string }> }): Promise<React.ReactElement> {
  const { project } = await searchParams;
  const session = await readSession();
  if (session === null) return <PageShell active="collection-plan" title={TITLE} crumb="Not signed in"><NoSession /></PageShell>;
  const [overview, me] = await Promise.all([
    apiFetch<{ projects: { id: string; title: string }[] }>(session, '/v1/projects/overview').catch(() => null),
    apiFetch<{ role?: string }>(session, '/v1/me').catch(() => null),
  ]);
  if (overview === null || !overview.ok) {
    return <PageShell active="collection-plan" title={TITLE} crumb="Could not be read"><ApiUnreachable what="the collection plan" /></PageShell>;
  }
  const projects = overview.body.projects.map((p) => ({ id: p.id, title: p.title }));
  const chosen = projects.find((p) => p.id === project) ?? projects.find((p) => p.id === session.projectId) ?? projects[0];
  if (chosen === undefined) {
    return (
      <PageShell active="collection-plan" title={TITLE} crumb="No productions yet">
        <section className="panel panel--empty" data-testid="pcol-no-production">
          <h2 className="panel__headline">No production to plan yet</h2>
          <p>Create a production, then come back to plan its collection.</p>
        </section>
      </PageShell>
    );
  }
  const read = await apiFetch<PlanAnswer>(session, `/v1/projects/${encodeURIComponent(chosen.id)}/collection-plan`).catch(() => null);
  if (read === null || !read.ok) {
    return <PageShell active="collection-plan" title={TITLE} crumb={chosen.title}><ApiUnreachable what="the collection plan" /></PageShell>;
  }
  // The studio's team plans; a viewer reads (the API refuses a viewer's write with 403 either way).
  const role = me !== null && me.ok ? me.body.role ?? null : null;
  const canWrite = role !== 'viewer' && role !== 'guest';
  return (
    <PageShell active="collection-plan" title={TITLE} crumb={chosen.title} bare keepCrumbs>
      <div className="sv-abp sv-sup sv-mmp sv-pcp sv-own" data-testid="pcol-page" data-project={chosen.id}>
        <div className="sv-sp-head">
          <span className="sv-sp-logo"><StudioIcon n="layers" s={12} sw={2} /></span>
          <h1 className="sv-sp-title">{TITLE}</h1>
          <span className="sv-ms-sub">Scenes, characters and looks for one film, in one place</span>
          <Link className="sv-x sv-sp-x sv-a" href="/studio/my-space" data-testid="pcol-close">✕ Close</Link>
        </div>
        <div className="sv-mm-b sv-pcb">
          <CollectionStudio key={chosen.id} projects={projects} projectId={chosen.id} projectTitle={chosen.title} initial={read.body} canWrite={canWrite} />
        </div>
      </div>
    </PageShell>
  );
}
