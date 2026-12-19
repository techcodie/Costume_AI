'use client';

/**
 * SIR'S FASHION LAW LIBRARY (16 December 2026): his frame, inside the app's page.
 *
 * His own top — the brand and his five tabs — and his disclaimer at the foot, in his look (app/fashion-law.css,
 * copied by scripts/studio-css.mts; our glue in app/fashion-law-app.css). The same frame is drawn at /fashion-law
 * (the designer's Resources) and at /students/laws (the Students workspace's Fashion Laws).
 *
 * WHAT THE FRAME OWNS, for the tabs drawn inside it (useLawShell):
 *   - the tabs and their addresses: #library, #file-a-design, #protect, #glossary, #saved (lib/fashion-law/tabs.ts).
 *     A tab is opened by its address, so a link names it and the back button returns to the tab before. A tab is
 *     drawn the first time it is opened and then kept, hidden when another is open, so what was typed or chosen in
 *     it is still there on return, as in his page.
 *   - a hand-off between tabs (goTo(tab, intent)): his "Ask about this" in the Glossary opens the Law library with
 *     the term's chapter tagged; Saved's "Ask about it" opens it on a matter; "New matter" opens File a design.
 *   - the chapters tagged for a question (LawTags), around the frame, because the Law library's cards and the
 *     reader, which the frame draws, both tag them.
 *   - the chapter reader, which any tab opens (openChapter), and the HTML viewer (openViewer): the document in a
 *     sandboxed frame, Download .html, Copy source, Close.
 *   - one toast (role="status"), and Escape: the open thing ranked highest closes first (useLawEscape) — the
 *     viewer, then the reader, then the library's index drawer, as his keyboard handler orders them.
 *
 * Fixed words are W elements in the "fashion-law" sections (Live editing, lib/site-words.ts): the brand, the tab names, the link to
 * the class's official sources and the disclaimer. Their accessible names follow the same saved words.
 */
import Link from 'next/link';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';

import { LAW_DISCLAIMER } from '../../lib/fashion-law/design-data';
import { LAW_SOURCES_HREF } from '../../lib/fashion-law/paths';
import { LAW_FIRST_TAB, LAW_TAB_HASH, LAW_TAB_LIST, tabOfHash, type LawTab } from '../../lib/fashion-law/tabs';
import { W } from '../site/Words';
import { ChapterReader } from './ChapterReader';
import { FileTab } from './FileTab';
import { GlossaryTab } from './GlossaryTab';
import { LawIcon } from './LawIcon';
import { LawProvider, useLawActions, useLawState } from './LawProvider';
import { LawTagsProvider } from './LawTags';
import { LibraryTab } from './LibraryTab';
import { ProtectTab } from './ProtectTab';
import { SavedTab } from './SavedTab';

/** His faces (his file's Google Fonts link), loaded on the law library's pages only; React hoists the link. */
const LAW_FACES = 'https://fonts.googleapis.com/css2?family=Archivo:wdth,wght@62..125,500..900&family=Hanken+Grotesk:wght@400;500;600;700&family=Source+Serif+4:ital,opsz,wght@0,8..60,400..700;1,8..60,400..600&family=IBM+Plex+Mono:wght@400;500;600&display=swap';

/** How long his toast stays (his `toast()`). */
const TOAST_MS = 2600;

/** Escape closes the open thing ranked highest; among equals, the one opened last. His order: viewer, reader, drawer. */
export const LAW_ESCAPE = { viewer: 30, reader: 20, drawer: 10 } as const;

/** A tab handing over to another (his `askterm`, `matter2` and `newm`). A tab that takes one reads it with useLawIntent. */
export type LawIntent =
  | { readonly to: 'lib'; readonly kind: 'ask'; readonly book: string; readonly tag: string; readonly question: string }
  | { readonly to: 'lib'; readonly kind: 'matter'; readonly matterId: string }
  | { readonly to: 'file'; readonly kind: 'new-matter' };

