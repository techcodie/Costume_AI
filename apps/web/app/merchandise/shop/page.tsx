/**
 * MOVIE MERCHANDISE · SHOP DESIGNS — his first tab (4 December 2026), which
 * waited as Coming soon for the studio's own catalogue. It is the products
 * CostumeAI Studio sets Live in sir's CMS (Movie Merchandise), as the cards
 * his card editor made (components/our-content/MerchCatalogue.tsx).
 */
import Link from 'next/link';

import { PageShell } from '../../../components/PageShell';
import { MerchTabs } from '../../../components/merch/MerchTabs';
import { MerchCatalogue } from '../../../components/our-content/MerchCatalogue';
import { ApiUnreachable, NoSession } from '../../../components/StatePanels';
import type { PublicMerch } from '../../../components/cms/content';
import { apiFetch, readSession } from '../../../lib/proxy';
import { PageCards } from '../../../components/site/PageCards';
import { PublishedWords } from '../../../components/site/PublishedWords';
import { pageCardDesign } from '../../../lib/page-cards-server';

export const dynamic = 'force-dynamic';

export default async function Page(): Promise<React.ReactElement> {
  const title = <>Movie <em>Merchandise</em></>;
  const session = await readSession();
  if (session === null) return <PageShell active="merchandise" title={title} crumb="Not signed in"><NoSession /></PageShell>;
  const r = await apiFetch<{ products: PublicMerch[] }>(session, '/v1/merch-catalogue').catch(() => null);
  if (r === null || !r.ok) {
    return (
      <PageShell active="merchandise" title={title} crumb="Could not be read">
        <ApiUnreachable what="an empty catalogue looks exactly like one with nothing in it." />
      </PageShell>
    );
  }
  // The tabs are Movie Merchandise's texts (/merchandise): they read the words that page published.
  return (
    <PublishedWords page="merchandise">
    <PageShell active="merchandise" title={title}
      crumb={<span data-testid="merchandise-shop-crumb"><Link href="/merchandise">Movie Merchandise</Link>{' · designs by CostumeAI Studio'}</span>}>
      <MerchTabs active="shop" />
      <PageCards page="merch" design={await pageCardDesign('merch')}><MerchCatalogue products={r.body.products} /></PageCards>
    </PageShell>
    </PublishedWords>
  );
}
