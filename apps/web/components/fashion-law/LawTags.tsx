'use client';

/**
 * THE CHAPTERS TAGGED FOR A QUESTION (sir's `V.tags`, 16 December 2026).
 *
 * Tagged from a chapter card in the Law library, from the chapter reader's Tag button, or by the Glossary's "Ask
 * about this" (an intent the library takes). The question area reads them and asks from them. The reader is drawn
 * by the frame, outside the Law library tab, and any tab can open it, so the list lives here, around the whole
 * frame (FashionLawApp), where the tab and the reader both reach it.
 *
 * Page state, as in his: in the order tagged, each chapter once, and not stored.
 */
import { createContext, useCallback, useContext, useMemo, useState } from 'react';

export interface LawTags {
  /** Chapter codes, in the order they were tagged. */
  readonly tags: readonly string[];
  /** Tags the chapter, or untags it when it is tagged. */
  toggle(code: string): void;
  /** Tags the chapter if it is not tagged already. */
  add(code: string): void;
  clear(): void;
}

const TagsContext = createContext<LawTags | null>(null);

export function LawTagsProvider({ children }: { children: React.ReactNode }): React.ReactElement {
  const [tags, setTags] = useState<readonly string[]>([]);
  const toggle = useCallback((code: string) => setTags((t) => (t.includes(code) ? t.filter((c) => c !== code) : [...t, code])), []);
  const add = useCallback((code: string) => setTags((t) => (t.includes(code) ? t : [...t, code])), []);
  const clear = useCallback(() => setTags([]), []);
  const value = useMemo((): LawTags => ({ tags, toggle, add, clear }), [tags, toggle, add, clear]);
  return <TagsContext.Provider value={value}>{children}</TagsContext.Provider>;
}

export function useLawTags(): LawTags {
  const tags = useContext(TagsContext);
  if (tags === null) throw new Error('The tagged chapters were read outside <FashionLawApp>.');
  return tags;
}
