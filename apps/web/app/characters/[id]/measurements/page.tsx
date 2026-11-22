/**
 * A character's profile — Measurements & body: the measurements form with the
 * Body view beside it (Update 5, Prompt 14c), and the organisation's
 * measurement categories as chips. The body is drawn from the form's own
 * numbers as they are typed, on the build stored with them or, until one is
 * chosen, the recorded gender's; with neither, nothing is drawn (D48).
 */
import { notFound } from 'next/navigation';

import { CharacterProfileFrame } from '../../../../components/CharacterProfileFrame';
import { PageShell } from '../../../../components/PageShell';
import { ApiUnreachable, NoSession } from '../../../../components/StatePanels';
import { loadCharacterPage } from '../../../../lib/character-page';
import Link from 'next/link';

import { BodySizes } from '../../../../components/body/BodySizes';
import { CharacterBody, type CopiedFrom } from '../../../../components/body/CharacterBody';
import { loadBodySizes } from '../../../../lib/body-sizes';
import { numbersOf } from '../../../../lib/body-view';
import { SharedCharts } from '../../../../components/SharedCharts';
import type { Session } from '../../../../lib/api';
import { apiFetch, readSession } from '../../../../lib/proxy';

export const dynamic = 'force-dynamic';

export default async function Page({ params }: { params: Promise<{ id: string }> }): Promise<React.ReactElement> {
  const { id } = await params;
  const page = await loadCharacterPage(id);
  if (page.state === 'not-found') notFound();
  if (page.state !== 'ready') {
    return (
      <PageShell active="characters" title={<>Characters <em>Costume File</em></>} crumb={page.state === 'no-session' ? 'not signed in' : 'unreachable'}>
        {page.state === 'no-session' ? <NoSession /> : <ApiUnreachable what="this character's profile." />}
      </PageShell>
    );
  }
  const { character, profile, actors, breakdown, session } = page;
  void actors; void breakdown;
  const [copiedFrom, sizes] = await Promise.all([
    readCopiedFrom(session, character.id),
    /* Size match and fit check (14e), from the SAVED numbers — the form's
       unsaved typing is the figure's business, not a size's. */
    loadBodySizes(session, character.projectId, character.id, numbersOf(character.measurements)),
  ]);
  return (
    <PageShell active="characters" title={<>Characters <em>Costume File</em></>} crumb={character.projectTitle} item={character.canonicalName}>
      <CharacterProfileFrame character={character} profile={profile} tab="measurements">
        <MeasurementCategories />
        <SharedCharts characterId={character.id} />
        <CharacterBody
          characterId={character.id}
          initial={character.measurements}
          gender={profile?.gender ?? null}
          copiedFrom={copiedFrom}
        />
        {sizes.state === 'ready'
          ? <BodySizes charts={sizes.charts} fits={sizes.fits} />
          : <p className="tsend__error" role="alert" data-testid="body-sizes-unreadable">The production’s size charts could not be read, so no size is shown.</p>}
      </CharacterProfileFrame>
    </PageShell>
  );
}

/**
 * Where the sizes came from, when they were copied from an actor — the Body
 * view's "Copied from <actor>'s saved sizes on <date>". A read that fails
 * leaves the line out rather than inventing one; the measured-on line and the
 * numbers do not depend on it.
 */
async function readCopiedFrom(session: Session, characterId: string): Promise<CopiedFrom | null> {
  try {
    const r = await apiFetch<{ copiedFrom: CopiedFrom | null }>(
      session, `/v1/characters/${encodeURIComponent(characterId)}/performer?projectId=${session.projectId}`,
    );
    return r.ok ? r.body.copiedFrom : null;
  } catch {
    return null;
  }
}

async function MeasurementCategories(): Promise<React.ReactElement | null> {
  const session = await readSession();
  if (session === null) return null;
  try {
    const r = await apiFetch<{ categories?: { id: string; name: string }[] }>(session, '/v1/measurement-categories');
    const list = r.ok ? r.body.categories ?? [] : [];
    if (list.length === 0) return null;
    return (
      <div className="tlib__chips" aria-label="Measurement categories" data-testid="measurement-category-chips">
        {list.map((c) => <Link key={c.id} className="tlib__chip" href="/measurements/specs">{c.name}</Link>)}
      </div>
    );
  } catch {
    return null;
  }
}
