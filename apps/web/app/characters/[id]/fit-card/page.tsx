/**
 * THE FIT CARD, ON PAPER (Update 5, Prompt 14f): `/characters/[id]/fit-card`,
 * A4 portrait in the printed-sheet look. Body-simulation work requested by
 * techcodie (Update 5, Prompt 14).
 *
 * A print surface: no sidebar, and signed out it refuses in words rather than
 * rendering a sign-in form that would end up on paper (`NoSessionPrint`). The
 * actor is named and nothing else about them is read here — performer contact
 * details stay inside the organisation (0107), and this page never fetches them.
 */
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import { FitCard } from '../../../../components/body/FitCard';
import type { CopiedFrom } from '../../../../components/body/CharacterBody';
import { RecordElsewhere } from '../../../../components/RecordElsewhere';
import { ApiUnreachable, NoSessionPrint } from '../../../../components/StatePanels';
import { chosenBuild, numbersOf, type RecordedGender } from '../../../../lib/body-view';
import { loadCharacterPage } from '../../../../lib/character-page';
import { utcDate } from '../../../../lib/format';
import { findElsewhere } from '../../../../lib/elsewhere';
import { apiFetch, readSession } from '../../../../lib/proxy';
import { PrintButtonClient } from '../../../measurements/specs/[id]/print/PrintButtonClient';
import { hrefFor } from '../../../../lib/entities';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Fit card' };

interface Casting {
  performer: { id: string; name: string } | null;
  copiedFrom: CopiedFrom | null;
}

export default async function FitCardPage({ params }: { params: Promise<{ id: string }> }): Promise<React.ReactElement> {
  const { id } = await params;
  const page = await loadCharacterPage(id);
  if (page.state === 'not-found') {
    /* A character in another of the studio's productions is one switch away, as on its costume sheet
       (Update 5, Prompt 15b): a tailor's request links here whatever production is open. */
    const session = await readSession();
    const where = session === null ? null : await findElsewhere(session, 'character', id);
    if (where === null) notFound();
    return <main className="print-sheet"><RecordElsewhere where={where} noun="Character" href={`/characters/${encodeURIComponent(id)}/fit-card`} /></main>;
  }
  if (page.state === 'no-session') return <NoSessionPrint what="this fit card" />;
  if (page.state !== 'ready') {
    return <main className="print-sheet"><ApiUnreachable what="this fit card." /></main>;
  }
  const { character, profile, session } = page;
  /* The actor's NAME, from the casting read — which carries no contact details. */
  let casting: Casting = { performer: null, copiedFrom: null };
  try {
    const r = await apiFetch<Casting>(session, `/v1/characters/${encodeURIComponent(character.id)}/performer?projectId=${session.projectId}`);
    if (r.ok) casting = r.body;
  } catch {
    /* No actor line is better than an invented one; the numbers do not depend on it. */
  }
  const m = character.measurements;
  const chosen = chosenBuild(m?.build ?? null, (profile?.gender ?? null) as RecordedGender | null);
  const copied = casting.copiedFrom;
  return (
    <main className="print-sheet bodyv__sheet" data-testid="fit-card-sheet">
      <div className="print-sheet__toolbar">
        <PrintButtonClient backHref={hrefFor('character', character.id, { view: 'measurements' })} backLabel="Back to the character" />
      </div>
      <h1 className="print-sheet__section-title">Fit card</h1>
      <FitCard
        characterName={character.canonicalName}
        production={character.projectTitle}
        actor={casting.performer?.name ?? null}
        numbers={numbersOf(m === null ? null : m)}
        chosen={chosen}
        sizes={{ shirt: m?.shirtSize ?? null, trouser: m?.trouserSize ?? null, shoe: m?.shoeSize ?? null }}
        notes={m?.notes ?? null}
        provenance={{
          measuredOn: m?.measuredOn ?? null,
          measuredBy: m?.measuredBy ?? null,
          copiedFrom: copied === null ? null : {
            name: copied.performerName, on: copied.copiedAt, editedSince: copied.editedSince,
          },
        }}
        figures="three"
        footer={[{ key: 'printed', text: `Printed ${utcDate(new Date().toISOString())}` }]}
      />
    </main>
  );
}
