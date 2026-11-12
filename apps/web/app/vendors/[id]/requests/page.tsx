/** A tailor's Material Requests tab, with the team thread about them. */
import { TailorProfileFrame } from '../../../../components/TailorProfileFrame';
import { TailorRequests } from '../../../../components/TailorRequests';

export const dynamic = 'force-dynamic';

export default async function TailorRequestsTab({ params }: { params: Promise<{ id: string }> }): Promise<React.ReactElement> {
  const { id } = await params;
  return (
    <TailorProfileFrame id={id} tab="requests">
      {(vendor) => <TailorRequests vendorId={vendor.id} vendorName={vendor.name} />}
    </TailorProfileFrame>
  );
}
