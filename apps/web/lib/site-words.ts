/**
 * THE WORDS OF THE PAGES THE APP DRAWS (0228): the Home page, About us and
 * Innovations in sir's own design, and the site's own pages (the Shop, the
 * Marketplace, Plans and pricing…). Live editing opens the page itself and an
 * admin types over its texts; only the texts that differ from the design's own
 * are kept, each under the key the page gives it.
 *
 * A text's key is its section's name and a hash of the design's own words for
 * it, so it does not move when a list around it is reordered, and a text whose
 * words the code changes later stops matching rather than landing on another
 * text. Those saved words are counted on Live editing, never shown in the
 * wrong place.
 */

export type Words = Readonly<Record<string, string>>;

/**
 * `key` is what its words are kept under; `path` is where the app draws it; `anchor` is the section a CMS page
 * names inside another page (FAQ and Contact us are sections of About us, so their words are About us's).
 */
export interface DesignedPage {
  key: string; path: string; title: string; anchor?: string;
  /** Said under the page in Live editing, where some of what it shows is changed somewhere else. */
  note?: string;
}

/**
 * By the CMS page's address (0169's sitemap). Each is a page the app draws, so Live editing opens it and its texts
 * are typed over there: a block page never stands in for it. The legal pages (terms, privacy, cookies) are not
 * here: their published block page IS their text (lib/site-blocks.ts CODED_PAGE_OF). Help centre, Security and
 * Consent forms are not here either: the app draws no such page, so they are block pages only.
 */
export const DESIGNED_PAGES: Readonly<Record<string, DesignedPage>> = {
  home: { key: 'home', path: '/about', title: 'Home page' },
  'about-us': { key: 'about-us', path: '/about/us', title: 'About us' },
  innovations: { key: 'innovations', path: '/about/innovations', title: 'Innovations' },
  faq: { key: 'about-us', path: '/about/us', anchor: 'faq', title: 'About us' },
  contact: { key: 'about-us', path: '/about/us', anchor: 'contact', title: 'About us' },
  'design-studio': {
    key: 'design-studio', path: '/studio/design-studio', title: 'Design Studio',
    note: 'The group’s and the cards’ names are renamed in Site ▸ Menus and pages.',
  },
  merchandise: { key: 'merchandise', path: '/merchandise', title: 'Movie Merchandise' },
  'freelance-gigs': { key: 'freelance-gigs', path: '/gigs', title: 'Freelance gigs' },
  pricing: { key: 'pricing', path: '/plans', title: 'Plans and pricing' },
  'tailor-network': { key: 'tailor-network', path: '/vendors', title: 'Tailor Network' },
  'size-universe': { key: 'size-universe', path: '/size-universe', title: 'Size Universe' },
  measurements: { key: 'measurements', path: '/designer/measurements', title: 'Measurements library' },
  components: { key: 'components', path: '/components', title: 'Components' },
  'costume-ai-research': { key: 'costume-ai-research', path: '/research', title: 'Costume AI Research' },
  shop: { key: 'shop', path: '/shop', title: 'Shop' },
  marketplace: { key: 'marketplace', path: '/marketplace', title: 'Marketplace' },
  community: { key: 'community', path: '/graphic-designers', title: 'Community' },
  'consult-us': { key: 'consult-us', path: '/consult', title: 'Consult us' },
  'made-to-measure': { key: 'made-to-measure', path: '/designer/made-to-measure', title: 'Made to measure' },
  'fashion-law': { key: 'fashion-law', path: '/fashion-law', title: 'Fashion law library' },
};

/** The designed page a CMS page's address ("/about-us" or "about-us") stands for, or null. */
export function designedPageOf(slug: string): DesignedPage | null {
  return DESIGNED_PAGES[slug.replace(/^\//, '')] ?? null;
}

/** Where a designed page is opened: its path, and the section a CMS page names inside it. */
export function designedHref(d: DesignedPage, query = ''): string {
  return `${d.path}${query}${d.anchor === undefined ? '' : `#${d.anchor}`}`;
}

/** The distinct keys words are kept under: the API's list (apps/api/src/routes/cms-live.ts) must equal this. */
export const WORDS_PAGES: readonly string[] = [...new Set(Object.values(DESIGNED_PAGES).map((d) => d.key))].sort();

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
