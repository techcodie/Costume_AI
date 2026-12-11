'use client';

/**
 * SIR'S PINTEREST MOOD BOARD — THE REAL PINTEREST (0193). The person's own Pinterest account, connected through
 * Pinterest's official sign-in (routes/pinterest.ts), and a board of theirs imported onto one of the studio's boards.
 *
 *   - Without the studio's Pinterest settings the page says plainly that Pinterest is not connected yet by the studio,
 *     and every board still works with uploaded pictures and kept links. Nothing here names a setting: that is the
 *     operator's, not the designer's (tests/no-operator-words.test.ts).
 *   - "Import the whole board" asks for one page at a time and follows Pinterest's bookmark until there is none,
 *     showing how far it has got; a pin already on the board is not fetched again (the API keeps each pin's id under
 *     a unique index), and a pin whose picture could not be copied is listed with its reason, never dropped.
 *   - "Pick pins one by one" shows the board's pins straight from Pinterest (the browser loads them, no referrer) and
 *     adds one at a time; only the pin's id is sent, and the server looks the pin up itself.
 *
 * Every list is keyed by Pinterest's own ids, never by position or by text a person types.
 */
import { useCallback, useEffect, useRef, useState } from 'react';

import { api, PIN_FAILURE, PINTEREST_SAYS, type Board } from '../../lib/mood-board';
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
export function PinterestStrip({ state, outcome, reload, onImport }: {
  state: PinterestState; outcome: 'connected' | 'failed' | null; reload: () => Promise<void>; onImport: () => void;
}): React.ReactElement {
  const [said, setSaid] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const connect = async (): Promise<void> => {
    setBusy(true);
    const error = await startConnect();
    if (error !== null) { setSaid(error); setBusy(false); }
  };
  const disconnect = async (): Promise<void> => {
    if (!window.confirm('Disconnect Pinterest? Pins already imported stay on your boards.')) return;
    const r = await api('POST', 'pinterest/disconnect');
    setSaid(r.ok ? 'Pinterest is disconnected. Pins already imported stay on your boards.' : r.error);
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
          : state.kind === 'disconnected' ? <span data-testid="mb-pinterest-disconnected">Connect your own Pinterest account to import your boards here. Only reading is asked for: nothing is ever posted to Pinterest.</span>
          : state.needsReconnect ? <span data-testid="mb-pinterest-reconnect">Pinterest asked us to reconnect{state.username === null ? '' : ` ${state.username}`}. Connect again to keep importing.</span>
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
          <button type="button" className="sv-mmb sv-dk" onClick={onImport} data-testid="mb-pinterest-import"><Glyph n="download" s={13} /> Import a Pinterest board</button>
        ) : null}
        {state.kind === 'connected' ? <button type="button" className="sv-mmb" onClick={() => { void disconnect(); }} data-testid="mb-pinterest-disconnect">Disconnect</button> : null}
      </div>
    </section>
  );
}

interface PBoard { id: string; name: string; pinCount: number | null }
interface PPin { id: string; title: string | null; link: string; imageUrl: string | null }
interface ImportPage {
  pinterestBoard: { id: string; name: string; pinCount: number | null } | null;
  added: number; alreadyOnBoard: number; failed: { pinId: string; reason: string }[]; bookmark: string | null;
}
interface Progress { looked: number; added: number; already: number; failed: { pinId: string; reason: string }[]; pinCount: number | null; done: boolean; stopped: string | null }

/** The most pages one run asks for: 400 pages of 25 is 10,000 pins. A board larger than that is imported in runs. */
const MAX_PAGES = 400;

/**
 * Import from Pinterest: choose one of the person's boards, then bring the whole board in, or pick pins one by one.
 * `target` is the studio board to import into (from a board's page); without one, a new board is made, named after
 * the Pinterest board, unless the person chooses one of theirs.
 */
