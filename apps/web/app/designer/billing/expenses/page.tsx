/** Designer Home — Billing: this quarter, from recorded bills only. */
import { DesignerFrame } from '../../../../components/DesignerFrame';
import { BillingSummary, BillingTabs, ExpensesView } from '../../../../components/DesignerOperations';

export const dynamic = 'force-dynamic';

export default async function Billing(): Promise<React.ReactElement> {
  return (
    <DesignerFrame active="billing" title={<><em>Billing</em></>}>
      <div className="dhome__stack">
        <BillingSummary />
        <BillingTabs current="expenses" />
        <ExpensesView />
      </div>
    </DesignerFrame>
  );
}
