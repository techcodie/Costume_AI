/**
 * Sizes & Measurements — the whole cast at once.
 *
 * A table rather than the roster's cards, because the question this screen
 * answers is comparative: who has not been measured yet, and does anything look
 * wrong next to everyone else. Cards make you read one character at a time.
 *
 * Editing happens on the character's own page. A grid of eleven editable fields
 * across a whole cast is a spreadsheet, and a spreadsheet with no row locking is
 * where two assistants overwrite each other.
 */
import Link from 'next/link';

import { PageShell } from '../../components/PageShell';
import { MeasurementGlossary } from '../../components/MeasurementGlossary';
import { ApiUnreachable, NoSession } from '../../components/StatePanels';
import { apiFetch, readSession, unreadable } from '../../lib/proxy';
import type { Character, CharacterMeasurements } from '../../lib/api';
import { MEASUREMENT_FIELDS, SUMMARY_FIELD_KEYS, toDisplay } from '../../lib/units';

export const dynamic = 'force-dynamic';

interface Roster {
  projectId: string;
  projectTitle: string;
  characters: Character[];
}

/**
 * The roster, plus the measurements of everyone who has any.
 *
 * The roster endpoint reports only WHETHER a character is measured — a boolean,
 * so the cards do not carry eleven unused numbers each. This screen needs the
 * numbers, so it fetches them for the measured characters only. On a cast of
 * tens that is a handful of small reads; the alternative is a bulk endpoint
 * that exists for one caller.
 */
async function load(): Promise<{
  roster: Roster | null;
  measurements: Map<string, CharacterMeasurements>;
  unreachable: boolean;
}> {
  const session = await readSession();
  const empty = new Map<string, CharacterMeasurements>();
  if (session === null) return { roster: null, measurements: empty, unreachable: false };

  try {
    const result = await apiFetch<Roster>(session, `/v1/projects/${session.projectId}/characters`);
    // A 500 IS NOT AN EMPTY ROSTER — see lib/proxy.ts `unreadable`. The
    // "N of M measured" count below inherits this: an unread roster would
    // report "0 of 0 measured", which is a claim about the production.
    if (!result.ok) {
      return { roster: null, measurements: empty, unreachable: unreadable(result) };
    }

    const measured = result.body.characters.filter((c) => c.hasMeasurements);
    const rows = await Promise.all(measured.map((c) =>
      apiFetch<{ measurements: CharacterMeasurements | null }>(
        session, `/v1/characters/${c.id}/measurements?projectId=${session.projectId}`,
      )));

    const measurements = new Map<string, CharacterMeasurements>();
    for (const [index, row] of rows.entries()) {
      const character = measured[index];
      if (row.ok && row.body.measurements !== null && character !== undefined) {
        measurements.set(character.id, row.body.measurements);
      }
    }
    return { roster: result.body, measurements, unreachable: false };
  } catch {
    return { roster: null, measurements: empty, unreachable: true };
  }
}

const SUMMARY_FIELDS = MEASUREMENT_FIELDS.filter(
  (f) => (SUMMARY_FIELD_KEYS as readonly string[]).includes(f.key),
);

export default async function MeasurementsPage() {
  const session = await readSession();
  const { roster, measurements, unreachable } = await load();

  const measuredCount = roster?.characters.filter((c) => c.hasMeasurements).length ?? 0;

  return (
    <PageShell
      active="sizes"
      title={<>Sizes <em>&amp; Measurements</em></>}
      crumb={<>{roster?.projectTitle ?? 'no project loaded'}
            {' · '}
            <Link className="link" href="/measurements/specs">Garment specifications →</Link></>}
    >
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
        <>
          <div className="sheet-bar">
            <span className="sheet-bar__label">MEASUREMENT STATUS</span>
            <span className="sheet-bar__count" data-testid="measured-count">
              {measuredCount} of {roster.characters.length} measured
            </span>
            <span className="sheet-bar__rule" />
          </div>

          <div className="table-wrap">
            <table className="sizes" data-testid="sizes-table">
              <thead>
                <tr>
                  <th scope="col">Character</th>
                  <th scope="col">Scenes</th>
                  {SUMMARY_FIELDS.map((field) => (
                    <th key={field.key} scope="col">{field.label}</th>
                  ))}
                  <th scope="col">Body type</th>
                  <th scope="col">Shoe</th>
                  <th scope="col"><span className="visually-hidden">Edit</span></th>
                </tr>
              </thead>
              <tbody>
                {roster.characters.map((character) => {
                  const m = measurements.get(character.id) ?? null;
                  return (
                    <tr key={character.id} data-testid="sizes-row">
                      <th scope="row" className="sizes__name">{character.canonicalName}</th>
                      <td className="sizes__num">{character.sceneCount}</td>
                      {SUMMARY_FIELDS.map((field) => {
                        const value = m === null
                          ? null
                          : (m[field.key as keyof CharacterMeasurements] as number | null);
                        return (
                          <td key={field.key} className="sizes__num">
                            {/* Every stored value is centimetres. This table
                                shows the character's OWN preferred unit, so a
                                designer who works in inches reads inches
                                without anything being stored twice. */}
                            {value === null || value === undefined ? (
                              <span className="sizes__unset">—</span>
                            ) : (
                              <>
                                {toDisplay(value, m?.preferredUnit ?? 'cm', field.kind)}
                                <span className="sizes__unit">
                                  {field.kind === 'weight' ? 'kg' : (m?.preferredUnit ?? 'cm')}
                                </span>
                              </>
                            )}
                          </td>
                        );
                      })}
                      <td>{m?.bodyType ?? <span className="sizes__unset">—</span>}</td>
                      <td>{m?.shoeSize ?? <span className="sizes__unset">—</span>}</td>
                      <td className="sizes__action">
                        <Link className="link" href={`/characters/${character.id}`}>
                          {character.hasMeasurements ? 'Edit' : 'Measure'}
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}

      {/*
        THE GLOSSARY SITS HERE, NOT ON /vendors.
        The prototype puts it inside the Tailor Network workspace, which is a
        fair guess about who argues about it — but the data is measurement
        data, it is created on a specification, and this is the page somebody
        is already on when they need to know where a measurement is taken.
        Departing from the prototype's placement rather than its content.

        It renders for a signed-in session whether or not a script exists:
        the vocabulary belongs to the production, not to a breakdown.
      */}
      {session === null ? null : <MeasurementGlossary />}
    </PageShell>
  );
}
