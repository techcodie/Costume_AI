/**
 * LEADS — sir's 7 December Leads (Freelance gigs → Leads): "every enquiry and opportunity on one board, from first
 * contact to a signed job" (components/deals/LeadsBoard.tsx, GET /api/pipeline, 0185).
 *
 * The shared Leads board of Freelance gigs, where studios post requirements for freelancers, stays at
 * /gigs?tab=leads and is linked from this page.
 */
import { PageShell } from '../../components/PageShell';
import { NoSession } from '../../components/StatePanels';
import { LeadsBoard } from '../../components/deals/LeadsBoard';
import { readSession } from '../../lib/proxy';

export const dynamic = 'force-dynamic';

export default async function Leads(): Promise<React.ReactElement> {
  const session = await readSession();
  if (session === null) return <PageShell active="leads" title={<em>Leads</em>} crumb="Not signed in"><NoSession /></PageShell>;
  return (
    <PageShell active="leads" title={<em>Leads</em>} crumb="From first contact to a signed job" bare>
      <LeadsBoard />
    </PageShell>
  );
}
