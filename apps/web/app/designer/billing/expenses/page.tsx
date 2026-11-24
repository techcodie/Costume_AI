/** Designer Home — Billing: cash expenses logged here (preview36 `billDoc`), then this quarter, from recorded bills only. */
import { CashExpenses } from '../../../../components/BillingForms';
import { DesignerFrame } from '../../../../components/DesignerFrame';
import { BillingHead, BillingSummary, ExpensesView } from '../../../../components/DesignerOperations';
import { productionsForPickers } from '../../projects';

export const dynamic = 'force-dynamic';

export default async function Billing(): Promise<React.ReactElement> {
  return (
    <DesignerFrame active="billing" title={<><em>Billing</em></>}>
      <div className="dhome__stack pvo-bill">
        <BillingHead current="expenses" />
        <CashExpenses productions={await productionsForPickers()} />
        {/* This year's billed, expenses and net, per currency: the figures the head showed before preview36's tiles. */}
        <BillingSummary />
        <ExpensesView />
      </div>
    </DesignerFrame>
  );
}
