/** A workshop's Raw Material tab: what we send and what it arranges, shared three ways (Update 3, Prompt 3b). */
import { TailorProfileFrame } from '../../../../components/TailorProfileFrame';
import { TailorRawMaterial } from '../../../../components/TailorRawMaterial';

export const dynamic = 'force-dynamic';

export default async function TailorRawMaterialTab({ params }: { params: Promise<{ id: string }> }): Promise<React.ReactElement> {
  const { id } = await params;
  return (
    <TailorProfileFrame id={id} tab="raw-material">
      {(vendor, projectId) => <TailorRawMaterial key={projectId} vendorId={vendor.id} vendorName={vendor.name} />}
    </TailorProfileFrame>
  );
}
