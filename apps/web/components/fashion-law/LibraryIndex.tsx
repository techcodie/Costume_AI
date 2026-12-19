'use client';

/**
 * His index of fashion laws (`sideV`, 16 December 2026): the rail at the left of the Law library, and a drawer on a
 * narrow screen (900px and under, his stylesheet), opened by "Index of laws" and closed by its ×, the dimmed page,
 * or Escape.
 *
 * Its counts, a filter over books and chapters, a group per category (collapsible; a filter opens every group), each
 * book with its chapter count, and the open book's chapters — every book's matching chapters while a filter is typed.
 * His filter, as his: a chapter matches when its code, title and keywords run together contain the words, or its
 * book's name does.
 */
import { useEffect, useMemo, useRef, useState } from 'react';

import { LAW_CATEGORIES } from '../../lib/fashion-law/design-data';
import { W, useWordOf } from '../site/Words';
import { LawIcon } from './LawIcon';
import type { LawLibrary } from './LawProvider';

/** His drawer's width, where the rail stops being a rail (app/fashion-law.css). */
const NARROW = '(max-width: 900px)';

/** Whether the screen is narrow enough for the drawer; false until the page is in the browser. */
function useNarrow(): boolean {
  const [narrow, setNarrow] = useState(false);
  useEffect(() => {
    const q = window.matchMedia(NARROW);
    const read = (): void => setNarrow(q.matches);
    read();
    q.addEventListener('change', read);
    return () => q.removeEventListener('change', read);
  }, []);
  return narrow;
}

export function LibraryIndex({ library, bookId, chapterCode, open, onBook, onChapter, onClose }: {
  library: LawLibrary;
  bookId: string;
  /** The chapter open in the reader, or null. */
  chapterCode: string | null;
  /** The drawer is open (a narrow screen). */
  open: boolean;
  onBook: (id: string) => void;
  onChapter: (code: string) => void;
  onClose: () => void;
}): React.ReactElement {
  const word = useWordOf();
  const narrow = useNarrow();
  const [filter, setFilter] = useState('');
  /** His `V.open[c] === false`: the categories folded shut, by id. */
  const [shut, setShut] = useState<ReadonlySet<string>>(new Set());
  const closeRef = useRef<HTMLButtonElement>(null);
  const f = filter.trim().toLowerCase();

  /* The drawer takes focus when it opens, so a keyboard is inside it. */
  useEffect(() => { if (open && narrow) closeRef.current?.focus({ preventScroll: true }); }, [open, narrow]);

  const groups = useMemo(() => LAW_CATEGORIES.map((c) => ({
    c,
    books: library.books.filter((b) => b.cat === c.id).map((b) => ({
      b,
      chapters: b.chapters.filter((x) => f === '' || `${x.code}${x.title}${x.keywords}`.toLowerCase().includes(f) || b.name.toLowerCase().includes(f)),
    })).filter((x) => x.chapters.length > 0),
  })).filter((g) => g.books.length > 0), [library, f]);

  const fold = (id: string): void => setShut((s) => {
    const n = new Set(s);
    if (n.has(id)) n.delete(id); else n.add(id);
    return n;
  });

  return (
    // Shut on a narrow screen, the drawer is off the page: out of reach of a keyboard and a screen reader too.
    <aside className={`fl-side${open ? ' fl-open' : ''}`} aria-label={word('fashion-law.library.index', 'Index of fashion laws')}
      data-testid="fl-index" data-open={open} inert={narrow && !open}>
      <div className="fl-sh">
        <h2><W s="fashion-law.library.index">Index of fashion laws</W></h2>
        <button data-w-view ref={closeRef} type="button" className="fl-x" aria-label={word('fashion-law.library.index', 'Close index')} data-testid="fl-index-close" onClick={onClose}>
          <LawIcon n="x" s={18} />
        </button>
      </div>
      <p className="fl-sm" data-testid="fl-index-counts">
        {library.books.length} <W s="fashion-law.library.index">books</W> · {library.chapterCount} <W s="fashion-law.library.index">chapters</W>
      </p>
      <input className="fl-flt" value={filter} onChange={(e) => setFilter(e.target.value)} autoComplete="off" data-testid="fl-index-filter"
        placeholder={word('fashion-law.library.index', 'Filter books and chapters…')} aria-label={word('fashion-law.library.index', 'Filter the index')} />
      {groups.length === 0 ? <p className="fl-sm" data-testid="fl-index-none"><W s="fashion-law.library.index">Nothing matches that filter.</W></p> : groups.map(({ c, books }) => {
        const expanded = f !== '' || !shut.has(c.id);
        return (
          <div key={c.id} className="fl-grp" data-testid="fl-index-group" data-cat={c.id}>
            <button data-w-view type="button" className="fl-gh" aria-expanded={expanded} onClick={() => fold(c.id)} data-testid="fl-index-group-toggle">
              <span>{c.name}</span><em>{books.length}</em><LawIcon n="chev" s={16} w={2} />
            </button>
            {expanded ? books.map(({ b, chapters }) => (
              <div key={b.id} className="fl-bkr">
                <button data-w-view type="button" className={`fl-bkt${bookId === b.id ? ' fl-on' : ''}`} aria-current={bookId === b.id ? 'true' : undefined}
                  data-testid="fl-index-book" data-book={b.id} onClick={() => onBook(b.id)}>
                  <span>{b.name}</span><small>{b.chapters.length}</small>
                </button>
                {bookId === b.id || f !== '' ? (
                  <div className="fl-chl">
                    {chapters.map((x) => (
                      <button data-w-view key={x.code} type="button" className={chapterCode === x.code ? 'fl-on' : ''} aria-current={chapterCode === x.code ? 'true' : undefined}
                        data-testid="fl-index-chapter" data-code={x.code} onClick={() => onChapter(x.code)}>
                        <code>{x.code}</code><span>{x.title}</span>
                      </button>
                    ))}
                  </div>
                ) : null}
              </div>
            )) : null}
          </div>
        );
      })}
    </aside>
  );
}