/** A document for the HTML viewer: its title, the whole HTML, and the file name Download .html saves it as. */
export interface LawViewerDoc { readonly title: string; readonly html: string; readonly name: string }

export interface LawShell {
  /** The open tab; null until the page has read its address. */
  readonly tab: LawTab | null;
  goTo(tab: LawTab, intent?: LawIntent): void;
  toast(text: string): void;
  openViewer(doc: LawViewerDoc): void;
  closeViewer(): void;
  /** The chapter open in the reader, by its code, and the glossary term it was opened from. */
  readonly chapter: { readonly code: string; readonly term: string | null } | null;
  openChapter(code: string, term?: string): void;
  closeChapter(): void;
  /** Registers an Escape handler; returns its removal. Use useLawEscape. */
  registerEscape(rank: number, run: () => void): () => void;
  readonly intent: { readonly seq: number; readonly value: LawIntent } | null;
  takeIntent(seq: number): void;
}

const ShellContext = createContext<LawShell | null>(null);

export function useLawShell(): LawShell {
  const shell = useContext(ShellContext);
  if (shell === null) throw new Error('A law library part was drawn outside <FashionLawApp>.');
  return shell;
}

/** While `active`, Escape runs `run` — unless something ranked higher (LAW_ESCAPE) is open too. */
export function useLawEscape(active: boolean, run: () => void, rank: number): void {
  const { registerEscape } = useLawShell();
  const latest = useRef(run);
  useEffect(() => { latest.current = run; });
  useEffect(() => (active ? registerEscape(rank, () => latest.current()) : undefined), [active, rank, registerEscape]);
}

/** A hand-off addressed to `tab`, delivered once, when that tab is drawn. */
export function useLawIntent(tab: LawTab, handle: (intent: LawIntent) => void): void {
  const { intent, takeIntent } = useLawShell();
  const latest = useRef(handle);
  useEffect(() => { latest.current = handle; });
  useEffect(() => {
    if (intent === null || intent.value.to !== tab) return;
    takeIntent(intent.seq);
    latest.current(intent.value);
  }, [intent, tab, takeIntent]);
}

export function FashionLawApp({ frame }: { frame: 'designer' | 'students' }): React.ReactElement {
  return (
    <LawProvider>
      {/* The chapters tagged for a question: the Law library's cards and the reader both tag them (LawTags). */}
      <LawTagsProvider>
        <Frame frame={frame} />
      </LawTagsProvider>
    </LawProvider>
  );
}

