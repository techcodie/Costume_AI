/** Students workspace — one assignment: instructions, your submission, and — for its author — every submission to grade. */
import { PageShell } from '../../../../components/PageShell';
import { NoSession } from '../../../../components/StatePanels';
import { readSession } from '../../../../lib/proxy';
import { AssignmentDetail } from '../../../../components/StudentsWorkspace';
import { productionsForPickers } from '../../../../app/designer/projects';

export const dynamic = 'force-dynamic';

export default async function Page({ params }: { params: Promise<{ id: string }> }): Promise<React.ReactElement> {
  const session = await readSession();
  return (
    <PageShell active="student-assignments" workspace="students" title={<><em>Assignment</em></>} crumb={session === null ? 'Not signed in' : 'Students workspace'}>
      {session === null ? <NoSession /> : (
        <AssignmentDetail id={(await params).id} projects={await productionsForPickers()} />
      )}
    </PageShell>
  );
}
