/**
 * Sizes & Measurements — the Characters tab: the whole cast at once.
 *
 * A table first, because the question this screen answers is comparative: who
 * has not been measured yet, and does anything look wrong next to everyone
 * else. Cards are one toggle away for reading one person at a time.
 *
 * Editing happens on the character's own page. A grid of eleven editable fields
 * across a whole cast is a spreadsheet, and a spreadsheet with no row locking is
 * where two assistants overwrite each other.
 *
 * The other tabs — Families, Analytics, Garment specifications — are separate
 * routes, so each can be bookmarked and reached with the back button.
 */
import Link from 'next/link';

import { PageShell } from '../../components/PageShell';
import { MeasurementGlossary } from '../../components/MeasurementGlossary';
import { SizesCharacters, type SizesRow } from '../../components/SizesCharacters';
import { SizesTabs } from '../../components/SizesTabs';
import { ApiUnreachable, NoSession } from '../../components/StatePanels';
import { apiFetch, readSession, unreadable } from '../../lib/proxy';
import type { Character, CharacterMeasurements } from '../../lib/api';
import type { Directory } from '../../lib/sizes';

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
}> {
  const session = await readSession();
  if (session === null) return { roster: null, rows: [], castingKnown: false, unreachable: false };

  try {
    const result = await apiFetch<Roster>(session, `/v1/projects/${session.projectId}/characters`);
    // A 500 IS NOT AN EMPTY ROSTER — see lib/proxy.ts `unreadable`.
    if (!result.ok) {
      return { roster: null, rows: [], castingKnown: false, unreachable: unreadable(result) };
    }

    const measured = result.body.characters.filter((c) => c.hasMeasurements);
    const [sizes, directory] = await Promise.all([
      Promise.all(measured.map((c) =>
        apiFetch<{ measurements: CharacterMeasurements | null }>(
          session, `/v1/characters/${c.id}/measurements?projectId=${session.projectId}`,
        ))),
      apiFetch<Directory>(session, '/v1/performers'),
    ]);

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
      })),
      castingKnown: directory.ok,
      unreachable: false,
    };
  } catch {
    return { roster: null, rows: [], castingKnown: false, unreachable: true };
  }
}

export default async function MeasurementsPage() {
  const session = await readSession();
  const { roster, rows, castingKnown, unreachable } = await load();

  return (
    <PageShell
      active="sizes"
      title={<>Sizes <em>&amp; Measurements</em></>}
      crumb={roster?.projectTitle ?? 'no project loaded'}
    >
      <SizesTabs active="characters" />
      {session === null ? (
        <NoSession />
      ) : unreachable ? (
        <ApiUnreachable what="an unmeasured cast and a failed request look identical in a table of blanks." />
      ) : roster === null || roster.characters.length === 0 ? (
        <section className="panel panel--empty" data-testid="empty-measurements">
          <div className="panel__eyebrow">NO CAST YET</div>
          <h2 className="panel__headline">Upload a script first</h2>
          <p className="panel__detail">
            Measurements belong to characters, and the cast is read from the script by the
            parser. <Link className="link" href="/scene">Go to Scene Studio</Link> to attach
            one.
          </p>
        </section>
      ) : (
        <SizesCharacters
          rows={rows}
          castingKnown={castingKnown}
          projectTitle={roster.projectTitle}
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
