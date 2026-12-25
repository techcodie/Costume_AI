'use client';

/**
 * THE CHAT, SAVED AS A PDF (sir's 19 December call: a long answer kept; lib/assistant-document.ts builds it).
 *
 * The button in the corner's top bar opens the conversation as a printed sheet, on top of the page: the questions,
 * the answers with their [n] (quoted, or written by AI from the library: the sheet says which), where each came from, and the notes' pictures. "Print / Save as PDF" is
 * the browser's own print, where "Save as PDF" is one of the printers; while the sheet is open, the page title is
 * the file's name and nothing but the sheet is printed. Nothing is uploaded or kept: the copy is the one on screen.
 *
 * The sheet is a dialog: focus goes to its Print button, stays inside while it is open (a click on its words
 * focuses the sheet itself, so Escape and Tab still reach it), and goes back to the button that opened it; Escape
 * closes it. The time it says it was saved is never older than what is on it: stamped as it opens, again as the
 * chat it follows changes, and again as it is printed.
 */
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal, flushSync } from 'react-dom';

import { documentOf, hasConversation, type ChatDocument, type DocBlock } from '../../lib/assistant-document';
import { sourceMark } from '../../lib/assistant-media';
import type { ChatEntry } from '../../lib/useAssistant';
import { StudioIcon } from './StudioIcon';

const SAVE_LABEL = 'Save this chat as PDF';
/** How long Print waits for the sheet's pictures before it is offered anyway: a stalled picture never stops a save. */
const PICTURE_WAIT_MS = 8000;

function Turn({ b, bot }: { b: DocBlock; bot: string }): React.ReactElement {
  switch (b.kind) {
    case 'asked':
      return (
        <li className="asst-doc__turn asst-doc__asked" data-testid="assistant-doc-asked" data-entry={b.id}>
          <b className="asst-doc__who">Asked</b>
          <p>{b.text}</p>
          {b.file === null ? null : <small>Attached: {b.file}</small>}
        </li>
      );
    case 'answer':
      return (
        <li className="asst-doc__turn" data-testid="assistant-doc-answer" data-entry={b.id}>
          <b className="asst-doc__who">{bot}</b>
          <p className="asst-doc__quote">
            {b.passages.map((p) => <span key={p.id}>{p.text} <span className="asst-doc__n">{sourceMark(p.source)}</span> </span>)}
          </p>
          {b.pictures.length === 0 ? null : (
            <div className="asst-doc__pics">
              {b.pictures.map((p) => (
                <figure key={p.key} data-testid="assistant-doc-picture">
                  <img src={p.url} alt={p.name} />
                  <figcaption>{p.name} <span className="asst-doc__n">{sourceMark(p.n)}</span></figcaption>
                </figure>
              ))}
            </div>
          )}
          {b.sources.length === 0 ? null : (
            <div className="asst-doc__src">
              <small>{b.written === true ? 'Written by AI from' : 'Quoted from'}</small>
              <ul data-testid="assistant-doc-sources">{b.sources.map((s) => <li key={s}>{s}</li>)}</ul>
            </div>
          )}
          {b.lines.map((l) => <p key={l} className="asst-doc__line">{l}</p>)}
          {b.visit.map((v) => <p key={v.id} className="asst-doc__line">{v.path}: {v.url}</p>)}
        </li>
      );
    case 'said':
      return (
        <li className="asst-doc__turn" data-testid="assistant-doc-said" data-entry={b.id}>
          <b className="asst-doc__who">{bot}</b>
          <p>{b.text}</p>
          {b.lines.map((l) => <p key={l} className="asst-doc__line">{l}</p>)}
          {b.visit.map((v) => <p key={v.id} className="asst-doc__line">{v.path}: {v.url}</p>)}
        </li>
      );
    case 'aside':
      return <li className="asst-doc__turn asst-doc__aside" data-testid="assistant-doc-aside" data-entry={b.id}><p>{b.text}</p></li>;
    case 'unanswered':
      return <li className="asst-doc__turn asst-doc__aside" data-testid="assistant-doc-unanswered" data-entry={b.id}><p>{b.text}</p></li>;
  }
}

