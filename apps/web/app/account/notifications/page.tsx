/** /account/notifications — which notifications are emailed to you (Update 5, Prompt 7). */
import { NotificationPrefs } from '../../../components/NotificationPrefs';
import { PageShell } from '../../../components/PageShell';
import { NoSession } from '../../../components/StatePanels';
import { readSession } from '../../../lib/proxy';

export const dynamic = 'force-dynamic';

export default async function Notifications(): Promise<React.ReactElement> {
  const session = await readSession();
  const title = <>Your <em>notifications</em></>;
  if (session === null) return <PageShell active="roles" title={title} crumb="Not signed in"><NoSession /></PageShell>;
  return <PageShell active="roles" title={title} crumb="What is emailed to you"><NotificationPrefs /></PageShell>;
}
