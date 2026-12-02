/** A character's profile — the teacher's Hair & Makeup: looks on gallery photos, in his four sections, and what to know about the person. */
import { CharacterPage } from '../../../../components/pc/CharacterPage';
import { KeptHairMakeup } from '../../../../components/pc/KeptSections';
import { HairMakeupTab } from '../../../../components/pc/CharacterTabs';

export const dynamic = 'force-dynamic';

export default async function Page({ params }: { params: Promise<{ id: string }> }): Promise<React.ReactElement> {
  const { id } = await params;
  return (
    <CharacterPage id={id} tab="hair-makeup" render={(page) => page.looks === null || page.identity === null
      ? <p className="pc-mut" data-testid="pc-looks-unread">The looks could not be read just now.</p>
      : <><HairMakeupTab characterId={page.card.id} looks={page.looks} gallery={page.gallery ?? []} identity={page.identity} archived={page.card.archived} /><KeptHairMakeup id={page.card.id} /></>} />
  );
}
