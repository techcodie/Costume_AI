/** AI budgets (Update 5, Prompt 10a): each organisation's monthly AI cap and spend, for the platform's administrators. Anyone else is told it is not theirs. */
import { AiBudgets } from '../../../components/AiBudgets';
import { AdminMenu } from '../../../components/admin/AdminMenu';
import { PageShell } from '../../../components/PageShell';
import { NoSession } from '../../../components/StatePanels';
import { readSession } from '../../../lib/proxy';

export const dynamic = 'force-dynamic';

export default async function Page(): Promise<React.ReactElement> {
  const session = await readSession();
  const title = <><em>AI budgets</em></>;
  if (session === null) return <PageShell active="ai-budgets" title={title} crumb="Not signed in"><NoSession /></PageShell>;
  return <PageShell active="ai-budgets" title={title} crumb="Monthly caps and spend"><AdminMenu active="ai-budgets"><AiBudgets /></AdminMenu></PageShell>;
}
