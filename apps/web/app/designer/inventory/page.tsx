/** Designer Home — Inventory: the org’s stock, not one workshop’s, as preview36's Master Inventory (`dw-inventory`). Restock goes to Vendors, where an order is raised. */
import { DesignerFrame } from '../../../components/DesignerFrame';
import { InventoryBoard } from '../../../components/InventoryBoard';

export const dynamic = 'force-dynamic';

export default function Page(): React.ReactElement {
  return (
    <DesignerFrame active="inventory" title={<><em>Inventory</em></>}>
      <InventoryBoard restockBase="/designer/vendors" layout="p36" />
    </DesignerFrame>
  );
}
