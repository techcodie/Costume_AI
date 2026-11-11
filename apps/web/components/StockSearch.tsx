/**
 * THE STOCK PHOTOS TAB — Pexels search, with the photographer credited on
 * every tile and both links shown, as the Pexels terms ask. Pictures are
 * shown by the browser directly (plain img, lazy, no referrer); "Add to board"
 * sends only the photo's id, and the server looks it up and downloads the
 * original itself.
 */
'use client';

import { useState } from 'react';

import {
  MOODBOARD_IMAGE_CATEGORIES, MOODBOARD_IMAGE_CATEGORY_LABEL, type Moodboard, type MoodboardImageCategory,
} from '../lib/api';

interface StockPhoto {
  id: string; alt: string | null; photographer: string; photographerUrl: string; pexelsUrl: string;
  width: number; height: number; imageUrl: string;
}

async function readJson(response: Response): Promise<Record<string, unknown>> {
  try { return await response.json() as Record<string, unknown>; } catch { return {}; }
}

export function StockSearch({ available, boards, onAdded }: {
  available: boolean;
  boards: readonly Moodboard[];
  onAdded: () => Promise<void>;
}): React.ReactElement {
  const [query, setQuery] = useState('');
  const [searched, setSearched] = useState<string | null>(null);
  const [photos, setPhotos] = useState<StockPhoto[]>([]);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [state, setState] = useState<{ kind: 'idle' | 'loading' | 'loaded' } | { kind: 'failed'; message: string; code: string }>({ kind: 'idle' });

  if (!available) {
    return (
      <section className="panel panel--empty" data-testid="stock-not-set-up">
        <div className="panel__eyebrow">STOCK PHOTOS</div>
        <h2 className="panel__headline">Stock photo search isn&apos;t set up on this server</h2>
        <p className="panel__detail">To set it up, add a PEXELS_API_KEY to .env and restart the API.</p>
      </section>
    );
  }

  const search = async (q: string, nextPage: number): Promise<void> => {
    setState({ kind: 'loading' });
    const r = await fetch(`/api/stock/search?q=${encodeURIComponent(q)}&page=${nextPage}`);
    const body = await readJson(r);
    if (!r.ok) {
      const code = typeof body['error'] === 'string' ? body['error'] : `http_${r.status}`;
      const message = code === 'stock_rate_limited'
        ? `Pexels is limiting requests${typeof body['resetAt'] === 'string' ? ` until ${new Date(body['resetAt']).toLocaleTimeString()}` : ''} - try again later.`
        : r.status === 400 ? 'Type 2 to 100 characters to search.' : "Pexels didn't answer. Try again in a minute.";
      setState({ kind: 'failed', message, code });
      return;
    }
    const found = body['photos'] as StockPhoto[];
    setPhotos((p) => (nextPage === 1 ? found : [...p, ...found]));
    setPage(nextPage);
    setHasMore(body['hasMore'] === true);
    setSearched(q);
    setState({ kind: 'loaded' });
  };

  return (
    <section className="pinterest" data-testid="stock-tab" aria-label="Stock photos">
      <form className="moodboards__pinterest-row" onSubmit={(e) => { e.preventDefault(); if (query.trim() !== '') void search(query.trim(), 1); }}>
        <label className="field field--wide">
          <span className="field__label">Search free stock photos (Pexels)</span>
          <input className="field__input" data-testid="stock-query" value={query} maxLength={100} onChange={(e) => setQuery(e.target.value)} />
        </label>
        <button type="submit" className="button" data-testid="stock-search" disabled={query.trim().length < 2 || state.kind === 'loading'}>Search</button>
      </form>
      <p className="studio__panel-note">
        Photos provided by <a href="https://www.pexels.com" target="_blank" rel="noopener noreferrer">Pexels</a>.
      </p>
      {state.kind === 'loading' ? <p role="status" data-testid="stock-loading">Searching Pexels…</p> : null}
      {state.kind === 'failed' ? <p className="field__problem" role="alert" data-testid="stock-problem" data-code={state.code}>{state.message}</p> : null}
      {state.kind === 'loaded' && photos.length === 0 && searched !== null ? (
        <p className="moodboards__no-images" data-testid="stock-empty">No photos for {searched}</p>
      ) : null}
      <ul className="pinterest__pin-grid" data-testid="stock-results">
        {photos.map((p) => <li key={p.id}><StockTile photo={p} boards={boards} onAdded={onAdded} /></li>)}
      </ul>
      {hasMore && searched !== null ? (
        <button type="button" className="button button--ghost" data-testid="stock-more" disabled={state.kind === 'loading'} onClick={() => void search(searched, page + 1)}>
          Load more
        </button>
      ) : null}
    </section>
  );
}

