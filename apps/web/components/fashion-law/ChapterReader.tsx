'use client';

/**
 * His chapter reader (`readerV`, 16 December 2026): a panel at the right that any tab opens on a chapter
 * (useLawShell().openChapter), with his whole reading page.
 *
 *   the top    previous and next in the book with "i / n", Tag or Tagged (the same tagged list the question area
 *              asks from, LawTags), and close
 *   the page   the book and the chapter's place in it, the title, the glossary term it was opened from (his yellow
 *              box), the summary as the lead, the chapter's code, book, category, source and keywords, download this
 *              chapter, its text, its key points, the whole book's downloads, "Check also", the neighbours by title,
 *              and his note that this is a plain-language summary
 *
 * Where it sits and its neighbours come from the library's index, so the top and the paging are drawn at once; the
 * text, the key points and "Check also" are read whole (GET /chapters/:code), and while they are on their way it
 * says so. A read that failed says so, with a way to try again — never an empty chapter.
 *
 * Escape closes it, after the HTML viewer (the frame's ReaderEscape, LAW_ESCAPE.reader). A swipe left or right on its
 * page goes to the next or previous chapter, as his does. While it is open the page leaves room for it (body.fl-rd).
 */
import { useEffect, useRef, useState } from 'react';

import type { ChapterRead } from '../../lib/fashion-law/contract';
import { LAW_CATEGORIES, LAW_GLOSSARY } from '../../lib/fashion-law/design-data';
import { readChapter, type LawReadResult } from '../../lib/fashion-law/reads';
import { W, useWordOf } from '../site/Words';
import { useLawShell } from './FashionLawApp';
import { LawIcon } from './LawIcon';
import { useLawLibrary } from './LawProvider';
import { useLawTags } from './LawTags';
import { useLibraryExports } from './useLibraryExports';

/** His swipe: at least 70px across, and more than twice as far across as down. */
const SWIPE_MIN_PX = 70;
/** His keywords line shows the first ten. */
const KEYWORDS_SHOWN = 10;

const hueOf = (cat: string): React.CSSProperties => ({ '--fl-h': LAW_CATEGORIES.find((c) => c.id === cat)?.hue ?? 220 }) as React.CSSProperties;

