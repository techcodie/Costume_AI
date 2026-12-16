'use client';
/**
 * A chapter's or a whole book's PDF, Word and HTML (sir's `ex` for `chap|…` and `book|…`): the text is read whole
 * first (the index holds no bodies), then written by the shared export (useLawExport). A read that fails is said in
 * his toast, never written as an empty document.
 */
import { useCallback, useMemo } from 'react';

import { bookDoc, chapterDoc } from '../../lib/fashion-law/docs';
import type { LawExportFormat } from '../../lib/fashion-law/exporting';
import { readBook, readChapter } from '../../lib/fashion-law/reads';
import { useLawShell } from './FashionLawApp';
import { useLawExport } from './useLawExport';

export interface LibraryExports {
  chapter(code: string, format: LawExportFormat): Promise<void>;
  book(id: string, format: LawExportFormat): Promise<void>;
}

export function useLibraryExports(): LibraryExports {
  const { toast } = useLawShell();
  const exportDoc = useLawExport();
  const chapter = useCallback(async (code: string, format: LawExportFormat) => {
    const r = await readChapter(code);
    if (!r.ok) { toast(r.error); return; }
    await exportDoc(chapterDoc(r.value), format);
  }, [toast, exportDoc]);
  const book = useCallback(async (id: string, format: LawExportFormat) => {
    const r = await readBook(id);
    if (!r.ok) { toast(r.error); return; }
    await exportDoc(bookDoc(r.value), format);
  }, [toast, exportDoc]);
  return useMemo(() => ({ chapter, book }), [chapter, book]);
}