function Frame({ frame }: { frame: 'designer' | 'students' }): React.ReactElement {
  const { flushDrafts } = useLawActions();
  const kept = useLawState();
  const [tab, setTab] = useState<LawTab | null>(null);
  const [visited, setVisited] = useState<readonly LawTab[]>([]);
  const [viewer, setViewer] = useState<LawViewerDoc | null>(null);
  const [chapter, setChapter] = useState<{ code: string; term: string | null } | null>(null);
  const [toastText, setToastText] = useState<{ text: string; on: boolean }>({ text: '', on: false });
  const [intent, setIntent] = useState<{ seq: number; value: LawIntent } | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const escapes = useRef<{ id: number; rank: number; run: () => void }[]>([]);
  const seq = useRef(0);
  const shown = useRef<LawTab | null>(null);

  /* The address names the tab: read once the page is in the browser, and again whenever it changes (a link, the
     back button). No address is his first tab; an address that is not his leaves the open tab as it is (the first
     tab, when the page has just opened on one). */
  useEffect(() => {
    const read = (): void => {
      const bare = window.location.hash.replace(/^#/, '');
      const named = bare === '' ? LAW_FIRST_TAB : tabOfHash(bare);
      setTab((open) => named ?? open ?? LAW_FIRST_TAB);
    };
    read();
    window.addEventListener('hashchange', read);
    return () => window.removeEventListener('hashchange', read);
  }, []);

  /* A tab opened is drawn and kept. Leaving one sends its waiting drafts and closes the viewer and the reader, and the
     page starts at its top, as his does. */
  useEffect(() => {
    if (tab === null) return;
    setVisited((v) => (v.includes(tab) ? v : [...v, tab]));
    if (shown.current !== null && shown.current !== tab) {
      void flushDrafts();
      setViewer(null);
      setChapter(null);
      window.scrollTo({ top: 0 });
    }
    shown.current = tab;
  }, [tab, flushDrafts]);

  /* Escape, for the whole page: the highest-ranked open thing closes, and nothing else on the page hears it. */
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key !== 'Escape' || escapes.current.length === 0) return;
      const top = escapes.current.reduce((a, b) => (b.rank > a.rank || (b.rank === a.rank && b.id > a.id) ? b : a));
      e.preventDefault();
      e.stopPropagation();
      top.run();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);

  useEffect(() => () => { if (toastTimer.current !== null) clearTimeout(toastTimer.current); }, []);

  const goTo = useCallback((next: LawTab, handOff?: LawIntent): void => {
    if (handOff !== undefined) {
      seq.current += 1;
      setIntent({ seq: seq.current, value: handOff });
    }
    const hash = LAW_TAB_HASH[next];
    if (window.location.hash.replace(/^#/, '') === hash) setTab(next);
    else window.location.hash = hash;
  }, []);

  const toast = useCallback((text: string): void => {
    setToastText({ text, on: true });
    if (toastTimer.current !== null) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToastText((t) => ({ ...t, on: false })), TOAST_MS);
  }, []);

  const registerEscape = useCallback((rank: number, run: () => void): (() => void) => {
    seq.current += 1;
    const id = seq.current;
    escapes.current = [...escapes.current, { id, rank, run }];
    return () => { escapes.current = escapes.current.filter((e) => e.id !== id); };
  }, []);

  const takeIntent = useCallback((n: number): void => {
    setIntent((i) => (i !== null && i.seq === n ? null : i));
  }, []);

  const closeViewer = useCallback(() => setViewer(null), []);
  const closeChapter = useCallback(() => setChapter(null), []);
  const openChapter = useCallback((code: string, term?: string) => setChapter({ code, term: term ?? null }), []);

  const shell = useMemo((): LawShell => ({
    tab, goTo, toast, openViewer: setViewer, closeViewer, chapter, openChapter, closeChapter, registerEscape, intent, takeIntent,
  }), [tab, goTo, toast, closeViewer, chapter, openChapter, closeChapter, registerEscape, intent, takeIntent]);

  const savedCount = kept.status === 'ready' ? kept.value.answers.length : 0;

  return (
    <ShellContext.Provider value={shell}>
      <div className="fl-root fl-own" data-testid="fl-app" data-frame={frame} data-tab={tab ?? ''}>
        <link rel="stylesheet" href={LAW_FACES} precedence="default" />
        <div id="fl-app">
          <header className="fl-top">
            <div className="fl-brand">
              <span className="fl-mark"><LawIcon n="scale" s={18} w={2} /></span>
              <div>
                <b><W s="fashion-law.brand">Fashion Law Library</W></b>
                <small><W s="fashion-law.brand">Designs, copyright and brand law for makers</W></small>
              </div>
            </div>
            <nav className="fl-tabs" aria-label="Sections" data-testid="fl-tabs">
              {LAW_TAB_LIST.map((t) => (
                <button data-w-view key={t.key} type="button" className={tab === t.key ? 'fl-on' : ''} aria-current={tab === t.key ? 'page' : undefined}
                  data-testid={`fl-tabbtn-${t.key}`} data-hash={t.hash} onClick={() => goTo(t.key)}>
                  <W s="fashion-law.tabs">{t.name}</W>
                  {/* His count of saved answers: the real one, once it has been read; nothing before then. */}
                  {t.key === 'saved' && savedCount > 0 ? <i data-testid="fl-saved-count">{savedCount}</i> : null}
                </button>
              ))}
            </nav>
          </header>
          {visited.includes('lib') ? <LibraryTab active={tab === 'lib'} /> : null}
          {visited.includes('file') ? <FileTab active={tab === 'file'} /> : null}
          {visited.includes('protect') ? <ProtectTab active={tab === 'protect'} /> : null}
          {visited.includes('gloss') ? <GlossaryTab active={tab === 'gloss'} /> : null}
          {visited.includes('saved') ? <SavedTab active={tab === 'saved'} /> : null}
          {chapter === null ? null : <ChapterReader code={chapter.code} term={chapter.term} onClose={closeChapter} />}
          {viewer === null ? null : <Viewer doc={viewer} onClose={closeViewer} onToast={toast} />}
          <p className="fl-srcrow">
            <Link className="fl-lk" href={LAW_SOURCES_HREF} data-testid="fl-sources-link">
              <W s="fashion-law.sources">Official sources your class keeps</W>
            </Link>
          </p>
          <div className="fl-disc"><LawIcon n="warn" s={13} /><span><W s="fashion-law.disclaimer">{LAW_DISCLAIMER}</W></span></div>
        </div>
        <div id="fl-toast" className={toastText.on ? 'fl-on' : ''} role="status" aria-live="polite" data-testid="fl-toast">{toastText.text}</div>
      </div>
      <ReaderEscape open={chapter !== null} close={closeChapter} />
    </ShellContext.Provider>
  );
}

