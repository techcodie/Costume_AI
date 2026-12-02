/** A character's profile — the teacher's Gallery: photos with a caption, any one the profile photo. */
import { CharacterPage } from '../../../../components/pc/CharacterPage';
import { GalleryTab } from '../../../../components/pc/CharacterTabs';

export const dynamic = 'force-dynamic';

export default async function Page({ params }: { params: Promise<{ id: string }> }): Promise<React.ReactElement> {
  const { id } = await params;
  return (
    <CharacterPage id={id} tab="gallery" render={(page) => page.gallery === null
      ? <p className="pc-mut" data-testid="pc-gallery-unread">The gallery could not be read just now.</p>
      : <GalleryTab characterId={page.card.id} photos={page.gallery} archived={page.card.archived} />} />
  );
}
