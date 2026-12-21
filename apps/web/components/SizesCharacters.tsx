/**
 * THE CHARACTERS TAB — who is measured, who is not, and who plays whom.
 *
 * Laid out as the approved prototype's Sizes & Measurements page: actions in
 * the header, four figure tiles, then a card per character with a figure, the
 * six working measurements and height, weight and shoe. A table is one click
 * away for comparing the whole cast at once; the choice is remembered.
 *
 * ── WHAT THE PROTOTYPE'S CARD HAD THAT THIS ONE DOES NOT ──
 *
 * Stock photographs, Instagram handles, phone numbers and follower counts, and
 * "+3 this month" tiles. A photograph of somebody is not this actor; contact
 * details are theirs to give, not this page's to collect; and every figure here
 * is a count of rows the API returned — "5 of 8 measured", never a bare 5.
 *
 * Lengths are stored in centimetres. "As recorded" shows each character in the
 * unit their measurer chose; cm·kg and in·lb show everyone in one system. The
 * choice is a per-browser convenience and changes nothing that is stored.
 */
'use client';

import { useEffect, useMemo, useState } from 'react';

import { EARLIER_ONLY, type CharacterMeasurements, type Standing } from '../lib/api';
import type { FigureBuild } from '../lib/body-figure';
import { recordsMeasurement } from '../lib/measured';
import { numbersOf, type RecordedGender } from '../lib/body-view';
import { MEASUREMENT_FIELDS, SUMMARY_FIELD_KEYS } from '../lib/units';
import { BodyMini } from './body/BodyMini';
import {
  bandLabel, downloadCsv, formatLength, inBand, initials, readDisplayUnit, saveDisplayUnit, toCsv,
  type DisplayUnit, type HeightBand,
} from '../lib/sizes';
import { EarlierReading } from './EarlierReading';
import { SizesHeader, type SizesCounts } from './SizesTabs';
import { hrefFor } from '../lib/entities';

export interface SizesRow {
  id: string;
  name: string;
  sceneCount: number;
  measurements: CharacterMeasurements | null;
  actor: { id: string; name: string } | null;
  /** The recorded gender, which picks the build until one is chosen (D48). */
  gender: RecordedGender | null;
  /**
   * The body a person chose for this character (0131 `build`), from the
   * roster — present even when nothing is measured, because choosing the
   * stand-in is not measuring.
   */
  build: FigureBuild | null;
  /**
   * Where the row stands against the script as it reads now (lib/api.ts `standingOf`). LEFT BEHIND is a name only an
   * earlier reading put in the cast: kept and listed — a person may have measured it — marked so on its card, and not
   * counted among the characters.
   */
  standing: Standing;
}

/** `earlier`: only the names an earlier reading of the script put in the cast; every other filter is the script's characters. */
type Filter = 'all' | 'unmeasured' | 'measured' | 'earlier';
type View = 'cards' | 'table';

const VIEW_KEY = 'costume.sizes.view';

const SUMMARY = MEASUREMENT_FIELDS.filter(
  (f) => (SUMMARY_FIELD_KEYS as readonly string[]).includes(f.key),
);

/** The card's six working measurements, top of the body to the bottom. */
const CARD_FIELDS: { key: keyof CharacterMeasurements; label: string }[] = [
  { key: 'chestCm', label: 'Chest' },
  { key: 'waistCm', label: 'Waist' },
  { key: 'shoulderWidthCm', label: 'Shoulder' },
  { key: 'sleeveLengthCm', label: 'Sleeve' },
  { key: 'hipsCm', label: 'Hips' },
  { key: 'inseamCm', label: 'Inseam' },
];

function unitFor(row: SizesRow, display: DisplayUnit): 'cm' | 'in' {
  if (display !== 'recorded') return display;
  return row.measurements?.preferredUnit ?? 'cm';
}

function valueOf(m: CharacterMeasurements | null, key: string): number | null {
  if (m === null) return null;
  const v = m[key as keyof CharacterMeasurements];
  return typeof v === 'number' ? v : null;
}

