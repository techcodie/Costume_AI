/** Students workspace — Prints: your own, with technique and era; Share to class makes one visible to everyone. */
import { PageShell } from '../../../components/PageShell';
import { NoSession } from '../../../components/StatePanels';
import { readSession } from '../../../lib/proxy';
import { StudyLibrary } from '../../../components/StudentsWorkspace';

export const dynamic = 'force-dynamic';

export default async function Page(): Promise<React.ReactElement> {
  const session = await readSession();
  return (
    <PageShell active="student-prints" workspace="students" title={<><em>Prints</em></>} crumb={session === null ? 'Not signed in' : 'Library'}>
      {session === null ? <NoSession /> : (
        <>
        {/* preview36 calls this a marketplace (`renderPrints`, design 16578); the app keeps a student's prints private until one is shared with the class, and sells none. */}
        <header className="stu__head stu__head--page" data-testid="student-prints-head">
          <div>
            {/* No heading: the page's head line already says Prints (named once, the client, 20 December). */}
            <p className="stu__lede">Your prints, with technique and era — private to you until you share one with the class.</p>
          </div>
        </header>
        <StudyLibrary kind="prints" />
        </>
      )}
    </PageShell>
  );
}
