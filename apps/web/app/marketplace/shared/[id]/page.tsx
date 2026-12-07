/**
 * One listing another studio published (0168): opening it is a view, which
 * its seller and sir's Marketplace count. Enquire from here as from the card.
 * A listing waiting for the platform's review, or taken down, reads absent.
 */
import Link from 'next/link';

import { PageShell } from '../../../../components/PageShell';
import { ListingCard } from '../../../../components/SharedBoards';
import { NoSession } from '../../../../components/StatePanels';
import { apiFetch, readSession } from '../../../../lib/proxy';

export const dynamic = 'force-dynamic';

interface Shared {
  id: string; title: string; description: string; maker: string; material: string; priceMinor: number; currency: string; sizes: string[];
  category: string; badge: string | null; studio: string; mine: boolean; offer: 'rent' | 'sell'; city: string;
}

export default async function Page({ params }: { params: Promise<{ id: string }> }): Promise<React.ReactElement> {
  const session = await readSession();
  const title = <><em>Marketplace</em></>;
  if (session === null) return <PageShell active="marketplace" title={title} crumb="Not signed in"><NoSession /></PageShell>;
  const { id } = await params;
  const r = await apiFetch<{ listing?: Shared; error?: string }>(session, `/v1/market/public/${encodeURIComponent(id)}`).catch(() => null);
  const l = r !== null && r.ok ? r.body.listing ?? null : null;
  return (
    <PageShell active="marketplace" title={title} crumb="From another studio">
      {l === null ? (
        <p className="tlib__empty" data-testid="shared-listing-missing">{r?.body?.error ?? 'That listing could not be read just now.'}</p>
      ) : (
        <div className="dhome__stack" data-testid="shared-listing">
          <section className="tprof__panel">
            <p className="tprof__muted">{[l.material === '' ? null : l.material, l.sizes.length === 0 ? null : `Sizes: ${l.sizes.join(', ')}`].filter((x) => x !== null).join(' · ')}</p>
            <ul className="gig__grid"><ListingCard l={l} linked={false} /></ul>
          </section>
          <Link href="/marketplace" className="button button--ghost button--sm">Back to the Marketplace</Link>
        </div>
      )}
    </PageShell>
  );
}