/** 178 cm, or 5′ 10″ — the way each system writes a height. */
function formatHeight(cm: number | null, unit: 'cm' | 'in'): string {
  if (cm === null) return '—';
  if (unit === 'cm') return `${formatLength(cm, 'cm')} cm`;
  const inches = Math.round(cm / 2.54);
  return `${Math.floor(inches / 12)}′ ${inches % 12}″`;
}

/** Weight is stored in kilograms; in·lb shows pounds. */
function formatWeight(kg: number | null, unit: 'cm' | 'in'): string {
  if (kg === null) return '—';
  return unit === 'in' ? `${Math.round(kg * 2.20462)} lb` : `${Math.round(kg * 10) / 10} kg`;
}

function readView(): View {
  try {
    return window.localStorage.getItem(VIEW_KEY) === 'table' ? 'table' : 'cards';
  } catch {
    return 'cards';
  }
}

function saveView(view: View): void {
  try { window.localStorage.setItem(VIEW_KEY, view); } catch { /* the choice is only a convenience */ }
}

/**
 * THE CARD'S FIGURE IS THE PERSON'S OWN BODY (Update 5, Prompt 14c): drawn by
 * `drawBody` from this character's numbers on their build, 120px tall. It used
 * to be one stick figure for everybody. An unmeasured character shows the
 * dashed outline labelled "Not measured", never a figure.
 */
function Figure({ row, unit }: { row: SizesRow; unit: 'cm' | 'in' }): React.ReactElement {
  return (
    <BodyMini
      numbers={numbersOf(row.measurements)}
      storedBuild={row.measurements?.build ?? row.build}
      gender={row.gender}
      unit={unit}
      chooseHref={hrefFor('character', row.id, { view: 'measurements' })}
    />
  );
}

