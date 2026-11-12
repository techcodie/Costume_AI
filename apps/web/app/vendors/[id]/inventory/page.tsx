/** A tailor's Inventory tab: what is held at this workshop. */
import { InventoryBoard } from '../../../../components/InventoryBoard';
import { TailorProfileFrame } from '../../../../components/TailorProfileFrame';

export const dynamic = 'force-dynamic';

export default async function TailorInventoryTab({ params }: { params: Promise<{ id: string }> }): Promise<React.ReactElement> {
  const { id } = await params;
  return (
    <TailorProfileFrame id={id} tab="inventory">
      {(vendor) => <InventoryBoard vendorId={vendor.id} restockBase={`/vendors/${vendor.id}/requests`} />}
    </TailorProfileFrame>
  );
}
