/** Client Directory. As sir's prototype draws it, under Resources. */
import { DirectoryBoard } from '../../../components/DirectoryBoard';
import { PageShell } from '../../../components/PageShell';
import { NoSession } from '../../../components/StatePanels';
import { readSession } from '../../../lib/proxy';

export const dynamic = 'force-dynamic';

export default async function Page(): Promise<React.ReactElement> {
  const session = await readSession();
  const title = <>Client <em>Directory</em></>;
  if (session === null) return <PageShell active="vendors" title={title} crumb="Not signed in"><NoSession /></PageShell>;
  return (
    <PageShell active="directory-clients" title={title} crumb="">
      <DirectoryBoard category="client" />
    </PageShell>
  );
}
