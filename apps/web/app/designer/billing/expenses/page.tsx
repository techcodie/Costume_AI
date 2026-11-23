/** Designer Home — Billing: cash expenses logged here (preview36 `billDoc`), then this quarter, from recorded bills only. */
import { CashExpenses } from '../../../../components/BillingForms';
import { DesignerFrame } from '../../../../components/DesignerFrame';
import { BillingSummary, BillingTabs, ExpensesView } from '../../../../components/DesignerOperations';
import { productionsForPickers } from '../../projects';

export const dynamic = 'force-dynamic';

export default async function Billing(): Promise<React.ReactElement> {
  return (
    <DesignerFrame active="billing" title={<><em>Billing</em></>}>
      <div className="dhome__stack">
        <BillingSummary />
        <BillingTabs current="expenses" />
        <CashExpenses productions={await productionsForPickers()} />
        <ExpensesView />
      </div>
    </DesignerFrame>
  );
}
