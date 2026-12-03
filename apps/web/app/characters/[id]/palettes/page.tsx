/** A character's profile — the teacher's Colour Palettes: colours that suit, and colours to avoid. */
import { CharacterPage } from '../../../../components/pc/CharacterPage';
import { KeptPalettes } from '../../../../components/pc/KeptSections';
import { PalettesTab } from '../../../../components/pc/CharacterTabs';

export const dynamic = 'force-dynamic';

export default async function Page({ params }: { params: Promise<{ id: string }> }): Promise<React.ReactElement> {
  const { id } = await params;
  return (
    <CharacterPage id={id} tab="palettes" render={(page) => page.colours === null
      ? <p className="pc-mut" data-testid="pc-palettes-unread">The colours could not be read just now.</p>
      : <><PalettesTab characterId={page.card.id} colours={page.colours} archived={page.card.archived} /><KeptPalettes id={page.card.id} /></>} />
  );
}
