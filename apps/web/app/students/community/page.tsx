/** Students workspace — Community: groups with real member counts, the feed with real likes and comments, and a composer. */
import { PageShell } from '../../../components/PageShell';
import { NoSession } from '../../../components/StatePanels';
import { readSession } from '../../../lib/proxy';
import { Community, StudentHero } from '../../../components/StudentsWorkspace';

export const dynamic = 'force-dynamic';

export default async function Page(): Promise<React.ReactElement> {
  const session = await readSession();
  return (
    <PageShell active="student-community" workspace="students" title={<><em>Community</em></>} crumb={session === null ? 'Not signed in' : 'Students workspace'}>
      {session === null ? <NoSession /> : (
        <><StudentHero /><Community /></>
      )}
    </PageShell>
  );
}
