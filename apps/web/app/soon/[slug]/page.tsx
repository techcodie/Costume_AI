/**
 * COMING SOON — every page the teacher drew on 30 November that the app has
 * not built (lib/studio.ts, `SOON`). A link to one lands here and says so,
 * in his own heading, rather than going nowhere or pretending. An address
 * whose page has since been built (`SOON_BUILT`) opens that page instead.
 */
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';

import { PageShell } from '../../../components/PageShell';
import { NoSession } from '../../../components/StatePanels';
import { readSession } from '../../../lib/proxy';
import { STUDIO_SIDE, STUDIO_TOP, SOON, SOON_BUILT, SV_COLOUR } from '../../../lib/studio';

export const dynamic = 'force-dynamic';

export default async function SoonPage({ params }: { params: Promise<{ slug: string }> }): Promise<React.ReactElement> {
  const { slug } = await params;
  /* Built since it was Coming soon: the old address opens the page it became. */
  const built = SOON_BUILT[slug];
  if (built !== undefined) redirect(built);
  const page = SOON[slug];
  if (page === undefined) notFound();
  if ((await readSession()) === null) return <PageShell active={`soon-${slug}`} title={page.title} crumb="Not signed in"><NoSession /></PageShell>;
  const group = STUDIO_SIDE.find((g) => g.n === page.where);
  const menu = Object.values(STUDIO_TOP).find((m) => m.n === page.where);
  const c = group?.c ?? menu?.c ?? SV_COLOUR.soonFallback;
  const back = group === undefined ? '/designer' : `/studio/${group.slug}`;
  return (
    <PageShell active={`soon-${slug}`} title={page.title} crumb={page.caption} bare>
      <div className="sv-own" data-testid="coming-soon" data-soon={slug}>
        <div className="sv-hh" style={{ '--sv-c': c, '--sv-bgc': group?.bg ?? '#eee' } as React.CSSProperties}>
          <div>
            <h1 className="sv-hh-t">{page.title}</h1>
            <p>{page.where} · {page.caption}</p>
            <span className="sv-soon">Coming soon</span>
            <div><Link href={back} className="sv-soon-back">Back to {group?.n ?? 'Designer House'}</Link></div>
          </div>
        </div>
      </div>
    </PageShell>
  );
}
