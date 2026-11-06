/**
 * THE CHARACTERS TAB — who is measured, who is not, and who plays whom.
 *
 * Every figure is a count of rows the API returned: "7 of 12 measured", never a
 * bare 7, and never a sample number. The prototype's tiles ("18 characters, +3
 * this month", "142 saved measurements") were invented for the mockup; these
 * are the same tiles with this production's real counts in them.
 *
 * Lengths are stored in centimetres. "As recorded" shows each character in the
 * unit their measurer chose; cm and in show everyone in one unit. The choice is
 * a per-browser convenience and changes nothing that is stored.
 */
'use client';

import { useEffect, useMemo, useState } from 'react';

import type { CharacterMeasurements } from '../lib/api';
import { MEASUREMENT_FIELDS, SUMMARY_FIELD_KEYS } from '../lib/units';
import {
  downloadCsv, formatLength, readDisplayUnit, saveDisplayUnit, toCsv,
  type DisplayUnit,
} from '../lib/sizes';

export interface SizesRow {
  id: string;
  name: string;
  sceneCount: number;
  measurements: CharacterMeasurements | null;
  actor: { id: string; name: string } | null;
}

type Filter = 'all' | 'unmeasured' | 'measured';
type View = 'table' | 'cards';

const SUMMARY = MEASUREMENT_FIELDS.filter(
  (f) => (SUMMARY_FIELD_KEYS as readonly string[]).includes(f.key),
);

function unitFor(row: SizesRow, display: DisplayUnit): 'cm' | 'in' {
  if (display !== 'recorded') return display;
  return row.measurements?.preferredUnit ?? 'cm';
}

function valueOf(m: CharacterMeasurements | null, key: string): number | null {
  if (m === null) return null;
  const v = m[key as keyof CharacterMeasurements];
  return typeof v === 'number' ? v : null;
}