function Sheet({ doc, onClose, onPrinting }: { doc: ChatDocument; onClose: () => void; onPrinting: () => void }): React.ReactElement {
  const headingId = useId();
  const root = useRef<HTMLDivElement | null>(null);
  const printBtn = useRef<HTMLButtonElement | null>(null);
  /* The file's name as it is now, for the print listener set up once below. */
  const fileName = useRef(doc.title);
  fileName.current = doc.title;
  /* The name this sheet last gave the page, exactly: the page's own title goes back only while that is still showing. */
  const named = useRef<string | null>(null);
  /* Pictures on the sheet still loading. The Print button waits for them, for up to PICTURE_WAIT_MS: printed before
     they arrive, the PDF has empty boxes (each is fetched afresh when the sheet opens). One that fails counts as
     arrived: its words are printed. The browser's own print shortcut does not ask, and can still be too quick. */
  const [loadingPictures, setLoadingPictures] = useState(0);
  const [gaveUp, setGaveUp] = useState(false);
  const pictureKeys = doc.blocks.flatMap((b) => (b.kind === 'answer' ? b.pictures.map((p) => p.key) : [])).join(' ');
  /* Counted before the first paint, so Print is never shown ready, focused and announced, before the count. */
  useLayoutEffect(() => {
    const el = root.current;
    if (el === null) return undefined;
    const imgs = Array.from(el.querySelectorAll('img'));
    const count = (): void => setLoadingPictures(imgs.filter((i) => !i.complete).length);
    count();
    setGaveUp(false);
    const timer = setTimeout(() => setGaveUp(true), PICTURE_WAIT_MS);
    for (const i of imgs) {
      i.addEventListener('load', count);
      i.addEventListener('error', count);
    }
    return () => {
      clearTimeout(timer);
      for (const i of imgs) {
        i.removeEventListener('load', count);
        i.removeEventListener('error', count);
      }
    };
  }, [pictureKeys]);
  const waiting = loadingPictures > 0 && !gaveUp;

  useEffect(() => {
    printBtn.current?.focus();
    // While the sheet is open the page is named for the file, so "Save as PDF" offers that name; and the sheet is
    // stamped with the moment it is printed.
    const was = document.title;
    const before = (): void => {
      onPrinting();
      document.title = fileName.current;
      named.current = document.title;
    };
    // The page's own title back, only while the name this sheet gave it is still showing: if the page has changed
    // meanwhile, its title is the new page's and stays.
    const restore = (): void => {
      if (named.current !== null && document.title === named.current) document.title = was;
      named.current = null;
    };
    window.addEventListener('beforeprint', before);
    window.addEventListener('afterprint', restore);
    return () => {
      window.removeEventListener('beforeprint', before);
      window.removeEventListener('afterprint', restore);
      restore();
    };
  }, [onPrinting]);

  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>): void => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      onClose();
      return;
    }
    if (e.key !== 'Tab' || root.current === null) return;
    const all = Array.from(root.current.querySelectorAll<HTMLElement>('button, a[href], [tabindex]:not([tabindex="-1"])'));
    const first = all[0];
    const last = all[all.length - 1];
    if (first === undefined || last === undefined) return;
    // From the sheet itself (after a click on its words), back goes to the last button, not out of the dialog.
    const atStart = document.activeElement === first || document.activeElement === root.current;
    if (e.shiftKey && atStart) { e.preventDefault(); last.focus(); } else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  };

  return (
    <div ref={root} className="asst-doc" role="dialog" aria-modal="true" aria-labelledby={headingId} tabIndex={-1} onKeyDown={onKeyDown} data-testid="assistant-doc">
      <div className="asst-doc__bar no-print">
        <button ref={printBtn} type="button" className="button" aria-disabled={waiting}
          onClick={() => {
            if (waiting) return;
            document.title = doc.title;
            named.current = document.title;
            window.print();
          }} data-testid="assistant-doc-print">
          {waiting ? 'Loading the pictures…' : 'Print / Save as PDF'}
        </button>
        <button type="button" className="button button--ghost" onClick={onClose} data-testid="assistant-doc-close">Close</button>
        <p>To keep it as a file, choose “Save as PDF” as the printer.</p>
      </div>
      <article className="print-sheet asst-doc__sheet" data-testid="assistant-doc-sheet">
        <header className="print-sheet__header">
          <p className="print-sheet__org">{doc.bot}</p>
          <h1 id={headingId} className="print-sheet__title">Conversation</h1>
          <dl className="print-sheet__meta">
            <dt>Page</dt><dd data-testid="assistant-doc-page">{doc.page.name} · {doc.page.url}</dd>
            <dt>Saved</dt><dd data-testid="assistant-doc-saved">{doc.saved}</dd>
          </dl>
          <p className="print-sheet__note" data-testid="assistant-doc-how">{doc.how}</p>
        </header>
        <ol className="asst-doc__turns">
          {doc.blocks.map((b) => <Turn key={b.id} b={b} bot={doc.bot} />)}
        </ol>
      </article>
    </div>
  );
}

/** The top bar's button, and the sheet it opens. */
export function SaveChat({ entries, bot, pageName, path, openSignal = 0 }: {
  entries: readonly ChatEntry[]; bot: string; pageName: string; path: string;
  /** Moves when the human assistant is asked to "put it in a PDF": the sheet opens, as the button would. */
  openSignal?: number;
}): React.ReactElement {
  /* When the copy on the sheet was saved; null while it is closed. The sheet follows the chat while open, so an
     answer that arrives meanwhile is on it — and the time moves with it, so it is never older than what it dates. */
  const [savedAt, setSavedAt] = useState<Date | null>(null);
  const opener = useRef<HTMLButtonElement | null>(null);
  const any = hasConversation(entries);
  const isOpen = savedAt !== null;
  useEffect(() => {
    if (isOpen) setSavedAt(new Date());
  }, [entries, isOpen]);
  /* Another page is another conversation (the chat starts again there): the sheet for this one closes. */
  useEffect(() => {
    setSavedAt(null);
  }, [path]);
  /* Asked for by voice: opened as the button opens it, and only once there is a conversation to put on it. */
  const anyRef = useRef(any);
  anyRef.current = any;
  useEffect(() => {
    // The signal alone opens it: a later answer is not a new request.
    if (openSignal > 0 && anyRef.current) setSavedAt(new Date());
  }, [openSignal]);
  /* As it is printed: drawn at once, before the browser takes its copy for the printer. */
  const printing = useCallback((): void => { flushSync(() => setSavedAt(new Date())); }, []);
  const doc = savedAt === null ? null : documentOf(entries, { bot, pageName, path, origin: window.location.origin, at: savedAt });

  const open = (): void => setSavedAt(new Date());
  const close = (): void => {
    setSavedAt(null);
    const back = opener.current;
    if (back !== null) setTimeout(() => back.focus(), 0);
  };

  return (
    <>
      <button ref={opener} type="button" className="sv-asst-doc-open" title={SAVE_LABEL} aria-label={SAVE_LABEL} disabled={!any} onClick={open}
        data-testid="assistant-doc-open">
        <StudioIcon n="doc2" s={15} sw={2} />
      </button>
      {doc === null ? null : createPortal(<Sheet doc={doc} onClose={close} onPrinting={printing} />, document.body)}
    </>
  );
}
