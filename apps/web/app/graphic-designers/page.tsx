/**
 * Community (preview35's name for Freelancers): creative talent your team
 * works with, and jobs. The route keeps its address.
 */
import { PageShell } from '../../components/PageShell';
import { NoSession } from '../../components/StatePanels';
import { readSession } from '../../lib/proxy';
import { TalentLibrary } from '../../components/TalentMarket';

export const dynamic = 'force-dynamic';

export default async function Page(): Promise<React.ReactElement> {
  const session = await readSession();
  return (
    <PageShell active="graphic-designers" title={<>Freelancer <em>Community</em></>} crumb={session === null ? 'Not signed in' : 'Freelancers your team works with'}>
      {session === null ? <NoSession /> : (
        <TalentLibrary />
      )}
    </PageShell>
  );
}
