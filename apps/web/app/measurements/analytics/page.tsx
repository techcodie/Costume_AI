/**
 * Sizes & Measurements — the Analytics tab.
 *
 * Who still needs measuring comes first, because it is the one thing on this
 * tab somebody can act on today. The spread of sizes comes after, for ordering
 * stock and cutting base patterns. Every chart is counted by the API and says
 * what it was counted from.
 */
import { PageShell } from '../../../components/PageShell';
import { SizesAnalytics } from '../../../components/SizesAnalytics';
import { SizesHeader } from '../../../components/SizesTabs';
import { NoSession } from '../../../components/StatePanels';
import { readSession } from '../../../lib/proxy';
import { sizesCounts } from '../../../lib/sizes-server';

export const dynamic = 'force-dynamic';

export default async function AnalyticsPage(): Promise<React.ReactElement> {
  const session = await readSession();
  const counts = session === null ? {} : await sizesCounts(session);
  return (
    <PageShell
      active="sizes"
      title={<>Sizes <em>&amp; Measurements</em></>}
      crumb={session === null ? 'Not signed in' : 'Size analytics'}
    >
      <SizesHeader active="analytics" counts={counts} />
      {session === null ? <NoSession /> : <SizesAnalytics />}
    </PageShell>
  );
}
