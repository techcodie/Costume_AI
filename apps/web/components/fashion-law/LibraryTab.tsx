'use client';

/**
 * His Law library tab (#library; sir's `libV`, 16 December 2026): pick a book, tag chapters, then ask.
 *
 *   at the left   his index of fashion laws (LibraryIndex): a rail, and a drawer on a narrow screen
 *   the heading   "Ask the right source."
 *   categories    All and each of his categories, with how many books each holds; one narrows the shelf, and when the
 *                 open book is not in it the category's first book opens
 *   the shelf     the books as covers, in a row that scrolls, with his arrows; the open book is brought to the middle
 *   the book      its name and chapter count (and how many are tagged), the whole book as PDF, Word or HTML, and its
 *                 chapters as cards in a row: a card opens the chapter in the reader, its marker tags it for the
 *                 question, its arrow downloads it as a PDF
 *   the question  LibraryAsk: the matter, what is read, the box, his suggested questions, and the answers
 *
 * Every count drawn is counted from the library's index. The tagged chapters live around the frame (LawTags), so the
 * reader's Tag and these cards are one list. Hand-offs from other tabs arrive here (useLawIntent): the Glossary's
 * "Ask about this" opens the term's book, tags its chapter and puts the question in the box; Saved's "Ask about it"
 * chooses the matter.
 */
import { useEffect, useRef, useState } from 'react';

import type { IndexBook, IndexChapter } from '../../lib/fashion-law/contract';
import { LAW_CATEGORIES } from '../../lib/fashion-law/design-data';
import { W, useWordOf } from '../site/Words';
import { LAW_ESCAPE, useLawEscape, useLawIntent, useLawShell } from './FashionLawApp';
import { LawIcon } from './LawIcon';
import { useLibrary } from './LawProvider';
import { LawTabSection } from './LawTabSection';
import { LibraryAsk } from './LibraryAsk';
import { LibraryIndex } from './LibraryIndex';
import { useLawTags } from './LawTags';
import { useLibraryExports } from './useLibraryExports';

/** The book his page opens on. */
const FIRST_BOOK = 'DA';
/** His arrows scroll a row by this much of its width. */
const SCROLL_STEP = 0.7;

const coverStyle = (cat: string): React.CSSProperties => {
  const c = LAW_CATEGORIES.find((x) => x.id === cat);
  return { '--fl-h': c?.hue ?? 220, '--fl-sa': `${c?.sat ?? 25}%` } as React.CSSProperties;
};

export function LibraryTab({ active }: { active: boolean }): React.ReactElement {
  return (
    <LawTabSection tab="lib" testId="fl-tab-library" active={active} needs="both" heading={null}>
      <LibraryDesk active={active} />
    </LawTabSection>
  );
}

