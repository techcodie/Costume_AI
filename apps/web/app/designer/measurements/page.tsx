/**
 * Designer Home — the MEASUREMENT LIBRARY, as the teacher drew it (27 November
 * 2026): the studio's four tabs, then every character of the production and
 * every actor and client as a size card, each opening its full sizing page
 * (components/MeasurementLibraryStudio.tsx, on 0142).
 */
import { DesignerFrame } from '../../../components/DesignerFrame';
import { MeasurementLibraryStudio } from '../../../components/MeasurementLibraryStudio';
import { StudioTabs } from '../../../components/StudioTabs';

export const dynamic = 'force-dynamic';

export default async function Page(): Promise<React.ReactElement> {
  return (
    <DesignerFrame active="measurements" title={<>Measurement Library <em>· Sizes and fit</em></>} crumb="Every character in one place, with size guidance for the workroom">
      <StudioTabs current="library" />
      <MeasurementLibraryStudio />
    </DesignerFrame>
  );
}
