/**
 * A workshop's Measurement Glossary tab (Update 3, Prompt 3b): how every
 * measurement is taken, logged and sent.
 */
import { TailorGlossary } from '../../../../components/TailorGlossary';
import { TailorProfileFrame } from '../../../../components/TailorProfileFrame';

export const dynamic = 'force-dynamic';

export default async function TailorGlossaryTab({ params }: { params: Promise<{ id: string }> }): Promise<React.ReactElement> {
  const { id } = await params;
  return (
    <TailorProfileFrame id={id} tab="glossary">
      {(vendor, projectId) => <TailorGlossary key={projectId} vendorId={vendor.id} vendorName={vendor.name} />}
    </TailorProfileFrame>
  );
}
