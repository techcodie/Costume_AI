/**
 * A workshop's Budgeting tab (Update 3, Prompt 3b): a budget per scene and
 * character, sent as a request. The workshop's own quotes stay readable in a
 * fold; a quote is never added to the budget plan.
 */
import { TailorBudgetLines } from '../../../../components/TailorBudgetLines';
import { TailorBudgeting } from '../../../../components/TailorBudgeting';
import { TailorProfileFrame } from '../../../../components/TailorProfileFrame';

export const dynamic = 'force-dynamic';

export default async function TailorBudgetingTab({ params }: { params: Promise<{ id: string }> }): Promise<React.ReactElement> {
  const { id } = await params;
  return (
    <TailorProfileFrame id={id} tab="budgeting">
      {(vendor, projectId, projectTitle) => (
        <>
          <TailorBudgetLines key={projectId} vendorId={vendor.id} vendorName={vendor.name} projectTitle={projectTitle} />
          <details className="tsend__fold" data-testid="quotes-fold">
            <summary>Quotes from {vendor.name}</summary>
            <TailorBudgeting vendorId={vendor.id} vendorName={vendor.name} />
          </details>
        </>
      )}
    </TailorProfileFrame>
  );
}
