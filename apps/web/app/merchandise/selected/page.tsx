/**
 * MY SELECTED MOVIE MERCHANDISE — the teacher's 4 December tab ("Your picks
 * for the film"): the designs this person picked from the library, read from
 * the picks (0162) and drawn from the designs' own rows, the same reads as the
 * library (lib/merch-designs-server.ts). Each can be taken off here.
 */
import Link from 'next/link';

import { MerchandiseDesignsIndex } from '../../../components/MerchandiseDesignsIndex';
import { PageShell } from '../../../components/PageShell';
import { ApiUnreachable, NoSession } from '../../../components/StatePanels';
import { MerchTabs } from '../../../components/merch/MerchTabs';
import { PublishedWords } from '../../../components/site/PublishedWords';
import { loadAllDesigns, loadPicks, loadProjectTitle, loadReferenceImages } from '../../../lib/merch-designs-server';
import { readSession } from '../../../lib/proxy';

export const dynamic = 'force-dynamic';

export default async function MerchandiseSelectedPage(): Promise<React.ReactElement> {
  const session = await readSession();
  const title = <>My selected <em>movie merchandise</em></>;
  if (session === null) return <PageShell active="merchandise" title={title} crumb="Not signed in"><NoSession /></PageShell>;
  const [{ rows, unreachable }, projectTitle, referenceImages, picks] = await Promise.all([
    loadAllDesigns(session), loadProjectTitle(session), loadReferenceImages(session), loadPicks(session),
  ]);
  if (unreachable || picks === null) {
    return (
      <PageShell active="merchandise" title={title} crumb="Could not be read">
        <ApiUnreachable what="your picks: an incomplete list is worse than none." />
      </PageShell>
    );
  }
  // His tab lists the picks, newest first: the API's order, matched to the designs by id.
  const byId = new Map(rows.map((r) => [r.design.id, r]));
  const chosen = picks.map((id) => byId.get(id)).filter((r): r is NonNullable<typeof r> => r !== undefined);
  // The tabs are Movie Merchandise's texts (/merchandise): they read the words that page published.
  return (
    <PublishedWords page="merchandise">
    <PageShell active="merchandise" title={title}
      crumb={<span data-testid="merchandise-selected-crumb"><Link href="/merchandise">Movie Merchandise</Link>{` · ${projectTitle ?? ''} · your picks for the film`}</span>}>
      <MerchTabs active="selected" counts={{ selected: chosen.length, library: rows.length }} />
      <MerchandiseDesignsIndex rows={chosen} referenceImages={referenceImages} picked={picks}
        emptyState={(
          <section className="panel panel--empty" data-testid="merchandise-selected-empty">
            <div className="panel__eyebrow">NOTHING SELECTED YET</div>
            <h2 className="panel__headline">Pick designs for the film</h2>
            <p className="panel__detail">Select designs in your library, and they collect here. Then plan sizes, quantities and cost in Plan your movie merchandise.</p>
            <p className="panel__detail"><Link href="/merchandise/designs" className="button" data-testid="merchandise-selected-to-library">Open My movie merchandise library</Link></p>
          </section>
        )} />
    </PageShell>
    </PublishedWords>
  );
}
