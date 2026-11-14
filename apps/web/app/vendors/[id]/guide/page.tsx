/**
 * A workshop's Measurement Guide tab: guides per character and garment, sent as
 * requests (Update 3, Prompt 3b). The study materials stay here, in a fold,
 * because Sizes & Measurements' "Share with tailor" says a shared sheet lands
 * on this workshop's Measurement Guide — and it does.
 */
import { TailorMeasurementGuide } from '../../../../components/TailorMeasurementGuide';
import { TailorProfileFrame } from '../../../../components/TailorProfileFrame';
import { StudyMaterials } from '../../../../components/TailorStudyMaterials';

export const dynamic = 'force-dynamic';

export default async function TailorGuideTab({ params }: { params: Promise<{ id: string }> }): Promise<React.ReactElement> {
  const { id } = await params;
  return (
    <TailorProfileFrame id={id} tab="guide">
      {(vendor, projectId, projectTitle) => (
        <>
          <TailorMeasurementGuide key={projectId} vendorId={vendor.id} vendorName={vendor.name} projectTitle={projectTitle} />
          <details className="tsend__fold" data-testid="study-materials-fold">
            <summary>Study materials and shared measurement sheets</summary>
            <StudyMaterials vendorId={vendor.id} />
          </details>
        </>
      )}
    </TailorProfileFrame>
  );
}
