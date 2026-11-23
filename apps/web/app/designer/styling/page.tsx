/**
 * 3D Design & Styling (preview36's label): the try-on on a figure drawn from
 * three sides — front, side and back — and the print preview, on the
 * merchandise garment shapes. A 2D figure turned to each view, not a 3D
 * render, and the page says so.
 */
import { DesignerFrame } from '../../../components/DesignerFrame';
import { Styling } from '../../../components/DesignerCreate';
import { SectionTabs } from '../../../components/SectionTabs';
import { STYLING_TABS } from '../../../lib/designer-nav';

export const dynamic = 'force-dynamic';

export default async function Page(): Promise<React.ReactElement> {
  return (
    <DesignerFrame active="styling" title={<>3D Design &amp; <em>Styling</em></>}>
      <SectionTabs tabs={STYLING_TABS} active="styling" label="3D design & styling" testid="styling-tab" />
      <Styling />
    </DesignerFrame>
  );
}
