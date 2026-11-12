/** Designer Home — Billing: a payment voucher per current invoice. */
import { DesignerFrame } from '../../../../components/DesignerFrame';
import { BillingSummary, BillingTabs, Vouchers } from '../../../../components/DesignerOperations';

export const dynamic = 'force-dynamic';

export default async function Billing(): Promise<React.ReactElement> {
  return (
    <DesignerFrame active="billing" title={<><em>Billing</em></>}>
      <div className="dhome__stack">
        <BillingSummary />
        <BillingTabs current="vouchers" />
        <Vouchers />
      </div>
    </DesignerFrame>
  );
}
