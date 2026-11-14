/** Marketplace: one listing, and Enquire to buy. */
import { PageShell } from '../../../components/PageShell';
import { NoSession } from '../../../components/StatePanels';
import { readSession } from '../../../lib/proxy';
import { ListingDetail } from '../../../components/TalentMarket';

export const dynamic = 'force-dynamic';

export default async function Page({ params }: { params: Promise<{ id: string }> }): Promise<React.ReactElement> {
  const session = await readSession();
  return (
    <PageShell active="marketplace" title={<><em>Marketplace</em></>} crumb={session === null ? 'Not signed in' : 'Marketplace'}>
      {session === null ? <NoSession /> : (
        <ListingDetail id={(await params).id} />
      )}
    </PageShell>
  );
}
