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

/**
 * The Live editing messages between the admin's page and the designed page in its frame. `left`: the page's editor
 * went away (the frame opened another page), so what was typed in it is gone.
 */
export type WordsMessage =
  | { type: 'cms-words:state'; page: string; changes: number; canUndo: boolean; texts: number; orphans: number }
  | { type: 'cms-words:collected'; page: string; words: Record<string, string>; empty: number }
  | { type: 'cms-words:unavailable'; page: string; reason: string }
  | { type: 'cms-words:left'; page: string }
  | { type: 'cms-words:undo' } | { type: 'cms-words:discard' } | { type: 'cms-words:collect' }
  | { type: 'cms-words:saved'; words: Record<string, string> };

/** How long Live editing waits for the frame to hand over its words before it says the page did not answer. */
export const ANSWER_MS = 5000;

/**
 * Saved words whose texts the frame has not drawn. A text is counted on the page only once it is drawn, so a text in
 * a closed dialog, another tab or a later step is among these; so is one whose design words have changed since. The
 * line says what is known, that it is not shown here, and never guesses which.
 */
export function unshownLine(n: number): string {
  if (n <= 0) return '';
  return `${n === 1 ? '1 saved text is' : `${n} saved texts are`} not shown in this view of the page (for example inside a dialog, another tab or a later step); ${n === 1 ? 'it is' : 'they are'} kept as saved.`;
}

/** Said when the frame's page is no longer the page being edited: it reloaded, or opened another page. */
export function leftLine(changes: number): string {
  const lost = changes <= 0 ? '' : ` ${changes === 1 ? '1 unsaved change was' : `${changes} unsaved changes were`} lost with it.`;
  return `The page left edit mode: it reloaded or opened another page, so it is no longer the page being edited here.${lost} Reopen it to go on editing.`;
}

/** Said when the frame did not hand over its words in time, so Save draft or Publish saved nothing. */
export const SILENT_LINE = 'The page did not answer, so nothing was saved. Try again; if it still does not answer, reopen the page in edit mode (anything typed and not saved is then lost).';

/*
 * A PAGE IN LIVE EDITING DOES NOTHING BUT SHOW ITS WORDS.
 *
 * The frame is the real page, signed in as the admin: its buttons are the real buttons. A click that reached them
 * would place an order, send an enquiry, delete a size chart or open another page and lose the typing. So while
 * the page is being edited, every event is decided here, by where it lands (components/site/Words.tsx reads the
 * place from the page and listens before the page does):
 *
 *   text   a text being typed over ([data-w]): typing reaches it, and nothing of the page around it hears it. A click
 *          never presses the button or follows the link it sits in; Enter finishes the text.
 *   field  one of the page's own inputs, selects, text areas: nothing can be typed, chosen, ticked or pasted.
 *   link   a link with an address: it is never followed.
 *   view   a control the page marks as only changing what is shown ([data-w-view]): a tab, a step, an opener or a
 *          close of a dialog. It works, so the texts it shows can be reached and typed in. The mark is the nearest
 *          control's own: a card marked to open on a press keeps the Save button inside it refused. Marking a control
 *          that does anything else (saves, sends, deletes, opens another page) is the one way to break this, so a
 *          handler that does more than set what is shown is never marked, and a control left unmarked only means
 *          its texts are not reached in Live editing.
 *   page   everything else: no click, no submit, no Enter or Space, no key the page listens for. Tab moves the focus
 *          and Escape closes what is open, as they would for a reader.
 */

/** Where an event lands, as Words.tsx reads it from the page; the first that holds wins, in this order. */
export type GuardPlace = 'text' | 'field' | 'link' | 'view' | 'page';

/**
 * What becomes of the event. `let`: as it would be. `stop`: the page never hears it, and the browser still does
 * what it does (a caret, a scroll, a selection). `refuse`: neither. `finish`: refused, and the text loses the focus.
 */
export type GuardVerdict = 'let' | 'stop' | 'refuse' | 'finish';

/** The events Words.tsx listens for, before the page does. */
export const GUARDED_EVENTS = [
  'click', 'dblclick', 'auxclick', 'submit', 'keydown', 'keyup', 'keypress', 'beforeinput', 'input', 'change',
  'paste', 'cut', 'drop', 'dragstart', 'mousedown', 'mouseup', 'pointerdown', 'pointerup', 'touchstart', 'touchend',
] as const;

const PRESSES = new Set(['click', 'dblclick', 'auxclick']);
const CHANGES = new Set(['beforeinput', 'input', 'change', 'paste', 'cut', 'drop']);
const KEYS = new Set(['keydown', 'keyup', 'keypress']);

/** `key` is a keyboard event's key ('' for any other event); `onBody` is true when the event lands on the page's body. */
export function guardEvent(type: string, key: string, place: GuardPlace, onBody = false): GuardVerdict {
  if (type === 'submit') return 'refuse';
  // Tab moves between things and Escape closes a dialog or a menu, for every reader: neither does anything else.
  const passKey = KEYS.has(type) && (key === 'Tab' || key === 'Escape');
  switch (place) {
    case 'text':
      if (PRESSES.has(type)) return 'refuse';
      if (type === 'keydown' && key === 'Enter') return 'finish';
      // The text's own listeners (Words.tsx EditableText) take these, and go no further.
      if (type === 'input' || type === 'paste') return 'let';
      return 'stop';
    case 'field':
      if (passKey) return 'let';
      if (PRESSES.has(type) || CHANGES.has(type) || type === 'keydown' || type === 'keypress' || type === 'mousedown' || type === 'dragstart') return 'refuse';
      return 'stop';
    case 'link':
      if (passKey) return 'let';
      if (PRESSES.has(type) || CHANGES.has(type) || type === 'dragstart' || (type === 'keydown' && key === 'Enter')) return 'refuse';
      return 'stop';
    case 'view':
      return 'let';
    case 'page':
      if (passKey) return 'let';
      if (PRESSES.has(type) || CHANGES.has(type) || type === 'dragstart') return 'refuse';
      // Enter and Space press what has the focus; on the body, Space only scrolls.
      if (type === 'keydown' && (key === 'Enter' || (key === ' ' && !onBody))) return 'refuse';
      return 'stop';
  }
}
