/** The platform console: The last fourteen runs (Update 5, Prompt 16b; D58). For the platform's administrators; anyone else reads the server's sentence. */
import { AdminMenu } from '../../../components/admin/AdminMenu';
import { AdminBackups } from '../../../components/admin/AdminConsole';
import { PageShell } from '../../../components/PageShell';
import { NoSession } from '../../../components/StatePanels';
import { readSession } from '../../../lib/proxy';

export const dynamic = 'force-dynamic';

export default async function Page(): Promise<React.ReactElement> {
  const session = await readSession();
  const title = <><em>Backups</em></>;
  if (session === null) return <PageShell active="admin-backups" title={title} crumb="Not signed in"><NoSession /></PageShell>;
  return <PageShell active="admin-backups" title={title} crumb="The last fourteen runs"><AdminMenu active="admin-backups"><AdminBackups /></AdminMenu></PageShell>;
}
