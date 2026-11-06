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
import { SizesTabs } from '../../../components/SizesTabs';
import { NoSession } from '../../../components/StatePanels';
import { readSession } from '../../../lib/proxy';

export const dynamic = 'force-dynamic';

export default async function AnalyticsPage(): Promise<React.ReactElement> {
  const session = await readSession();
  return (
    <PageShell
      active="sizes"
      title={<>Sizes <em>&amp; Measurements</em></>}
      crumb={session === null ? 'NOT SIGNED IN' : 'SIZE ANALYTICS'}
    >
      <SizesTabs active="analytics" />
      {session === null ? <NoSession /> : <SizesAnalytics />}
    </PageShell>
  );
}
