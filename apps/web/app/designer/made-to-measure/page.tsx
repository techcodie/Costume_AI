/** Designer Home — Made to Measure: people on the left — characters of this production, actors and personal clients — and the selected person’s measurements and reference images. */
import { DesignerFrame } from '../../../components/DesignerFrame';
import { MadeToMeasure } from '../../../components/DesignerCreate';

export const dynamic = 'force-dynamic';

export default async function Page(): Promise<React.ReactElement> {
  return (
    <DesignerFrame active="made-to-measure" title={<>Made to <em>Measure</em></>}>
      <MadeToMeasure />
    </DesignerFrame>
  );
}
