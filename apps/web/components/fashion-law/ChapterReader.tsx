'use client';

/**
 * His chapter reader (`readerV`): a panel at the right that any tab opens on a chapter (useLawShell().openChapter).
 *
 * The frame draws the panel, its close, and the chapter's book and title from the library's index; the chapter's
 * own text, tagging, the previous and next chapters, downloads and "Check also" are the library tab's to add here.
 * While it is open the page leaves room for it, as his does (body.fl-rd, app/fashion-law.css). Escape closes it,
 * after the HTML viewer (FashionLawApp, LAW_ESCAPE).
 */
import { useEffect } from 'react';

import { LawIcon } from './LawIcon';
import { useLawLibrary } from './LawProvider';
import { ReaderTerm } from './ReaderTerm';

export function ChapterReader({ code, term, onClose }: { code: string; term: string | null; onClose: () => void }): React.ReactElement {
  const library = useLawLibrary();
  const chapter = library.status === 'ready' ? library.value.chapter(code) : undefined;
  const at = chapter === undefined ? -1 : chapter.book.chapters.findIndex((c) => c.code === code);

  useEffect(() => {
    document.body.classList.add('fl-rd');
    return () => document.body.classList.remove('fl-rd');
  }, []);

  return (
    <aside className="fl-reader" aria-label="Chapter reader" data-testid="fl-reader" data-chapter={code} data-term={term ?? ''}>
      <div className="fl-rh">
        <span />
        <div className="fl-rtl">
          <button type="button" className="fl-x2" aria-label="Close reader" data-testid="fl-reader-close" onClick={onClose}><LawIcon n="x" s={18} /></button>
        </div>
      </div>
      <div className="fl-rb">
        <div className="fl-rbi">
          {chapter === undefined ? (
            <h2><code>{code}</code></h2>
          ) : (
            <>
              <p className="fl-eb">{chapter.book.name} · chapter {at + 1}</p>
              <h2>{chapter.title}</h2>
            </>
          )}
          {term === null ? null : <ReaderTerm term={term} />}
        </div>
      </div>
    </aside>
  );
}
