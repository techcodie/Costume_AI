'use client';

/**
 * CONTENT TYPES AS THE DESIGN'S TILES (preview36 10530–10586): one tile per
 * format with its icon, name, a line saying what it is and a count of the
 * productions using it; pressing a tile shows it under "Currently selected"
 * with those productions listed.
 *
 * What the design's selected panel said — that the product tunes its analysis,
 * costume scope and budget granularity to the format — is not true here, so it
 * is not said (the audit's Parked list, 7). The panel lists the productions
 * using the type instead: the page's one real fact about a format.
 *
 * Every figure is a count of productions read on the server; a type nothing
 * uses says "none yet" rather than a zero, and productions that could not be
 * read say so instead of being counted as none.
 */
import Link from 'next/link';
import { useState } from 'react';

import { hrefFor } from '../lib/entities';
import { FluentIcon, type FluentName } from './FluentIcon';

export interface ContentTile {
  key: string;
  label: string;
  description: string;
  enabled: boolean;
  /** The productions set to this type, or null when the productions could not be read. */
  using: { id: string; title: string }[] | null;
}

/* The design's emoji, as the nearest of the vendored colour icons. A type added
   later by migration falls back to the clapper board rather than to nothing. */
const ICON: Readonly<Record<string, FluentName>> = {
  feature: 'clapper-board', series: 'play-button', ad_film: 'megaphone', ott: 'movie-camera',
  music_video: 'headphone', reality_show: 'speech-balloon', theatre: 'performing-arts',
  documentary: 'film-frames', short: 'scroll',
};

function countLine(using: ContentTile['using']): string | null {
  if (using === null) return null;
  if (using.length === 0) return 'none yet';
  return `${using.length} production${using.length === 1 ? '' : 's'}`;
}

export function ContentTypeTiles({ tiles }: { tiles: readonly ContentTile[] }): React.ReactElement {
  const [selected, setSelected] = useState<string | null>(tiles[0]?.key ?? null);
  const current = tiles.find((t) => t.key === selected) ?? tiles[0];
  return (
    <>
      <ul className="ctype__grid" data-testid="content-type-tiles">
        {tiles.map((t) => {
          const count = countLine(t.using);
          const on = current?.key === t.key;
          return (
            <li key={t.key}>
              <button
                type="button"
                className={`ctype__tile${on ? ' is-on' : ''}`}
                aria-pressed={on}
                data-testid="content-type-tile"
                data-content-type={t.key}
                data-enabled={t.enabled ? 'true' : 'false'}
                onClick={() => setSelected(t.key)}
              >
                {count === null ? null : <span className="ctype__count" data-testid="content-type-count">{count}</span>}
                <span className="ctype__icon"><FluentIcon name={ICON[t.key] ?? 'clapper-board'} size={26} /></span>
                <b className="ctype__name">{t.label}</b>
                <span className="ctype__line">{t.description}</span>
                {t.enabled ? null : <span className="ctype__off">No longer offered</span>}
              </button>
            </li>
          );
        })}
      </ul>
      {current === undefined ? null : (
        <section className="ctype__panel" aria-live="polite" data-testid="content-type-selected" data-content-type={current.key}>
          <h3 className="ctype__panel-title">Currently selected: <span>{current.label}</span></h3>
          <div data-testid="content-type-usage">
            {current.using === null ? (
              <p className="ctype__none">This organisation&rsquo;s productions could not be read.</p>
            ) : current.using.length === 0 ? (
              <p className="ctype__none">No production is set to {current.label} yet.</p>
            ) : (
              <ul className="ctype__using">
                {current.using.map((p) => (
                  <li key={p.id}><Link href={hrefFor('production', p.id)} data-testid="content-type-production" data-project={p.id}>{p.title}</Link></li>
                ))}
              </ul>
            )}
          </div>
        </section>
      )}
    </>
  );
}
