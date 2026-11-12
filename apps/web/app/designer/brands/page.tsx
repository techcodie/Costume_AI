/** Designer Home — Brands you return to, with the productions each worked with. */
import { DesignerFrame } from '../../../components/DesignerFrame';
import { BrandsBoard } from '../../../components/DesignerScreens';
import { productionsForPickers } from '../projects';

export const dynamic = 'force-dynamic';

export default async function Brands(): Promise<React.ReactElement> {
  return (
    <DesignerFrame active="brands" title={<>Favourite <em>Brands</em></>}>
      <BrandsBoard projects={await productionsForPickers()} />
    </DesignerFrame>
  );
}