export function SizesCharacters({ rows, castingKnown, projectTitle, counts, savedActors, heightBand }: {
  rows: SizesRow[];
  /** False when the actor directory could not be read: the actor lines then say so. */
  castingKnown: boolean;
  projectTitle: string;
  counts: SizesCounts;
  /** Actors with saved sizes, from the directory; null when it could not be read. */
  savedActors: number | null;
  /** A height band clicked on the Analytics tab, or null. */
  heightBand: HeightBand | null;
}): React.ReactElement {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [band, setBand] = useState<HeightBand | null>(heightBand);
  // The server and the first paint agree on the defaults; remembered choices
  // are read after hydration.
  const [view, setView] = useState<View>('cards');
  const [unit, setUnit] = useState<DisplayUnit>('recorded');
  useEffect(() => { setUnit(readDisplayUnit()); setView(readView()); }, []);

  /* THE COUNT OF PEOPLE IS THE SCRIPT'S, as Scene Studio's. The names only an earlier reading printed are counted
     apart, said beside it, and one click from their cards. A production with no reading has nothing to count
     against, and says so instead. A body chosen for someone is not a measurement (lib/measured.ts). */
  const cast = rows.filter((r) => r.standing !== 'left-behind');
  const earlier = rows.length - cast.length;
  const unread = cast.some((r) => r.standing === 'unread');
  const total = cast.length;
  const measured = cast.filter((r) => recordsMeasurement(r.measurements)).length;
  const linked = cast.filter((r) => r.actor !== null).length;

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rows.filter((r) => {
      if ((filter === 'earlier') !== (r.standing === 'left-behind')) return false;
      if (filter === 'unmeasured' && recordsMeasurement(r.measurements)) return false;
      if (filter === 'measured' && !recordsMeasurement(r.measurements)) return false;
      if (band !== null) {
        const height = r.measurements?.heightCm ?? null;
        if (height === null || !inBand(height, band, band.unit)) return false;
      }
      if (q === '') return true;
      return r.name.toLowerCase().includes(q) || (r.actor?.name.toLowerCase().includes(q) ?? false);
    });
  }, [rows, query, filter, band]);

  const chooseUnit = (next: DisplayUnit): void => { setUnit(next); saveDisplayUnit(next); };
  const chooseView = (next: View): void => { setView(next); saveView(next); };
  /** Drop the height band, and its query string, so a reload does not bring it back. */
  const clearBand = (): void => {
    setBand(null);
    try { window.history.replaceState(null, '', '/measurements'); } catch { /* the filter is already off */ }
  };

  const exportCsv = (): void => {
    const header = [
      'Character', 'Scenes', 'Actor',
      ...SUMMARY.map((f) => `${f.label}`), 'Unit', 'Body type', 'Shoe size', 'Measured',
    ];
    const body = shown.map((r) => {
      const u = unitFor(r, unit);
      return [
        r.name,
        r.standing === 'left-behind' ? EARLIER_ONLY : String(r.sceneCount),
        r.actor?.name ?? '',
        ...SUMMARY.map((f) => formatLength(valueOf(r.measurements, f.key), u)),
        r.measurements === null ? '' : u,
        r.measurements?.bodyType ?? '',
        r.measurements?.shoeSize ?? '',
        r.measurements === null ? 'no' : 'yes',
      ];
    });
    const safe = projectTitle.replace(/[^\p{L}\p{N} _-]+/gu, '').trim() || 'production';
    downloadCsv(`${safe} - sizes.csv`, toCsv([header, ...body]));
  };

  const actions = (
    <>
      <div className="sizes-seg" role="group" aria-label="Units">
        {([['recorded', 'As recorded'], ['cm', 'cm · kg'], ['in', 'in · lb']] as const).map(([key, label]) => (
          <button key={key} type="button" className={`sizes-seg__option${unit === key ? ' is-on' : ''}`}
            aria-pressed={unit === key} onClick={() => chooseUnit(key)} data-testid={`sizes-unit-${key}`}>
            {label}
          </button>
        ))}
      </div>
      <button type="button" className="button button--ghost" onClick={exportCsv}
        disabled={shown.length === 0} data-testid="sizes-export">
        Export CSV
      </button>
    </>
  );

  return (
    <div className="sizes-characters" data-testid="sizes-characters">
      <SizesHeader active="characters" counts={counts} actions={actions} />

      <dl className="sizes-tiles">
        <div className="sizes-tiles__tile sizes-tiles__tile--ink">
          <dt>Total characters</dt>
          <dd>
            <span className="sizes-tiles__figure" data-testid="cast-count">{total}</span>
            <span className="sizes-tiles__sub">{unread ? 'on this production’s roster' : 'in the script as it reads now'}</span>
            {earlier > 0 ? (
              <span className="sizes-tiles__sub" data-testid="cast-earlier">
                + <span data-testid="cast-earlier-count">{earlier}</span> {EARLIER_ONLY} ·{' '}
                <button type="button" className="sizes-tiles__action" onClick={() => setFilter('earlier')}
                  data-testid="show-earlier">show {earlier === 1 ? 'it' : 'them'}</button>
              </span>
            ) : null}
          </dd>
        </div>
        <div className="sizes-tiles__tile sizes-tiles__tile--good">
          <dt>Measured</dt>
          <dd>
            <span className="sizes-tiles__figure" data-testid="measured-count">{measured} of {total}</span>
            {total - measured > 0 ? (
              <span className="sizes-tiles__sub">
                <span data-testid="unmeasured-count">{total - measured}</span> still to measure ·{' '}
                <button type="button" className="sizes-tiles__action" onClick={() => setFilter('unmeasured')}
                  data-testid="show-unmeasured">show them</button>
              </span>
            ) : <span className="sizes-tiles__sub">everyone is measured</span>}
          </dd>
        </div>
        <div className="sizes-tiles__tile sizes-tiles__tile--accent">
          <dt>Linked actor</dt>
          <dd>
            <span className="sizes-tiles__figure" data-testid="linked-count">
              {castingKnown ? `${linked} of ${total}` : 'Unknown'}
            </span>
            <span className="sizes-tiles__sub">link actors on each character&rsquo;s page</span>
          </dd>
        </div>
        <div className="sizes-tiles__tile sizes-tiles__tile--muted">
          <dt>Saved measurements</dt>
          <dd>
            <span className="sizes-tiles__figure" data-testid="saved-actors">{savedActors ?? 'Unknown'}</span>
            <span className="sizes-tiles__sub">
              {savedActors === null ? 'the actor list could not be read' : (
                <>actors{typeof counts.families === 'number' ? ` across ${counts.families} ${counts.families === 1 ? 'family' : 'families'}` : ''} ·{' '}
                  <a className="sizes-tiles__action" href="/measurements/families">Families →</a></>
              )}
            </span>
          </dd>
        </div>
      </dl>

      <div className="sizes-filters" role="toolbar" aria-label="Find and show">
        <label className="sizes-filters__search">
          <span className="visually-hidden">Search characters or actors</span>
          <input type="search" className="sizes-toolbar__input" placeholder="Search a character or actor"
            value={query} onChange={(e) => setQuery(e.target.value)} data-testid="sizes-search" />
        </label>
        <label className="sizes-filters__field">
          <span className="sizes-toolbar__label">Show</span>
          <select className="sizes-toolbar__select" value={filter}
            onChange={(e) => setFilter(e.target.value as Filter)} data-testid="sizes-filter">
            <option value="all">Every character</option>
            <option value="unmeasured">Not measured yet</option>
            <option value="measured">Measured</option>
            {earlier > 0 || filter === 'earlier' ? <option value="earlier">Only in an earlier reading ({earlier})</option> : null}
          </select>
        </label>
        {band !== null ? (
          <button type="button" className="sizes-filters__chip" onClick={clearBand} data-testid="sizes-height-filter">
            Height {bandLabel(band, band.unit)}
            <span aria-hidden="true">×</span>
            <span className="visually-hidden"> — show every height</span>
          </button>
        ) : null}
        <div className="sizes-seg sizes-filters__views" role="group" aria-label="Layout">
          {(['cards', 'table'] as const).map((v) => (
            <button key={v} type="button" className={`sizes-seg__option${view === v ? ' is-on' : ''}`}
              aria-pressed={view === v} onClick={() => chooseView(v)} data-testid={`sizes-view-${v}`}>
              {v === 'cards' ? 'Cards' : 'Table'}
            </button>
          ))}
        </div>
      </div>

      {!castingKnown ? (
        <p className="sizes-note" data-testid="casting-unknown">
          Who plays whom could not be loaded, so the actor lines are blank. Reload to try again.
        </p>
      ) : null}

      {shown.length === 0 ? (
        <section className="panel panel--empty" data-testid="sizes-no-match">
          <h2 className="panel__headline">No characters match</h2>
          <p className="panel__detail">
            {band !== null
              ? `Nobody shown here has a height in ${bandLabel(band, band.unit)}.`
              : filter === 'unmeasured' ? 'Everyone shown here has been measured.' : 'Try another search.'}
          </p>
          <button type="button" className="button button--ghost" onClick={() => { setQuery(''); setFilter('all'); clearBand(); }}>
            Show everyone
          </button>
        </section>
      ) : view === 'table' ? (
        <div className="table-wrap">
          <table className="sizes" data-testid="sizes-table">
            <thead>
              <tr>
                <th scope="col">Character</th>
                <th scope="col">Scenes</th>
                <th scope="col">Actor</th>
                {SUMMARY.map((field) => <th key={field.key} scope="col">{field.label}</th>)}
                <th scope="col">Body type</th>
                <th scope="col">Shoe</th>
                <th scope="col"><span className="visually-hidden">Edit</span></th>
              </tr>
            </thead>
            <tbody>
              {shown.map((row) => {
                const u = unitFor(row, unit);
                return (
                  <tr key={row.id} data-testid="sizes-row" data-character={row.id}>
                    <th scope="row" className="sizes__name">{row.name}</th>
                    <td className="sizes__num">{row.standing === 'left-behind' ? <EarlierReading /> : row.sceneCount}</td>
                    <td className="sizes__actor">{row.actor?.name ?? <span className="sizes__unset">—</span>}</td>
                    {SUMMARY.map((field) => {
                      const value = valueOf(row.measurements, field.key);
                      return (
                        <td key={field.key} className="sizes__num">
                          {value === null ? <span className="sizes__unset">—</span> : (
                            <>
                              {formatLength(value, u)}
                              <span className="sizes__unit">{u}</span>
                            </>
                          )}
                        </td>
                      );
                    })}
                    <td>{row.measurements?.bodyType ?? <span className="sizes__unset">—</span>}</td>
                    <td>{row.measurements?.shoeSize ?? <span className="sizes__unset">—</span>}</td>
                    <td className="sizes__action">
                      <a className="link" href={hrefFor('character', row.id)}>
                        {/* The name is in the visible label, not only in an
                            accessible one: "Measure BENNO" says the same thing
                            to every reader, and a column of bare "Measure"
                            links is a list of identical names to a screen
                            reader. */}
                        {row.measurements === null ? 'Measure' : 'Edit'} {row.name}
                      </a>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <ul className="sizes-cards" data-testid="sizes-cards">
          {shown.map((row) => {
            const u = unitFor(row, unit);
            const m = row.measurements;
            return (
              <li key={row.id} className={`sizes-card${m === null ? ' is-unmeasured' : ''}`}
                data-testid="sizes-card" data-character={row.id}>
                <div className="sizes-card__head">
                  <span className="sizes-card__avatar" aria-hidden="true">{initials(row.name)}</span>
                  <div className="sizes-card__who">
                    <h3 className="sizes-card__name" title={row.name}>{row.name}</h3>
                    <p className="sizes-card__meta">
                      {row.standing === 'left-behind'
                        ? <EarlierReading />
                        : <>{row.sceneCount} {row.sceneCount === 1 ? 'scene' : 'scenes'}</>}
                      {' · '}
                      {row.actor !== null ? <>played by <b>{row.actor.name}</b></> : 'no actor linked'}
                    </p>
                  </div>
                  <span className={`sizes-card__status${m === null ? ' is-missing' : ''}`}>
                    {m === null ? 'Not measured' : 'Measured'}
                  </span>
                </div>

                {m === null ? (
                  /* Nothing to lay out yet: a grid of eleven dashes reads as a
                     form somebody forgot to fill, so the card says what to do. */
                  <div className="sizes-card__body sizes-card__body--empty">
                    <div className="sizes-card__figure"><Figure row={row} unit={u} /></div>
                    <p className="sizes-card__todo">
                      No sizes yet. Take them on {row.name}&rsquo;s page
                      {row.actor !== null ? <>, or copy {row.actor.name}&rsquo;s saved sizes there</> : null}.
                    </p>
                  </div>
                ) : (
                  <>
                    <div className="sizes-card__body">
                      <div className="sizes-card__figure">
                        <Figure row={row} unit={u} />
                        <span className="sizes-card__height-label">{formatHeight(valueOf(m, 'heightCm'), u)}</span>
                      </div>
                      <dl className="sizes-card__grid">
                        {CARD_FIELDS.map((field) => {
                          const value = valueOf(m, field.key);
                          return (
                            <div key={field.key} className="sizes-card__cell">
                              <dt>{field.label}</dt>
                              <dd>{value === null ? <span className="sizes__unset">—</span> : (
                                <>{formatLength(value, u)}<span className="sizes__unit">{u}</span></>
                              )}</dd>
                            </div>
                          );
                        })}
                      </dl>
                    </div>

                    <dl className="sizes-card__totals">
                      <div className="sizes-card__total"><dt>Height</dt><dd>{formatHeight(valueOf(m, 'heightCm'), u)}</dd></div>
                      <div className="sizes-card__total"><dt>Weight</dt><dd>{formatWeight(valueOf(m, 'weightKg'), u)}</dd></div>
                      <div className="sizes-card__total"><dt>Shoe</dt><dd>{m.shoeSize ?? '—'}</dd></div>
                    </dl>
                  </>
                )}

                <a className={`button sizes-card__action${m === null ? '' : ' button--ghost'}`} href={hrefFor('character', row.id)} title={m === null ? `Measure ${row.name}` : `Edit ${row.name}’s sizes`}>
                  {m === null ? `Measure ${row.name}` : `Edit ${row.name}’s sizes`}
                </a>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
