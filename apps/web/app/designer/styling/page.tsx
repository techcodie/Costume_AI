/** Designer Home — Design & Styling: a 2D try-on and print preview on the merchandise garment shapes. Not a 3D render, and the page says so. */
import { DesignerFrame } from '../../../components/DesignerFrame';
import { Styling } from '../../../components/DesignerCreate';

export const dynamic = 'force-dynamic';

export default async function Page(): Promise<React.ReactElement> {
  return (
    <DesignerFrame active="styling" title={<>Design &amp; <em>Styling</em></>}>
      <Styling />
    </DesignerFrame>
  );
}
