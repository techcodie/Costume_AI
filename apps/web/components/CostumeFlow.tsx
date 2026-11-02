/**
 * COSTUME FLOW — every character, every scene, and the costume in each cell.
 *
 * The prototype's "Shot Flow" tab, rebuilt around what a script holds. See
 * lib/costume-flow.ts for where every fact comes from; this file only draws
 * them. A row is a character, a column is a scene in script order, and a
 * filled cell is a costume — numbered per character, OUR numbering, said as
 * ours — with a thread where the same costume carries on between scenes.
 *
 * ── WHAT A CELL CAN AND CANNOT SAY ──
 *
 * A filled cell: they have a cue here, in costume N. An empty cell: they have
 * NO CUE here — which is not the same as not being in the scene, and the page
 * says so above the grid rather than letting a blank read as an absence.
 * Heard-only scenes (every cue V.O.) are drawn hollow: nobody dresses a voice.
 *
 * ── EVERY CELL GOES SOMEWHERE ──
 *
 * A costume cell opens Scene Studio at that scene, narrowed to that person
 * with their lines marked; a name opens their script; a scene number opens the
 * scene. The chart is an index into the breakdown, not a second copy of it.
 */
'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';

import { HeadingFraction, type BreakdownExport } from '../lib/breakdown-export';
import {
  changeWhy,
  type CostumeFlowModel, type FlowBand, type FlowCell, type FlowChange, type FlowColumn, type FlowRow,
} from '../lib/costume-flow';

/** Costume colours cycle through this many tones (globals.css, `data-tone`). */
const TONES = 6;
const toneOf = (ordinal: number): number => ((ordinal - 1) % TONES) + 1;

/**
 * A story day never stands alone (docs/story-day.md §8(b)), but a one-scene band
 * is one column wide and "observed" does not fit in it. So the band says it in
 * the shortest form that is still a word; its title and accessible name carry
 * the whole one.
 */
const PROVENANCE_IN_ONE_COLUMN: Record<string, string> = {
  observed: 'obs.',
  assumed: 'asm.',
  'set by a person': 'set',
};

function DayBand({ band, odd, starts }: { band: FlowBand; odd: boolean; starts: boolean }): React.ReactElement {
  const words = band.provenance === null ? band.label : `${band.label}, ${band.provenance}`;
  return (
    <th
      scope="colgroup"
      colSpan={band.span}
      className={
        'costume-flow__day'
        + `${odd ? ' is-odd' : ''}${starts ? ' is-start' : ''}${band.span === 1 ? ' is-narrow' : ''}`
      }
      data-testid="flow-day"
      data-day={band.index ?? ''}
      data-provenance={band.provenance ?? ''}
      title={words}
      aria-label={words}
    >
      <span className="costume-flow__day-name">
        {/* "No story day" needs three columns; narrower, the title says it. */}
        {band.index === null && band.span < 3 ? '—' : band.label}
      </span>
      {band.provenance !== null ? (
        <span className="costume-flow__day-how">
          {band.span === 1
            ? PROVENANCE_IN_ONE_COLUMN[band.provenance] ?? band.provenance
            : band.provenance}
        </span>
      ) : null}
    </th>
  );
}

const LIGHT_WORD: Record<FlowColumn['light'], string> = {
  day: 'day',
  night: 'night',
  twilight: 'dawn or dusk',
  unknown: 'no time printed',
};

/** What the hover card is about — by identity, never by a row or column number. */
interface Hover {
  rowKey: string;
  sceneId: string;
  /** Where to draw the card, in viewport pixels. */
  x: number;
  y: number;
  above: boolean;
}

function studioHref(scriptId: string, sceneId: string, character: string | null): string {
  const params = new URLSearchParams({ script: scriptId });
  if (character !== null) params.set('character', character);
  params.set('scene', sceneId);
  return `/scene?${params.toString()}`;
}

function scriptHref(scriptId: string, character: string): string {
  return `/scene/character?${new URLSearchParams({ script: scriptId, character }).toString()}`;
}