function LibraryDesk({ active }: { active: boolean }): React.ReactElement {
  const library = useLibrary();
  const shell = useLawShell();
  const { add } = useLawTags();
  const [bookId, setBookId] = useState(() => (library.book(FIRST_BOOK) === undefined ? library.books[0]?.id ?? '' : FIRST_BOOK));
  const [cat, setCat] = useState('all');
  const [everyBook, setEveryBook] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const [question, setQuestion] = useState('');
  const [matterId, setMatterId] = useState<string | null>(null);
  const [focusAsk, setFocusAsk] = useState(0);
  const indexButton = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(false);

  const book = library.book(bookId) ?? library.books[0];
  const openCode = shell.chapter?.code ?? null;

  useLawEscape(drawer, () => setDrawer(false), LAW_ESCAPE.drawer);

  /* A closed drawer gives the keyboard back to the button that opened it. */
  useEffect(() => {
    if (wasOpen.current && !drawer) indexButton.current?.focus({ preventScroll: true });
    wasOpen.current = drawer;
  }, [drawer]);

  /* His `chap` and `rnav`: a chapter opened while the library is shown opens its book too. */
  useEffect(() => {
    if (!active || openCode === null) return;
    const c = library.chapter(openCode);
    if (c !== undefined) setBookId(c.book.id);
  }, [active, openCode, library]);

  useLawIntent('lib', (intent) => {
    if (intent.to !== 'lib') return;
    if (intent.kind === 'ask') {
      if (library.book(intent.book) !== undefined) setBookId(intent.book);
      if (library.chapter(intent.tag) !== undefined) add(intent.tag);
      setQuestion(intent.question);
      setFocusAsk((n) => n + 1);
    } else {
      setMatterId(intent.matterId);
    }
  });

  if (book === undefined) {
    return <p className="fl-hint" role="alert" data-testid="fl-lib-empty"><W s="fashion-law.library">The library holds no books.</W></p>;
  }

  const chooseBook = (id: string): void => { setBookId(id); setDrawer(false); };
  const chooseCat = (id: string): void => {
    setCat(id);
    if (id !== 'all' && book.cat !== id) {
      const first = library.books.find((b) => b.cat === id);
      if (first !== undefined) setBookId(first.id);
    }
  };
  const openChapter = (code: string): void => { setDrawer(false); shell.openChapter(code); };

  return (
    <>
      <div className="fl-wrap fl-withside" data-testid="fl-lib" data-book={book.id}>
        <LibraryIndex library={library} bookId={book.id} chapterCode={openCode} open={drawer}
          onBook={chooseBook} onChapter={openChapter} onClose={() => setDrawer(false)} />
        <div className="fl-libmain">
          <div className="fl-idxrow">
            <button ref={indexButton} type="button" className="fl-btn fl-o fl-s fl-idxb" aria-expanded={drawer} data-testid="fl-index-open" onClick={() => setDrawer((d) => !d)}>
              <LawIcon n="menu" s={14} w={2} /><W s="fashion-law.library.index">Index of laws</W>
            </button>
          </div>
          <div className="fl-hrow">
            <h1><W s="fashion-law.library">Ask the right source.</W></h1>
            <p><W s="fashion-law.library">Pick a book, tag chapters, then ask.</W></p>
          </div>
          <Shelf library={library} book={book} cat={cat} active={active} onCat={chooseCat} onBook={chooseBook} />
          <Chapters book={book} openCode={openCode} onOpen={openChapter} />
          <LibraryAsk book={book} everyBook={everyBook} onScope={() => setEveryBook((e) => !e)} question={question} onQuestion={setQuestion}
            matterId={matterId} onMatter={setMatterId} focusAsk={focusAsk} active={active} />
        </div>
      </div>
      {drawer ? <div className="fl-scrim" data-testid="fl-scrim" onClick={() => setDrawer(false)} /> : null}
    </>
  );
}

