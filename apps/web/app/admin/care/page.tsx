/** The platform console: Messages, call requests (Update 5, Prompt 16b; D58) and Consult us requests (0152). For the platform's administrators; anyone else reads the server's sentence. */
import { AdminMenu } from '../../../components/admin/AdminMenu';
import { AdminCareQueue, AdminConsultQueue } from '../../../components/admin/AdminConsole';
import { PageShell } from '../../../components/PageShell';
import { NoSession } from '../../../components/StatePanels';
import { readSession } from '../../../lib/proxy';

export const dynamic = 'force-dynamic';

export default async function Page(): Promise<React.ReactElement> {
  const session = await readSession();
  const title = <>Customer <em>care</em></>;
  if (session === null) return <PageShell active="admin-care" title={title} crumb="Not signed in"><NoSession /></PageShell>;
  return <PageShell active="admin-care" title={title} crumb="Messages, call requests and Consult us"><AdminMenu active="admin-care"><AdminCareQueue /><AdminConsultQueue /></AdminMenu></PageShell>;
}
