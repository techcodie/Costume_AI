/**
 * PLANS & PRICING (preview36: "Everyone › Plans & pricing"), named and not
 * priced: no price or limit is decided (D14), and nothing is charged or
 * limited in the preview (lib/plans.ts).
 *
 * YOUR USE is real: productions and scripts read from the API (every page of
 * productions, with each one's script count), and what this browser keeps, as
 * the browser estimates it. A count that could not be read says so; none is
 * drawn against a limit, because there is none.
 */
import Link from 'next/link';

import { BrowserUse } from '../../components/BrowserUse';
import { PageShell } from '../../components/PageShell';
import { NoSession } from '../../components/StatePanels';
import { PLANS, PLAN_COVERS } from '../../lib/plans';
import { loadProjects } from '../../lib/project-profile';
import { readSession } from '../../lib/proxy';

export const dynamic = 'force-dynamic';

const plural = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;

export default async function Plans(): Promise<React.ReactElement> {
  const session = await readSession();
  const title = <>Plans &amp; <em>pricing</em></>;
  if (session === null) return <PageShell active="plans" title={title} crumb="Not signed in"><NoSession /></PageShell>;
  const projects = await loadProjects(session);
  return (
    <PageShell active="plans" title={title} crumb="Storage and limits">
      <div className="plan" data-testid="plans">
        <p className="prj__note" data-testid="plans-note">
          Costume AI is in preview: nothing is charged and nothing is limited. The plans below are named, and their prices and sizes are not decided yet (D14).
        </p>

        <section className="plan__use" aria-label="Your use">
          <h3 className="iws__title">Your use</h3>
          <dl className="plan__facts">
            <dt>Productions</dt>
            <dd data-testid="plans-productions">{projects.ok ? plural(projects.value.length, 'production', 'productions') : 'Could not be read'}</dd>
            <dt>Scripts</dt>
            <dd data-testid="plans-scripts">{projects.ok ? plural(projects.value.reduce((n, p) => n + p.scripts, 0), 'script', 'scripts') : 'Could not be read'}</dd>
            <dt>Kept in this browser</dt>
            <dd><BrowserUse /></dd>
          </dl>
        </section>

        <div className="plan__grid">
          {PLANS.map((p) => (
            <article key={p.key} className="plan__card" data-testid="plan" data-plan={p.key}>
              <h3 className="plan__name">{p.name}</h3>
              <p className="plan__price">Price not decided</p>
              <ul className="plan__covers">
                {PLAN_COVERS.map((c) => <li key={c}>{c}: <b>not decided</b></li>)}
              </ul>
            </article>
          ))}
          <article className="plan__card plan__card--ent" data-testid="plan" data-plan="enterprise">
            <h3 className="plan__name">Enterprise</h3>
            <p className="plan__price">Sized for you</p>
            <ul className="plan__covers">
              <li>Storage, image generations, scripts and productions, agreed with you</li>
            </ul>
            <Link className="button button--primary button--sm" href="/care" data-testid="plans-talk">Talk to us</Link>
          </article>
        </div>
      </div>
    </PageShell>
  );
}
