/**
 * THE WORDS OF SIR'S DESIGNED PAGES (0228): the Home page, About us and
 * Innovations are drawn by the app in his own design. Live editing opens the
 * page itself and an admin types over its texts; only the texts that differ
 * from the design's own are kept, each under the key the page gives it.
 *
 * A text's key is its section's name and a hash of the design's own words for
 * it, so it does not move when a list around it is reordered, and a text whose
 * words the code changes later stops matching rather than landing on another
 * text. Those saved words are counted on Live editing, never shown in the
 * wrong place.
 */

export type Words = Readonly<Record<string, string>>;

export interface DesignedPage { key: string; path: string; title: string }

/** By the CMS page's address (0169's sitemap), which is also the key its words are kept under. */
export const DESIGNED_PAGES: Readonly<Record<string, DesignedPage>> = {
  home: { key: 'home', path: '/about', title: 'Home page' },
  'about-us': { key: 'about-us', path: '/about/us', title: 'About us' },
  innovations: { key: 'innovations', path: '/about/innovations', title: 'Innovations' },
};

/** The designed page a CMS page's address ("/about-us" or "about-us") stands for, or null. */
export function designedPageOf(slug: string): DesignedPage | null {
  return DESIGNED_PAGES[slug.replace(/^\//, '')] ?? null;
}

const KEY = /^[a-z0-9][a-z0-9._-]{0,119}$/;

/** Saved words as the API sends them: texts by key. Anything else is dropped, never shown. */
export function asWords(raw: unknown): Record<string, string> {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return {};
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) if (KEY.test(k) && typeof v === 'string' && v.trim() !== '') out[k] = v;
  return out;
}

/** FNV-1a, 32 bits, in base 36: the same on the server and in the browser. */
function hash(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(36);
}

/** A text's key: its section's name (lowercase words joined by dots or hyphens) and the hash of the design's words. */
export function textKey(section: string, text: string): string {
  return `${section}.${hash(text)}`;
}

/** The Live editing messages between the admin's page and the designed page in its frame. */
export type WordsMessage =
  | { type: 'cms-words:state'; page: string; changes: number; canUndo: boolean; texts: number; orphans: number }
  | { type: 'cms-words:collected'; page: string; words: Record<string, string>; empty: number }
  | { type: 'cms-words:unavailable'; page: string; reason: string }
  | { type: 'cms-words:undo' } | { type: 'cms-words:discard' } | { type: 'cms-words:collect' }
  | { type: 'cms-words:saved'; words: Record<string, string> };
