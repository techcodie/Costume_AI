/** Designer Home — Courier Partners: couriers and this production’s shipments (Shiprocket is not connected), then shipments across productions. */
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
