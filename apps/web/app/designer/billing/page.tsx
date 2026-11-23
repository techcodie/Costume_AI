/** Designer Home — Billing: purchase bills — the invoices productions recorded, with paid / pending / overdue. */
import { DesignerFrame } from '../../../components/DesignerFrame';
import { BillingHead, NewPurchaseBill, PurchaseBills } from '../../../components/DesignerOperations';

export const dynamic = 'force-dynamic';

export default async function Billing(): Promise<React.ReactElement> {
  return (
    <DesignerFrame active="billing" title={<><em>Billing</em></>}>
      <div className="dhome__stack pvo-bill">
        {/* preview36's renderBilling: the head with "＋ New purchase bill" (upload a paper bill, or create one), the tiles, the tabs. */}
        <BillingHead current="purchase" action={<NewPurchaseBill />} />
        <PurchaseBills />
      </div>
    </DesignerFrame>
  );
}
