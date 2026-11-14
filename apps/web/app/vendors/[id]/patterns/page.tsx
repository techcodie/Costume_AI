/** A workshop's Patterns Library tab: attach a pattern for this workshop and it is sent with its code (Update 3, Prompt 3b). */
import { TailorPatternsSend } from '../../../../components/TailorPatternsSend';
import { TailorProfileFrame } from '../../../../components/TailorProfileFrame';

export const dynamic = 'force-dynamic';

export default async function TailorPatternsTab({ params }: { params: Promise<{ id: string }> }): Promise<React.ReactElement> {
  const { id } = await params;
  return (
    <TailorProfileFrame id={id} tab="patterns">
      {(vendor, projectId, projectTitle) => (
        <TailorPatternsSend key={projectId} vendorId={vendor.id} vendorName={vendor.name} projectTitle={projectTitle} />
      )}
    </TailorProfileFrame>
  );
}
