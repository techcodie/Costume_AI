/** A tailor's Shipping tab: couriers and shipments, recorded by hand. */
import { ShippingBoard } from '../../../../components/ShippingBoard';
import { TailorProfileFrame } from '../../../../components/TailorProfileFrame';

export const dynamic = 'force-dynamic';

export default async function TailorShippingTab({ params }: { params: Promise<{ id: string }> }): Promise<React.ReactElement> {
  const { id } = await params;
  return (
    <TailorProfileFrame id={id} tab="shipping">
      {(vendor) => <ShippingBoard vendorId={vendor.id} vendorName={vendor.name} />}
    </TailorProfileFrame>
  );
}