/** Escape closes the chapter reader, after the viewer (LAW_ESCAPE). */
function ReaderEscape({ open, close }: { open: boolean; close: () => void }): null {
  useLawEscape(open, close, LAW_ESCAPE.reader);
  return null;
}

/**
 * His HTML viewer (`viewV`): the document in a frame that runs nothing (sandbox with no permissions), its title,
 * Download .html, Copy source and Close. A click on the dimmed page around it closes it, as in his.
 */
function Viewer({ doc, onClose, onToast }: { doc: LawViewerDoc; onClose: () => void; onToast: (text: string) => void }): React.ReactElement {
  const closeRef = useRef<HTMLButtonElement>(null);
  const [href, setHref] = useState<string | null>(null);
  useLawEscape(true, onClose, LAW_ESCAPE.viewer);

  useEffect(() => {
    const url = URL.createObjectURL(new Blob([doc.html], { type: 'text/html' }));
    setHref(url);
    return () => URL.revokeObjectURL(url);
  }, [doc.html]);

  /* Focus moves into the viewer when it opens, and back to what had it when it closes. */
  useEffect(() => {
    const before = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    closeRef.current?.focus();
    return () => { before?.focus(); };
  }, []);

  const copy = (): void => {
    (navigator.clipboard === undefined ? Promise.reject(new Error('no clipboard')) : navigator.clipboard.writeText(doc.html))
      .then(() => onToast('Source copied'), () => onToast('Copy was blocked here.'));
  };

  return (
    <div className="fl-modal fl-wide" role="dialog" aria-modal="true" aria-label="HTML viewer" data-testid="fl-viewer"
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="fl-mb fl-vb">
        <div className="fl-vh2">
          <b data-testid="fl-viewer-title">{doc.title}</b>
          <span>
            {href === null ? null : (
              <a className="fl-btn fl-s" href={href} download={doc.name} data-testid="fl-viewer-download"><LawIcon n="dl" s={14} />Download .html</a>
            )}
            <button type="button" className="fl-btn fl-o fl-s" data-testid="fl-viewer-copy" onClick={copy}><LawIcon n="copy" s={14} />Copy source</button>
            <button data-w-view ref={closeRef} type="button" className="fl-x2" aria-label="Close viewer" data-testid="fl-viewer-close" onClick={onClose}><LawIcon n="x" s={18} /></button>
          </span>
        </div>
        <iframe title="Document preview" sandbox="" srcDoc={doc.html} data-testid="fl-viewer-frame" />
      </div>
    </div>
  );
}
