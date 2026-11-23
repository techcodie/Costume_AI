/** Moderation (Update 5, Prompt 9): reports on published items, for the platform's administrators. Anyone else is told it is not theirs. */
import { AdminMenu } from '../../../components/admin/AdminMenu';
import { PageShell } from '../../../components/PageShell';
import { ModerationQueue } from '../../../components/SharedBoards';
import { NoSession } from '../../../components/StatePanels';
import { readSession } from '../../../lib/proxy';

export const dynamic = 'force-dynamic';

export default async function Page(): Promise<React.ReactElement> {
  const session = await readSession();
  const title = <><em>Moderation</em></>;
  if (session === null) return <PageShell active="moderation" title={title} crumb="Not signed in"><NoSession /></PageShell>;
  return <PageShell active="moderation" title={title} crumb="Reported items"><AdminMenu active="moderation"><ModerationQueue /></AdminMenu></PageShell>;
}