/** His category tabs, the shelf's totals, and the shelf of covers. */
function Shelf({ library, book, cat, active, onCat, onBook }: {
  library: ReturnType<typeof useLibrary>; book: IndexBook; cat: string; active: boolean;
  onCat: (id: string) => void; onBook: (id: string) => void;
}): React.ReactElement {
  const word = useWordOf();
  const row = useRef<HTMLDivElement>(null);
  const shown = library.books.filter((b) => cat === 'all' || b.cat === cat);
  const category = LAW_CATEGORIES.find((c) => c.id === cat);

  /* The open book is brought to the middle of the shelf, as his. */
  useEffect(() => {
    const car = row.current;
    if (!active || car === null) return;
    const on = car.querySelector<HTMLElement>('.fl-bk.fl-on');
    if (on !== null) car.scrollLeft = on.offsetLeft - car.clientWidth / 2 + on.offsetWidth / 2;
  }, [active, book.id, cat]);

  const scroll = (d: number): void => { row.current?.scrollBy({ left: d * row.current.clientWidth * SCROLL_STEP, behavior: 'smooth' }); };

  return (
    <>
      <div className="fl-ctabs" role="tablist" aria-label={word('fashion-law.library.shelf', 'Categories')} data-testid="fl-cats">
        <button type="button" role="tab" aria-selected={cat === 'all'} className={cat === 'all' ? 'fl-on' : ''} data-testid="fl-cat" data-cat="all" onClick={() => onCat('all')}>
          <W s="fashion-law.library.shelf">All</W><i>{library.books.length}</i>
        </button>
        {LAW_CATEGORIES.map((c) => (
          <button key={c.id} type="button" role="tab" aria-selected={cat === c.id} className={cat === c.id ? 'fl-on' : ''} data-testid="fl-cat" data-cat={c.id} onClick={() => onCat(c.id)}>
            {c.name}<i>{library.books.filter((b) => b.cat === c.id).length}</i>
          </button>
        ))}
      </div>
      <div className="fl-tot2" data-testid="fl-shelf-totals">
        <b>{library.books.length} <W s="fashion-law.library.shelf">books</W> · {library.chapterCount.toLocaleString('en-IN')} <W s="fashion-law.library.shelf">chapters in total</W></b>
        {cat === 'all' || category === undefined ? <span><W s="fashion-law.library.shelf">Scroll the shelf to see every book</W></span> : (
          <span>
            <W s="fashion-law.library.shelf">Showing</W> {shown.length} {category.name} <W s="fashion-law.library.shelf">books,</W>{' '}
            {shown.reduce((n, b) => n + b.chapters.length, 0)} <W s="fashion-law.library.shelf">chapters</W>
          </span>
        )}
      </div>
      <div className="fl-car">
        <button type="button" className="fl-cb fl-l" aria-label={word('fashion-law.library.shelf', 'Previous books')} onClick={() => scroll(-1)}><LawIcon n="l" s={16} w={2.4} /></button>
        <div className="fl-cs" ref={row} data-testid="fl-shelf">
          {shown.map((b) => {
            const on = b.id === book.id;
            const c = LAW_CATEGORIES.find((x) => x.id === b.cat);
            return (
              <button key={b.id} type="button" className={`fl-bk${on ? ' fl-on' : ''}`} style={coverStyle(b.cat)} aria-pressed={on}
                aria-label={`${b.name}, ${b.chapters.length} ${word('fashion-law.library.shelf', 'chapters')}`} data-testid="fl-shelf-book" data-book={b.id} onClick={() => onBook(b.id)}>
                <i className="fl-pg" /><span className="fl-sp" />
                {c === undefined ? null : <span className="fl-ptag">{c.name}</span>}
                <b>{b.name}</b>
                <span className="fl-cnt"><LawIcon n="book" s={12} w={2} />{b.chapters.length} <W s="fashion-law.library.shelf">chapters</W></span>
                <small>{b.kind} · {b.scope}</small>
              </button>
            );
          })}
        </div>
        <button type="button" className="fl-cb fl-r" aria-label={word('fashion-law.library.shelf', 'Next books')} onClick={() => scroll(1)}><LawIcon n="r" s={16} w={2.4} /></button>
      </div>
    </>
  );
}