export function ChapterReader({ code, term, onClose }: { code: string; term: string | null; onClose: () => void }): React.ReactElement {
  const library = useLawLibrary();
  const { openChapter } = useLawShell();
  const { tags, toggle } = useLawTags();
  const exports = useLibraryExports();
  const word = useWordOf();
  const [read, setRead] = useState<{ code: string; result: LawReadResult<ChapterRead> } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const pageRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const swipe = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    document.body.classList.add('fl-rd');
    return () => document.body.classList.remove('fl-rd');
  }, []);

  /* Focus moves into the reader when it opens, and back to what had it when it closes. */
  useEffect(() => {
    const before = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    closeRef.current?.focus({ preventScroll: true });
    return () => { if (before !== null && before.isConnected) before.focus({ preventScroll: true }); };
  }, []);

  useEffect(() => {
    let live = true;
    void readChapter(code).then((result) => { if (live) setRead({ code, result }); });
    return () => { live = false; };
  }, [code, attempt]);

  /* A new chapter starts at its top, as his does. */
  useEffect(() => { pageRef.current?.scrollTo({ top: 0 }); }, [code]);

  const here = library.status === 'ready' ? library.value.chapter(code) : undefined;
  if (here === undefined) {
    // Only a tab drawn inside the library's read opens a chapter, so this is a code the library does not hold.
    return (
      <aside className="fl-reader" aria-label={word('fashion-law.reader', 'Chapter reader')} data-testid="fl-reader" data-chapter={code} data-term={term ?? ''}>
        <div className="fl-rh">
          <span />
          <div className="fl-rtl">
            <button data-w-view ref={closeRef} type="button" className="fl-x2" aria-label={word('fashion-law.reader', 'Close reader')} data-testid="fl-reader-close" onClick={onClose}><LawIcon n="x" s={18} /></button>
          </div>
        </div>
        <div className="fl-rb"><div className="fl-rbi"><h2><code>{code}</code></h2><p className="fl-nt"><W s="fashion-law.reader">The library does not hold this chapter.</W></p></div></div>
      </aside>
    );
  }

  const book = here.book;
  const at = book.chapters.findIndex((c) => c.code === code);
  const count = book.chapters.length;
  const prev = book.chapters[at - 1];
  const next = book.chapters[at + 1];
  const tagged = tags.includes(code);
  const category = LAW_CATEGORIES.find((c) => c.id === book.cat);
  const glossary = term === null ? undefined : LAW_GLOSSARY.find((g) => g[0] === term);
  const keywords = here.keywords.split(' ').filter((k) => k !== '').slice(0, KEYWORDS_SHOWN);
  const result = read !== null && read.code === code ? read.result : null;
  const go = (to: { code: string } | undefined): void => { if (to !== undefined) openChapter(to.code); };

  const onTouchStart = (e: React.TouchEvent): void => {
    const t = e.touches[0];
    swipe.current = t === undefined ? null : { x: t.clientX, y: t.clientY };
  };
  const onTouchEnd = (e: React.TouchEvent): void => {
    const from = swipe.current;
    const t = e.changedTouches[0];
    swipe.current = null;
    if (from === null || t === undefined) return;
    const dx = t.clientX - from.x;
    const dy = t.clientY - from.y;
    if (Math.abs(dx) > SWIPE_MIN_PX && Math.abs(dx) > Math.abs(dy) * 2) go(dx < 0 ? next : prev);
  };

  return (
    <aside className="fl-reader" aria-label={word('fashion-law.reader', 'Chapter reader')} data-testid="fl-reader" data-chapter={code} data-term={term ?? ''}>
      <div className="fl-rh">
        <div className="fl-rn">
          <button data-w-view type="button" className="fl-ib" disabled={prev === undefined} aria-label={word('fashion-law.reader', 'Previous chapter')}
            data-testid="fl-reader-prev" onClick={() => go(prev)}><LawIcon n="l" s={16} w={2.4} /></button>
          <span data-testid="fl-reader-pos">{at + 1} / {count}</span>
          <button data-w-view type="button" className="fl-ib" disabled={next === undefined} aria-label={word('fashion-law.reader', 'Next chapter')}
            data-testid="fl-reader-next" onClick={() => go(next)}><LawIcon n="r" s={16} w={2.4} /></button>
        </div>
        <div className="fl-rtl">
          <button type="button" className="fl-btn fl-o fl-s" aria-pressed={tagged} data-testid="fl-reader-tag" onClick={() => toggle(code)}>
            <LawIcon n="mark" s={14} w={tagged ? 0 : 1.8} />
            {tagged ? <W s="fashion-law.reader">Tagged</W> : <W s="fashion-law.reader">Tag</W>}
          </button>
          <button data-w-view ref={closeRef} type="button" className="fl-x2" aria-label={word('fashion-law.reader', 'Close reader')} data-testid="fl-reader-close" onClick={onClose}><LawIcon n="x" s={18} /></button>
        </div>
      </div>
      <div className="fl-rb" ref={pageRef} onTouchStart={onTouchStart} onTouchEnd={onTouchEnd} data-testid="fl-reader-page">
        <div className="fl-rbi">
          <p className="fl-eb">{book.name} · <W s="fashion-law.reader">chapter</W> {at + 1}</p>
          <h2 data-testid="fl-reader-title">{here.title}</h2>
          {glossary === undefined ? null : (
            <div className="fl-term" data-testid="fl-reader-term"><b>{glossary[0]}</b><p>{glossary[1]}</p></div>
          )}
          <p className="fl-rlead">{here.summary}</p>
          <dl className="fl-sp2">
            <div><dt><W s="fashion-law.reader">Code</W></dt><dd><code data-testid="fl-reader-code">{code}</code></dd></div>
            <div><dt><W s="fashion-law.reader">Book</W></dt><dd>{book.name}</dd></div>
            <div>
              <dt><W s="fashion-law.reader">Category</W></dt>
              <dd>{category === undefined ? null : <span className="fl-ptag" style={hueOf(book.cat)}>{category.name}</span>} <span className="fl-kd">{book.kind}</span></dd>
            </div>
            {here.source === '' ? null : <div><dt><W s="fashion-law.reader">Source</W></dt><dd>{here.source}</dd></div>}
            <div>
              <dt><W s="fashion-law.reader">Keywords</W></dt>
              {/* His first ten, as written; a chapter can list one word twice, so each is keyed by its place too. */}
              <dd className="fl-kws">{keywords.map((k, i) => <span key={`${i}:${k}`}>{k}</span>)}</dd>
            </div>
          </dl>
          <div className="fl-dlr" data-testid="fl-reader-downloads">
            <span className="fl-lb"><W s="fashion-law.reader">Download this chapter</W></span>
            <button type="button" className="fl-btn fl-s" data-testid="fl-reader-download" data-format="pdf" onClick={() => void exports.chapter(code, 'pdf')}><LawIcon n="dl" s={14} /><W s="fashion-law.reader">PDF</W></button>
            <button type="button" className="fl-btn fl-o fl-s" data-testid="fl-reader-download" data-format="docx" onClick={() => void exports.chapter(code, 'docx')}><LawIcon n="dl" s={14} /><W s="fashion-law.reader">Word</W></button>
            <button type="button" className="fl-btn fl-o fl-s" data-testid="fl-reader-download" data-format="html" onClick={() => void exports.chapter(code, 'html')}><LawIcon n="file" s={14} /><W s="fashion-law.reader">HTML</W></button>
          </div>
          <ChapterText result={result} summary={here.summary} onRetry={() => setAttempt((n) => n + 1)} />
          <div className="fl-dlr" data-testid="fl-reader-book-downloads">
            <span className="fl-lb"><W s="fashion-law.reader">Whole book</W></span>
            <button type="button" className="fl-btn fl-o fl-s" data-testid="fl-reader-book-download" data-format="pdf" onClick={() => void exports.book(book.id, 'pdf')}><LawIcon n="dl" s={14} /><W s="fashion-law.reader">PDF</W></button>
            <button type="button" className="fl-btn fl-o fl-s" data-testid="fl-reader-book-download" data-format="docx" onClick={() => void exports.book(book.id, 'docx')}><LawIcon n="dl" s={14} /><W s="fashion-law.reader">Word</W></button>
            <button type="button" className="fl-btn fl-o fl-s" data-testid="fl-reader-book-download" data-format="html" onClick={() => void exports.book(book.id, 'html')}><LawIcon n="file" s={14} /><W s="fashion-law.reader">HTML</W></button>
          </div>
          {result !== null && result.ok && result.value.related.length > 0 ? (
            <>
              <h3 className="fl-chk3"><W s="fashion-law.reader">Check also</W></h3>
              <div className="fl-minis">
                {result.value.related.map((r) => (
                  <button data-w-view key={r.code} type="button" className="fl-mini" style={hueOf(r.cat)} data-testid="fl-reader-related" data-code={r.code} onClick={() => openChapter(r.code)}>
                    <i /><code>{r.code}</code><b>{r.title}</b><small>{r.book}</small>
                  </button>
                ))}
              </div>
            </>
          ) : null}
          <div className="fl-pgn">
            <button data-w-view type="button" className="fl-btn fl-o" disabled={prev === undefined} data-testid="fl-reader-page-prev" onClick={() => go(prev)}>
              <LawIcon n="l" s={14} w={2.4} />{prev === undefined ? <W s="fashion-law.reader">Start</W> : prev.title}
            </button>
            <button data-w-view type="button" className="fl-btn fl-o" disabled={next === undefined} data-testid="fl-reader-page-next" onClick={() => go(next)}>
              {next === undefined ? <W s="fashion-law.reader">End</W> : next.title}<LawIcon n="r" s={14} w={2.4} />
            </button>
          </div>
          <p className="fl-nt"><W s="fashion-law.reader">Plain-language summary of the law, not the statute text. Check the current rules before you act.</W></p>
        </div>
      </div>
    </aside>
  );
}

