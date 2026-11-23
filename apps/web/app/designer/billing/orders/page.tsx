/** Designer Home — Billing: every purchase order, across productions, and a new one issued to anybody (preview36 `billDoc`). */
import { DesignerFrame } from '../../../../components/DesignerFrame';
import { BillingSummary, BillingTabs, PurchaseOrders } from '../../../../components/DesignerOperations';
import { productionsForPickers } from '../../projects';

export const dynamic = 'force-dynamic';

export default async function Billing(): Promise<React.ReactElement> {
  return (
    <DesignerFrame active="billing" title={<><em>Billing</em></>}>
      <div className="dhome__stack">
        <BillingSummary />
        <BillingTabs current="orders" />
        <PurchaseOrders productions={await productionsForPickers()} />
      </div>
    </DesignerFrame>
  );
}
