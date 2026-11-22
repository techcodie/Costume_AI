/** Platform settings (Update 5, Prompt 11): the company's GST details and the policies, for the platform's administrators. Prompt 12 adds care. */
import { AdminSettings } from '../../../components/AdminSettings';
import { PageShell } from '../../../components/PageShell';
import { NoSession } from '../../../components/StatePanels';
import { readSession } from '../../../lib/proxy';

export const dynamic = 'force-dynamic';

export default async function Page(): Promise<React.ReactElement> {
  const session = await readSession();
  const title = <>Platform <em>settings</em></>;
  if (session === null) return <PageShell active="admin-settings" title={title} crumb="Not signed in"><NoSession /></PageShell>;
  return <PageShell active="admin-settings" title={title} crumb="The company and the policies"><AdminSettings /></PageShell>;
}