/** The chapter's text and key points, once read: his body, or the summary again when the chapter has no body. */
function ChapterText({ result, summary, onRetry }: {
  result: LawReadResult<ChapterRead> | null; summary: string; onRetry: () => void;
}): React.ReactElement {
  if (result === null) return <p className="fl-hint" aria-busy="true" data-testid="fl-reader-loading"><W s="fashion-law.reader">Reading the chapter…</W></p>;
  if (!result.ok) {
    return (
      <div role="alert" data-testid="fl-reader-failed">
        <p className="fl-hint"><W s="fashion-law.reader">The chapter’s text could not be read.</W> {result.error}</p>
        <button type="button" className="fl-btn fl-o fl-s" data-testid="fl-reader-retry" onClick={onRetry}><W s="fashion-law.reader">Try again</W></button>
      </div>
    );
  }
  const c = result.value.chapter;
  return (
    <>
      {/* The chapter's own paragraphs, in order, never reordered: keyed by their place. */}
      <div className="fl-rtx" data-testid="fl-reader-body">
        {c.body.length > 0 ? c.body.map((p, i) => <p key={i}>{p}</p>) : <p>{summary}</p>}
      </div>
      {c.points.length > 0 ? (
        <>
          <h4 className="fl-sh4"><W s="fashion-law.reader">Key points</W></h4>
          <ul className="fl-kpl">{c.points.map((p, i) => <li key={i}>{p}</li>)}</ul>
        </>
      ) : null}
    </>
  );
}
