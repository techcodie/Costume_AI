/** The platform console: Turned off, the server refuses and says so (Update 5, Prompt 16b; D58). For the platform's administrators; anyone else reads the server's sentence. */
import { AdminMenu } from '../../../components/admin/AdminMenu';
import { AdminFeatures } from '../../../components/admin/AdminConsole';
import { PageShell } from '../../../components/PageShell';
import { NoSession } from '../../../components/StatePanels';
import { readSession } from '../../../lib/proxy';

export const dynamic = 'force-dynamic';

export default async function Page(): Promise<React.ReactElement> {
  const session = await readSession();
  const title = <>Feature <em>switches</em></>;
  if (session === null) return <PageShell active="admin-features" title={title} crumb="Not signed in"><NoSession /></PageShell>;
  return <PageShell active="admin-features" title={title} crumb="Turned off, the server refuses and says so"><AdminMenu active="admin-features"><AdminFeatures /></AdminMenu></PageShell>;
}
