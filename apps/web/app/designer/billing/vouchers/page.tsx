/** Designer Home — Billing: vouchers for payments with no bill (preview36 `billDoc`), and a payment voucher per current invoice. */
import { NoBillVouchers } from '../../../../components/BillingForms';
import { DesignerFrame } from '../../../../components/DesignerFrame';
import { BillingSummary, BillingTabs, Vouchers } from '../../../../components/DesignerOperations';
import { productionsForPickers } from '../../projects';

export const dynamic = 'force-dynamic';

export default async function Billing(): Promise<React.ReactElement> {
  return (
    <DesignerFrame active="billing" title={<><em>Billing</em></>}>
      <div className="dhome__stack">
        <BillingSummary />
        <BillingTabs current="vouchers" />
        <NoBillVouchers productions={await productionsForPickers()} />
        <Vouchers />
      </div>
    </DesignerFrame>
  );
}
