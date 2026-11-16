/** A workshop's Shipping tab: a shipment from the workshop and a label card for each (Update 3, Prompt 3b). */
import { TailorProfileFrame } from '../../../../components/TailorProfileFrame';
import { TailorShippingSend } from '../../../../components/TailorShippingSend';

export const dynamic = 'force-dynamic';

export default async function TailorShippingTab({ params }: { params: Promise<{ id: string }> }): Promise<React.ReactElement> {
  const { id } = await params;
  return (
    <TailorProfileFrame id={id} tab="shipping">
      {(vendor, projectId) => (
        <TailorShippingSend key={projectId} vendorId={vendor.id} vendorName={vendor.name}
          vendorAddress={vendor.address} vendorPhone={vendor.phone} />
      )}
    </TailorProfileFrame>
  );
}
