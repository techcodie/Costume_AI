/** Designer Home — Billing: purchase bills — the invoices productions recorded, with paid / pending / overdue. */
import { DesignerFrame } from '../../../components/DesignerFrame';
import { BillingSummary, BillingTabs, PurchaseBills } from '../../../components/DesignerOperations';

export const dynamic = 'force-dynamic';

export default async function Billing(): Promise<React.ReactElement> {
  return (
    <DesignerFrame active="billing" title={<><em>Billing</em></>}>
      <div className="dhome__stack">
        <BillingSummary />
        <BillingTabs current="purchase" />
        <PurchaseBills />
      </div>
    </DesignerFrame>
  );
}
