/** A tailor's profile — the Profile tab (prototype parity, Prompt 3). See TailorProfileFrame. */
import { TailorProfileFrame } from '../../../components/TailorProfileFrame';
import { TailorProfileTab } from '../../../components/TailorProfileTab';

export const dynamic = 'force-dynamic';

export default async function TailorProfile({ params }: { params: Promise<{ id: string }> }): Promise<React.ReactElement> {
  const { id } = await params;
  return (
    <TailorProfileFrame id={id} tab="profile">
      {(vendor, projectId) => <TailorProfileTab vendor={vendor} projectId={projectId} />}
    </TailorProfileFrame>
  );
}
