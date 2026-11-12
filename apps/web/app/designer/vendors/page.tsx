/** Designer Home — Vendors: every workshop by category, what each was paid, a PO one click away, and a previewed CSV import. */
import { DesignerFrame } from '../../../components/DesignerFrame';
import { DesignerVendors } from '../../../components/DesignerOperations';

export const dynamic = 'force-dynamic';

export default function Page(): React.ReactElement {
  return (
    <DesignerFrame active="vendors" title={<><em>Vendors</em></>}>
      <DesignerVendors />
    </DesignerFrame>
  );
}
