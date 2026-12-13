/**
 * MARKETPLACE — sir's 7 December "CostumeAI Market" (components/commerce/MarketplaceStudio.tsx): the studio's own
 * listings and other studios' published ones, booked by the day or bought, on 0178's rows. No online payment.
 *
 * `?item=own.<id>|pub.<id>` opens one listing (a shared link lands here); `?view=browse|list|mine` opens his other
 * views; `?sell=1` (the menu's Sell) opens List an item; `?mode=rent|buy` starts Browse on one of his two tabs.
 * The older pages under /marketplace (a listing, the enquiries inbox, a shared listing) are unchanged, and the
 * studio view this page drew before his 7 December design (its own listings with their enquiries, publishing and
 * unpublishing to every studio: TalentMarket's Marketplace and MarketShared) is at `?tab=studio`, linked from My
 * listings.
 */
import { MarketShared } from '../../components/SharedBoards';
import { PageShell } from '../../components/PageShell';
import { Marketplace } from '../../components/TalentMarket';
import { NoSession } from '../../components/StatePanels';
import { MarketplaceStudio } from '../../components/commerce/MarketplaceStudio';
import { readSession } from '../../lib/proxy';
import { PageCards } from '../../components/site/PageCards';
import { pageCardDesign } from '../../lib/page-cards-server';

export const dynamic = 'force-dynamic';

const KEY = /^(own|pub)\.[0-9a-f-]{36}$/i;

export default async function Page({ searchParams }: { searchParams: Promise<{ sell?: string; item?: string; view?: string; mode?: string; tab?: string }> }): Promise<React.ReactElement> {
  const session = await readSession();
  const { sell, item, view, mode, tab } = await searchParams;
  if (session === null) {
    return <PageShell active="marketplace" title={<><em>Marketplace</em></>} crumb="Not signed in"><NoSession /></PageShell>;
  }
  if (tab === 'studio') {
    return (
      <PageShell active="marketplace" title={<><em>Marketplace</em></>} crumb="Your studio's listings, enquiries and publishing">
        <Marketplace startSelling={sell === '1'} />
        {/* Shared across studios (Update 5, Prompt 9, D15). */}
        <MarketShared />
      </PageShell>
    );
  }
  const start = {
    view: sell === '1' || view === 'list' ? 'list' as const : view === 'mine' ? 'mine' as const
      : view === 'browse' || mode === 'rent' || mode === 'buy' ? 'browse' as const : 'home' as const,
    item: typeof item === 'string' && KEY.test(item) ? item : null,
    mode: mode === 'rent' ? 'rent' as const : mode === 'buy' ? 'buy' as const : 'all' as const,
  };
  return (
    <PageShell active="marketplace" title={<><em>Marketplace</em></>} crumb="Rent, buy and list costumes" bare>
      <PageCards page="market" design={await pageCardDesign('market')}><MarketplaceStudio start={start} /></PageCards>
    </PageShell>
  );
}
