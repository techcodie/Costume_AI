/** Graphic Designers: creative talent your team works with, and jobs. */
import { PageShell } from '../../components/PageShell';
import { NoSession } from '../../components/StatePanels';
import { readSession } from '../../lib/proxy';
import { TalentLibrary } from '../../components/TalentMarket';

export const dynamic = 'force-dynamic';

export default async function Page(): Promise<React.ReactElement> {
  const session = await readSession();
  return (
    <PageShell active="graphic-designers" title={<>Graphic <em>Designers</em></>} crumb={session === null ? 'Not signed in' : 'Graphic Designers'}>
      {session === null ? <NoSession /> : (
        <TalentLibrary />
      )}
    </PageShell>
  );
}
