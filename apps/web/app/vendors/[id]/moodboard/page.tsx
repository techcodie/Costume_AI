/** A workshop's Moodboard tab: pick, lock, caption and send styles (Update 3, Prompt 3b). */
import { TailorMoodboardSend } from '../../../../components/TailorMoodboardSend';
import { ReferencePictures } from '../../../../components/ReferencePictures';
import { TailorProfileFrame } from '../../../../components/TailorProfileFrame';

export const dynamic = 'force-dynamic';

export default async function TailorMoodboardTab({ params }: { params: Promise<{ id: string }> }): Promise<React.ReactElement> {
  const { id } = await params;
  return (
    <TailorProfileFrame id={id} tab="moodboard">
      {(vendor, projectId) => <ReferencePictures key={projectId}><TailorMoodboardSend vendorId={vendor.id} vendorName={vendor.name} /></ReferencePictures>}
    </TailorProfileFrame>
  );
}