function StockTile({ photo, boards, onAdded }: { photo: StockPhoto; boards: readonly Moodboard[]; onAdded: () => Promise<void> }): React.ReactElement {
  const [adding, setAdding] = useState(false);
  const [boardId, setBoardId] = useState(boards[0]?.id ?? '');
  const [category, setCategory] = useState<MoodboardImageCategory>('other');
  const [state, setState] = useState<{ kind: 'idle' | 'working' | 'done' | 'duplicate' } | { kind: 'failed'; message: string }>({ kind: 'idle' });
  const alt = photo.alt ?? `Photo by ${photo.photographer}`;

  const add = async (): Promise<void> => {
    setState({ kind: 'working' });
    const r = await fetch(`/api/moodboards/${boardId}/images/from-stock`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ photoId: photo.id, category }),
    });
    const body = await readJson(r);
    if (!r.ok) {
      const code = typeof body['error'] === 'string' ? body['error'] : `http_${r.status}`;
      setState({ kind: 'failed', message: code === 'stock_rate_limited' ? 'Pexels is limiting requests - try again later.' : `The photo was not added (${code}).` });
      return;
    }
    setState({ kind: body['duplicate'] === true ? 'duplicate' : 'done' });
    await onAdded();
  };

  return (
    <article className="pinterest__pin" data-testid="stock-photo" data-photo-id={photo.id}>
      <img src={photo.imageUrl} alt={alt} loading="lazy" referrerPolicy="no-referrer" className="pinterest__pin-image" />
      <p className="moodboards__credit" data-testid="stock-credit">
        Photo by <a href={photo.photographerUrl} target="_blank" rel="noopener noreferrer" data-testid="stock-photographer-link">{photo.photographer}</a>{' '}
        on <a href={photo.pexelsUrl} target="_blank" rel="noopener noreferrer" data-testid="stock-pexels-link">Pexels</a>
      </p>
      {!adding ? (
        <button type="button" className="button" data-testid="stock-add" disabled={boards.length === 0} onClick={() => setAdding(true)}>
          {boards.length === 0 ? 'Create a board first' : 'Add to board'}
        </button>
      ) : (
        <div className="pinterest__add">
          <label className="field">
            <span className="field__label">Board</span>
            <select className="field__input" data-testid="stock-add-board" value={boardId} onChange={(e) => setBoardId(e.target.value)}>
              {boards.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
          </label>
          <label className="field">
            <span className="field__label">Category</span>
            <select className="field__input" value={category} onChange={(e) => setCategory(e.target.value as MoodboardImageCategory)}>
              {MOODBOARD_IMAGE_CATEGORIES.map((c) => <option key={c} value={c}>{MOODBOARD_IMAGE_CATEGORY_LABEL[c]}</option>)}
            </select>
          </label>
          <button type="button" className="button" data-testid="stock-add-confirm" disabled={state.kind === 'working' || boardId === ''} onClick={() => void add()}>
            {state.kind === 'working' ? 'Adding…' : 'Add'}
          </button>
        </div>
      )}
      {state.kind === 'done' ? <p role="status" data-testid="stock-added">Added to the board.</p> : null}
      {state.kind === 'duplicate' ? <p role="status" data-testid="stock-added">Already on this board</p> : null}
      {state.kind === 'failed' ? <p className="field__problem" role="alert">{state.message}</p> : null}
    </article>
  );
}
