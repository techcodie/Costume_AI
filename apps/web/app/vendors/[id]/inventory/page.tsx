/**
 * A workshop's Inventory tab (Update 3, Prompt 3b): what we hold and what we
 * send it. Stock recorded as held at the workshop before the dispatch flow
 * existed stays reachable in a fold, on the same board as Operations.
 */
import { InventoryBoard } from '../../../../components/InventoryBoard';
import { TailorInventorySend } from '../../../../components/TailorInventorySend';
import { TailorProfileFrame } from '../../../../components/TailorProfileFrame';
import { hrefFor } from '../../../../lib/entities';

export const dynamic = 'force-dynamic';

export default async function TailorInventoryTab({ params }: { params: Promise<{ id: string }> }): Promise<React.ReactElement> {
  const { id } = await params;
  return (
    <TailorProfileFrame id={id} tab="inventory">
      {(vendor, projectId) => (
        <>
          <TailorInventorySend key={projectId} vendorId={vendor.id} vendorName={vendor.name} />
          <details className="tsend__fold" data-testid="held-stock-fold">
            <summary>Stock recorded as held at {vendor.name}</summary>
            <InventoryBoard vendorId={vendor.id} restockBase={hrefFor('vendor', vendor.id, { view: 'raw-material' })} />
          </details>
        </>
      )}
    </TailorProfileFrame>
  );
}