/** "costume 3 of 4" — with the provenance every rendering of the number carries. */
function costumeWords(ordinal: number, ofTotal: number): string {
  return `costume ${ordinal} of ${ofTotal}, our numbering`;
}

export function CostumeFlow({
  model, scriptId, headingsTimed,
}: {
  model: CostumeFlowModel;
  scriptId: string;
  /** Owed wherever a story day is shown (docs/story-day.md §8(c)); null when unread. */
  headingsTimed: BreakdownExport['headingsTimed'] | null;
}): React.ReactElement {
  const { columns, bands, rows, changes, costumeCount, heardOnly } = model;
  const [hover, setHover] = useState<Hover | null>(null);

  /* The card is fixed to the viewport, so any scroll would leave it pointing
     at nothing. It goes away instead of following. */
  useEffect(() => {
    if (hover === null) return;
    const clear = () => setHover(null);
    window.addEventListener('scroll', clear, { passive: true, capture: true });
    return () => window.removeEventListener('scroll', clear, { capture: true });
  }, [hover]);

  const show = useCallback((rowKey: string, sceneId: string, target: HTMLElement) => {
    const rect = target.getBoundingClientRect();
    // Below the cell unless that would leave the window; then above it.
    const above = rect.bottom + 190 > window.innerHeight;
    setHover({
      rowKey,
      sceneId,
      x: Math.min(Math.max(rect.left + rect.width / 2, 170), window.innerWidth - 170),
      y: above ? rect.top - 10 : rect.bottom + 10,
      above,
    });
  }, []);

  /** Which band each column sits in, so days read as alternating stripes. */
  const bandAt = useMemo(() => {
    const out: { parity: number; starts: boolean }[] = [];
    bands.forEach((band, b) => {
      for (let i = 0; i < band.span; i += 1) out.push({ parity: b % 2, starts: i === 0 && b > 0 });
    });
    return out;
  }, [bands]);

  const scriptScenes = columns.filter((c) => !c.added).length;
  const added = columns.length - scriptScenes;
  const dayCount = new Set(
    columns.map((c) => c.day?.index).filter((d): d is number => d !== undefined),
  ).size;

  if (rows.length === 0) {
    return (
      <section className="panel panel--empty" data-testid="flow-no-cast">
        <div className="panel__eyebrow">NO CHARACTER CUES</div>
        <h2 className="panel__headline">Nobody speaks in this draft</h2>
        <p className="panel__detail">
          The costume flow is built from the cues printed above dialogue, and this draft has none
          — so there is nobody to draw a row for.
        </p>
      </section>
    );
  }

  /* BY IDENTITY, THEN ONE CONVERSION TO A POSITION — against the model this
     render drew, whose cells are built column for column. */
  const hoverRow = hover === null ? null : rows.find((r) => r.key === hover.rowKey) ?? null;
  const hoverAt = hover === null ? -1 : columns.findIndex((c) => c.sceneId === hover.sceneId);
  const hoverColumn = hoverAt < 0 ? null : columns[hoverAt] ?? null;
  const hoverCell = hoverRow === null || hoverAt < 0 ? null : hoverRow.cells[hoverAt] ?? null;

  return (
    <section className="costume-flow" data-testid="costume-flow">
      <header className="costume-flow__head">
        <div className="costume-flow__eyebrow">COSTUME FLOW · EVERY CHARACTER ACROSS EVERY SCENE</div>
        <h2 className="costume-flow__title">Who wears which costume, scene by scene</h2>
        <dl className="costume-flow__facts">
          <div>
            <dt>Characters</dt>
            <dd data-testid="flow-character-count">{rows.length}</dd>
          </div>
          <div>
            <dt>Scenes</dt>
            <dd data-testid="flow-scene-count">
              {scriptScenes}
              {added > 0 ? <span className="costume-flow__source"> + {added} added by you</span> : null}
            </dd>
          </div>
          <div>
            <dt>Costumes</dt>
            <dd
              data-testid="flow-costume-count"
              data-state={costumeCount === null ? 'unread' : 'counted'}
            >
              {costumeCount === null ? 'could not be read — not none' : (
                <>
                  {costumeCount}
                  <span className="costume-flow__source">our numbering</span>
                  {heardOnly > 0 ? (
                    <span className="costume-flow__source" data-testid="flow-heard-only">
                      {' '}· {heardOnly} heard only, none needed
                    </span>
                  ) : null}
                </>
              )}
            </dd>
          </div>
          {costumeCount !== null ? (
            <div>
              <dt>Changes</dt>
              <dd data-testid="flow-change-count">{changes.length}</dd>
            </div>
          ) : null}
          {headingsTimed !== null ? (
            <div>
              <dt>Story days</dt>
              <dd data-testid="flow-day-count">
                {dayCount === 0 ? 'none — no heading fixes a time' : dayCount}
                <HeadingFraction timed={headingsTimed} />
              </dd>
            </div>
          ) : null}
        </dl>

        {/*
          WHAT AN EMPTY CELL MEANS, SAID WHERE THE CELLS ARE. A blank reads as
          "not in this scene" unless somebody says otherwise, and the parser
          places people by cues — a silent appearance has none.
        */}
        <p className="costume-flow__note" data-testid="flow-silent-note">
          A filled cell means the character has a cue in that scene. An empty cell means no cue —
          someone in a scene without a line is not detected, so check the script before planning
          around a gap. A new costume starts only where the script gives a reason: time moving
          into or out of night since their last scene, a jump the heading states, or action that
          says they change. Otherwise the costume carries on.
        </p>

        <ul className="costume-flow__legend" aria-label="How to read the chart">
          <li>
            <span className="costume-flow__key-chips" aria-hidden="true">
              {[1, 2, 3].map((n) => (
                <span key={n} className="costume-flow__chip is-static" data-tone={toneOf(n)}>{n}</span>
              ))}
            </span>
            costume 1, 2, 3 of a character — our numbering
          </li>
          <li>
            <span className="costume-flow__chip is-static" data-tone={toneOf(2)} data-starts="true" aria-hidden="true">2</span>
            a new costume starts — hover for why
          </li>
          <li>
            <span className="costume-flow__key-thread" data-tone={toneOf(1)} aria-hidden="true" />
            same costume, no cue in between
          </li>
          <li>
            <span className="costume-flow__chip is-static is-voice" data-tone={toneOf(1)} aria-hidden="true">1</span>
            heard, not seen — no costume
          </li>
          <li>
            <span className="costume-flow__key-light" aria-hidden="true">
              <i className="is-day" /><i className="is-twilight" /><i className="is-night" />
            </span>
            day · dawn or dusk · night
          </li>
        </ul>
      </header>

      <div className="costume-flow__scroll" data-testid="flow-scroll">
        {/*
          EVERY SCENE THE SAME WIDTH. Auto layout let a one-scene story day stretch
          its column to fit its label, so scene 23 drew three times as wide as
          scene 22 and the chart stopped reading as time. Fixed layout, sharing
          whatever the window has, with a floor per column: a long script then
          scrolls inside this box rather than squeezing.
        */}
        <table
          className="costume-flow__grid"
          data-testid="flow-grid"
          data-columns={columns.length}
          style={{ '--flow-columns': columns.length } as React.CSSProperties}
        >
          <caption className="visually-hidden">
            Costume flow: one row per character, one column per scene, in script order
          </caption>
          <colgroup>
            <col className="costume-flow__col-who" />
            {columns.map((column) => <col key={column.sceneId} />)}
          </colgroup>
          <thead>
            <tr className="costume-flow__days">
              <th scope="col" className="costume-flow__corner">Story day</th>
              {bands.map((band, b) => (
                <DayBand key={band.id} band={band} odd={b % 2 === 1} starts={b > 0} />
              ))}
            </tr>
            <tr className="costume-flow__scenes">
              <th scope="col" className="costume-flow__corner">Scene</th>
              {columns.map((column, at) => (
                <th
                  key={column.sceneId}
                  scope="col"
                  className={
                    'costume-flow__scene'
                    + `${bandAt[at]?.parity === 1 ? ' is-odd' : ''}`
                    + `${bandAt[at]?.starts === true ? ' is-start' : ''}`
                    + `${hover?.sceneId === column.sceneId ? ' is-hot' : ''}`
                  }
                  data-testid="flow-scene"
                  data-scene={column.sceneId}
                >
                  <a
                    className={
                      'costume-flow__scene-link'
                      + `${column.label.ours ? ' is-ours' : ''}`
                      + `${column.omitted ? ' is-omitted' : ''}`
                    }
                    href={studioHref(scriptId, column.sceneId, null)}
                    title={`${column.label.text} ${column.slug}${column.label.ours ? ' — our count; this script prints no scene numbers' : ''}`}
                    data-from={column.label.ours ? 'position' : 'printed'}
                  >
                    {column.label.text}
                  </a>
                </th>
              ))}
            </tr>
            <tr className="costume-flow__lights" aria-hidden="true">
              <th className="costume-flow__corner" />
              {columns.map((column, at) => (
                <td
                  key={column.sceneId}
                  className={`costume-flow__light is-${column.light}${bandAt[at]?.starts === true ? ' is-start' : ''}`}
                  title={column.timeOfDay ?? LIGHT_WORD[column.light]}
                />
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr
                key={row.key}
                className={`costume-flow__row${hover?.rowKey === row.key ? ' is-hot' : ''}`}
                data-testid="flow-row"
                data-key={row.key}
                data-costumes={row.costumes ?? ''}
                data-heard-only={row.heardOnly ? 'true' : 'false'}
              >
                <th scope="row" className="costume-flow__who">
                  <a className="costume-flow__name" href={scriptHref(scriptId, row.key)} title={`Read ${row.name}'s script`}>
                    {row.name}
                  </a>
                  <span className="costume-flow__who-meta">
                    {row.heardOnly
                      ? 'heard only · '
                      : row.costumes === null ? '' : `${row.costumes} costume${row.costumes === 1 ? '' : 's'} · `}
                    {row.scenes} scene{row.scenes === 1 ? '' : 's'}
                  </span>
                </th>
                {row.cells.map((cell, at) => {
                  const column = columns[at];
                  if (column === undefined) return null;
                  return (
                    <Cell
                      key={column.sceneId}
                      cell={cell}
                      joins={row.heardOnly ? { left: false, right: false } : joinsOf(row.cells, at)}
                      row={row}
                      column={column}
                      band={bandAt[at] ?? { parity: 0, starts: false }}
                      scriptId={scriptId}
                      onShow={show}
                      onHide={() => setHover(null)}
                    />
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {hover !== null && hoverRow !== null && hoverColumn !== null && hoverCell !== null ? (
        <HoverCard hover={hover} row={hoverRow} column={hoverColumn} cell={hoverCell} />
      ) : null}

      <Changes changes={changes} columns={columns} scriptId={scriptId} unread={costumeCount === null} />
    </section>
  );
}

/**
 * Does the ribbon run into this chip from the left, and on out to the right?
 *
 * Only for the SAME costume, by key. A thread beside a chip is always that
 * chip's costume — threads are only laid between two cells of one key — and a
 * neighbouring chip joins only when its key matches, so two different costumes
 * side by side never read as one.
 */
function joinsOf(cells: readonly FlowCell[], at: number): { left: boolean; right: boolean } {
  const cell = cells[at];
  if (cell === undefined || cell.kind !== 'in' || cell.costume === null) return { left: false, right: false };
  const key = cell.costume.key;
  const joins = (other: FlowCell | undefined): boolean => other !== undefined
    && (other.kind === 'thread' || (other.kind === 'in' && other.costume?.key === key));
  return { left: joins(cells[at - 1]), right: joins(cells[at + 1]) };
}

function Cell({
  cell, joins, row, column, band, scriptId, onShow, onHide,
}: {
  cell: FlowCell;
  joins: { left: boolean; right: boolean };
  row: FlowRow;
  column: FlowColumn;
  band: { parity: number; starts: boolean };
  scriptId: string;
  onShow: (rowKey: string, sceneId: string, target: HTMLElement) => void;
  onHide: () => void;
}): React.ReactElement {
  const className = 'costume-flow__cell'
    + `${band.parity === 1 ? ' is-odd' : ''}`
    + `${band.starts ? ' is-start' : ''}`
    + `${joins.left ? ' joins-left' : ''}`
    + `${joins.right ? ' joins-right' : ''}`;

  if (cell.kind === 'none') return <td className={className} />;
  if (cell.kind === 'thread') {
    return (
      <td className={className}>
        <span className="costume-flow__thread" data-tone={toneOf(cell.ordinal)} />
      </td>
    );
  }

  const { costume } = cell;
  /* A heard-only person has no costume to number or to change, whatever span
     the export derived for them. Still DATA below, for a test to compare. */
  const drawn = row.heardOnly ? null : costume;
  const starts = drawn !== null && drawn.startsHere && drawn.ordinal > 1;
  const why = starts && drawn.rule !== null
    ? changeWhy({ ...drawn, timeOfDay: column.timeOfDay }).short
    : null;
  /*
   * THE ACCESSIBLE NAME CARRIES THE SAME MARKERS AS THE CELL. The `#` on an
   * unnumbered scene and "our numbering" on the costume are what make both
   * numbers ours; a label that dropped them would announce a scene number and
   * a costume number the production never wrote.
   */
  const label = [
    row.name,
    `${column.label.text} ${column.slug}`,
    row.heardOnly ? null
      : drawn === null ? 'no costume derived here' : costumeWords(drawn.ordinal, drawn.ofTotal),
    starts ? `a new costume starts here${why === null ? '' : `: ${why}`}` : null,
    cell.voiceOnly ? 'heard, not seen' : null,
  ].filter((part): part is string => part !== null).join(', ');

  return (
    <td className={className} data-tone={drawn === null ? undefined : toneOf(drawn.ordinal)}>
      <a
        className={`costume-flow__chip${cell.voiceOnly ? ' is-voice' : ''}${costume === null ? ' is-unknown' : ''}`}
        href={studioHref(scriptId, column.sceneId, row.key)}
        data-testid="flow-cell"
        data-scene={column.sceneId}
        data-key={row.key}
        data-costume={costume?.key ?? ''}
        data-ordinal={costume?.ordinal ?? ''}
        data-starts={starts ? 'true' : 'false'}
        data-voice={cell.voiceOnly ? 'true' : 'false'}
        data-tone={drawn === null ? undefined : toneOf(drawn.ordinal)}
        aria-label={label}
        onMouseEnter={(e) => onShow(row.key, column.sceneId, e.currentTarget)}
        onMouseLeave={onHide}
        onFocus={(e) => onShow(row.key, column.sceneId, e.currentTarget)}
        onBlur={onHide}
      >
        {/* ◌, the mark the scene cards use for a voice. */}
        {row.heardOnly ? <span aria-hidden="true">◌</span> : drawn === null ? '·' : drawn.ordinal}
      </a>
    </td>
  );
}

/** The hovered cell, spelled out. Fixed to the viewport so the grid's scroll never clips it. */
function HoverCard({ hover, row, column, cell: at }: {
  hover: Hover; row: FlowRow; column: FlowColumn; cell: FlowCell;
}): React.ReactElement | null {
  if (at.kind !== 'in') return null;
  const costume = row.heardOnly ? null : at.costume;
  const starts = costume !== null && costume.startsHere && costume.ordinal > 1;
  return (
    <div
      className={`costume-flow__card${hover.above ? ' is-above' : ''}`}
      style={{ left: hover.x, top: hover.y }}
      role="tooltip"
      data-testid="flow-card"
    >
      <div className="costume-flow__card-who">
        {row.name}
        {costume !== null ? (
          <span className="costume-flow__card-costume" data-tone={toneOf(costume.ordinal)}>
            costume {costume.ordinal} of {costume.ofTotal}
          </span>
        ) : null}
      </div>
      <div className="costume-flow__card-scene">
        <b className={column.label.ours ? 'is-ours' : undefined}>{column.label.text}</b> {column.slug}
      </div>
      <div className="costume-flow__card-meta">
        {column.day !== null ? <span>{column.day.day} · {column.day.provenance}</span> : <span>no story day</span>}
        {column.timeOfDay !== null ? <span>{column.timeOfDay}</span> : null}
        <span>{at.lines} line{at.lines === 1 ? '' : 's'}</span>
      </div>
      {at.voiceOnly ? (
        <p className="costume-flow__card-why">Heard, not seen (V.O.) — no costume needed here.</p>
      ) : costume === null ? (
        <p className="costume-flow__card-why">No costume was derived for them in this scene.</p>
      ) : starts ? (
        <>
          <p className="costume-flow__card-why is-change">A new costume starts here</p>
          <p className="costume-flow__card-why">
            {changeWhy({ ...costume, timeOfDay: column.timeOfDay }).sentence}
          </p>
        </>
      ) : costume.startsHere ? (
        <p className="costume-flow__card-why">Their first scene: costume 1 starts here.</p>
      ) : (
        <p className="costume-flow__card-why">Same costume as their previous scene.</p>
      )}
      <div className="costume-flow__card-hint">Our numbering · click to open the scene</div>
    </div>
  );
}

/** The costume changes in script order — a wardrobe team's running order. */
function Changes({ changes, columns, scriptId, unread }: {
  changes: readonly FlowChange[];
  columns: readonly FlowColumn[];
  scriptId: string;
  unread: boolean;
}): React.ReactElement {
  const byScene = useMemo(() => {
    const groups: { column: FlowColumn; items: FlowChange[] }[] = [];
    for (const change of changes) {
      const last = groups[groups.length - 1];
      if (last !== undefined && last.column.sceneId === change.sceneId) {
        last.items.push(change);
        continue;
      }
      const column = columns.find((c) => c.sceneId === change.sceneId);
      if (column !== undefined) groups.push({ column, items: [change] });
    }
    return groups;
  }, [changes, columns]);

  return (
    <section className="costume-flow__changes" data-testid="flow-changes">
      <h3 className="costume-flow__changes-title">
        Costume changes, in script order
        {!unread ? <span className="costume-flow__source"> {changes.length}</span> : null}
      </h3>
      {unread ? (
        <p className="costume-flow__note">
          The costume numbering could not be read, so changes are UNKNOWN — not none. Reload the page.
        </p>
      ) : byScene.length === 0 ? (
        <p className="costume-flow__note" data-testid="flow-no-changes">
          Nobody changes costume in this draft: every character wears one costume throughout,
          because nothing in the script marks a change.
        </p>
      ) : (
        <ol className="costume-flow__change-list">
          {byScene.map(({ column, items }) => (
            <li key={column.sceneId} className="costume-flow__change" data-testid="flow-change" data-scene={column.sceneId}>
              <div className="costume-flow__change-scene">
                <a
                  className={`costume-flow__change-number${column.label.ours ? ' is-ours' : ''}`}
                  href={studioHref(scriptId, column.sceneId, null)}
                >
                  {column.label.text}
                </a>
                <span className="costume-flow__change-slug">{column.slug}</span>
                {column.day !== null ? (
                  <span className="costume-flow__source">{column.day.day} · {column.day.provenance}</span>
                ) : null}
              </div>
              <ul className="costume-flow__change-who">
                {items.map((item) => (
                  <li key={item.key}>
                    <a href={studioHref(scriptId, item.sceneId, item.key)}>
                      <span className="costume-flow__chip is-static" data-tone={toneOf(item.ordinal)} data-starts="true">
                        {item.ordinal}
                      </span>
                      <b>{item.name}</b> into costume {item.ordinal} of {item.ofTotal}
                    </a>
                    <span className="costume-flow__change-why">{changeWhy(item).short}</span>
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
