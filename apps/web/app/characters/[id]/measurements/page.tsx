/** A character's profile — Measurements: the existing measurements form, unchanged, with the organisation’s measurement categories as chips. */
import { notFound } from 'next/navigation';

import { CharacterProfileFrame } from '../../../../components/CharacterProfileFrame';
import { PageShell } from '../../../../components/PageShell';
import { ApiUnreachable, NoSession } from '../../../../components/StatePanels';
import { loadCharacterPage } from '../../../../lib/character-page';
import Link from 'next/link';

import { MeasurementsForm } from '../../../../components/MeasurementsForm';
import { SharedCharts } from '../../../../components/SharedCharts';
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
  const { character, profile, actors, breakdown } = page;
  void actors; void breakdown;
  return (
    <PageShell active="characters" title={<>Characters <em>Costume File</em></>} crumb={character.projectTitle} item={character.canonicalName}>
      <CharacterProfileFrame character={character} profile={profile} tab="measurements">
        <MeasurementCategories />
        <SharedCharts characterId={character.id} />
        <MeasurementsForm key={character.measurements?.updatedAt ?? 'unmeasured'} characterId={character.id} initial={character.measurements} />
      </CharacterProfileFrame>
    </PageShell>
  );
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
