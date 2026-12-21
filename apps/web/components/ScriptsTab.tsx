'use client';

/**
 * THE SCRIPTS TAB AND THE E-BOOK VIEWER (preview36 `#scriptTab`, `openScripts`,
 * `ebookOverlay`, `openEbook`) — Update 5, Prompt 13c.
 *
 * ── THE TAB ──
 *
 * A 📜 tab on the right edge of every Designer page opens a side pane, "📜
 * Scripts": one row per production (every one, `GET /v1/script-shelf`), each
 * parsed script with its file name, format, the parser's page count and the
 * day it was uploaded, and:
 *
 *   Read     opens the script in the e-book viewer;
 *   Upload   switches to that production and opens Scene Studio, whose upload
 *            is the one place a script is parsed (the parser owns parsing).
 *
 * ── THE VIEWER ──
 *
 * A full-screen overlay that turns the script's pages as the parser holds
 * them. It is My Canvas's book (`ScriptBook`), not a second renderer, so the
 * pages are the parser's and every page number follows the provenance rule:
 * the script's printed number where it prints one, our count, marked "(our
 * count)", where it does not (`lib/page-labels.ts`).
 *
 * The HTML's Letterhead and Share buttons only showed a notice; they are not
 * drawn. Its "Download A4 PDF" is My Canvas's reader, one click away.
 *
 * Both are native modal dialogs: the page behind is inert, Escape closes, and
 * focus returns to what opened them. A failed read says so, never "no scripts".
 *
 * ── BELOW 700px (Update 5, Prompt 17.5) ──
 *
 * The edge tab is hidden there, so it never covers a narrow page; the Menu
 * bar's More menu offers "Scripts" instead and opens this same pane with
 * OPEN_SCRIPTS_EVENT. Focus then returns to the page, as from any menu entry.
 */
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';

import type { Scene } from '../lib/api';
import { FluentIcon } from './FluentIcon';
import { hrefFor } from '../lib/entities';
import { scriptFormatLabel } from '../lib/script-format';

/** Dispatched on `window` by the Menu bar's More menu to open the pane. */
export const OPEN_SCRIPTS_EVENT = 'costume:open-scripts';

export interface ShelfScript {
  id: string;
  filename: string | null;
  sourceFormat: string;
  mime: string | null;
  pageCount: number | null;
  sceneCount: number | null;
  status: string;
  uploadedAt: string;
}
export interface ShelfProduction { id: string; title: string; typeLabel: string | null; scripts: ShelfScript[] }

/** The parser has written its scenes (0000_initial's `scripts_status_valid`). */
const PARSED = new Set(['ready', 'analyzing']);
const day = (iso: string): string => new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });

type Shelf = { state: 'loading' } | { state: 'failed' } | { state: 'ok'; productions: ShelfProduction[] };
/* The book's code comes with the script: fetched beside the scenes when one is opened, never with every page. */
type BookComponent = typeof import('./ScriptBook')['ScriptBook'];
type Book = { state: 'loading' } | { state: 'failed'; why: string } | { state: 'ok'; scenes: Scene[]; ScriptBook: BookComponent };

function Viewer({ production, script, onClose }: { production: ShelfProduction; script: ShelfScript; onClose: () => void }): React.ReactElement {
  const [book, setBook] = useState<Book>({ state: 'loading' });
  useEffect(() => {
    let live = true;
    void (async () => {
      try {
        const [r, code] = await Promise.all([
          fetch(`/api/script-book/${encodeURIComponent(script.id)}?projectId=${encodeURIComponent(production.id)}`, { cache: 'no-store' }),
          import('./ScriptBook'),
        ]);
        const body = await r.json().catch(() => null) as { scenes?: Scene[]; error?: string } | null;
        if (!live) return;
        setBook(r.ok && Array.isArray(body?.scenes) ? { state: 'ok', scenes: body.scenes, ScriptBook: code.ScriptBook } : { state: 'failed', why: body?.error ?? 'The script could not be read.' });
      } catch {
        if (live) setBook({ state: 'failed', why: 'The script could not be read.' });
      }
    })();
    return () => { live = false; };
  }, [production.id, script.id]);
  return (
    <div className="ebk__frame" data-testid="script-viewer" data-script={script.id}>
      <div className="ebk__top">
        <h3 className="ebk__title" id="script-viewer-title">Script: <em>{script.filename ?? 'Untitled file'}</em></h3>
        <span className="ebk__tag">{production.typeLabel ?? 'Type not set'} · {production.title}</span>
        <span className="ebk__spacer" aria-hidden="true" />
        <Link className="button button--ghost button--sm" href={hrefFor('script', script.id)} data-testid="script-viewer-canvas">Open in My Canvas · Download A4 PDF</Link>
        <button type="button" className="ebk__close" aria-label="Close the script" onClick={onClose} data-testid="script-viewer-close">×</button>
      </div>
      <div className="ebk__body">
        {book.state === 'loading' ? <p className="know__hint" aria-live="polite">Reading the script…</p>
          : book.state === 'failed' ? <p className="tprof__error" role="alert" data-testid="script-viewer-failed">{book.why} Nothing here is guessed.</p>
            : <book.ScriptBook scenes={book.scenes} />}
      </div>
    </div>
  );
}

