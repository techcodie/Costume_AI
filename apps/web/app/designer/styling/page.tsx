/** Designer Home — Design & Styling: a 2D try-on and print preview on the merchandise garment shapes. Not a 3D render, and the page says so. */
import { DesignerFrame } from '../../../components/DesignerFrame';
import { Styling } from '../../../components/DesignerCreate';
import { SectionTabs } from '../../../components/SectionTabs';
import { STYLING_TABS } from '../../../lib/designer-nav';

export const dynamic = 'force-dynamic';

export default async function Page(): Promise<React.ReactElement> {
  return (
    <DesignerFrame active="styling" title={<>Design &amp; <em>Styling</em></>}>
      <SectionTabs tabs={STYLING_TABS} active="styling" label="Design & styling" testid="styling-tab" />
      <Styling />
    </DesignerFrame>
  );
}
