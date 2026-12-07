'use client';

/**
 * His "Table | Cards, as users see them" toggle (`CV`, `cvGrid`): the page's
 * table, or every item drawn as the card users get, with a search over the
 * titles. A card opens his card editor. The choice and the search are kept
 * per page while the panel is open, as his are.
 *
 * A card is keyed by the item's id, never by where it sits in the grid.
 */
import { useState, type ReactNode } from 'react';

import { ContentCard, KD, type CardKind, type Rec } from './cards';
import type { CardStyle } from './content';
import { cx } from './format';
import { Icon } from './icons';

const ON = new Map<string, boolean>();
let lastQuery = '';

export interface CardRow extends Rec { id: string; card: CardStyle | null; cardImgUrl: string | null; imgUrl: string | null }

export function CardsView<R extends CardRow>({ view, kind, rows, table, onOpen }: {
  /** His view key: designstudio, merch, components. */
  view: string;
  kind: CardKind;
  rows: readonly R[];
  table: ReactNode;
  onOpen: (r: R) => void;
}): React.ReactElement {
  const [on, setOn] = useState(() => ON.get(view) === true);
  const [q, setQ] = useState(lastQuery);
  const flip = (v: boolean): void => { ON.set(view, v); setOn(v); };
  const needle = q.toLowerCase();
  const shown = rows.filter((x) => needle === '' || String(x[KD[kind].t] ?? '').toLowerCase().includes(needle)).slice(0, 36);
  return (
    <>
      <div className={cx('row')} style={{ marginBottom: 12 }}>
        <div className={cx('seg')} role="group" aria-label="Show as">
          <button type="button" className={on ? '' : cx('on')} aria-pressed={!on} onClick={() => flip(false)} data-testid="cms-view-table"><Icon n="list" s={13} /> Table</button>
          <button type="button" className={on ? cx('on') : ''} aria-pressed={on} onClick={() => flip(true)} data-testid="cms-view-cards"><Icon n="image" s={13} /> Cards, as users see them</button>
        </div>
        {on ? (
          <>
            <input type="text" aria-label="Search cards" placeholder="Search cards" value={q} onChange={(e) => { lastQuery = e.target.value; setQ(e.target.value); }}
              style={{ width: 240, marginLeft: 12, padding: '8px 10px', border: '1px solid #e6e0d0', borderRadius: 7, background: '#fff', font: '500 12.5px var(--cms-fb)' }} />
            <span className={cx('sub')} style={{ marginLeft: 12 }}>Click a card to edit its text, image, icon, colours and hover glow.</span>
          </>
        ) : null}
      </div>
      {on ? (
        <div className={cx('card')} data-card>
          <div className={cx('cgrid')} data-testid="cms-card-grid">
            {shown.length > 0 ? shown.map((x) => (
              <div key={x.id} role="button" tabIndex={0} data-cvo={`${kind}|${x.id}`} data-testid={`cms-card-${x.id}`}
                onClick={() => onOpen(x)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onOpen(x); } }}>
                <ContentCard kind={kind} item={x} style={x.card} imgUrl={x.cardImgUrl ?? x.imgUrl} />
              </div>
            )) : <div className={cx('empty')}>{rows.length === 0 ? 'Nothing here yet.' : 'Nothing matches.'}</div>}
          </div>
        </div>
      ) : table}
    </>
  );
}
