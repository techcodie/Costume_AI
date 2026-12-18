/** Designer Home — Vendors: every workshop by category, what each was paid, a PO one click away, and a previewed CSV import. */
import { DesignerFrame } from '../../../components/DesignerFrame';
import { DesignerVendors } from '../../../components/DesignerOperations';
import { PublishedWords } from '../../../components/site/PublishedWords';

export const dynamic = 'force-dynamic';

export default function Page(): React.ReactElement {
  return (
    <DesignerFrame active="vendors" title={<><em>Vendors</em></>}>
      {/* Its Onboard dialog is the Tailor Network's (/vendors): it reads the words that page published. */}
      <PublishedWords page="tailor-network"><DesignerVendors /></PublishedWords>
    </DesignerFrame>
  );
}
