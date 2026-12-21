/**
 * Designer Home — Courier Partners, as preview36 draws `dw-courier` (design
 * 7834–7860): its line (its title "Courier Partners & Tracking" is left out:
 * the head line says Courier Partners and the line says tracking — named once,
 * the client, 20 December), the Shiprocket
 * integration, then the shipments as one-line rows and the couriers under
 * them. Shipments across every production follow, as before.
 */
import { DesignerFrame } from '../../../components/DesignerFrame';
import { ShipmentsAcross } from '../../../components/DesignerOperations';
import { ShippingBoard } from '../../../components/ShippingBoard';
import { TitleHead } from '../../../components/TitleHead';

export const dynamic = 'force-dynamic';

export default function Page(): React.ReactElement {
  return (
    <DesignerFrame active="couriers" title={<>Courier <em>Partners</em></>}>
      <div className="dhome__stack">
        <TitleHead
          line="Manage shipments across partners and connect Shiprocket for unified tracking."
          testid="courier-head"
        />
        <ShippingBoard layout="p36" />
        <ShipmentsAcross />
      </div>
    </DesignerFrame>
  );
}
