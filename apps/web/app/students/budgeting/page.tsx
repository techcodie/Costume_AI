/** Students workspace — Budgeting: your productions, and the current one’s budget plan one click away. */
import { PageShell } from '../../../components/PageShell';
import { NoSession } from '../../../components/StatePanels';
import { readSession } from '../../../lib/proxy';
import Link from 'next/link';

import { StudentHero } from '../../../components/StudentsWorkspace';
import { productionsForPickers } from '../../../app/designer/projects';

export const dynamic = 'force-dynamic';

export default async function Page(): Promise<React.ReactElement> {
  const session = await readSession();
  return (
    <PageShell active="student-budgeting" workspace="students" title={<><em>Budgeting</em></>} crumb={session === null ? 'Not signed in' : 'Students workspace'}>
      {session === null ? <NoSession /> : (<>
        <StudentHero />
        <section className="tprof__panel" data-testid="student-budgeting">
          <p className="tprof__muted">A budget plan belongs to a production&rsquo;s script. The current production&rsquo;s plan opens on the Budget page; switch production from the bar at the top to plan another.</p>
          <ul className="dhome__activity">
            {(await productionsForPickers()).map((p) => (
              <li key={p.id} className="dhome__event" data-testid="student-budget-production" data-project={p.id}>
                <span className="dhome__event-what">{p.title}{p.id === session.projectId ? ' — current' : ''}</span>
                {p.id === session.projectId ? <Link className="button button--primary button--sm" href="/budget" data-testid="student-budget-start">Start a budget</Link> : null}
              </li>
            ))}
          </ul>
        </section>
      </>)}
    </PageShell>
  );
}
