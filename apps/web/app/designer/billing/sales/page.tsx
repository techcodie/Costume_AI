/** Designer Home — Billing: sales bills — what this designer invoices a house or a personal client. */
import { DesignerFrame } from '../../../../components/DesignerFrame';
import { BillingHead, SalesBills } from '../../../../components/DesignerOperations';
import { productionsForPickers } from '../../projects';

export const dynamic = 'force-dynamic';

export default async function Billing(): Promise<React.ReactElement> {
  return (
    <DesignerFrame active="billing" title={<><em>Billing</em></>}>
      <div className="dhome__stack pvo-bill">
        {/* "＋ New sales bill" is the sales form's own toggle, rendered up in the head. */}
        <BillingHead current="sales" />
        <SalesBills projects={await productionsForPickers()} />
      </div>
    </DesignerFrame>
  );
}
