/** A tailor's Clientele tab: from this production (derived) and other clients (noted by your team). */
import { TailorClientele } from '../../../../components/TailorClientele';
import { TailorProfileFrame } from '../../../../components/TailorProfileFrame';

export const dynamic = 'force-dynamic';

export default async function TailorClienteleTab({ params }: { params: Promise<{ id: string }> }): Promise<React.ReactElement> {
  const { id } = await params;
  return (
    <TailorProfileFrame id={id} tab="clientele">
      {(vendor) => <TailorClientele vendorId={vendor.id} />}
    </TailorProfileFrame>
  );
}
