/**
 * THE PINTEREST TAB — a person's OWN boards, through Pinterest's official API.
 *
 * Pinterest's API has no pin search, so this offers none: only the connected
 * account's boards, a filter over the boards already loaded, and their pins.
 * Pin pictures are shown by the browser directly (a plain img, lazy, no
 * referrer); the server downloads nothing to browse. "Add to board" sends only
 * the pin's id — the server looks the pin up itself and never trusts an
 * address from here.
 */
'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';

import {
  MOODBOARD_IMAGE_CATEGORIES, MOODBOARD_IMAGE_CATEGORY_LABEL, type Moodboard, type MoodboardImageCategory,
} from '../lib/api';
import { RIGHTS_NOTICE } from './PinterestLinkImport';

interface Board { id: string; name: string; pinCount: number | null }
interface Pin { id: string; title: string | null; link: string; imageUrl: string | null }

type Problem = { code: string; message: string };

const MESSAGES: Record<string, string> = {
  pinterest_reconnect: 'Pinterest asked us to reconnect. Connect again to keep browsing.',
  pinterest_rate_limited: 'Pinterest is limiting requests - try again in a minute.',
  pinterest_access_denied: "Pinterest doesn't let this app read that board yet. Boards you own still work.",
  pinterest_unavailable: "Pinterest didn't answer. Try again in a minute.",
  pinterest_not_connected: 'Connect your Pinterest account first.',
};

async function readJson(response: Response): Promise<Record<string, unknown>> {
  try { return await response.json() as Record<string, unknown>; } catch { return {}; }
}

function problemOf(status: number, body: Record<string, unknown>): Problem {
  const code = typeof body['error'] === 'string' ? body['error'] : `http_${status}`;
  return { code, message: MESSAGES[code] ?? `Pinterest could not be read (${code}).` };
}

