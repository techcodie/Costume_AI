/** The platform console: One banner for everyone (Update 5, Prompt 16b; D58). For the platform's administrators; anyone else reads the server's sentence. */
import { AdminMenu } from '../../../components/admin/AdminMenu';
import { AdminAnnouncements } from '../../../components/admin/AdminConsole';
import { PageShell } from '../../../components/PageShell';
import { NoSession } from '../../../components/StatePanels';
import { readSession } from '../../../lib/proxy';

export const dynamic = 'force-dynamic';

export default async function Page(): Promise<React.ReactElement> {
  const session = await readSession();
  const title = <><em>Announcements</em></>;
  if (session === null) return <PageShell active="admin-announcements" title={title} crumb="Not signed in"><NoSession /></PageShell>;
  return <PageShell active="admin-announcements" title={title} crumb="One banner for everyone"><AdminMenu active="admin-announcements"><AdminAnnouncements /></AdminMenu></PageShell>;
}
