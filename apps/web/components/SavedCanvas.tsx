'use client';

/** My Canvas' boxes and, inside one, its saved cards. Remove takes the save off where its own page keeps it. */
import { useState } from 'react';

export interface Saved { id: string; name: string; meta: string; note: string; images: string[]; href: string; remove: string | null }
export interface SavedCollection { key: string; title: string; line: string; tone: 'violet' | 'rose' | 'amber' | 'orange' | 'indigo' | 'green' | 'pink' | 'olive'; big?: boolean; items: Saved[] | null }

const mono = (name: string): string => name.split(/\s+/).slice(0, 2).map((w) => w[0] ?? '').join('').toUpperCase();

export function SavedCanvas({ collections }: { collections: SavedCollection[] }): React.ReactElement {
  const [open, setOpen] = useState<string | null>(null);
  const [gone, setGone] = useState<ReadonlySet<string>>(new Set());
  const [said, setSaid] = useState('');
  const kept = (c: SavedCollection): Saved[] => (c.items ?? []).filter((x) => !gone.has(`${c.key}:${x.id}`));
  const current = collections.find((c) => c.key === open);

  const remove = async (c: SavedCollection, x: Saved): Promise<void> => {
    if (x.remove === null) return;
    const r = await fetch(x.remove, { method: 'DELETE' }).catch(() => null);
    if (r === null || !r.ok) { setSaid('That could not be removed. Try again.'); return; }
    setGone((before) => new Set([...before, `${c.key}:${x.id}`]));
    setSaid('Removed from My Canvas.');
  };

  if (current) {
    const items = kept(current);
    return (
      <div className={`canv canv--${current.tone}`}>
        <div className="canv__top">
          <button type="button" className="button button--ghost button--sm" onClick={() => setOpen(null)}>← My Canvas</button>
          <h2>{current.title}</h2>
          <span className="canv__pill">{current.items === null ? 'Not read' : `${items.length} saved`}</span>
        </div>
        {said ? <p role="status">{said}</p> : null}
        {current.items === null ? <p role="alert">This collection could not be read.</p> : items.length === 0 ? (
          <p className="canv__empty"><b>Nothing saved here yet</b>Save {current.title.toLowerCase()} from their pages and they will show up in this collection.</p>
        ) : (
          <div className="canv__grid">
            {items.map((x) => (
              <article key={x.id} className="canv-card" data-testid="canv-card">
                <div className="canv-card__art">
                  {x.images.length > 0 ? x.images.map((u) => <img key={u} src={u} alt="" />) : <b>{mono(x.name)}</b>}
                </div>
                <div className="canv-card__body">
                  <h3>{x.name}</h3>
                  <small>{x.meta}</small>
                  <u>{x.note}</u>
                  <div className="canv-card__acts">
                    <a className="button button--sm" href={x.href}>Open</a>
                    {x.remove === null ? null : <button type="button" className="button button--ghost button--sm" onClick={() => void remove(current, x)}>Remove</button>}
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </div>
    );
  }

  const total = collections.reduce((n, c) => n + kept(c).length, 0);
  return (
    <div className="canv">
      <div className="canv__head">
        <div>
          <small>Saved across CostumeAI Studio</small>
          <p>Everything you have saved, from freelancers and gigs to marketplace listings, shop brands, design components, merchandise and mood boards. Tap a box to open that collection.</p>
        </div>
        <span className="canv__pill" data-testid="canv-total">{total} saved item{total === 1 ? '' : 's'}</span>
        <span className="canv__pill">{collections.length} collections</span>
      </div>
      <div className="canv__bento">
        {collections.map((c) => {
          const items = kept(c);
          return (
            <button key={c.key} type="button" className={`canv-box canv--${c.tone}${c.big ? ' canv-box--big' : ''}`} data-testid={`canv-box-${c.key}`} onClick={() => { setSaid(''); setOpen(c.key); }}>
              <span className="canv-box__top"><span><b>{c.title}</b><small>{c.line}</small></span><em>{c.items === null ? '?' : items.length}</em></span>
              <span className="canv-box__tiles">
                {Array.from({ length: c.big ? 4 : 3 }, (_v, i) => { const x = items[i]; return <i key={x ? x.id : `empty-${i}`} className={x ? '' : 'canv-box__none'}>{x ? (x.images[0] ? <img src={x.images[0]} alt="" /> : <b>{mono(x.name)}</b>) : null}</i>; })}
              </span>
              <span className="canv-box__go">Open collection →</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