export function SizesCharacters({ rows, castingKnown, projectTitle }: {
  rows: SizesRow[];
  /** False when the actor directory could not be read: the Actor column then says so. */
  castingKnown: boolean;
  projectTitle: string;
}): React.ReactElement {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [view, setView] = useState<View>('table');
  // 'recorded' on the server and on first paint; the remembered choice is read
  // after hydration so the two renders agree.
  const [unit, setUnit] = useState<DisplayUnit>('recorded');
  useEffect(() => { setUnit(readDisplayUnit()); }, []);

  const total = rows.length;
  const measured = rows.filter((r) => r.measurements !== null).length;
  const linked = rows.filter((r) => r.actor !== null).length;

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rows.filter((r) => {
      if (filter === 'unmeasured' && r.measurements !== null) return false;
      if (filter === 'measured' && r.measurements === null) return false;
      if (q === '') return true;
      return r.name.toLowerCase().includes(q) || (r.actor?.name.toLowerCase().includes(q) ?? false);
    });
  }, [rows, query, filter]);

  const chooseUnit = (next: DisplayUnit): void => {
    setUnit(next);
    saveDisplayUnit(next);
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
        String(r.sceneCount),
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

  return (
    <div className="sizes-characters" data-testid="sizes-characters">
      <dl className="sizes-tiles">
        <div className="sizes-tiles__tile">
          <dt>Measured</dt>
          <dd>
            <span className="sizes-tiles__figure" data-testid="measured-count">
              {measured} of {total}
            </span>
          </dd>
        </div>
        <div className="sizes-tiles__tile">
          <dt>Still to measure</dt>
          <dd>
            <span className="sizes-tiles__figure" data-testid="unmeasured-count">{total - measured}</span>
            {total - measured > 0 ? (
              <button
                type="button"
                className="sizes-tiles__action"
                onClick={() => setFilter('unmeasured')}
                data-testid="show-unmeasured"
              >
                Show them
              </button>
            ) : <span className="sizes-tiles__done">Everyone is measured</span>}
          </dd>
        </div>
        <div className="sizes-tiles__tile">
          <dt>Linked to an actor</dt>
          <dd>
            <span className="sizes-tiles__figure" data-testid="linked-count">
              {castingKnown ? `${linked} of ${total}` : 'Unknown'}
            </span>
            <a className="sizes-tiles__action" href="/measurements/families">Families →</a>
          </dd>
        </div>
      </dl>

      <div className="sizes-toolbar" role="toolbar" aria-label="Show and export">
        <label className="sizes-toolbar__field">
          <span className="sizes-toolbar__label">Search</span>
          <input
            type="search"
            className="sizes-toolbar__input"
            placeholder="Character or actor"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            data-testid="sizes-search"
          />
        </label>
        <label className="sizes-toolbar__field">
          <span className="sizes-toolbar__label">Show</span>
          <select
            className="sizes-toolbar__select"
            value={filter}
            onChange={(e) => setFilter(e.target.value as Filter)}
            data-testid="sizes-filter"
          >
            <option value="all">Everyone</option>
            <option value="unmeasured">Not measured yet</option>
            <option value="measured">Measured</option>
          </select>
        </label>
        <label className="sizes-toolbar__field">
          <span className="sizes-toolbar__label">Units</span>
          <select
            className="sizes-toolbar__select"
            value={unit}
            onChange={(e) => chooseUnit(e.target.value as DisplayUnit)}
            data-testid="sizes-unit"
          >
            <option value="recorded">As recorded</option>
            <option value="cm">Centimetres</option>
            <option value="in">Inches</option>
          </select>
        </label>
        <div className="sizes-toolbar__views" role="group" aria-label="Layout">
          <button
            type="button"
            className={`sizes-toolbar__view${view === 'table' ? ' is-on' : ''}`}
            aria-pressed={view === 'table'}
            onClick={() => setView('table')}
            data-testid="sizes-view-table"
          >
            Table
          </button>
          <button
            type="button"
            className={`sizes-toolbar__view${view === 'cards' ? ' is-on' : ''}`}
            aria-pressed={view === 'cards'}
            onClick={() => setView('cards')}
            data-testid="sizes-view-cards"
          >
            Cards
          </button>
        </div>
        <button
          type="button"
          className="button button--ghost sizes-toolbar__export"
          onClick={exportCsv}
          disabled={shown.length === 0}
          data-testid="sizes-export"
        >
          Export CSV
        </button>
      </div>

      {!castingKnown ? (
        <p className="sizes-note" data-testid="casting-unknown">
          Who plays whom could not be loaded, so the Actor column is blank. Reload to try again.
        </p>
      ) : null}

      {shown.length === 0 ? (
        <section className="panel panel--empty" data-testid="sizes-no-match">
          <h2 className="panel__headline">No characters match</h2>
          <p className="panel__detail">
            {filter === 'unmeasured' ? 'Everyone shown here has been measured.' : 'Try another search.'}
          </p>
          <button
            type="button"
            className="button button--ghost"
            onClick={() => { setQuery(''); setFilter('all'); }}
          >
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
                    <td className="sizes__num">{row.sceneCount}</td>
                    <td className="sizes__actor">
                      {row.actor?.name ?? <span className="sizes__unset">—</span>}
                    </td>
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
                      <a className="link" href={`/characters/${row.id}`}>
                        {row.measurements === null ? 'Measure' : 'Edit'}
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
            return (
              <li key={row.id} className="sizes-card" data-testid="sizes-card" data-character={row.id}>
                <div className="sizes-card__head">
                  <h3 className="sizes-card__name">{row.name}</h3>
                  <span
                    className={`sizes-card__status${row.measurements === null ? ' is-missing' : ''}`}
                  >
                    {row.measurements === null ? 'Not measured' : 'Measured'}
                  </span>
                </div>
                <p className="sizes-card__meta">
                  {row.sceneCount} {row.sceneCount === 1 ? 'scene' : 'scenes'}
                  {row.actor !== null ? <> · played by {row.actor.name}</> : null}
                </p>
                {row.measurements === null ? null : (
                  <dl className="sizes-card__sizes">
                    {SUMMARY.map((field) => {
                      const value = valueOf(row.measurements, field.key);
                      return (
                        <div key={field.key} className="sizes-card__size">
                          <dt>{field.label}</dt>
                          <dd>{value === null ? '—' : `${formatLength(value, u)} ${u}`}</dd>
                        </div>
                      );
                    })}
                  </dl>
                )}
                <a className="link sizes-card__link" href={`/characters/${row.id}`}>
                  {row.measurements === null ? 'Measure' : 'Edit measurements'} →
                </a>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
