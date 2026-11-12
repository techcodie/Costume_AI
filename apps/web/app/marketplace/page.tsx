/** Marketplace: pieces listed by members of this organisation; no online payment. */
import { PageShell } from '../../components/PageShell';
import { NoSession } from '../../components/StatePanels';
import { readSession } from '../../lib/proxy';
import { Marketplace } from '../../components/TalentMarket';

export const dynamic = 'force-dynamic';

export default async function Page(): Promise<React.ReactElement> {
  const session = await readSession();
  return (
    <PageShell active="marketplace" title={<><em>Marketplace</em></>} crumb={session === null ? 'NOT SIGNED IN' : 'Marketplace'}>
      {session === null ? <NoSession /> : (
        <Marketplace />
      )}
    </PageShell>
  );
}
