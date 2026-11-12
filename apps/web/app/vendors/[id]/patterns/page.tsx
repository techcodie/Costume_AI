/** A tailor's Patterns Library tab. */
import { PatternsLibrary } from '../../../../components/PatternsLibrary';
import { TailorProfileFrame } from '../../../../components/TailorProfileFrame';

export const dynamic = 'force-dynamic';

export default async function TailorPatternsTab({ params }: { params: Promise<{ id: string }> }): Promise<React.ReactElement> {
  const { id } = await params;
  return (
    <TailorProfileFrame id={id} tab="patterns">
      {(vendor) => <PatternsLibrary vendorId={vendor.id} />}
    </TailorProfileFrame>
  );
}