export function PinterestBrowser({ connectAvailable, missing, linkFetch, boards, outcome, onAdded }: {
  connectAvailable: boolean;
  /** Development only: the variables to set. */
  missing: readonly string[];
  linkFetch: boolean;
  boards: readonly Moodboard[];
  /** `?pinterest=` after the OAuth round trip. */
  outcome: string | null;
  onAdded: () => Promise<void>;
}): React.ReactElement {
  const [status, setStatus] = useState<{ connected: boolean; username: string | null; status: string | null } | null | 'failed'>(null);
  const [pinterestBoards, setPinterestBoards] = useState<Board[]>([]);
  const [boardsBookmark, setBoardsBookmark] = useState<string | null>(null);
  const [boardsState, setBoardsState] = useState<'idle' | 'loading' | 'loaded'>('idle');
  const [filter, setFilter] = useState('');
  const [open, setOpen] = useState<Board | null>(null);
  const [pins, setPins] = useState<Pin[]>([]);
  const [pinsBookmark, setPinsBookmark] = useState<string | null>(null);
  const [pinsState, setPinsState] = useState<'idle' | 'loading' | 'loaded'>('idle');
  const [problem, setProblem] = useState<Problem | null>(null);
  const [busy, setBusy] = useState(false);

  const loadStatus = useCallback(async () => {
    try {
      const r = await fetch('/api/pinterest/status');
      setStatus(r.ok ? await r.json() as { connected: boolean; username: string | null; status: string | null } : 'failed');
    } catch {
      setStatus('failed');
    }
  }, []);

  useEffect(() => { if (connectAvailable) void loadStatus(); }, [connectAvailable, loadStatus]);

  const loadBoards = useCallback(async (bookmark: string | null) => {
    setBoardsState('loading');
    setProblem(null);
    const r = await fetch(`/api/pinterest/boards${bookmark === null ? '' : `?bookmark=${encodeURIComponent(bookmark)}`}`);
    const body = await readJson(r);
    if (!r.ok) {
      setProblem(problemOf(r.status, body));
      setBoardsState('loaded');
      if (body['error'] === 'pinterest_reconnect') void loadStatus();
      return;
    }
    const page = body['boards'] as Board[];
    setPinterestBoards((b) => (bookmark === null ? page : [...b, ...page]));
    setBoardsBookmark(typeof body['bookmark'] === 'string' ? body['bookmark'] : null);
    setBoardsState('loaded');
  }, [loadStatus]);

  useEffect(() => {
    if (status !== null && status !== 'failed' && status.connected && status.status === 'active' && boardsState === 'idle') void loadBoards(null);
  }, [status, boardsState, loadBoards]);

  const loadPins = async (board: Board, bookmark: string | null): Promise<void> => {
    setPinsState('loading');
    setProblem(null);
    const r = await fetch(`/api/pinterest/boards/${encodeURIComponent(board.id)}/pins${bookmark === null ? '' : `?bookmark=${encodeURIComponent(bookmark)}`}`);
    const body = await readJson(r);
    if (!r.ok) { setProblem(problemOf(r.status, body)); setPinsState('loaded'); return; }
    const page = body['pins'] as Pin[];
    setPins((p) => (bookmark === null ? page : [...p, ...page]));
    setPinsBookmark(typeof body['bookmark'] === 'string' ? body['bookmark'] : null);
    setPinsState('loaded');
  };

  const shown = useMemo(
    () => pinterestBoards.filter((b) => b.name.toLowerCase().includes(filter.trim().toLowerCase())),
    [pinterestBoards, filter],
  );

  if (!connectAvailable) {
    return (
      <section className="panel panel--empty" data-testid="pinterest-not-set-up">
        <div className="panel__eyebrow">PINTEREST</div>
        <h2 className="panel__headline">Pinterest connection isn&apos;t set up on this server</h2>
        {missing.length > 0 ? (
          <p className="panel__detail">To set it up, add {missing.join(', ')} to .env and restart the API.</p>
        ) : null}
      </section>
    );
  }
  if (status === null) return <p className="moodboards__no-images" role="status">Checking your Pinterest connection…</p>;
  if (status === 'failed') {
    return (
      <p className="field__problem" role="alert">
        Your Pinterest connection could not be checked. <button type="button" className="button button--ghost" onClick={() => void loadStatus()}>Retry</button>
      </p>
    );
  }

  const connect = async (): Promise<void> => {
    setBusy(true);
    const r = await fetch('/api/pinterest/connect/start');
    const body = await readJson(r);
    setBusy(false);
    if (!r.ok || typeof body['url'] !== 'string') { setProblem({ code: 'start_failed', message: 'Could not start connecting. Try again.' }); return; }
    window.location.href = body['url'];
  };

  return (
    <section className="pinterest" data-testid="pinterest-tab" aria-label="Your Pinterest boards">
      {outcome === 'connected' ? <p className="pinterest__note" role="status" data-testid="pinterest-outcome">Pinterest is connected.</p> : null}
      {outcome === 'failed' ? <p className="field__problem" role="alert" data-testid="pinterest-outcome">Connecting to Pinterest did not finish. Try again.</p> : null}

      {!status.connected ? (
        <div className="panel panel--empty" data-testid="pinterest-not-connected">
          <div className="panel__eyebrow">PINTEREST</div>
          <h2 className="panel__headline">Browse your own Pinterest boards here</h2>
          <p className="panel__detail">Costume AI asks only to read your boards and pins. Nothing is posted to Pinterest.</p>
          <button type="button" className="button" data-testid="pinterest-connect" disabled={busy} onClick={() => void connect()}>
            {busy ? 'Connecting…' : 'Connect Pinterest'}
          </button>
        </div>
      ) : (
        <>
          <div className="pinterest__account">
            <span data-testid="pinterest-username">Connected as {status.username ?? 'your Pinterest account'}</span>
            <button
              type="button"
              className="button button--ghost"
              data-testid="pinterest-disconnect"
              onClick={async () => {
                await fetch('/api/pinterest/disconnect', { method: 'POST' });
                setPinterestBoards([]); setOpen(null); setPins([]); setBoardsState('idle');
                await loadStatus();
              }}
            >
              Disconnect
            </button>
          </div>
          {status.status === 'needs_reconnect' ? (
            <div className="field__problem" role="alert" data-testid="pinterest-reconnect">
              Pinterest asked us to reconnect.{' '}
              <button type="button" className="button button--ghost" onClick={() => void connect()}>Reconnect</button>
            </div>
          ) : null}
        </>
      )}

      {problem !== null ? <p className="field__problem" role="alert" data-testid="pinterest-problem" data-code={problem.code}>{problem.message}</p> : null}

      {status.connected && status.status === 'active' && open === null ? (
        <div className="pinterest__boards">
          <label className="field">
            <span className="field__label">Filter your boards</span>
            <input className="field__input" data-testid="pinterest-filter" value={filter} onChange={(e) => setFilter(e.target.value)} />
          </label>
          {boardsState === 'loading' && pinterestBoards.length === 0 ? <p role="status">Loading your boards…</p> : null}
          {boardsState === 'loaded' && pinterestBoards.length === 0 && problem === null ? (
            <p className="moodboards__no-images" data-testid="pinterest-no-boards">No boards on this Pinterest account</p>
          ) : null}
          <ul className="pinterest__board-list" data-testid="pinterest-boards">
            {shown.map((b) => (
              <li key={b.id}>
                <button type="button" className="button button--ghost" data-testid="pinterest-board" data-board-id={b.id} onClick={() => { setOpen(b); setPins([]); void loadPins(b, null); }}>
                  {b.name}{b.pinCount === null ? '' : ` · ${b.pinCount} pin${b.pinCount === 1 ? '' : 's'}`}
                </button>
              </li>
            ))}
          </ul>
          {boardsBookmark !== null ? (
            <button type="button" className="button button--ghost" data-testid="pinterest-boards-more" disabled={boardsState === 'loading'} onClick={() => void loadBoards(boardsBookmark)}>
              Load more boards
            </button>
          ) : null}
        </div>
      ) : null}

      {open !== null ? (
        <div className="pinterest__pins">
          <div className="pinterest__account">
            <h3 className="moodboards__detail-eyebrow">{open.name}</h3>
            <button type="button" className="button button--ghost" data-testid="pinterest-back" onClick={() => setOpen(null)}>All boards</button>
          </div>
          {pinsState === 'loading' && pins.length === 0 ? <p role="status">Loading pins…</p> : null}
          {pinsState === 'loaded' && pins.length === 0 && problem === null ? <p className="moodboards__no-images">No pins on this board.</p> : null}
          <ul className="pinterest__pin-grid" data-testid="pinterest-pins">
            {pins.map((p) => (
              <li key={p.id}>
                <PinTile pin={p} boards={boards} linkFetch={linkFetch} onAdded={onAdded} />
              </li>
            ))}
          </ul>
          {pinsBookmark !== null ? (
            <button type="button" className="button button--ghost" data-testid="pinterest-pins-more" disabled={pinsState === 'loading'} onClick={() => void loadPins(open, pinsBookmark)}>
              Load more
            </button>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}

function PinTile({ pin, boards, linkFetch, onAdded }: {
  pin: Pin; boards: readonly Moodboard[]; linkFetch: boolean; onAdded: () => Promise<void>;
}): React.ReactElement {
  const [adding, setAdding] = useState(false);
  const [boardId, setBoardId] = useState(boards[0]?.id ?? '');
  const [category, setCategory] = useState<MoodboardImageCategory>('other');
  const [rights, setRights] = useState(false);
  const [state, setState] = useState<{ kind: 'idle' | 'working' | 'done' | 'duplicate' } | { kind: 'failed'; message: string }>({ kind: 'idle' });
  const [copied, setCopied] = useState<'no' | 'yes' | 'failed'>('no');
  const title = pin.title ?? 'Untitled pin';

  const add = async (): Promise<void> => {
    setState({ kind: 'working' });
    const r = await fetch(`/api/moodboards/${boardId}/images/from-pinterest`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ pinId: pin.id, confirmRights: true, category }),
    });
    const body = await readJson(r);
    if (!r.ok) {
      const code = typeof body['error'] === 'string' ? body['error'] : `http_${r.status}`;
      setState({ kind: 'failed', message: MESSAGES[code] ?? `The pin was not added (${code}).` });
      return;
    }
    setState({ kind: body['duplicate'] === true ? 'duplicate' : 'done' });
    await onAdded();
  };

  return (
    <article className="pinterest__pin" data-testid="pinterest-pin" data-pin-id={pin.id}>
      {pin.imageUrl !== null ? (
        <img src={pin.imageUrl} alt={title} loading="lazy" referrerPolicy="no-referrer" className="pinterest__pin-image" />
      ) : <div className="moodboards__image-missing" role="img" aria-label={`${title}: Pinterest gave no picture`}>no picture</div>}
      <p className="pinterest__pin-title">{title}</p>
      <a href={pin.link} target="_blank" rel="noopener noreferrer" className="button button--ghost" data-testid="pinterest-pin-open">Open on Pinterest</a>
      {!linkFetch ? (
        <button
          type="button"
          className="button button--ghost"
          data-testid="pinterest-pin-copy"
          onClick={async () => {
            try { await navigator.clipboard.writeText(pin.link); setCopied('yes'); } catch { setCopied('failed'); }
          }}
        >
          {copied === 'yes' ? 'Link copied' : 'Copy link'}
        </button>
      ) : !adding ? (
        <button type="button" className="button" data-testid="pinterest-pin-add" disabled={boards.length === 0} onClick={() => setAdding(true)}>
          {boards.length === 0 ? 'Create a board first' : 'Add to board'}
        </button>
      ) : (
        <div className="pinterest__add" data-testid="pinterest-add-form">
          <label className="field">
            <span className="field__label">Board</span>
            <select className="field__input" data-testid="pinterest-add-board" value={boardId} onChange={(e) => setBoardId(e.target.value)}>
              {boards.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
          </label>
          <label className="field">
            <span className="field__label">Category</span>
            <select className="field__input" value={category} onChange={(e) => setCategory(e.target.value as MoodboardImageCategory)}>
              {MOODBOARD_IMAGE_CATEGORIES.map((c) => <option key={c} value={c}>{MOODBOARD_IMAGE_CATEGORY_LABEL[c]}</option>)}
            </select>
          </label>
          <label className="moodboards__pinterest-rights">
            <input type="checkbox" data-testid="pinterest-add-rights" checked={rights} onChange={(e) => setRights(e.target.checked)} />
            <span>{RIGHTS_NOTICE}</span>
          </label>
          <button type="button" className="button" data-testid="pinterest-add-confirm" disabled={!rights || state.kind === 'working' || boardId === ''} onClick={() => void add()}>
            {state.kind === 'working' ? 'Adding…' : 'Add'}
          </button>
        </div>
      )}
      {state.kind === 'done' ? <p role="status" data-testid="pinterest-pin-added">Added to the board.</p> : null}
      {state.kind === 'duplicate' ? <p role="status" data-testid="pinterest-pin-added">Already on this board</p> : null}
      {state.kind === 'failed' ? <p className="field__problem" role="alert">{state.message}</p> : null}
      {copied === 'failed' ? <p className="field__problem" role="alert">Copying was not allowed; the link is {pin.link}</p> : null}
    </article>
  );
}
