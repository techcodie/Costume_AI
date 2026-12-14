/**
 * Sir's 14 December Profile cards (components/cms/pages/ProfileCards.tsx). The
 * cards are each page's real records, read the way each page reads them, with
 * this admin's session; a page that could not be read says so on its tab.
 */
import '../../cms-pcards.css';

import { ProfileCards, type CardRecords } from '../../../components/cms/pages/ProfileCards';
import type { ShopProduct } from '../../../components/commerce/ShopStudio';
import type { MarketItem } from '../../../components/commerce/MarketplaceStudio';
import type { Gig } from '../../../components/people/GigsStudio';
import type { PublicDesign, PublicMerch } from '../../../components/cms/content';
import { apiFetch, readSession } from '../../../lib/proxy';

export const dynamic = 'force-dynamic';

async function read<T, R>(path: string, pick: (body: T) => R): Promise<R | null> {
  const session = await readSession();
  if (session === null) return null;
  const r = await apiFetch<T>(session, path).catch(() => null);
  return r !== null && r.ok ? pick(r.body) : null;
}

export default async function Page(): Promise<React.ReactElement> {
  const [shop, merch, ds, market, fl] = await Promise.all([
    read<{ products: ShopProduct[] }, ShopProduct[]>('/v1/shop/storefront', (b) => b.products),
    read<{ products: PublicMerch[] }, PublicMerch[]>('/v1/merch-catalogue', (b) => b.products),
    read<{ designs: PublicDesign[] }, PublicDesign[]>('/v1/design-library', (b) => b.designs),
    read<{ listings: MarketItem[] }, MarketItem[]>('/v1/market/board', (b) => b.listings),
    read<{ hiring: Gig[] }, Gig[]>('/v1/gigs', (b) => b.hiring),
  ]);
  const records: CardRecords = { shop, merch, ds, market, fl };
  return <ProfileCards records={records} />;
}
