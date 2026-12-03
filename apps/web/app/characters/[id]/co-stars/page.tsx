/** A character's profile — the teacher's Co-stars: the other characters in the same production, as his cards. */
import { CharacterCard } from '../../../../components/pc/CharacterCard';
import { CharacterPage } from '../../../../components/pc/CharacterPage';
import { KeptCoStars } from '../../../../components/pc/KeptSections';

export const dynamic = 'force-dynamic';

export default async function Page({ params }: { params: Promise<{ id: string }> }): Promise<React.ReactElement> {
  const { id } = await params;
  return (
    <CharacterPage id={id} tab="co-stars" render={(page) => (
      <div className="pc-card" data-testid="pc-co-stars">
        <h3 style={{ fontSize: 24 }}>Co-stars</h3>
        <p className="pc-mut" style={{ margin: '4px 0 14px', fontSize: 13 }}>Characters in the same production. Open one to compare costumes and keep continuity.</p>
        <div className="pc-cgrid">
          {page.coStars === null ? <span className="pc-mut">The co-stars could not be read just now.</span>
            : page.coStars.length === 0 ? <span className="pc-mut">None yet.</span>
              : page.coStars.map((c) => <CharacterCard key={c.id} c={c} plan={null} maxPlanned={page.maxPlanned} measureTotal={page.measureTotal} currentProjectId={page.card.projectId} />)}
        </div>
        <KeptCoStars id={page.card.id} />
      </div>
    )} />
  );
}
