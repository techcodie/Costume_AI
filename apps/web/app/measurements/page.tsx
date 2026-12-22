/**
 * Sizes & Measurements — the Characters tab: the whole cast at once.
 *
 * Cards first, as the approved prototype lays the tab out: one person at a
 * time, with the figures a fitting needs. The table is one toggle away for the
 * comparative question — who has not been measured, and does anything look
 * wrong next to everyone else — and the choice is remembered.
 *
 * Editing happens on the character's own page. A grid of eleven editable fields
 * across a whole cast is a spreadsheet, and a spreadsheet with no row locking is
 * where two assistants overwrite each other.
 *
 * The other tabs — Families, Analytics, Garment specifications — are separate
 * routes, so each can be bookmarked and reached with the back button. The
 * earlier `?tab=families` and `?tab=analytics` addresses redirect to them, so a
 * link anybody saved still lands on the tab it named.
 */
import Link from 'next/link';
import { redirect } from 'next/navigation';

import { PageShell } from '../../components/PageShell';
import { MeasurementGlossary } from '../../components/MeasurementGlossary';
import { SizesCharacters, type SizesRow } from '../../components/SizesCharacters';
import { SizesHeader } from '../../components/SizesTabs';
import { ApiUnreachable, NoSession } from '../../components/StatePanels';
import type { RecordedGender } from '../../lib/body-view';
import { apiFetch, readSession, unreadable } from '../../lib/proxy';
import { countedAsCast, standingOf, type Character, type CharacterMeasurements } from '../../lib/api';
import { readHeightBand, type Directory } from '../../lib/sizes';

export const dynamic = 'force-dynamic';

interface Roster {
  projectId: string;
  projectTitle: string;
  characters: Character[];
}

/**
 * The roster, the measurements of everyone who has any, and who plays whom.
 *
 * The roster reports only WHETHER a character is measured, so the numbers are
 * fetched for the measured characters only. Who plays whom comes from the actor
 * directory; a failure there costs that one column, which then says so, rather
 * than the whole page.
 */
async function load(): Promise<{
  roster: Roster | null;
  rows: SizesRow[];
  castingKnown: boolean;
  unreachable: boolean;
  families: number | null;
  savedActors: number | null;
}> {
  const none = { roster: null, rows: [], castingKnown: false, families: null, savedActors: null };
  const session = await readSession();
  if (session === null) return { ...none, unreachable: false };

  try {
    const result = await apiFetch<Roster>(session, `/v1/projects/${session.projectId}/characters`);
    // A 500 IS NOT AN EMPTY ROSTER — see lib/proxy.ts `unreadable`.
    if (!result.ok) {
      return { ...none, unreachable: unreadable(result) };
    }

    const measured = result.body.characters.filter((c) => c.hasMeasurements);
    const [sizes, directory, profiles] = await Promise.all([
      Promise.all(measured.map((c) =>
        apiFetch<{ measurements: CharacterMeasurements | null }>(
          session, `/v1/characters/${c.id}/measurements?projectId=${session.projectId}`,
        ))),
      apiFetch<Directory>(session, '/v1/performers'),
      /* The recorded genders, which pick each card's build until one is chosen
         (Update 5, Prompt 14c). A failed read costs the figures their gender,
         and a card with no stored build then says the build is not chosen —
         never a guessed body. */
      apiFetch<{ profiles?: { characterId: string; gender: RecordedGender | null }[] }>(
        session, `/v1/projects/${session.projectId}/character-profiles`,
      ),
    ]);
    const genderBy = new Map<string, RecordedGender | null>(
      profiles.ok ? (profiles.body.profiles ?? []).map((p) => [p.characterId, p.gender]) : [],
    );

    const byCharacter = new Map<string, CharacterMeasurements>();
    for (const [index, row] of sizes.entries()) {
      const character = measured[index];
      if (row.ok && row.body.measurements !== null && character !== undefined) {
        byCharacter.set(character.id, row.body.measurements);
      }
    }
    // Who plays whom, matched by character id.
    const actorBy = new Map<string, { id: string; name: string }>();
    if (directory.ok) {
      for (const p of directory.body.performers) {
        for (const cast of p.castAs) actorBy.set(cast.characterId, { id: p.id, name: p.name });
      }
    }

    return {
      roster: result.body,
      rows: result.body.characters.map((c) => ({
        id: c.id,
        name: c.canonicalName,
        sceneCount: c.sceneCount,
        measurements: byCharacter.get(c.id) ?? null,
        actor: actorBy.get(c.id) ?? null,
        gender: genderBy.get(c.id) ?? null,
        build: c.bodyBuild ?? null,
        standing: standingOf(c),
      })),
      castingKnown: directory.ok,
      unreachable: false,
      families: directory.ok ? directory.body.families.length : null,
      savedActors: directory.ok ? directory.body.performers.filter((p) => p.savedSizes !== null).length : null,
    };
  } catch {
    return { ...none, unreachable: true };
  }
}

export default async function MeasurementsPage({
  searchParams,
}: {
  /**
   * `?height=165-170&unit=cm`: a band clicked on the Analytics tab.
   * `?tab=families|analytics`: the tabs' earlier addresses, redirected.
   */
  searchParams: Promise<{ height?: string; unit?: string; tab?: string }>;
}) {
  const tab = (await searchParams).tab;
  if (tab === 'families') redirect('/measurements/families');
  if (tab === 'analytics') redirect('/measurements/analytics');

  const [session, { roster, rows, castingKnown, unreachable, families, savedActors }, params] = await Promise.all([
    readSession(), load(), searchParams,
  ]);
  /* The tab's count is the count of people (lib/api.ts `countedAsCast`): a name only an earlier reading printed is
     listed on this page, marked, and not counted as one of them. */
  const counts = { characters: roster === null ? null : roster.characters.filter(countedAsCast).length, families };
  const heightBand = readHeightBand(params.height, params.unit);

  return (
    <PageShell
      active="sizes"
      title={<>Sizes <em>&amp; Measurements</em></>}
      crumb={roster?.projectTitle ?? 'no project loaded'}
    >
      {session === null ? (
        <>
          <SizesHeader active="characters" />
          <NoSession />
        </>
      ) : unreachable ? (
        <>
          <SizesHeader active="characters" />
          <ApiUnreachable what="an unmeasured cast and a failed request look identical in a table of blanks." />
        </>
      ) : roster === null || roster.characters.length === 0 ? (
        <>
          <SizesHeader active="characters" counts={counts} />
          <section className="panel panel--empty" data-testid="empty-measurements">
            <div className="panel__eyebrow">NO CAST YET</div>
            <h2 className="panel__headline">Upload a script first</h2>
            <p className="panel__detail">
              Measurements belong to characters, and the cast is read from the script by the
              parser. <Link className="link" href="/scene">Go to Scene Studio</Link> to attach
              one.
            </p>
          </section>
        </>
      ) : (
        <SizesCharacters
          rows={rows}
          castingKnown={castingKnown}
          projectTitle={roster.projectTitle}
          counts={counts}
          savedActors={savedActors}
          heightBand={heightBand}
        />
      )}

      {/*
        THE GLOSSARY SITS HERE, NOT ON /vendors. The data is measurement data,
        and this is the page somebody is already on when they need to know
        where a measurement is taken. It renders for a signed-in session
        whether or not a script exists: the vocabulary belongs to the
        production, not to a breakdown.
      */}
      {session === null ? null : <MeasurementGlossary />}
    </PageShell>
  );
}
