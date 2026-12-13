'use client';

/**
 * SIR'S PINTEREST MOOD BOARD — THE REAL PINTEREST (0193). The person's own Pinterest account, connected through
 * Pinterest's official sign-in (routes/pinterest.ts), and their boards and pins SHOWN here, straight from Pinterest.
 *
 *   - Without the studio's Pinterest settings the page says plainly that Pinterest is not connected yet by the studio,
 *     and every board still works with uploaded pictures and kept links. Nothing here names a setting: that is the
 *     operator's, not the designer's (tests/no-operator-words.test.ts).
 *   - NOTHING IS COPIED. Pinterest's rules for apps forbid keeping what is read through its API and making new
 *     pictures from pins (apps/api/src/moodboards/pinterest-policy.ts), so a board's pins are shown live, each with
 *     "Open on Pinterest" and "Copy link", and the window says why nothing is saved. The import this replaced copied
 *     every picture into the studio's storage.
 *
 * Every list is keyed by Pinterest's own ids, never by position or by text a person types.
 */
import { useCallback, useEffect, useState } from 'react';

import { api, PINTEREST_SAYS } from '../../lib/mood-board';
import { StudioIcon } from '../studio/StudioIcon';
import { Glyph } from './glyphs';

export type PinterestState =
  | { kind: 'checking' }
  | { kind: 'off' }
  | { kind: 'unreadable'; error: string }
  | { kind: 'disconnected' }
  | { kind: 'connected'; username: string | null; needsReconnect: boolean };

/** The signed-in person's Pinterest connection, read from the API; `off` when the studio has not set Pinterest up. */
export function usePinterest(): { state: PinterestState; reload: () => Promise<void> } {
  const [state, setState] = useState<PinterestState>({ kind: 'checking' });
  const reload = useCallback(async () => {
    const r = await api<{ connected: boolean; username: string | null; status: string | null }>('GET', 'pinterest/status');
    if (r.ok) {
      setState(r.value.connected ? { kind: 'connected', username: r.value.username, needsReconnect: r.value.status !== 'active' } : { kind: 'disconnected' });
    } else if (r.status === 404) {
      setState({ kind: 'off' });
    } else {
      setState({ kind: 'unreadable', error: r.error });
    }
  }, []);
  useEffect(() => { void reload(); }, [reload]);
  return { state, reload };
}

async function startConnect(): Promise<string | null> {
  const r = await api<{ url: string }>('GET', 'pinterest/connect/start?return=board');
  if (!r.ok) return r.error;
  window.location.assign(r.value.url);
  return null;
}

/** The Pinterest card on the boards page: the connection as it is, and what can be done from here. */
export function PinterestStrip({ state, outcome, reload, onBrowse }: {
  state: PinterestState; outcome: 'connected' | 'failed' | null; reload: () => Promise<void>; onBrowse: () => void;
}): React.ReactElement {
  const [said, setSaid] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const connect = async (): Promise<void> => {
    setBusy(true);
    const error = await startConnect();
    if (error !== null) { setSaid(error); setBusy(false); }
  };
  const disconnect = async (): Promise<void> => {
    if (!window.confirm('Disconnect Pinterest?')) return;
    const r = await api('POST', 'pinterest/disconnect');
    setSaid(r.ok ? 'Pinterest is disconnected.' : r.error);
    await reload();
  };
  return (
    <section className="sv-mbpi" data-testid="mb-pinterest" data-state={state.kind} aria-label="Pinterest">
      <span className="sv-mbpi-l"><Glyph n="pin" s={15} /></span>
      <div className="sv-mbpi-t">
        <b>Pinterest</b>
        {state.kind === 'checking' ? <span aria-busy="true">Checking your Pinterest connection…</span>
          : state.kind === 'off' ? <span data-testid="mb-pinterest-off">Pinterest is not connected yet by the studio. Your boards still work: add images from your computer, or keep a Pinterest pin&rsquo;s link with its picture.</span>
          : state.kind === 'unreadable' ? <span role="alert">Your Pinterest connection could not be checked just now: {state.error}</span>
          : state.kind === 'disconnected' ? <span data-testid="mb-pinterest-disconnected">Connect your own Pinterest account to see your boards here, straight from Pinterest. Only reading is asked for: nothing is ever posted to Pinterest, and no pin is copied.</span>
          : state.needsReconnect ? <span data-testid="mb-pinterest-reconnect">Pinterest asked us to reconnect{state.username === null ? '' : ` ${state.username}`}. Connect again to keep seeing your boards.</span>
          : <span data-testid="mb-pinterest-account">Connected as <b>{state.username ?? 'your Pinterest account'}</b></span>}
        {outcome === 'connected' && state.kind === 'connected' ? <em role="status" data-testid="mb-pinterest-outcome">Pinterest is connected.</em> : null}
        {outcome === 'failed' ? <em role="alert" data-testid="mb-pinterest-outcome">Pinterest did not connect. Try again.</em> : null}
        {said === null ? null : <em role="status" data-testid="mb-pinterest-said">{said}</em>}
      </div>
      <div className="sv-mbpi-a">
        {state.kind === 'disconnected' || (state.kind === 'connected' && state.needsReconnect) ? (
          <button type="button" className="sv-mmb sv-dk" disabled={busy} onClick={() => { void connect(); }} data-testid="mb-pinterest-connect">
            {busy ? 'Opening Pinterest…' : state.kind === 'connected' ? 'Reconnect Pinterest' : 'Connect Pinterest'}
          </button>
        ) : null}
        {state.kind === 'connected' && !state.needsReconnect ? (
          <button type="button" className="sv-mmb sv-dk" onClick={onBrowse} data-testid="mb-pinterest-browse"><Glyph n="pin" s={13} /> Your Pinterest boards</button>
        ) : null}
        {state.kind === 'connected' ? <button type="button" className="sv-mmb" onClick={() => { void disconnect(); }} data-testid="mb-pinterest-disconnect">Disconnect</button> : null}
      </div>
    </section>
  );
}

