/** Designer Home — Billing: sales bills — what this designer invoices a house or a personal client. */
import Link from 'next/link';

import { DesignerFrame } from '../../../../components/DesignerFrame';
import { BillingSummary, BillingTabs, SalesBills } from '../../../../components/DesignerOperations';
import { productionsForPickers } from '../../projects';

export const dynamic = 'force-dynamic';

export default async function Billing(): Promise<React.ReactElement> {
  return (
    <DesignerFrame active="billing" title={<><em>Billing</em></>}>
      <div className="dhome__stack">
        <BillingSummary />
        <BillingTabs current="sales" />
        {/* preview36 layer 26: a bill can start from paper. Kept in this browser. */}
        <p><Link className="button button--ghost button--sm" href="/designer/billing/upload" data-testid="billing-paper">Keep a bill from paper</Link></p>
        <SalesBills projects={await productionsForPickers()} />
      </div>
    </DesignerFrame>
  );
}
