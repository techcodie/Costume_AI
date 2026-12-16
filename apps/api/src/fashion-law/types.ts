/** The Fashion Law Library's shapes (sir, 16 December 2026). */

/** One chapter: a plain-language summary of one rule, never the statute's own text. */
export interface LawChapter {
  /** Its code, e.g. DA-2a: the book's id, then the chapter. Unique across the library. */
  readonly code: string;
  readonly title: string;
  readonly summary: string;
  readonly body: readonly string[];
  readonly points: readonly string[];
  /** Space-separated words the chapter is found by. */
  readonly keywords: string;
  /** Where it comes from: a section of an Act, a case, a guide. */
  readonly source: string;
}

export interface LawBook {
  readonly id: string;
  /** One of the eight categories: des, cpy, tm, gi, own, enf, int, case. */
  readonly cat: string;
  /** Statute, Guide or Cases. */
  readonly kind: string;
  readonly name: string;
  /** Where it applies or what it covers, e.g. India. */
  readonly scope: string;
  readonly blurb: string;
  readonly chapters: readonly LawChapter[];
}