interface PBoard { id: string; name: string; pinCount: number | null }
interface PPin { id: string; title: string | null; link: string; imageUrl: string | null }

/** Said in the window, once: why a pin is shown and never kept. */
export const NOT_COPIED_NOTE = 'Shown straight from Pinterest. Pinterest’s rules for apps do not allow keeping copies of pins, so nothing here is saved to your boards: open a pin on Pinterest, or upload your own picture to a board.';

/**
 * The person's own Pinterest boards and, once one is chosen, its pins — read from Pinterest each time and kept
 * nowhere. `preselect` opens straight onto one board (a board made before from that Pinterest board).
 */
export function PinterestBrowse({ preselect, onClose }: {
  preselect: { id: string; name: string } | null;
  onClose: () => void;
}): React.ReactElement {
  const [list, setList] = useState<PBoard[]>([]);
  const [listMore, setListMore] = useState<string | null>(null);
  const [listState, setListState] = useState<'loading' | 'loaded' | 'idle'>(preselect === null ? 'loading' : 'idle');
  const [problem, setProblem] = useState<string | null>(null);
  const [chosen, setChosen] = useState<{ id: string; name: string } | null>(preselect);

  const loadBoards = useCallback(async (bookmark: string | null) => {
    setListState('loading');
    const r = await api<{ boards: PBoard[]; bookmark: string | null }>('GET', `pinterest/boards${bookmark === null ? '' : `?bookmark=${encodeURIComponent(bookmark)}`}`);
    if (!r.ok) { setProblem(PINTEREST_SAYS[r.code ?? ''] ?? r.error); setListState('loaded'); return; }
    setProblem(null);
    setList((was) => {
      const known = new Set(was.map((b) => b.id));
      return [...was, ...r.value.boards.filter((b) => !known.has(b.id))];
    });
    setListMore(r.value.bookmark);
    setListState('loaded');
  }, []);
  useEffect(() => { if (preselect === null) void loadBoards(null); }, [loadBoards, preselect]);
  // Choosing "Other boards" after opening straight onto one: the list is read then, not before.
  useEffect(() => { if (chosen === null && listState === 'idle') void loadBoards(null); }, [chosen, listState, loadBoards]);

  return (
    <div className="sv-mbmo" role="presentation" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="sv-mbmo-c sv-mbim" role="dialog" aria-label="Your Pinterest boards" data-testid="mb-pins-dialog">
        <div className="sv-mbim-h">
          <h3>{chosen === null ? 'Your Pinterest boards' : chosen.name}</h3>
          <button type="button" className="sv-mbx" onClick={onClose} aria-label="Close" data-testid="mb-pins-close"><StudioIcon n="close" s={12} sw={2.4} /></button>
        </div>
        <p className="sv-mut" data-testid="mb-pins-rule">{NOT_COPIED_NOTE}</p>
        {problem === null ? null : <p className="sv-mb-err" role="alert" data-testid="mb-pins-problem">{problem}</p>}
        {chosen === null ? (
          <>
            <div className="sv-mbim-l" data-testid="mb-pins-boards">
              {list.map((b) => (
                <button key={b.id} type="button" className="sv-mbim-b" data-pinterest-board={b.id} data-testid="mb-pins-board" onClick={() => setChosen({ id: b.id, name: b.name })}>
                  <b>{b.name}</b><small>{b.pinCount === null ? 'Pins not counted by Pinterest' : `${b.pinCount} pin${b.pinCount === 1 ? '' : 's'}`}</small>
                </button>
              ))}
              {listState === 'loading' ? <p className="sv-mut" aria-busy="true">Reading your Pinterest boards…</p> : null}
              {listState === 'loaded' && list.length === 0 && problem === null ? <p className="sv-mut">Your Pinterest account has no boards yet.</p> : null}
            </div>
            {listMore !== null && listState !== 'loading' ? <button type="button" className="sv-mmb" onClick={() => { void loadBoards(listMore); }} data-testid="mb-pins-more-boards">More boards</button> : null}
          </>
        ) : (
          <BoardPins pinterestBoard={chosen} onBack={() => setChosen(null)} />
        )}
      </div>
    </div>
  );
}

