/** Designer Home — Courier Partners: the studio’s Shiprocket connection, couriers and this production’s shipments, then shipments across productions. */
import { DesignerFrame } from '../../../components/DesignerFrame';
import { ShipmentsAcross } from '../../../components/DesignerOperations';
import { ShippingBoard } from '../../../components/ShippingBoard';

export const dynamic = 'force-dynamic';

export default function Page(): React.ReactElement {
  return (
    <DesignerFrame active="couriers" title={<>Courier <em>Partners</em></>}>
      <div className="dhome__stack">
        <ShippingBoard />
        <ShipmentsAcross />
      </div>
    </DesignerFrame>
  );
}
