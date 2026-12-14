/** A character's profile — the teacher's Moodboard: references with a price, tags and scenes, each opened to mark what changes and what it costs. */
import { CharacterPage } from '../../../../components/pc/CharacterPage';
import { MoodboardTab } from '../../../../components/pc/CharacterTabs';
import { ReferencePictures } from '../../../../components/ReferencePictures';

export const dynamic = 'force-dynamic';

export default async function Page({ params }: { params: Promise<{ id: string }> }): Promise<React.ReactElement> {
  const { id } = await params;
  return (
    <CharacterPage id={id} tab="moodboard" render={(page) => page.references === null
      ? <p className="pc-mut" data-testid="pc-moodboard-unread">The moodboard could not be read just now.</p>
      : <ReferencePictures><MoodboardTab characterId={page.card.id} projectId={page.card.projectId} name={page.card.name} references={page.references} archived={page.card.archived} /></ReferencePictures>} />
  );
}