/** One Pinterest board's pins, shown by the browser straight from Pinterest, each with its way back to Pinterest. */
function BoardPins({ pinterestBoard, onBack }: { pinterestBoard: { id: string; name: string }; onBack: () => void }): React.ReactElement {
  const [pins, setPins] = useState<PPin[]>([]);
  const [more, setMore] = useState<string | null>(null);
  const [state, setState] = useState<'loading' | 'loaded'>('loading');
  const [problem, setProblem] = useState<string | null>(null);
  const [copied, setCopied] = useState<Record<string, 'yes' | 'failed'>>({});
  const load = useCallback(async (bookmark: string | null) => {
    setState('loading');
    const r = await api<{ pins: PPin[]; bookmark: string | null }>('GET', `pinterest/boards/${pinterestBoard.id}/pins${bookmark === null ? '' : `?bookmark=${encodeURIComponent(bookmark)}`}`);
    if (!r.ok) { setProblem(PINTEREST_SAYS[r.code ?? ''] ?? r.error); setState('loaded'); return; }
    setProblem(null);
    setPins((was) => {
      const known = new Set(was.map((p) => p.id));
      return [...was, ...r.value.pins.filter((p) => !known.has(p.id))];
    });
    setMore(r.value.bookmark);
    setState('loaded');
  }, [pinterestBoard.id]);
  useEffect(() => { void load(null); }, [load]);
  const copy = async (pin: PPin): Promise<void> => {
    try { await navigator.clipboard.writeText(pin.link); setCopied((c) => ({ ...c, [pin.id]: 'yes' })); } catch { setCopied((c) => ({ ...c, [pin.id]: 'failed' })); }
  };
  return (
    <div data-testid="mb-pins-pins">
      <div className="sv-mbsb"><button type="button" className="sv-mmb" onClick={onBack} data-testid="mb-pins-back"><Glyph n="back" s={13} /> Other boards</button></div>
      {problem === null ? null : <p className="sv-mb-err" role="alert">{problem}</p>}
      <div className="sv-mbim-p">
        {pins.map((p) => (
          <figure key={p.id} data-pin-id={p.id} data-testid="mb-pins-pin">
            {/* Shown by the browser straight from Pinterest, never fetched or kept by the studio. */}
            {/* eslint-disable-next-line @next/next/no-img-element -- Pinterest's own picture address, shown as Pinterest serves it */}
            {p.imageUrl === null ? <span className="sv-mbe">No picture</span> : <img src={p.imageUrl} alt={p.title ?? 'Pinterest pin'} loading="lazy" referrerPolicy="no-referrer" />}
            <figcaption>
              <b>{p.title ?? 'Pinterest pin'}</b>
              <a href={p.link} target="_blank" rel="noopener noreferrer" data-testid="mb-pins-open">Open on Pinterest</a>
              <button type="button" className="sv-mmb" onClick={() => { void copy(p); }} data-testid="mb-pins-copy">
                {copied[p.id] === 'yes' ? 'Link copied' : copied[p.id] === 'failed' ? 'Could not copy' : 'Copy link'}
              </button>
            </figcaption>
          </figure>
        ))}
      </div>
      {state === 'loading' ? <p className="sv-mut" aria-busy="true">Reading the pins…</p> : null}
      {state === 'loaded' && pins.length === 0 && problem === null ? <p className="sv-mut">This board has no pins.</p> : null}
      {more !== null && state === 'loaded' ? <button type="button" className="sv-mmb" onClick={() => { void load(more); }} data-testid="mb-pins-more">More pins</button> : null}
    </div>
  );
}
