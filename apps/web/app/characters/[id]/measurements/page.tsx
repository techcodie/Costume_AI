/** A character's profile — the teacher's Measurements: his twenty-one, in three sections and Other, in cm or inches, with the body beside them. */
import { CharacterPage } from '../../../../components/pc/CharacterPage';
import { KeptMeasurements } from '../../../../components/pc/KeptSections';
import { MeasurementsTab } from '../../../../components/pc/CharacterTabs';

export const dynamic = 'force-dynamic';

export default async function Page({ params }: { params: Promise<{ id: string }> }): Promise<React.ReactElement> {
  const { id } = await params;
  return (
    <CharacterPage id={id} tab="measurements" render={(page) => (
      <>
        <MeasurementsTab characterId={page.card.id} name={page.card.name} actor={page.actors[0]?.name ?? ''} measurements={page.detail.measurements} archived={page.card.archived}
          gender={page.profile?.gender ?? null} />
        <KeptMeasurements id={page.card.id} />
      </>
    )} />
  );
}
