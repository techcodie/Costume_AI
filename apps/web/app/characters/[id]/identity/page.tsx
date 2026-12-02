/** A character's profile — the teacher's Identity & Contact: who plays the part and how to reach them, and his six costume questions. */
import { CharacterPage } from '../../../../components/pc/CharacterPage';
import { KeptIdentity } from '../../../../components/pc/KeptSections';
import { IdentityTab } from '../../../../components/pc/CharacterTabs';

export const dynamic = 'force-dynamic';

export default async function Page({ params }: { params: Promise<{ id: string }> }): Promise<React.ReactElement> {
  const { id } = await params;
  return (
    <CharacterPage id={id} tab="identity" render={(page) => page.identity === null
      ? <p className="pc-mut" data-testid="pc-identity-unread">The identity and contact details could not be read just now.</p>
      : <><IdentityTab characterId={page.card.id} identity={page.identity} ageText={page.profile?.ageText ?? null} archived={page.card.archived} /><KeptIdentity id={page.card.id} /></>} />
  );
}
