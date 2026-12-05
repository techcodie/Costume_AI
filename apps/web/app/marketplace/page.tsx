/** Marketplace: pieces listed by members of this organisation; no online payment. */
import { MarketShared } from '../../components/SharedBoards';
import { PageShell } from '../../components/PageShell';
import { NoSession } from '../../components/StatePanels';
import { readSession } from '../../lib/proxy';
import { Marketplace } from '../../components/TalentMarket';

export const dynamic = 'force-dynamic';

export default async function Page({ searchParams }: { searchParams: Promise<{ sell?: string }> }): Promise<React.ReactElement> {
  const session = await readSession();
  const { sell } = await searchParams;
  return (
    <PageShell active="marketplace" title={<><em>Marketplace</em></>} crumb={session === null ? 'Not signed in' : 'Marketplace'}>
      {session === null ? <NoSession /> : (
        <>
          <Marketplace startSelling={sell === '1'} />
          {/* Shared across studios (Update 5, Prompt 9, D15). */}
          <MarketShared />
        </>
      )}
    </PageShell>
  );
}
