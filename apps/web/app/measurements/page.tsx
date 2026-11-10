/**
 * Sizes & Measurements — the whole cast at once, in three tabs: Characters,
 * Families and Analytics (the teacher's reference design names all three),
 * beside the existing Garment specs.
 *
 * ── FAMILIES IS A STATED REFUSAL, NOT A MOCK ──
 *
 * A family is a saved measurement profile for actors who return across
 * productions. That needs an actor record and a family record, and neither
 * table exists on this branch — characters are what the parser finds, and an
 * actor is a person who plays one. So the tab says what it will hold and why
 * it is empty, rather than rendering invented families. Inventing them is the
 * prototype's `Sizes & Measurements 18`, which design/README.md records.
 *
 * ── ANALYTICS COUNTS WHAT IS RECORDED, AND SAYS OF HOW MANY ──
 *
 * Every figure is computed from the measurements on this page's own read, and
 * every count carries its denominator ("4 of 6 measured"). A character with no
 * value for a field is left out of that field and the count says so; a blank
 * is never a zero.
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
import { MEASUREMENT_FIELDS, SUMMARY_FIELD_KEYS, toDisplay, type MeasurementUnit } from '../../lib/units';
import { SizesTabs, type SizesTab } from '../../components/SizesTabs';
import { SizesCsvButton, type CsvRow } from '../../components/SizesCsvButton';
import { SizesAnalytics } from '../../components/SizesAnalytics';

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

/** The display unit: each character's own (null), or one chosen for the page. */
function unitOf(raw: unknown): MeasurementUnit | null {
  return raw === 'cm' || raw === 'in' ? raw : null;
}

export default async function MeasurementsPage(
  { searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> },
) {
  const session = await readSession();
  const params = await searchParams;
  const tab: SizesTab = params['tab'] === 'families' || params['tab'] === 'analytics' ? params['tab'] : 'characters';
  const chosenUnit = unitOf(params['unit']);
  const { roster, measurements, unreachable } = await load();

  const measuredCount = roster?.characters.filter((c) => c.hasMeasurements).length ?? 0;
  const total = roster?.characters.length ?? 0;

  const csvColumns = MEASUREMENT_FIELDS.map((f) => [f.key, f.key.replace(/Cm$/, '_cm').replace(/Kg$/, '_kg')
    .replace(/([A-Z])/g, '_$1').toLowerCase()] as const);
  const csvRows: CsvRow[] = (roster?.characters ?? []).map((c) => {
    const m = measurements.get(c.id) ?? null;
    return {
      name: c.canonicalName,
      scenes: c.sceneCount,
      measured: c.hasMeasurements,
      values: Object.fromEntries(MEASUREMENT_FIELDS.map((f) => [
        f.key, m === null ? null : ((m[f.key as keyof CharacterMeasurements] as number | null) ?? null),
      ])),
      bodyType: m?.bodyType ?? null,
      shoeSize: m?.shoeSize ?? null,
    };
  });

  const unitLink = (u: MeasurementUnit | null): string => {
    const q = new URLSearchParams();
    if (tab !== 'characters') q.set('tab', tab);
    if (u !== null) q.set('unit', u);
    const qs = q.toString();
    return qs === '' ? '/measurements' : `/measurements?${qs}`;
  };
  const hasCast = session !== null && !unreachable && roster !== null && roster.characters.length > 0;

  return (
    <PageShell
      active="sizes"
      title={<>Sizes <em>&amp; Measurements</em></>}
      crumb={<>{roster?.projectTitle ?? 'no project loaded'}
            {' · '}
            <Link className="link" href="/measurements/specs">Garment specifications →</Link></>}
      action={hasCast && tab === 'characters' ? (
        <SizesCsvButton rows={csvRows} columns={csvColumns} filename="cast-measurements.csv" />
      ) : undefined}
    >
      {session === null ? null : (
        <div className="sizestabs__bar">
          <SizesTabs current={tab} unitQuery={chosenUnit === null ? '' : `unit=${chosenUnit}`} />
          {tab === 'families' ? null : (
            <div className="sizestabs__unit" role="group" aria-label="Show lengths in" data-testid="sizes-unit">
              <span className="sizestabs__unit-label">Lengths in</span>
              {([[null, 'As entered'], ['cm', 'cm'], ['in', 'in']] as const).map(([u, label]) => (
                <Link
                  key={label}
                  href={unitLink(u)}
                  className={`sizestabs__unit-option${chosenUnit === u ? ' is-active' : ''}`}
                  aria-current={chosenUnit === u ? 'true' : undefined}
                  data-testid={`sizes-unit-${u ?? 'entered'}`}
                >
                  {label}
                </Link>
              ))}
            </div>
          )}
        </div>
      )}

      {session !== null && tab === 'families' ? (
        <section className="panel panel--empty" data-testid="sizes-families">
          <div className="panel__eyebrow">FAMILIES · NOT BUILT YET</div>
          <h2 className="panel__headline">Saved sizes for actors who come back</h2>
          <p className="panel__detail">
            A family is a group of actors whose measurements you keep between productions — a
            family cast together, a background pool, a series regular — so their sizes are there
            the next time without measuring again.
          </p>
          <p className="panel__detail">
            <b>There are none here because this app does not store actors yet.</b> Measurements
            today belong to a character in one production. Families need a record of the actor
            behind the character, and that is not built. Nothing on this tab is a placeholder for
            data that exists.
          </p>
          <p className="panel__detail">
            Until then, record sizes on each character: <Link className="link" href="/measurements">open
            the Characters tab</Link>.
          </p>
        </section>
      ) : null}

      {session !== null && tab === 'analytics' ? (
        unreachable ? (
          <ApiUnreachable what="a chart of a failed request would read as a cast with no measurements." />
        ) : (
          <SizesAnalytics
            unit={chosenUnit ?? 'cm'}
            unitWasChosen={chosenUnit !== null}
            total={total}
            measured={[...measurements.values()]}
          />
        )
      ) : null}

      {tab !== 'characters' ? null : session === null ? (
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
          <dl className="sizestabs__tiles" data-testid="sizes-tiles">
            <div className="sizestabs__tile">
              <dt>Characters</dt>
              <dd data-testid="sizes-tile-total">{total}</dd>
              <span className="sizestabs__tile-note">speaking, found by the parser</span>
            </div>
            <div className="sizestabs__tile">
              <dt>Measured</dt>
              <dd data-testid="sizes-tile-measured">{measuredCount} <small>of {total}</small></dd>
              <span className="sizestabs__tile-note">have at least one measurement</span>
            </div>
            <div className="sizestabs__tile">
              <dt>Still to measure</dt>
              <dd data-testid="sizes-tile-todo">{total - measuredCount} <small>of {total}</small></dd>
              <span className="sizestabs__tile-note">no measurement recorded yet</span>
            </div>
          </dl>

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
                  const shown: MeasurementUnit = chosenUnit ?? m?.preferredUnit ?? 'cm';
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
                                {toDisplay(value, shown, field.kind)}
                                <span className="sizes__unit">
                                  {field.kind === 'weight' ? 'kg' : shown}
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
                          {/* The name is in the visible label, not only in the
                              accessible one: "Measure BENNO" says the same
                              thing to every reader. */}
                          {character.hasMeasurements ? 'Edit' : 'Measure'} {character.canonicalName}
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
      {session === null || tab !== 'characters' ? null : <MeasurementGlossary />}
    </PageShell>
  );
}
