/** Students workspace — Styles: your own, with era and region; Share to class makes one visible to everyone. */
import { PageShell } from '../../../components/PageShell';
import { NoSession } from '../../../components/StatePanels';
import { readSession } from '../../../lib/proxy';
import { StudyLibrary } from '../../../components/StudentsWorkspace';

export const dynamic = 'force-dynamic';

export default async function Page(): Promise<React.ReactElement> {
  const session = await readSession();
  return (
    <PageShell active="student-styles" workspace="students" title={<><em>Styles</em></>} crumb={session === null ? 'Not signed in' : 'Library'}>
      {session === null ? <NoSession /> : (
        <>
        {/* preview36's "Styling AI" (`renderStyling`, design 16597) is "Styles" here: no model makes anything on this page. */}
        <header className="stu__head stu__head--page" data-testid="student-styles-head">
          <div>
            {/* No heading: the page's head line already says Styles (named once, the client, 20 December). */}
            <p className="stu__lede">Styles you are studying, with era and region — share one with the class when it is ready.</p>
          </div>
        </header>
        <StudyLibrary kind="styles" />
        </>
      )}
    </PageShell>
  );
}
