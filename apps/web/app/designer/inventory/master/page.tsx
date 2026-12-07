/**
 * Designer Home — the Master Inventory: the org's stock held, earmarked for and
 * sent to its workshops, as preview36's `dw-inventory` (`InventoryBoard`).
 *
 * This was /designer/inventory until sir's 7 December Inventory sheet took that
 * address (a catalogue of products, 0176). These items are a different record —
 * stock at a workshop, dispatched with a tailor's request — so they keep their
 * own page here, and the sheet links to it when the studio has any.
 */
import { DesignerFrame } from '../../../../components/DesignerFrame';
import { InventoryBoard } from '../../../../components/InventoryBoard';

export const dynamic = 'force-dynamic';

export default function Page(): React.ReactElement {
  return (
    <DesignerFrame active="inventory" title={<><em>Master</em> inventory</>}>
      <InventoryBoard restockBase="/designer/vendors" layout="p36" />
    </DesignerFrame>
  );
}