export function ScriptsTab({ currentProjectId }: { currentProjectId: string | null }): React.ReactElement {
  const tab = useRef<HTMLButtonElement>(null);
  const paneRef = useRef<HTMLDialogElement>(null);
  const viewerRef = useRef<HTMLDialogElement>(null);
  const [paneOpen, setPaneOpen] = useState(false);
  const [shelf, setShelf] = useState<Shelf>({ state: 'loading' });
  const [reading, setReading] = useState<{ production: ShelfProduction; script: ShelfScript } | null>(null);
  const [switching, setSwitching] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    if (!paneOpen) return undefined;
    let live = true;
    setShelf({ state: 'loading' });
    void (async () => {
      try {
        const r = await fetch('/api/script-shelf', { cache: 'no-store' });
        const body = await r.json().catch(() => null) as { productions?: ShelfProduction[] } | null;
        if (!live) return;
        setShelf(r.ok && Array.isArray(body?.productions) ? { state: 'ok', productions: body.productions } : { state: 'failed' });
      } catch {
        if (live) setShelf({ state: 'failed' });
      }
    })();
    return () => { live = false; };
  }, [paneOpen]);

  const openPane = (): void => {
    const d = paneRef.current;
    if (d !== null && !d.open) d.showModal();
    setProblem(null);
    setPaneOpen(true);
  };
  useEffect(() => {
    window.addEventListener(OPEN_SCRIPTS_EVENT, openPane);
    return () => window.removeEventListener(OPEN_SCRIPTS_EVENT, openPane);
  });
  const read = (production: ShelfProduction, script: ShelfScript): void => {
    paneRef.current?.close();
    setReading({ production, script });
    const v = viewerRef.current;
    if (v !== null && !v.open) v.showModal();
  };
  /** Upload: that production becomes the one the studio is on, then Scene Studio's upload. */
  const upload = async (projectId: string): Promise<void> => {
    if (projectId === currentProjectId) { window.location.assign('/scene'); return; }
    setSwitching(projectId); setProblem(null);
    const r = await fetch('/api/projects/switch', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ projectId }) }).catch(() => null);
    if (r === null || !r.ok) { setSwitching(null); setProblem('That production could not be opened. Nothing was changed.'); return; }
    window.location.assign('/scene');
  };

  return (
    <>
      <button ref={tab} type="button" className="scrt__tab" title="Scripts" aria-label="Scripts" aria-haspopup="dialog" onClick={openPane} data-testid="scripts-tab">
        <FluentIcon name="scroll" size={20} />
      </button>
      <dialog
        ref={paneRef}
        className="scrt__pane"
        aria-labelledby="scripts-pane-title"
        data-testid="scripts-pane"
        onClose={() => { setPaneOpen(false); if (reading === null) tab.current?.focus(); }}
        onClick={(e) => { if (e.target === e.currentTarget) paneRef.current?.close(); }}
      >
        <div className="scrt__head">
          <h3 className="scrt__title" id="scripts-pane-title">📜 Scripts</h3>
          <button type="button" className="ebk__close" aria-label="Close the scripts" onClick={() => paneRef.current?.close()} data-testid="scripts-pane-close">×</button>
        </div>
        {problem === null ? null : <p className="tprof__error" role="alert" data-testid="scripts-problem">{problem}</p>}
        {!paneOpen ? null : shelf.state === 'loading' ? <p className="know__hint" aria-live="polite">Reading your scripts…</p>
          : shelf.state === 'failed' ? <p className="tprof__error" role="alert" data-testid="scripts-failed">Your scripts could not be read. Nothing here is guessed; close and open the tab to try again.</p>
            : (
              <ul className="scrt__list" data-testid="scripts-list">
                {shelf.productions.map((p) => {
                  const parsed = p.scripts.filter((s) => PARSED.has(s.status));
                  const reading_ = p.scripts.filter((s) => !PARSED.has(s.status) && s.status !== 'failed').length;
                  const failed = p.scripts.filter((s) => s.status === 'failed').length;
                  return (
                    <li key={p.id} className={`scrt__row${p.id === currentProjectId ? ' is-current' : ''}`} data-testid="scripts-production" data-project={p.id}>
                      <div className="scrt__row-head">
                        <b>{p.title}</b>
                        {p.id === currentProjectId ? <small> · the production you are on</small> : null}
                      </div>
                      {parsed.length === 0 && reading_ === 0 && failed === 0 ? <small className="scrt__none">No script attached</small> : null}
                      {parsed.map((s) => (
                        <div key={s.id} className="scrt__script" data-testid="scripts-script" data-script={s.id}>
                          <span className="scrt__file">📄 {s.filename ?? 'Untitled file'}</span>
                          <small className="scrt__facts" data-testid="scripts-script-facts">
                            {scriptFormatLabel(s.sourceFormat, s.mime)} · {s.pageCount === null ? 'pages not counted' : `${s.pageCount} page${s.pageCount === 1 ? '' : 's'}, as the parser read them`} · uploaded {day(s.uploadedAt)}
                          </small>
                          <button type="button" className="button button--primary button--sm" onClick={() => read(p, s)} data-testid="scripts-read">Read</button>
                        </div>
                      ))}
                      {reading_ === 0 ? null : <small className="scrt__none">{reading_ === 1 ? 'One script is' : `${reading_} scripts are`} still being read by the parser.</small>}
                      {failed === 0 ? null : <small className="scrt__none">{failed === 1 ? 'One upload' : `${failed} uploads`} could not be read; open Scene Studio to see why.</small>}
                      <button type="button" className="button button--ghost button--sm scrt__upload" disabled={switching !== null} onClick={() => { void upload(p.id); }} data-testid="scripts-upload">
                        {switching === p.id ? 'Opening…' : 'Upload'}
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
      </dialog>
      <dialog
        ref={viewerRef}
        className="ebk"
        aria-labelledby="script-viewer-title"
        data-testid="script-viewer-dialog"
        onClose={() => { setReading(null); tab.current?.focus(); }}
      >
        {reading === null ? null : <Viewer production={reading.production} script={reading.script} onClose={() => viewerRef.current?.close()} />}
      </dialog>
    </>
  );
}
