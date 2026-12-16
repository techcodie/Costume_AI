/** Students workspace — Fashion Laws ▸ official sources: the class's own list, summaries only where a person wrote one. */
import { PageShell } from '../../../../components/PageShell';
import { NoSession } from '../../../../components/StatePanels';
import { readSession } from '../../../../lib/proxy';
import { Laws, StudentHero } from '../../../../components/StudentsWorkspace';

export const dynamic = 'force-dynamic';

export default async function Page(): Promise<React.ReactElement> {
  const session = await readSession();
  return (
    <PageShell active="student-laws" workspace="students" title={<>Fashion <em>Laws</em></>} crumb={session === null ? 'Not signed in' : 'Official sources'}>
      {session === null ? <NoSession /> : (
        <><StudentHero /><Laws /></>
      )}
    </PageShell>
  );
}
