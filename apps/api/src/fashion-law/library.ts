/**
 * The Fashion Law Library (sir, 16 December 2026): its index, its chapters, and finding the chapters a question is
 * about. Ported from sir's page; the books themselves are in library-data.ts, generated from his file.
 *
 * Retrieval is a word match, not a model: a chapter's title and book name count three times, its keywords twice,
 * its summary once, and a word's synonyms count at 0.6 of the word. The same question always finds the same
 * chapters, so an answer can say exactly which chapters it was written from.
 */
import { LAW_BOOKS, LAW_STOP, LAW_SYNONYMS } from './library-data.js';
import type { LawBook, LawChapter } from './types.js';

export { LAW_BOOKS };
export type { LawBook, LawChapter };

export interface Located { readonly chapter: LawChapter; readonly book: LawBook }

const BY_CODE: ReadonlyMap<string, Located> = new Map(
  LAW_BOOKS.flatMap((book) => book.chapters.map((chapter) => [chapter.code, { chapter, book }] as const)),
);
const BY_BOOK: ReadonlyMap<string, LawBook> = new Map(LAW_BOOKS.map((b) => [b.id, b]));
const ALL: readonly Located[] = [...BY_CODE.values()];
const STOP = new Set(LAW_STOP);

/** A chapter code as the library writes them: two capitals, a hyphen, then letters and digits (DA-2a, CA-51). */
export const CHAPTER_CODE = /^[A-Z]{2}-[0-9A-Za-z-]{1,12}$/;

export function chapterOf(code: string): Located | null {
  return BY_CODE.get(code) ?? null;
}

export function bookOf(id: string): LawBook | null {
  return BY_BOOK.get(id) ?? null;
}

/** Every book and its chapters' titles, summaries, keywords and sources — not their bodies, which are read one at a time. */
export function libraryIndex(): { books: { id: string; cat: string; kind: string; name: string; scope: string; blurb: string; chapters: { code: string; title: string; summary: string; keywords: string; source: string }[] }[] } {
  return {
    books: LAW_BOOKS.map((b) => ({
      id: b.id, cat: b.cat, kind: b.kind, name: b.name, scope: b.scope, blurb: b.blurb,
      chapters: b.chapters.map((c) => ({ code: c.code, title: c.title, summary: c.summary, keywords: c.keywords, source: c.source })),
    })),
  };
}

const stem = (w: string): string => w.replace(/(ing|ed|es|s)$/, '');
const words = (q: string): string[] => q.toLowerCase().replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter((w) => w !== '' && !STOP.has(w));

/**
 * The `n` chapters of `pool` a question is most about, best first; none when no word of it matches.
 * Sir's `retrieve`, unchanged in what it scores.
 */
export function retrieve(question: string, pool: readonly Located[] = ALL, n = 4): Located[] {
  const base = words(question);
  const weights = new Map<string, number>();
  for (const w of base) weights.set(stem(w), 1);
  for (const w of base) {
    for (const s of (LAW_SYNONYMS[w] ?? '').split(' ').filter((x) => x !== '')) {
      const t = stem(s);
      if (!weights.has(t)) weights.set(t, 0.6);
    }
  }
  const scored: [number, Located][] = [];
  for (const located of pool) {
    const { chapter, book } = located;
    const title = `${chapter.title} ${book.name}`.toLowerCase();
    const keywords = chapter.keywords.toLowerCase();
    const summary = chapter.summary.toLowerCase();
    let v = 0;
    for (const [w, wt] of weights) {
      if (title.includes(w)) v += 3 * wt;
      if (keywords.includes(w)) v += 2 * wt;
      if (summary.includes(w)) v += wt;
    }
    if (v > 0) scored.push([v, located]);
  }
  // A stable sort: equal scores keep the library's own order, so the same question finds the same chapters.
  scored.sort((a, b) => b[0] - a[0]);
  return scored.slice(0, n).map(([, l]) => l);
}

/** "Check also" under a chapter: the three others its title and keywords are most about. */
export function relatedTo(code: string): Located[] {
  const here = chapterOf(code);
  if (here === null) return [];
  return retrieve(`${here.chapter.title} ${here.chapter.keywords}`, ALL.filter((l) => l.chapter.code !== code), 3);
}

/**
 * The chapters a question is answered from, as sir's page chose them: the tagged ones when there are any (at most
 * eight); otherwise the best four in the open book, or in every book when asked, then every book when the open
 * book has none, then the open book's first three — so there is always something to read.
 */
export function sourcesFor(question: string, tags: readonly string[], book: LawBook, everyBook: boolean): Located[] {
  const tagged = tags.flatMap((c) => { const l = chapterOf(c); return l === null ? [] : [l]; }).slice(0, 8);
  if (tagged.length > 0) return tagged;
  const inBook = ALL.filter((l) => l.book.id === book.id);
  let found = retrieve(question, everyBook ? ALL : inBook, 4);
  if (found.length === 0 && !everyBook) found = retrieve(question, ALL, 4);
  if (found.length === 0) found = inBook.slice(0, 3);
  return found;
}

/** The library's own answer, written without a model: the first three sources' first two sentences each. Sir's `localAns`. */
export function libraryAnswer(sources: readonly Located[]): string {
  const lines = sources.slice(0, 3).map(({ chapter }) =>
    `- **${chapter.title}:** ${chapter.summary.split('. ').slice(0, 2).join('. ').replace(/\.?$/, '.')} [${chapter.code}]`);
  return ['Here is what the library says on this.', ...lines,
    'Next step: tag the chapters you want to rely on and rephrase the question, or take the point to an IP attorney.'].join('\n');
}
