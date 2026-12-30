/**
 * Designer Home — Closet, as sir's prototype draws it: the wardrobe in his garment categories, the work canvas for
 * the week and occasions, the look workspace and the Lookbook. Everything lives in ClosetStudio.
 */
import { ClosetStudio } from '../../../components/ClosetStudio';
import { DesignerFrame } from '../../../components/DesignerFrame';

export const dynamic = 'force-dynamic';

export default async function Closet(): Promise<React.ReactElement> {
  return (
    <DesignerFrame active="closet" title={<>Personal <em>Closet</em></>}>
      <ClosetStudio />
    </DesignerFrame>
  );
}
