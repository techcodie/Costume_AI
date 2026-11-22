/** /account/billing — the billing profile, the plan and its cancellation, and the invoices (Update 5, Prompt 11). */
import { BillingAccount } from '../../../components/BillingAccount';
import { PageShell } from '../../../components/PageShell';
import { NoSession } from '../../../components/StatePanels';
import { readSession } from '../../../lib/proxy';

export const dynamic = 'force-dynamic';

export default async function Billing(): Promise<React.ReactElement> {
  const session = await readSession();
  const title = <>Your <em>billing</em></>;
  if (session === null) return <PageShell active="account-billing" title={title} crumb="Not signed in"><NoSession /></PageShell>;
  return <PageShell active="account-billing" title={title} crumb="Billing details and invoices"><BillingAccount /></PageShell>;
}