export function PinterestImport({ boards, target, preselect, onClose, onImported }: {
  boards: readonly Board[];
  target: Board | null;
  /** The Pinterest board to import, already chosen ("Import new pins" on a board imported before). */
  preselect: { id: string; name: string } | null;
  onClose: () => void;
  /** Called after pins arrived, with the studio board they arrived on. */
  onImported: (boardId: string) => Promise<void>;
}): React.ReactElement {
  const [list, setList] = useState<PBoard[]>([]);
  const [listMore, setListMore] = useState<string | null>(null);
  const [listState, setListState] = useState<'loading' | 'loaded' | 'idle'>(preselect === null ? 'loading' : 'idle');
  const [problem, setProblem] = useState<string | null>(null);
  const [chosen, setChosen] = useState<{ id: string; name: string } | null>(preselect);
  const [dest, setDest] = useState<string>(target?.id ?? 'new');
  const [rights, setRights] = useState(false);
  const [mode, setMode] = useState<'choose' | 'pins' | 'run'>('choose');
  const [progress, setProgress] = useState<Progress | null>(null);
  const stop = useRef(false);
  const madeBoard = useRef<string | null>(null);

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

  /** The studio board the pins go to: the one chosen, or a new one named after the Pinterest board, made once. */
  const destination = async (): Promise<string | null> => {
    if (dest !== 'new') return dest;
    if (madeBoard.current !== null) return madeBoard.current;
    if (chosen === null) return null;
    const r = await api<{ id: string }>('POST', 'reference-boards', { name: chosen.name.slice(0, 60).trim() || 'Pinterest board' });
    if (!r.ok) { setProblem(r.error); return null; }
    madeBoard.current = r.value.id;
    return r.value.id;
  };

  const run = async (): Promise<void> => {
    if (chosen === null) return;
    stop.current = false;
    setMode('run');
    const boardId = await destination();
    if (boardId === null) { setMode('choose'); return; }
    const p: Progress = { looked: 0, added: 0, already: 0, failed: [], pinCount: null, done: false, stopped: null };
    setProgress({ ...p });
    let bookmark: string | null = null;
    const seen = new Set<string>();
    for (let pages = 0; pages < MAX_PAGES; pages += 1) {
      const r: Awaited<ReturnType<typeof api<ImportPage>>> = await api<ImportPage>('POST', `reference-boards/${boardId}/pinterest/import`, {
        pinterestBoardId: chosen.id, confirmRights: true, ...(bookmark === null ? {} : { bookmark }),
      });
      if (!r.ok) {
        // A plan limit keeps what arrived before it: its answer carries the counts so far.
        const partial = r.body as Partial<ImportPage>;
        p.added += typeof partial.added === 'number' ? partial.added : 0;
        p.already += typeof partial.alreadyOnBoard === 'number' ? partial.alreadyOnBoard : 0;
        if (Array.isArray(partial.failed)) p.failed.push(...partial.failed);
        p.stopped = PINTEREST_SAYS[r.code ?? ''] ?? r.error;
        break;
      }
      const page: ImportPage = r.value;
      if (page.pinterestBoard !== null) p.pinCount = page.pinterestBoard.pinCount;
      p.added += page.added;
      p.already += page.alreadyOnBoard;
      p.failed.push(...page.failed);
      p.looked = p.added + p.already + p.failed.length;
      setProgress({ ...p, failed: [...p.failed] });
      bookmark = page.bookmark;
      if (bookmark === null) break;
      if (seen.has(bookmark)) { p.stopped = 'Pinterest sent the same page twice, so the import stopped there. Import again to carry on.'; break; }
      seen.add(bookmark);
      if (stop.current) { p.stopped = 'Stopped. Import again to carry on: pins already brought in are not fetched again.'; break; }
      if (pages === MAX_PAGES - 1) p.stopped = `Stopped after ${(MAX_PAGES * 25).toLocaleString('en-IN')} pins. Import again to carry on.`;
    }
    p.looked = p.added + p.already + p.failed.length;
    p.done = true;
    setProgress({ ...p, failed: [...p.failed] });
    if (p.added > 0) await onImported(boardId);
  };

  const into = dest === 'new' ? null : boards.find((b) => b.id === dest) ?? null;
  return (
    <div className="sv-mbmo" role="presentation" onClick={(e) => { if (e.target === e.currentTarget && mode !== 'run') onClose(); }}>
      <div className="sv-mbmo-c sv-mbim" role="dialog" aria-label="Import from Pinterest" data-testid="mb-import-dialog">
        <div className="sv-mbim-h">
          <h3>{chosen === null ? 'Import a Pinterest board' : chosen.name}</h3>
          <button type="button" className="sv-mbx" onClick={onClose} aria-label="Close" disabled={mode === 'run' && progress !== null && !progress.done}><StudioIcon n="close" s={12} sw={2.4} /></button>
        </div>
        {problem === null ? null : <p className="sv-mb-err" role="alert" data-testid="mb-import-problem">{problem}</p>}

        {chosen === null ? (
          <>
            <p className="sv-mut">Your own Pinterest boards. Choose one to bring its pins onto {target === null ? 'a board here' : <>the board <b>{target.name}</b></>}.</p>
            <div className="sv-mbim-l" data-testid="mb-import-boards">
              {list.map((b) => (
                <button key={b.id} type="button" className="sv-mbim-b" data-pinterest-board={b.id} data-testid="mb-import-board" onClick={() => setChosen({ id: b.id, name: b.name })}>
                  <b>{b.name}</b><small>{b.pinCount === null ? 'Pins not counted by Pinterest' : `${b.pinCount} pin${b.pinCount === 1 ? '' : 's'}`}</small>
                </button>
              ))}
              {listState === 'loading' ? <p className="sv-mut" aria-busy="true">Reading your Pinterest boards…</p> : null}
              {listState === 'loaded' && list.length === 0 && problem === null ? <p className="sv-mut">Your Pinterest account has no boards yet.</p> : null}
            </div>
            {listMore !== null && listState !== 'loading' ? <button type="button" className="sv-mmb" onClick={() => { void loadBoards(listMore); }} data-testid="mb-import-more">More boards</button> : null}
          </>
        ) : mode === 'choose' ? (
          <div className="sv-mbim-c">
            {target === null ? (
              <label className="sv-mbf">Bring the pins onto
                <select value={dest} onChange={(e) => setDest(e.currentTarget.value)} data-testid="mb-import-dest">
                  <option value="new">A new board, named “{chosen.name.slice(0, 60)}”</option>
                  {boards.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                </select>
              </label>
            ) : <p className="sv-mut">The pins go onto the board <b>{target.name}</b>. Pins already on it are not brought in again.</p>}
            <label className="sv-mb-ck"><input type="checkbox" checked={rights} onChange={(e) => setRights(e.currentTarget.checked)} data-testid="mb-import-rights" /> The pictures belong to their creators on Pinterest; I keep them as internal references for this production. Each keeps its link back to its pin.</label>
            <div className="sv-mbsb">
              {preselect === null ? <button type="button" className="sv-mmb" onClick={() => setChosen(null)}><Glyph n="back" s={13} /> Other boards</button> : null}
              <button type="button" className="sv-mmb" disabled={!rights} onClick={() => setMode('pins')} data-testid="mb-import-pick">Pick pins one by one</button>
              <button type="button" className="sv-mmb sv-dk" disabled={!rights} onClick={() => { void run(); }} data-testid="mb-import-whole"><Glyph n="download" s={13} /> Import the whole board</button>
            </div>
          </div>
        ) : mode === 'pins' ? (
          <PickPins pinterestBoard={chosen} destination={destination} onAdded={async (boardId) => { await onImported(boardId); }} onBack={() => setMode('choose')} />
        ) : (
          <div className="sv-mbim-r" data-testid="mb-import-progress" data-done={progress?.done === true ? 'true' : 'false'}>
            {progress === null ? <p aria-busy="true">Starting…</p> : (
              <>
                <p data-testid="mb-import-count">
                  {progress.done ? 'Done. ' : 'Importing… '}
                  {progress.looked}{progress.pinCount === null ? '' : ` of ${progress.pinCount}`} pin{progress.looked === 1 ? '' : 's'} looked at · {progress.added} added · {progress.already} already on the board{progress.failed.length === 0 ? '' : ` · ${progress.failed.length} could not be copied`}
                </p>
                {progress.stopped === null ? null : <p className="sv-mb-err" role="alert" data-testid="mb-import-stopped">{progress.stopped}</p>}
                {progress.failed.length === 0 ? null : (
                  <ul className="sv-mbim-f" data-testid="mb-import-failed">
                    {progress.failed.map((f) => (
                      <li key={f.pinId} data-pin-id={f.pinId}><a href={`https://www.pinterest.com/pin/${f.pinId}/`} target="_blank" rel="noopener noreferrer">Pin {f.pinId}</a>: {PIN_FAILURE[f.reason] ?? f.reason}</li>
                    ))}
                  </ul>
                )}
                <div className="sv-mbsb">
                  {progress.done ? (
                    <button type="button" className="sv-mmb sv-dk" onClick={onClose} data-testid="mb-import-close">{into === null && madeBoard.current === null ? 'Close' : 'Open the board'}</button>
                  ) : <button type="button" className="sv-mmb" onClick={() => { stop.current = true; }} data-testid="mb-import-stop">Stop after this page</button>}
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

/** One Pinterest board's pins, shown from Pinterest, each added on its own. */
function PickPins({ pinterestBoard, destination, onAdded, onBack }: {
  pinterestBoard: { id: string; name: string };
  destination: () => Promise<string | null>;
  onAdded: (boardId: string) => Promise<void>;
  onBack: () => void;
}): React.ReactElement {
  const [pins, setPins] = useState<PPin[]>([]);
  const [more, setMore] = useState<string | null>(null);
  const [state, setState] = useState<'loading' | 'loaded'>('loading');
  const [problem, setProblem] = useState<string | null>(null);
  const [said, setSaid] = useState<Record<string, string>>({});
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
  const add = async (pin: PPin): Promise<void> => {
    setSaid((s) => ({ ...s, [pin.id]: 'Adding…' }));
    const boardId = await destination();
    if (boardId === null) { setSaid((s) => ({ ...s, [pin.id]: 'No board to add it to.' })); return; }
    const r = await api<{ itemId: string; duplicate: boolean }>('POST', `reference-boards/${boardId}/pinterest/pin`, { pinId: pin.id, confirmRights: true });
    const words = r.ok ? (r.value.duplicate ? 'Already on the board.' : 'Added to the board.') : (PINTEREST_SAYS[r.code ?? ''] ?? PIN_FAILURE[r.code ?? ''] ?? r.error);
    setSaid((s) => ({ ...s, [pin.id]: words }));
    if (r.ok && !r.value.duplicate) await onAdded(boardId);
  };
  return (
    <div data-testid="mb-import-pins">
      <div className="sv-mbsb"><button type="button" className="sv-mmb" onClick={onBack}><Glyph n="back" s={13} /> Back</button></div>
      {problem === null ? null : <p className="sv-mb-err" role="alert">{problem}</p>}
      <div className="sv-mbim-p">
        {pins.map((p) => (
          <figure key={p.id} data-pin-id={p.id} data-testid="mb-import-pin">
            {/* Shown by the browser straight from Pinterest, never fetched by the studio to browse. */}
            {/* eslint-disable-next-line @next/next/no-img-element -- Pinterest's own picture address, shown as Pinterest serves it */}
            {p.imageUrl === null ? <span className="sv-mbe">No picture</span> : <img src={p.imageUrl} alt={p.title ?? 'Pinterest pin'} loading="lazy" referrerPolicy="no-referrer" />}
            <figcaption>
              <b>{p.title ?? 'Pinterest pin'}</b>
              <a href={p.link} target="_blank" rel="noopener noreferrer">Open on Pinterest</a>
              {said[p.id] === undefined
                ? <button type="button" className="sv-mmb sv-dk" onClick={() => { void add(p); }} data-testid="mb-import-pin-add">Add</button>
                : <em data-testid="mb-import-pin-said">{said[p.id]}</em>}
            </figcaption>
          </figure>
        ))}
      </div>
      {state === 'loading' ? <p className="sv-mut" aria-busy="true">Reading the pins…</p> : null}
      {state === 'loaded' && pins.length === 0 && problem === null ? <p className="sv-mut">This board has no pins.</p> : null}
      {more !== null && state === 'loaded' ? <button type="button" className="sv-mmb" onClick={() => { void load(more); }} data-testid="mb-import-pins-more">More pins</button> : null}
    </div>
  );
}
