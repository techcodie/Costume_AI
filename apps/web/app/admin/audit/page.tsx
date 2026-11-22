/** The platform console: Every platform action, with its reason (Update 5, Prompt 16b; D58). For the platform's administrators; anyone else reads the server's sentence. */
import { AdminMenu } from '../../../components/admin/AdminMenu';
import { AdminAudit } from '../../../components/admin/AdminConsole';
import { PageShell } from '../../../components/PageShell';
import { NoSession } from '../../../components/StatePanels';
import { readSession } from '../../../lib/proxy';

export const dynamic = 'force-dynamic';

export default async function Page(): Promise<React.ReactElement> {
  const session = await readSession();
  const title = <>Audit <em>log</em></>;
  if (session === null) return <PageShell active="admin-audit" title={title} crumb="Not signed in"><NoSession /></PageShell>;
  return <PageShell active="admin-audit" title={title} crumb="Every platform action, with its reason"><AdminMenu active="admin-audit"><AdminAudit /></AdminMenu></PageShell>;
}
