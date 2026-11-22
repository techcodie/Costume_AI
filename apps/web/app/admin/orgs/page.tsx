/** Organisations (Update 5, Prompt 11): every organisation's plan and what it holds, for the platform's administrators. Anyone else is told it is not theirs. */
import { AdminOrgs } from '../../../components/AdminOrgs';
import { AdminMenu } from '../../../components/admin/AdminMenu';
import { PageShell } from '../../../components/PageShell';
import { NoSession } from '../../../components/StatePanels';
import { readSession } from '../../../lib/proxy';

export const dynamic = 'force-dynamic';

export default async function Page(): Promise<React.ReactElement> {
  const session = await readSession();
  const title = <><em>Organisations</em></>;
  if (session === null) return <PageShell active="admin-orgs" title={title} crumb="Not signed in"><NoSession /></PageShell>;
  return <PageShell active="admin-orgs" title={title} crumb="Plans, trials, limits and read-only"><AdminMenu active="admin-orgs"><AdminOrgs /></AdminMenu></PageShell>;
}
