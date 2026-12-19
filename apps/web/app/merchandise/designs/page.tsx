/**
 * Saved Merchandise Designs — project-wide index (Phase 9, P3 from the
 * workflow audit). Before this, a saved design was reachable only by
 * opening the exact product it was saved under and reading its own
 * "load a saved design" list — fine once you already know which product,
 * useless for "which designs exist in this project at all".
 *
 * NO NEW API. Composed server-side from three endpoints that already
 * exist, in the only order the data actually nests
 * (collection → product → design), each already project/collection/
 * product-scoped by RLS + the Phase 8 project check:
 *
 *   GET /v1/projects/:id/merchandise/collections
 *   GET /v1/merchandise/collections/:id/products   (per collection)
 *   GET /v1/merchandise/products/:id/designs        (per product)
 *
 * HONEST ABOUT THE COST OF THAT. This is N+1-shaped: one request per
 * collection, one more per product, all parallelised with `Promise.all`
 * at each level. For this product's actual scale (a handful of
 * collections, a handful of products each, per movie) that is a few dozen
 * requests on one page load, not thousands — acceptable, not invisible.
 * A project-wide `GET .../merchandise/designs` endpoint would replace
 * this with one query and is the obvious next step if collections/
 * products ever grow large enough for the fan-out to matter; not built
 * here because the existing endpoints already serve this page correctly,
 * and `apps/api` is Ritik's call on whether that tradeoff is worth a new
 * route. Documented, not hidden — see this phase's own checkpoint.
 *
 * Route static segment `designs` sits one level below the dynamic
 * `[collectionId]/page.tsx` for a REAL collection — Next.js resolves a
 * literal static segment before a dynamic one at the same level, and a
 * collection id is always a uuid, never the literal string `designs`, so
 * the two can never collide.
 */
import Link from 'next/link';

import { PageShell } from '../../../components/PageShell';
import { ApiUnreachable, NoSession } from '../../../components/StatePanels';
import { MerchandiseDesignsIndex } from '../../../components/MerchandiseDesignsIndex';
import { MerchTabs } from '../../../components/merch/MerchTabs';
import { PublishedWords } from '../../../components/site/PublishedWords';
import { readSession } from '../../../lib/proxy';
import { loadAllDesigns, loadPicks, loadProjectTitle, loadReferenceImages } from '../../../lib/merch-designs-server';

export const dynamic = 'force-dynamic';

export default async function MerchandiseDesignsPage(): Promise<React.ReactElement> {
  const session = await readSession();
  const [{ rows, unreachable }, projectTitle, referenceImages, picks] = await Promise.all([
    loadAllDesigns(session), loadProjectTitle(session), loadReferenceImages(session), loadPicks(session),
  ]);

  // The tabs, and the header's title (Movie Merchandise's, as lib/page-titles.ts titles both), are /merchandise's texts:
  // they read the words that page published.
  return (
    <PublishedWords page="merchandise">
    <PageShell
      active="merchandise"
      title={<>Saved <em>Merchandise Designs</em></>}
      crumb={<span data-testid="merchandise-designs-project-crumb"><Link href="/merchandise">Movie Merchandise</Link>
            {session === null ? ' · NOT SIGNED IN' : (
              <>
                {' · '}
                <span data-testid="merchandise-designs-project-name">{projectTitle}</span>
                {' · every saved design, across every collection and product'}
              </>
            )}</span>}
    >

    {session === null ? (
      <NoSession />
    ) : unreachable ? (
      <ApiUnreachable what="an incomplete design list is worse than no list — nothing is shown as all of it." />
    ) : (
      <>
        {/* His 4 December tabs: this page is "My movie merchandise library". */}
        {/* "My selected" counts this production's picks, the ones its own page lists: a pick of another film's design is not here. */}
        <MerchTabs active="library" counts={{ library: rows.length, ...(picks === null ? {} : { selected: rows.filter((r) => picks.includes(r.design.id)).length }) }} />
        <MerchandiseDesignsIndex rows={rows} referenceImages={referenceImages} picked={picks ?? undefined} />
      </>
    )}
    </PageShell>
    </PublishedWords>
  );
}
