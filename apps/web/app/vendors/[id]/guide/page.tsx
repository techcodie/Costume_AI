/** A tailor's Measurement Guide tab: the glossary with drawings, and study materials. */
import { TailorGuide } from '../../../../components/TailorGuide';
import { TailorProfileFrame } from '../../../../components/TailorProfileFrame';

export const dynamic = 'force-dynamic';

export default async function TailorGuideTab({ params }: { params: Promise<{ id: string }> }): Promise<React.ReactElement> {
  const { id } = await params;
  return (
    <TailorProfileFrame id={id} tab="guide">
      {(vendor) => <TailorGuide vendorId={vendor.id} />}
    </TailorProfileFrame>
  );
}
