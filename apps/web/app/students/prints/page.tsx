/** Students workspace — Prints: your own, with technique and era; Share to class makes one visible to everyone. */
import { PageShell } from '../../../components/PageShell';
import { NoSession } from '../../../components/StatePanels';
import { readSession } from '../../../lib/proxy';
import { StudyLibrary } from '../../../components/StudentsWorkspace';

export const dynamic = 'force-dynamic';

export default async function Page(): Promise<React.ReactElement> {
  const session = await readSession();
  return (
    <PageShell active="student-prints" workspace="students" title={<><em>Prints</em></>} crumb={session === null ? 'NOT SIGNED IN' : 'Students workspace'}>
      {session === null ? <NoSession /> : (
        <StudyLibrary kind="prints" />
      )}
    </PageShell>
  );
}
