/** Students workspace — Assignments: real counts, cards by state, + New assignment for whoever teaches. */
import { PageShell } from '../../../components/PageShell';
import { NoSession } from '../../../components/StatePanels';
import { readSession } from '../../../lib/proxy';
import { AssignmentsBoard } from '../../../components/StudentsWorkspace';
import { productionsForPickers } from '../../../app/designer/projects';

export const dynamic = 'force-dynamic';

export default async function Page(): Promise<React.ReactElement> {
  const session = await readSession();
  return (
    <PageShell active="student-assignments" workspace="students" title={<><em>Assignments</em></>} crumb={session === null ? 'Not signed in' : 'Students workspace'}>
      {session === null ? <NoSession /> : (
        <AssignmentsBoard projects={await productionsForPickers()} />
      )}
    </PageShell>
  );
}
