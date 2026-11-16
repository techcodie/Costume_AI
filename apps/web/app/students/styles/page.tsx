/** Students workspace — Styles: your own, with era and region; Share to class makes one visible to everyone. */
import { PageShell } from '../../../components/PageShell';
import { NoSession } from '../../../components/StatePanels';
import { readSession } from '../../../lib/proxy';
import { StudyLibrary } from '../../../components/StudentsWorkspace';

export const dynamic = 'force-dynamic';

export default async function Page(): Promise<React.ReactElement> {
  const session = await readSession();
  return (
    <PageShell active="student-styles" workspace="students" title={<><em>Styles</em></>} crumb={session === null ? 'Not signed in' : 'Students workspace'}>
      {session === null ? <NoSession /> : (
        <StudyLibrary kind="styles" />
      )}
    </PageShell>
  );
}
