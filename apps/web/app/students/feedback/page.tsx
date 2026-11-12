/** Students workspace — Instructor Feedback: grades and comments you received, and submissions waiting for your grade. */
import { PageShell } from '../../../components/PageShell';
import { NoSession } from '../../../components/StatePanels';
import { readSession } from '../../../lib/proxy';
import { FeedbackBoard } from '../../../components/StudentsWorkspace';

export const dynamic = 'force-dynamic';

export default async function Page(): Promise<React.ReactElement> {
  const session = await readSession();
  return (
    <PageShell active="student-feedback" workspace="students" title={<>Instructor <em>Feedback</em></>} crumb={session === null ? 'NOT SIGNED IN' : 'Students workspace'}>
      {session === null ? <NoSession /> : (
        <FeedbackBoard />
      )}
    </PageShell>
  );
}
