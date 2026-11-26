/**
 * Designer Home — MADE TO MEASURE, as the teacher drew it (26 November 2026):
 * the design's two tabs (this and Moodboards), then the Made to Measure Board
 * of the studio's personal clients, each taken through seven steps
 * (components/MadeToMeasureStudio.tsx, on 0141). The production's characters
 * and actors keep their measurement sheets on the Measurements Library.
 */
import { DesignerFrame } from '../../../components/DesignerFrame';
import { MadeToMeasureStudio } from '../../../components/MadeToMeasureStudio';
import { StudioTabs } from '../../../components/StudioTabs';

export const dynamic = 'force-dynamic';

export default async function Page(): Promise<React.ReactElement> {
  return (
    <DesignerFrame active="made-to-measure" title={<>Made to <em>Measure</em></>}>
      <StudioTabs current="mtm" />
      <MadeToMeasureStudio />
    </DesignerFrame>
  );
}
