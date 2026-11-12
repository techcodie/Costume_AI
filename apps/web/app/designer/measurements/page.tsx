/** Designer Home — Measurements Library: the eleven stored fields per person, saved to the character or the actor record; Export PDF, Share with tailor, + New draft. */
import { DesignerFrame } from '../../../components/DesignerFrame';
import { MeasurementsLibrary } from '../../../components/DesignerCreate';

export const dynamic = 'force-dynamic';

export default async function Page(): Promise<React.ReactElement> {
  return (
    <DesignerFrame active="measurements" title={<>Measurements <em>Library</em></>}>
      <MeasurementsLibrary />
    </DesignerFrame>
  );
}
