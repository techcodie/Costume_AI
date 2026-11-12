/** A tailor's Budgeting tab: the workshop's quote for a style. */
import { TailorBudgeting } from '../../../../components/TailorBudgeting';
import { TailorProfileFrame } from '../../../../components/TailorProfileFrame';

export const dynamic = 'force-dynamic';

export default async function TailorBudgetingTab({ params }: { params: Promise<{ id: string }> }): Promise<React.ReactElement> {
  const { id } = await params;
  return (
    <TailorProfileFrame id={id} tab="budgeting">
      {(vendor) => <TailorBudgeting vendorId={vendor.id} vendorName={vendor.name} />}
    </TailorProfileFrame>
  );
}