/** The open book's header and its chapters, as cards in a row. */
function Chapters({ book, openCode, onOpen }: { book: IndexBook; openCode: string | null; onOpen: (code: string) => void }): React.ReactElement {
  const { tags, toggle } = useLawTags();
  const exports = useLibraryExports();
  const word = useWordOf();
  const row = useRef<HTMLDivElement>(null);

  /* Another book's chapters start at the first, as his redrawn row did. */
  useEffect(() => { if (row.current !== null) row.current.scrollLeft = 0; }, [book.id]);

  const scroll = (d: number): void => { row.current?.scrollBy({ left: d * row.current.clientWidth * SCROLL_STEP, behavior: 'smooth' }); };

  return (
    <>
      <div className="fl-chh">
        <div>
          <b data-testid="fl-book-name">{book.name}</b>
          <span data-testid="fl-book-count">
            <W s="fashion-law.library.book">There are</W> <em>{book.chapters.length}</em> <W s="fashion-law.library.book">chapters</W>
            {tags.length > 0 ? <> · {tags.length} <W s="fashion-law.library.book">tagged</W></> : null}
          </span>
        </div>
        <div className="fl-chtools">
          <span className="fl-exp">
            <b><W s="fashion-law.library.book">Book</W></b>
            <button type="button" data-testid="fl-book-export" data-format="pdf" onClick={() => void exports.book(book.id, 'pdf')}><W s="fashion-law.library.book">PDF</W></button>
            <button type="button" data-testid="fl-book-export" data-format="docx" onClick={() => void exports.book(book.id, 'docx')}><W s="fashion-law.library.book">Word</W></button>
            <button type="button" data-testid="fl-book-export" data-format="html" onClick={() => void exports.book(book.id, 'html')}><W s="fashion-law.library.book">HTML</W></button>
          </span>
          <span className="fl-arr">
            <button type="button" aria-label={word('fashion-law.library.book', 'Previous chapters')} onClick={() => scroll(-1)}><LawIcon n="l" s={16} w={2.4} /></button>
            <button type="button" aria-label={word('fashion-law.library.book', 'Next chapters')} onClick={() => scroll(1)}><LawIcon n="r" s={16} w={2.4} /></button>
          </span>
        </div>
      </div>
      <div className="fl-cs fl-chs" ref={row} data-testid="fl-chapters">
        {book.chapters.map((c) => (
          <ChapterCard key={c.code} chapter={c} tagged={tags.includes(c.code)} current={openCode === c.code}
            onOpen={() => onOpen(c.code)} onTag={() => toggle(c.code)} onPdf={() => void exports.chapter(c.code, 'pdf')} />
        ))}
        <span className="fl-endc"><LawIcon n="arr" s={16} w={2} /><small>{book.chapters.length} <W s="fashion-law.library.book">chapters</W></small></span>
      </div>
    </>
  );
}

/**
 * His chapter card. The whole card opens the chapter; for a keyboard, its title is the button that does (named by
 * the title it shows), so the card's own two buttons are not nested inside another.
 */
function ChapterCard({ chapter, tagged, current, onOpen, onTag, onPdf }: {
  chapter: IndexChapter; tagged: boolean; current: boolean; onOpen: () => void; onTag: () => void; onPdf: () => void;
}): React.ReactElement {
  const word = useWordOf();
  return (
    <article className={`fl-cc${tagged ? ' fl-on' : ''}${current ? ' fl-cur' : ''}`} data-testid="fl-chapter-card" data-code={chapter.code} data-tagged={tagged} onClick={onOpen}>
      <div className="fl-ch1">
        <code>{chapter.code}</code>
        <span className="fl-ch2">
          <button type="button" className={`fl-ib${tagged ? ' fl-on' : ''}`} aria-pressed={tagged} data-testid="fl-card-tag"
            aria-label={`${tagged ? word('fashion-law.library.card', 'Untag') : word('fashion-law.library.card', 'Tag')} ${chapter.title}`}
            title={word('fashion-law.library.card', 'Tag for your question')} onClick={(e) => { e.stopPropagation(); onTag(); }}>
            <LawIcon n="mark" s={15} w={tagged ? 0 : 1.8} />
          </button>
          <button type="button" className="fl-ib" data-testid="fl-card-pdf"
            aria-label={`${word('fashion-law.library.card', 'Download')} ${chapter.title} ${word('fashion-law.library.card', 'as PDF')}`}
            title={word('fashion-law.library.card', 'Download PDF')} onClick={(e) => { e.stopPropagation(); onPdf(); }}>
            <LawIcon n="dl" s={15} />
          </button>
        </span>
      </div>
      <h4><button type="button" className="fl-cct" data-testid="fl-card-open" onClick={(e) => { e.stopPropagation(); onOpen(); }}>{chapter.title}</button></h4>
      <p>{chapter.summary}</p>
    </article>
  );
}
