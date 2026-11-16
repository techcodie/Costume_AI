/** Students workspace — Patterns: the pattern library, with the tailor filter, upload and download. */
import { PageShell } from '../../../components/PageShell';
import { NoSession } from '../../../components/StatePanels';
import { readSession } from '../../../lib/proxy';
import { PatternsLibrary } from '../../../components/PatternsLibrary';

export const dynamic = 'force-dynamic';

export default async function Page(): Promise<React.ReactElement> {
  const session = await readSession();
  return (
    <PageShell active="student-patterns" workspace="students" title={<><em>Patterns</em></>} crumb={session === null ? 'Not signed in' : 'Students workspace'}>
      {session === null ? <NoSession /> : (
        <PatternsLibrary testid="patterns" />
      )}
    </PageShell>
  );
}
