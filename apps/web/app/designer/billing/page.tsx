/** Designer Home — Billing: purchase bills — the invoices productions recorded, with paid / pending / overdue. */
import Link from 'next/link';

import { DesignerFrame } from '../../../components/DesignerFrame';
import { BillingSummary, BillingTabs, PurchaseBills } from '../../../components/DesignerOperations';

export const dynamic = 'force-dynamic';

export default async function Billing(): Promise<React.ReactElement> {
  return (
    <DesignerFrame active="billing" title={<><em>Billing</em></>}>
      <div className="dhome__stack">
        <BillingSummary />
        <BillingTabs current="purchase" />
        {/* preview36 layer 26: a bill can start from paper, saved for the team and recorded on a budget. */}
        <p><Link className="button button--ghost button--sm" href="/designer/billing/upload" data-testid="billing-paper">Keep a bill from paper</Link></p>
        <PurchaseBills />
      </div>
    </DesignerFrame>
  );
}
