/** Designer Home — Inventory: the org’s stock, not one workshop’s. Restock goes to Vendors, where an order is raised. */
import { DesignerFrame } from '../../../components/DesignerFrame';
import { InventoryBoard } from '../../../components/InventoryBoard';

export const dynamic = 'force-dynamic';

export default function Page(): React.ReactElement {
  return (
    <DesignerFrame active="inventory" title={<><em>Inventory</em></>}>
      <InventoryBoard restockBase="/designer/vendors" />
    </DesignerFrame>
  );
}
