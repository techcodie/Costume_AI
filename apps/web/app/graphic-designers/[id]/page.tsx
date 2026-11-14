/** Creative talent: one profile — portfolio, jobs and reviews. */
import { PageShell } from '../../../components/PageShell';
import { NoSession } from '../../../components/StatePanels';
import { readSession } from '../../../lib/proxy';
import { TalentProfile } from '../../../components/TalentMarket';

export const dynamic = 'force-dynamic';

export default async function Page({ params }: { params: Promise<{ id: string }> }): Promise<React.ReactElement> {
  const session = await readSession();
  return (
    <PageShell active="graphic-designers" title={<>Graphic <em>Designers</em></>} crumb={session === null ? 'Not signed in' : 'Creative talent'}>
      {session === null ? <NoSession /> : (
        <TalentProfile id={(await params).id} />
      )}
    </PageShell>
  );
}
