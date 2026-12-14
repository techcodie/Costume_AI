/**
 * SIR'S PROFILE CARDS (Costume CMS, 14 December; 0216): one card design for
 * each site page whose cards an admin restyles, and how a design becomes what
 * the page draws.
 *
 * A design is applied by a wrapper around the page's own cards
 * (components/PageCards.tsx): each key the design HAS becomes one custom
 * property and one data attribute, and app/page-cards.css restyles the page's
 * real card classes only under that attribute. A key the design does not have
 * leaves that part of the card exactly as the page draws it, and no design at
 * all draws no wrapper. So the cards themselves, and every other caller of
 * them, are unchanged.
 */

import { isCardIcon, type CardIconName } from './card-icons';

export type CardPage = 'shop' | 'merch' | 'ds' | 'market' | 'fl';

export interface PageCardDesign {
  accent?: string; bg?: string; btn?: string; btx?: string; tc?: string;
  rad?: number; ts?: number; tf?: string; w?: number; fit?: 'contain' | 'cover';
  hide?: string[];
  /** His Sections (0218): the card's bands, in order, styled, hidden, and the admin's own. */
  sec?: CardSections;
  /** His per-part editing (0219): one part's look, by part key. */
  el?: Record<string, PartStyle>;
  /** A part's words for every card, by part key (his "Text (all cards)"). */
  tx?: Record<string, string>;
  /** A part's icon: one of his library or a picture the CMS stored. */
  ico?: Record<string, PartIcon>;
  /** Where his rating goes, and how it is drawn (only cards that have one). */
  pos?: { rating?: string };
  rt?: RatingLook;
  /** His "Text (this card only)": one card's own words, by the record's id, then part key. */
  card?: Record<string, Record<string, string>>;
}

/** His PCN, the pages with a card design, in his order; Tailors and Components have no site page of cards here. */
export const CARD_PAGES: readonly { k: CardPage; l: string; page: string; href: string }[] = [
  { k: 'shop', l: 'Shop', page: 'Shop', href: '/shop?tab=all' },
  { k: 'merch', l: 'Movie merchandise', page: 'Movie Merchandise', href: '/merchandise/shop' },
  { k: 'ds', l: 'Design Studio', page: 'Design Studio library', href: '/design-library' },
  { k: 'market', l: 'Marketplace', page: 'Marketplace', href: '/marketplace?view=browse' },
  { k: 'fl', l: 'Freelance gigs', page: 'Freelance gigs', href: '/gigs' },
];

/** The parts of each page's card that "Show or hide parts" offers; the same lists as 0216's check. */
export const CARD_PARTS: Record<CardPage, readonly (readonly [string, string])[]> = {
  shop: [['tags', 'Seller and New tags'], ['save', 'Save button'], ['mtm', 'Made to measure'], ['maker', 'Seller line'], ['share', 'Share button'], ['buy', 'Price button']],
  market: [['badge', 'Rent or sale badge'], ['save', 'Save button'], ['seller', 'Seller line'], ['meta', 'Condition, size and pieces'], ['share', 'Share button'], ['buy', 'Price button']],
  fl: [['role', 'Role tab'], ['stats', 'Pay, city and availability'], ['desc', 'Description'], ['tags', 'Tags'], ['poster', 'Posted by'], ['buttons', 'Apply buttons']],
  merch: [['badge', 'Badge'], ['tag', 'Tag'], ['sub', 'Sub-line and description'], ['price', 'Price and meta line'], ['button', 'Button']],
  ds: [['badge', 'Badge'], ['tag', 'Tag'], ['sub', 'Sub-line and description'], ['price', 'Price and meta line'], ['button', 'Button']],
};

/** The site's house faces (lib/site-fonts.ts), Georgia and the system face; the same list as 0216's check. */
export const CARD_FONTS: Readonly<Record<string, string>> = {
  Inter: "'Inter', system-ui, sans-serif",
  'Instrument Serif': "'Instrument Serif', Georgia, serif",
  Antonio: "'Antonio', 'Arial Narrow', sans-serif",
  'JetBrains Mono': "'JetBrains Mono', ui-monospace, monospace",
  Georgia: 'Georgia, serif',
  System: 'system-ui, sans-serif',
};

/** His card sizes: Compact, Comfortable, Large (the narrowest a column may be). */
export const CARD_SIZES: readonly (readonly [number, string])[] = [[250, 'Compact'], [290, 'Comfortable'], [340, 'Large']];

/**
 * What each page draws today, for the tools' starting values only. Choosing a
 * value writes it; a value never chosen is never applied.
 */
export const PAGE_LOOK: Record<CardPage, Required<Pick<PageCardDesign, 'accent' | 'bg' | 'btn' | 'btx' | 'tc' | 'rad' | 'ts'>>> = {
  shop: { accent: '#1a1a1a', bg: '#ffffff', btn: '#1a1a1a', btx: '#ffffff', tc: '#1a1a1a', rad: 26, ts: 20 },
  market: { accent: '#181614', bg: '#ffffff', btn: '#1a1a1a', btx: '#ffffff', tc: '#1a1a1a', rad: 26, ts: 20 },
  fl: { accent: '#6a4fd0', bg: '#f4f1fd', btn: '#e6e8ff', btx: '#4b3fb5', tc: '#1f1c17', rad: 24, ts: 14 },
  merch: { accent: '#6a4fd0', bg: '#ffffff', btn: '#6a4fd0', btx: '#ffffff', tc: '#1a1a1a', rad: 16, ts: 15 },
  ds: { accent: '#6a4fd0', bg: '#ffffff', btn: '#6a4fd0', btx: '#ffffff', tc: '#1a1a1a', rad: 16, ts: 15 },
};

const HEX = /^#[0-9a-f]{6}$/;
const COLOURS = ['accent', 'bg', 'btn', 'btx', 'tc'] as const;

/** A design read from the server, keeping only what 0216 would keep; anything else is left out, never guessed. */
export function asDesign(page: CardPage, v: unknown): PageCardDesign | null {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return null;
  const o = v as Record<string, unknown>;
  const d: PageCardDesign = {};
  for (const k of COLOURS) { const c = o[k]; if (typeof c === 'string' && HEX.test(c)) d[k] = c; }
  const num = (k: 'rad' | 'ts', lo: number, hi: number): void => { const n = o[k]; if (typeof n === 'number' && n >= lo && n <= hi) d[k] = n; };
  num('rad', 0, 40);
  num('ts', 12, 34);
  if (typeof o['w'] === 'number' && CARD_SIZES.some(([w]) => w === o['w'])) d.w = o['w'];
  if (o['fit'] === 'contain' || o['fit'] === 'cover') d.fit = o['fit'];
  if (typeof o['tf'] === 'string' && o['tf'] in CARD_FONTS) d.tf = o['tf'];
  if (Array.isArray(o['hide'])) {
    const parts = hideable(page);
    d.hide = o['hide'].filter((x): x is string => typeof x === 'string' && parts.has(x));
  }
  const sec = asSections(page, o['sec']);
  if (sec !== null) d.sec = sec;
  Object.assign(d, asParts(page, o));
  return d;
}

/** The wrapper's custom properties and data attributes for a design: one of each per key the design has. */
export function designAttrs(page: CardPage, d: PageCardDesign): { style: Record<string, string>; data: Record<string, string> } {
  const style: Record<string, string> = {};
  const data: Record<string, string> = { 'data-pcd': page };
  for (const k of COLOURS) { const c = d[k]; if (c !== undefined && HEX.test(c)) { style[`--pcd-${k}`] = c; data[`data-pcd-${k}`] = ''; } }
  if (d.rad !== undefined) { style['--pcd-rad'] = `${d.rad}px`; data['data-pcd-rad'] = ''; }
  if (d.ts !== undefined) { style['--pcd-ts'] = `${d.ts}px`; data['data-pcd-ts'] = ''; }
  if (d.tf !== undefined) { const f = CARD_FONTS[d.tf]; if (f !== undefined) { style['--pcd-tf'] = f; data['data-pcd-tf'] = ''; } }
  if (d.w !== undefined) { style['--pcd-w'] = `${d.w}px`; data['data-pcd-w'] = ''; }
  if (d.fit !== undefined) { style['--pcd-fit'] = d.fit; data['data-pcd-fit'] = ''; }
  if (d.hide !== undefined && d.hide.length > 0) data['data-pcd-hide'] = d.hide.join(' ');
  return { style, data };
}

// ── His Sections (0218) ──────────────────────────────────────────────────────
//
// Every card is made of bands, top to bottom. These are each page's REAL card
// bands, named in his words where his band and ours are the same thing; the
// same lists as 0218's check. A band may be moved, hidden, given a background,
// roundness and space; and the admin may add sections of their own, each a
// minted id and a few things inside (his PBN: a text line, tags, a button, a
// picture, a divider, a space).

export const CARD_BANDS: Record<CardPage, readonly (readonly [string, string])[]> = {
  shop: [['photo', 'Photo'], ['title', 'Title'], ['mtm', 'Made to measure'], ['seller', 'Seller and location'], ['price', 'Price bar']],
  market: [['photo', 'Photo'], ['title', 'Title'], ['seller', 'Seller and location'], ['meta', 'Condition, size and pieces'], ['price', 'Price bar']],
  fl: [['photo', 'Photo, role and pay'], ['title', 'Gig title'], ['details', 'Gig details'], ['tags', 'Tags and duration'], ['poster', 'Posted by'], ['actions', 'Buttons']],
  merch: [['photo', 'Photo'], ['tag', 'Tag'], ['title', 'Name'], ['sub', 'Description'], ['price', 'Price and meta line'], ['button', 'Main button']],
  ds: [['photo', 'Photo'], ['tag', 'Tag'], ['title', 'Name'], ['sub', 'Description'], ['price', 'Price and meta line'], ['button', 'Main button']],
};

/** His SECNP: bands that run edge to edge, with none of the card's side space. */
export const BAND_EDGE: Record<CardPage, readonly string[]> = { shop: ['photo'], market: ['photo'], fl: ['photo'], merch: [], ds: [] };

/** His SCOL: the colour of each band's outline and chip, by its place in the order. */
export const SEC_COLOURS = ['#6a4fd0', '#e0457b', '#1f9a52', '#d98a1b', '#2f7de1', '#0e9aa7', '#8a5a3b'] as const;

/** The card details a section's text may fill in, per page: what that page's records have. */
export const CARD_TOKENS: Record<CardPage, readonly string[]> = {
  shop: ['title', 'price', 'city', 'seller'], market: ['title', 'price', 'city', 'seller'], fl: ['title', 'price', 'city', 'seller'],
  merch: ['title', 'price'], ds: ['title', 'price'],
};

export type SecBlock =
  | { t: 'text'; v: string; sz?: number; col?: string; b?: boolean; al?: 'left' | 'center' | 'right' }
  | { t: 'tags'; v: string }
  | { t: 'btn'; v: string; o?: boolean; col?: string }
  | { t: 'img'; img?: string; h?: number; rad?: number }
  | { t: 'hr' }
  | { t: 'sp'; h?: number };
export type SecBlockKind = SecBlock['t'];
export interface SecStyle { bg?: string | null; rad?: number; pt?: number; pb?: number }
export interface CustomSection { id: string; name: string; blocks: SecBlock[] }
export interface CardSections {
  order?: string[]; names?: Record<string, string>; hide?: Record<string, boolean>; st?: Record<string, SecStyle>; custom?: CustomSection[];
}

/** His PBN, in his order. */
export const BLOCK_NAMES: readonly (readonly [SecBlockKind, string])[] = [
  ['text', 'Text line'], ['tags', 'Tags'], ['btn', 'Button'], ['img', 'Picture'], ['hr', 'Divider'], ['sp', 'Space'],
];

/** His PBD: what each thing starts as. */
export function newBlock(t: SecBlockKind): SecBlock {
  switch (t) {
    case 'text': return { t, v: 'Write your text here', sz: 13, col: '#666666' };
    case 'tags': return { t, v: 'Tag one, Tag two' };
    case 'btn': return { t, v: 'Message {seller}' };
    case 'img': return { t, h: 120, rad: 12 };
    case 'hr': return { t };
    case 'sp': return { t, h: 12 };
  }
}

/** A new section's id: minted, never made from its name, so renaming it moves nothing. */
export function mintSectionId(): string {
  const a = new Uint8Array(8);
  crypto.getRandomValues(a);
  return `x${Array.from(a, (n) => (n % 36).toString(36)).join('')}`;
}

export const CMS_PICTURE = /^\/api\/cms-image\/[0-9a-f]{64}$/;
const SEC_ID = /^x[a-z0-9]{4,16}$/;
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const inRange = (v: unknown, lo: number, hi: number): v is number => typeof v === 'number' && v >= lo && v <= hi;

function asBlock(v: unknown): SecBlock | null {
  if (!isObj(v)) return null;
  const str = (k: string, max: number): string | null => (typeof v[k] === 'string' && (v[k] as string).length <= max ? (v[k] as string) : null);
  const hex = typeof v['col'] === 'string' && HEX.test(v['col']) ? v['col'] : undefined;
  switch (v['t']) {
    case 'text': {
      const t = str('v', 200);
      if (t === null) return null;
      const al = v['al'] === 'left' || v['al'] === 'center' || v['al'] === 'right' ? v['al'] : undefined;
      return { t: 'text', v: t, ...(inRange(v['sz'], 10, 28) ? { sz: v['sz'] } : {}), ...(hex === undefined ? {} : { col: hex }), ...(typeof v['b'] === 'boolean' ? { b: v['b'] } : {}), ...(al === undefined ? {} : { al }) };
    }
    case 'tags': { const t = str('v', 200); return t === null ? null : { t: 'tags', v: t }; }
    case 'btn': {
      const t = str('v', 60);
      return t === null ? null : { t: 'btn', v: t, ...(typeof v['o'] === 'boolean' ? { o: v['o'] } : {}), ...(hex === undefined ? {} : { col: hex }) };
    }
    case 'img':
      return { t: 'img', ...(typeof v['img'] === 'string' && CMS_PICTURE.test(v['img']) ? { img: v['img'] } : {}), ...(inRange(v['h'], 40, 260) ? { h: v['h'] } : {}), ...(inRange(v['rad'], 0, 40) ? { rad: v['rad'] } : {}) };
    case 'hr': return { t: 'hr' };
    case 'sp': return { t: 'sp', ...(inRange(v['h'], 4, 60) ? { h: v['h'] } : {}) };
    default: return null;
  }
}

/** Sections read from the server, keeping only what 0218 would keep. */
export function asSections(page: CardPage, v: unknown): CardSections | null {
  if (!isObj(v)) return null;
  const s: CardSections = {};
  if (Array.isArray(v['custom'])) {
    const seen = new Set<string>();
    s.custom = v['custom'].flatMap((c): CustomSection[] => {
      if (!isObj(c) || typeof c['id'] !== 'string' || !SEC_ID.test(c['id']) || seen.has(c['id']) || typeof c['name'] !== 'string' || !Array.isArray(c['blocks'])) return [];
      seen.add(c['id']);
      return [{ id: c['id'], name: c['name'].slice(0, 40), blocks: c['blocks'].map(asBlock).filter((b): b is SecBlock => b !== null).slice(0, 12) }];
    }).slice(0, 8);
  }
  const bands = new Set(CARD_BANDS[page].map(([k]) => k));
  const ids = new Set([...bands, ...(s.custom ?? []).map((c) => c.id)]);
  if (Array.isArray(v['order'])) s.order = [...new Set(v['order'].filter((x): x is string => typeof x === 'string' && ids.has(x)))];
  if (isObj(v['names'])) {
    s.names = Object.fromEntries(Object.entries(v['names']).filter((e): e is [string, string] => bands.has(e[0]) && typeof e[1] === 'string' && e[1].trim() !== '' && e[1].length <= 40));
  }
  if (isObj(v['hide'])) s.hide = Object.fromEntries(Object.entries(v['hide']).filter((e): e is [string, boolean] => ids.has(e[0]) && typeof e[1] === 'boolean'));
  if (isObj(v['st'])) {
    const st: Record<string, SecStyle> = {};
    for (const [id, x] of Object.entries(v['st'])) {
      if (!ids.has(id) || !isObj(x)) continue;
      const o: SecStyle = {};
      if (x['bg'] === null || (typeof x['bg'] === 'string' && HEX.test(x['bg']))) o.bg = x['bg'];
      if (inRange(x['rad'], 0, 30)) o.rad = x['rad'];
      if (inRange(x['pt'], 0, 40)) o.pt = x['pt'];
      if (inRange(x['pb'], 0, 40)) o.pb = x['pb'];
      st[id] = o;
    }
    s.st = st;
  }
  return s;
}

/** A card's sections as the card draws them: every band once, in order, each with its name, style and whether it is shown. */
export interface ResolvedSections {
  ids: string[];
  label: (id: string) => string;
  hidden: (id: string) => boolean;
  style: (id: string) => SecStyle;
  custom: (id: string) => CustomSection | null;
  edge: (id: string) => boolean;
  /** Whether any of this changes what the page draws: a band moved, hidden or styled, or a section added. Names alone do not. */
  changed: boolean;
}

/** His pkSecIds and pkSecLab: the stored order, then any band it does not name, in the card's own order. */
export function resolveSections(page: CardPage, sec: CardSections | undefined): ResolvedSections {
  const own = CARD_BANDS[page];
  const custom = sec?.custom ?? [];
  const all = [...own.map(([k]) => k), ...custom.map((c) => c.id)];
  const ids = (sec?.order ?? []).filter((x) => all.includes(x));
  for (const x of all) if (!ids.includes(x)) ids.push(x);
  const st = sec?.st ?? {};
  const styled = Object.values(st).some((x) => (x.bg !== undefined && x.bg !== null) || x.rad !== undefined || x.pt !== undefined || x.pb !== undefined);
  const hide = sec?.hide ?? {};
  const changed = custom.length > 0 || styled || Object.values(hide).some((h) => h) || ids.some((x, i) => x !== all[i]);
  return {
    ids,
    label: (id) => {
      const mine = custom.find((c) => c.id === id);
      if (mine !== undefined) return mine.name.trim() === '' ? 'A section with no name' : mine.name;
      return sec?.names?.[id] ?? own.find(([k]) => k === id)?.[1] ?? id;
    },
    hidden: (id) => hide[id] === true,
    style: (id) => st[id] ?? {},
    custom: (id) => custom.find((c) => c.id === id) ?? null,
    edge: (id) => BAND_EDGE[page].includes(id),
    changed,
  };
}

/** His pkTok: {title}, {price}, {city} and {seller} become this card's own; any other {word} is left as typed. */
export function fillTokens(text: string, tokens: Readonly<Record<string, string>>): string {
  return text.replace(/\{(\w+)\}/g, (m, x: string) => (Object.hasOwn(tokens, x) ? tokens[x] ?? '' : m));
}

// ── What his Sections tool does to a design's sections ───────────────────────
// Each returns new sections and changes nothing it was given. A band is named
// by its id throughout, never by its place or its name.

const withOrder = (page: CardPage, sec: CardSections, f: (ids: string[]) => string[]): CardSections => ({ ...sec, order: f(resolveSections(page, sec).ids) });

/** His ▲ ▼ and Move up / Move down: one place, and no further than either end. */
export function moveBand(page: CardPage, sec: CardSections, id: string, by: -1 | 1): CardSections {
  return withOrder(page, sec, (ids) => {
    const i = ids.indexOf(id);
    const j = i + by;
    if (i < 0 || j < 0 || j >= ids.length) return ids;
    const next = ids.slice();
    next.splice(i, 1);
    next.splice(j, 0, id);
    return next;
  });
}

/** His drag: `id` just before or just after `at`. */
export function placeBand(page: CardPage, sec: CardSections, id: string, at: string, after: boolean): CardSections {
  return withOrder(page, sec, (ids) => {
    if (id === at || !ids.includes(id) || !ids.includes(at)) return ids;
    const next = ids.filter((x) => x !== id);
    next.splice(next.indexOf(at) + (after ? 1 : 0), 0, id);
    return next;
  });
}

/** His Hide / Show. Shown again, the band's entry goes, rather than being kept as false. */
export function toggleBand(sec: CardSections, id: string): CardSections {
  const hide = { ...(sec.hide ?? {}) };
  if (hide[id] === true) delete hide[id]; else hide[id] = true;
  return { ...sec, hide };
}

/** His Section name. A card band renamed to nothing has its own name again; a section of yours keeps what is typed. */
export function renameBand(page: CardPage, sec: CardSections, id: string, name: string): CardSections {
  if ((sec.custom ?? []).some((c) => c.id === id)) return { ...sec, custom: (sec.custom ?? []).map((c) => (c.id === id ? { ...c, name } : c)) };
  if (!CARD_BANDS[page].some(([k]) => k === id)) return sec;
  const names = { ...(sec.names ?? {}) };
  if (name.trim() === '') delete names[id]; else names[id] = name;
  return { ...sec, names };
}

/** His Background, Roundness, Space above and Space below; a background of null is his None. */
export function styleBand(sec: CardSections, id: string, patch: SecStyle): CardSections {
  const cur: SecStyle = { ...(sec.st?.[id] ?? {}), ...patch };
  if (cur.bg === null) delete cur.bg;
  return { ...sec, st: { ...(sec.st ?? {}), [id]: cur } };
}

/** His Reset section, for a card band: its own name, look and place in view again. */
export function resetBand(sec: CardSections, id: string): CardSections {
  const drop = <T,>(o: Record<string, T> | undefined): Record<string, T> => Object.fromEntries(Object.entries(o ?? {}).filter(([k]) => k !== id));
  return { ...sec, names: drop(sec.names), st: drop(sec.st), hide: drop(sec.hide) };
}

/** His Delete section, for a section of yours: gone from the card, its place, its look and its switch with it. */
export function deleteSection(sec: CardSections, id: string): CardSections {
  const drop = <T,>(o: Record<string, T> | undefined): Record<string, T> => Object.fromEntries(Object.entries(o ?? {}).filter(([k]) => k !== id));
  return { ...sec, custom: (sec.custom ?? []).filter((c) => c.id !== id), order: (sec.order ?? []).filter((x) => x !== id), st: drop(sec.st), hide: drop(sec.hide) };
}

/** His "Add a section": a new section of yours with one thing inside, placed just after `after`. */
export function addSection(page: CardPage, sec: CardSections, name: string, after: string, first: SecBlockKind, id: string = mintSectionId()): { sec: CardSections; id: string } {
  const ids = resolveSections(page, sec).ids;
  const at = ids.indexOf(after);
  const order = ids.slice();
  order.splice(at < 0 ? order.length : at + 1, 0, id);
  return { id, sec: { ...sec, custom: [...(sec.custom ?? []), { id, name: name.trim() === '' ? 'New section' : name.trim(), blocks: [newBlock(first)] }], order } };
}

/** A change to the things inside one section of yours. */
export function editBlocks(sec: CardSections, id: string, f: (blocks: SecBlock[]) => SecBlock[]): CardSections {
  return { ...sec, custom: (sec.custom ?? []).map((c) => (c.id === id ? { ...c, blocks: f(c.blocks) } : c)) };
}

/** At most eight sections of yours, at most twelve things in each: 0218's limits. */
export const MAX_SECTIONS = 8;
export const MAX_BLOCKS = 12;

// ── His per-part editing (0219) ──────────────────────────────────────────────
//
// "Click any part of the card": every part of each page's REAL card, and what
// may be changed on it. A part is named by its key everywhere: the card's
// element carries it (data-part), the design stores by it, and the tools find
// it by it. The kinds:
//   l   the card's own fixed words (his 'l'): changed here, for every card (tx)
//   f   one card's own words (his 'f'): changed here, for that card only (card)
//   r   the record's own fact (a price, a seller, a city): drawn from the record
//       and changed where the record is edited; only its look changes here
//   c   words the item's own Edit card already keeps (Movie merchandise and the
//       Design Studio library): changed there; only the look changes here
//   x   a decoration (his 'x'): its fill, its roundness, or no fill
//   rt  his rating: placed and drawn from real reviews only
// The same lists as 0219's check.

export type PartKind = 'l' | 'f' | 'r' | 'c' | 'x' | 'rt';
export interface CardPart {
  k: string; l: string; kind: PartKind;
  /** An `l` part's own words, what the card prints when nothing is chosen. */
  def?: string;
  /** The part has an icon his "Icon or image" may change; its size on our card. */
  icon?: number;
  /** A button whose picture may fill it (his BTNK). */
  button?: true;
}
export interface PartStyle { f?: string; col?: string; sz?: number; b?: boolean; i?: boolean; u?: boolean; rad?: number; tr?: boolean }
export interface PartIcon { lib?: CardIconName; img?: string; sz?: number; cover?: boolean }
export interface RatingLook { stars?: boolean; num?: boolean; cnt?: boolean; sc?: string; ss?: number }

const CONTENT_PARTS: readonly CardPart[] = [
  { k: 'badge', l: 'Badge', kind: 'c' }, { k: 'tag', l: 'Tag', kind: 'c' }, { k: 'title', l: 'Name', kind: 'f' },
  { k: 'subl', l: 'Sub-line', kind: 'c' }, { k: 'desc', l: 'Description', kind: 'c' }, { k: 'amount', l: 'Price', kind: 'r' },
  { k: 'meta', l: 'Meta line', kind: 'r' }, { k: 'button', l: 'Main button', kind: 'c', icon: 15 }, { k: 'rating', l: 'Rating', kind: 'rt' },
];

/** Each page's card, part by part, in the order the card draws them. */
export const CARD_PART_LIST: Record<CardPage, readonly CardPart[]> = {
  shop: [
    { k: 'pill', l: 'Instagram seller tag', kind: 'l', def: 'seller', icon: 12 }, { k: 'brandtag', l: 'Brand tag', kind: 'l', def: 'Brand', icon: 12 },
    { k: 'new', l: 'New tag', kind: 'l', def: 'New' }, { k: 'save', l: 'Save button', kind: 'x', icon: 15, button: true },
    { k: 'title', l: 'Title', kind: 'f' }, { k: 'mtm', l: 'Made to measure', kind: 'l', def: 'Made to measure' },
    { k: 'seller', l: 'Seller name', kind: 'r' }, { k: 'stype', l: 'Seller type', kind: 'r' },
    { k: 'city', l: 'City', kind: 'r', icon: 12 }, { k: 'handle', l: 'Instagram handle', kind: 'r', icon: 12 },
    { k: 'share', l: 'Share button', kind: 'x', icon: 16, button: true }, { k: 'buy', l: 'Price bar', kind: 'x' },
    { k: 'price', l: 'Price', kind: 'r' }, { k: 'cart', l: 'Cart button', kind: 'x', icon: 17, button: true },
    { k: 'rating', l: 'Rating', kind: 'rt' },
  ],
  market: [
    { k: 'badge', l: 'Rent or sale badge', kind: 'r' }, { k: 'save', l: 'Save button', kind: 'x', icon: 15, button: true },
    { k: 'title', l: 'Title', kind: 'r' }, { k: 'sname', l: 'Seller name', kind: 'r' }, { k: 'stype', l: 'Seller type', kind: 'r' },
    { k: 'city', l: 'City', kind: 'r', icon: 12 }, { k: 'handle', l: 'Instagram handle', kind: 'r', icon: 12 },
    { k: 'share', l: 'Share button', kind: 'x', icon: 16, button: true }, { k: 'meta', l: 'Condition, size and pieces', kind: 'r' },
    { k: 'buy', l: 'Price bar', kind: 'x' }, { k: 'price', l: 'Price', kind: 'r' }, { k: 'unit', l: 'Price unit', kind: 'r' },
    { k: 'cart', l: 'Cart button', kind: 'x', icon: 17, button: true },
  ],
  fl: [
    { k: 'role', l: 'Role tab', kind: 'r' },
    { k: 'pay_l', l: 'Pay label', kind: 'l', def: 'Pay' }, { k: 'pay', l: 'Pay', kind: 'r' },
    { k: 'city_l', l: 'City label', kind: 'l', def: 'City' }, { k: 'city', l: 'City', kind: 'r' },
    { k: 'avail_l', l: 'Availability label', kind: 'l', def: 'Availability' }, { k: 'avail', l: 'Availability', kind: 'r' },
    { k: 'org', l: 'Production house', kind: 'r' }, { k: 'port', l: 'Portfolio button', kind: 'l', def: 'View our portfolio', icon: 11 },
    { k: 'title', l: 'Gig title', kind: 'f' }, { k: 'desc', l: 'Description', kind: 'f' },
    { k: 'skills', l: 'Tags', kind: 'r' }, { k: 'dur', l: 'Duration', kind: 'r', icon: 11 },
    { k: 'pname', l: 'Poster name', kind: 'r' }, { k: 'pkind', l: 'Poster type', kind: 'r' },
    { k: 'save', l: 'Save button', kind: 'x', icon: 16, button: true },
    { k: 'wa', l: 'WhatsApp button', kind: 'l', def: 'Apply on WhatsApp', icon: 14 }, { k: 'dash', l: 'Dashboard button', kind: 'l', def: 'Send to dashboard', icon: 13 },
  ],
  merch: CONTENT_PARTS,
  ds: CONTENT_PARTS,
};

/** What each page's record is called, in the sentences that send an admin to it. */
export const RECORD_NOUN: Record<CardPage, string> = { shop: 'product', market: 'listing', fl: 'gig', merch: 'product', ds: 'design' };

/** His SLOTS: where the rating may go, on the cards that have one (Shop is his Instagram card; the CMS card is his custom card). */
export const RATING_SLOTS: Partial<Record<CardPage, readonly (readonly [string, string])[]>> = {
  shop: [['imtl', 'On the photo, top left'], ['imbl', 'On the photo, bottom left'], ['imbr', 'On the photo, bottom right'], ['title', 'Under the title'], ['seller', 'Under the seller'], ['end', 'Bottom of the details']],
  merch: [['imtl', 'On the photo, top left'], ['imbl', 'On the photo, bottom left'], ['imbr', 'On the photo, bottom right'], ['title', 'Under the name'], ['desc', 'Under the description'], ['end', 'Above the button']],
  ds: [['imtl', 'On the photo, top left'], ['imbl', 'On the photo, bottom left'], ['imbr', 'On the photo, bottom right'], ['title', 'Under the name'], ['desc', 'Under the description'], ['end', 'Above the button']],
};
/** His RDEF. */
export const RATING_DEFAULT_SLOT: Partial<Record<CardPage, string>> = { shop: 'end', merch: 'title', ds: 'title' };
/** His `rt` before anybody changes it. */
export const RATING_LOOK: Required<RatingLook> = { stars: true, num: true, cnt: true, sc: '#f5a524', ss: 13 };

/** Why no rating is drawn, one sentence per card that has his rating: none of these pages keeps reviews. */
export const NO_RATING: Partial<Record<CardPage, string>> = {
  shop: 'No Shop product has a rating, because the Shop takes no reviews, so no rating is drawn on any card.',
  merch: 'No merchandise has a rating, because Movie merchandise takes no reviews, so no rating is drawn on any card.',
  ds: 'No design has a rating, because the Design Studio library takes no reviews, so no rating is drawn on any card.',
};

export const PART_WORDS_MAX = 60;
export const CARD_WORDS_MAX = 200;
export const MAX_CARDS_WITH_WORDS = 60;
export const PART_SIZE: readonly [number, number] = [9, 40];
export const ICON_SIZE: readonly [number, number] = [10, 48];
export const STAR_SIZE: readonly [number, number] = [10, 26];
const RECORD_ID = /^[A-Za-z0-9._:-]{1,80}$/;

export const partOf = (page: CardPage, k: string): CardPart | undefined => CARD_PART_LIST[page].find((p) => p.k === k);
/** A part whose words are drawn as text (every kind but a decoration and the rating). */
export const isTextPart = (p: CardPart): boolean => p.kind !== 'x' && p.kind !== 'rt';
/** Every part "Show or hide parts" may switch off: the parts of 0216's list and every part here. */
export function hideable(page: CardPage): Set<string> {
  return new Set([...CARD_PARTS[page].map(([k]) => k), ...CARD_PART_LIST[page].map((p) => p.k)]);
}
/** "Show or hide parts", one row per part key: every part of the card, then 0216's groups that are not one part. */
export function partRows(page: CardPage): readonly (readonly [string, string])[] {
  const fine = CARD_PART_LIST[page].map((p) => [p.k, p.l] as const);
  const keys = new Set(fine.map(([k]) => k));
  return [...fine, ...CARD_PARTS[page].filter(([k]) => !keys.has(k))];
}

const words = (v: unknown, max: number): v is string => typeof v === 'string' && v.trim() !== '' && v.length <= max;

/** The per-part keys of a design read from the server, keeping only what 0219 would keep. */
function asParts(page: CardPage, o: Record<string, unknown>): Pick<PageCardDesign, 'el' | 'tx' | 'ico' | 'pos' | 'rt' | 'card'> {
  const out: Pick<PageCardDesign, 'el' | 'tx' | 'ico' | 'pos' | 'rt' | 'card'> = {};
  const parts = CARD_PART_LIST[page];
  if (isObj(o['el'])) {
    const el: Record<string, PartStyle> = {};
    for (const [k, v] of Object.entries(o['el'])) {
      const p = parts.find((x) => x.k === k);
      if (p === undefined || p.kind === 'rt' || !isObj(v)) continue;
      const st: PartStyle = {};
      if (typeof v['col'] === 'string' && HEX.test(v['col'])) st.col = v['col'];
      if (p.kind === 'x') {
        if (inRange(v['rad'], 0, 40)) st.rad = v['rad'];
        if (typeof v['tr'] === 'boolean') st.tr = v['tr'];
      } else {
        if (typeof v['f'] === 'string' && v['f'] in CARD_FONTS) st.f = v['f'];
        if (inRange(v['sz'], PART_SIZE[0], PART_SIZE[1])) st.sz = v['sz'];
        for (const b of ['b', 'i', 'u'] as const) { const x = v[b]; if (typeof x === 'boolean') st[b] = x; }
      }
      el[k] = st;
    }
    out.el = el;
  }
  if (isObj(o['tx'])) {
    out.tx = Object.fromEntries(Object.entries(o['tx']).filter((e): e is [string, string] => partOf(page, e[0])?.kind === 'l' && words(e[1], PART_WORDS_MAX)));
  }
  if (isObj(o['ico'])) {
    const ico: Record<string, PartIcon> = {};
    for (const [k, v] of Object.entries(o['ico'])) {
      const p = partOf(page, k);
      if (p?.icon === undefined || !isObj(v)) continue;
      const i: PartIcon = {};
      if (isCardIcon(v['lib'])) i.lib = v['lib'];
      else if (typeof v['img'] === 'string' && CMS_PICTURE.test(v['img'])) i.img = v['img'];
      if (inRange(v['sz'], ICON_SIZE[0], ICON_SIZE[1])) i.sz = v['sz'];
      if (p.button === true && typeof v['cover'] === 'boolean') i.cover = v['cover'];
      ico[k] = i;
    }
    out.ico = ico;
  }
  const slots = RATING_SLOTS[page];
  if (slots !== undefined && isObj(o['pos']) && typeof o['pos']['rating'] === 'string' && slots.some(([s]) => s === (o['pos'] as Record<string, unknown>)['rating'])) {
    out.pos = { rating: o['pos']['rating'] };
  }
  if (slots !== undefined && isObj(o['rt'])) {
    const v = o['rt'];
    const rt: RatingLook = {};
    for (const b of ['stars', 'num', 'cnt'] as const) { const x = v[b]; if (typeof x === 'boolean') rt[b] = x; }
    if (typeof v['sc'] === 'string' && HEX.test(v['sc'])) rt.sc = v['sc'];
    if (inRange(v['ss'], STAR_SIZE[0], STAR_SIZE[1])) rt.ss = v['ss'];
    out.rt = rt;
  }
  if (isObj(o['card'])) {
    const card: Record<string, Record<string, string>> = {};
    for (const [id, v] of Object.entries(o['card'])) {
      if (!RECORD_ID.test(id) || !isObj(v) || Object.keys(card).length >= MAX_CARDS_WITH_WORDS) continue;
      const w = Object.fromEntries(Object.entries(v).filter((e): e is [string, string] => partOf(page, e[0])?.kind === 'f' && words(e[1], CARD_WORDS_MAX)));
      if (Object.keys(w).length > 0) card[id] = w;
    }
    out.card = card;
  }
  return out;
}

// ── What his per-part tools do to a design ───────────────────────────────────
// Each returns a new design and changes nothing it was given. Words are kept
// as typed (a space typed between two words must survive the keystroke that
// typed it); only words that are nothing but space count as none.

const without = <T,>(o: Record<string, T> | undefined, k: string): Record<string, T> => Object.fromEntries(Object.entries(o ?? {}).filter(([x]) => x !== k));

/** His Font, Text colour, Size, Bold, Italic, Capitals; Fill colour, Corner roundness, No fill. An undefined value removes that setting. */
export function stylePart(d: PageCardDesign, k: string, patch: PartStyle): PageCardDesign {
  const cur: Record<string, unknown> = { ...(d.el?.[k] ?? {}) };
  for (const [x, v] of Object.entries(patch)) { if (v === undefined) delete cur[x]; else cur[x] = v; }
  return { ...d, el: { ...(d.el ?? {}), [k]: cur as PartStyle } };
}

/** His "Text (all cards)". Nothing typed is the card's own words again. */
export function labelPart(d: PageCardDesign, k: string, text: string): PageCardDesign {
  return { ...d, tx: text.trim() === '' ? without(d.tx, k) : { ...(d.tx ?? {}), [k]: text } };
}

/** His "Text (this card only)", for the record `id`. Nothing typed, or the record's own words, keeps nothing. */
export function cardWords(d: PageCardDesign, id: string, k: string, text: string, own: string): PageCardDesign {
  const mine = text.trim() === '' || text === own ? without(d.card?.[id], k) : { ...(d.card?.[id] ?? {}), [k]: text };
  const card = without(d.card, id);
  return { ...d, card: Object.keys(mine).length === 0 ? card : { ...card, [id]: mine } };
}

/** His "Icon or image": a library icon or a picture replaces the other; null is his "Use default". */
export function iconPart(d: PageCardDesign, k: string, patch: PartIcon | null): PageCardDesign {
  if (patch === null) return { ...d, ico: without(d.ico, k) };
  const cur: PartIcon = { ...(d.ico?.[k] ?? {}), ...patch };
  if (patch.lib !== undefined) delete cur.img;
  if (patch.img !== undefined) delete cur.lib;
  return { ...d, ico: { ...(d.ico ?? {}), [k]: cur } };
}

/** His "Show this part", the same list as "Show or hide parts". */
export function showPart(d: PageCardDesign, k: string, on: boolean): PageCardDesign {
  const hide = (d.hide ?? []).filter((x) => x !== k);
  return { ...d, hide: on ? hide : [...hide, k] };
}

/** His "Reset this part": its look, its words for every card, its icon and its switch; this card's own words too; the rating's place. */
export function resetPart(d: PageCardDesign, k: string, id: string | null): PageCardDesign {
  let next: PageCardDesign = { ...d, el: without(d.el, k), tx: without(d.tx, k), ico: without(d.ico, k), hide: (d.hide ?? []).filter((x) => x !== k) };
  if (id !== null) next = cardWords(next, id, k, '', '');
  if (k === 'rating') next = { ...next, pos: {} };
  return next;
}

/** His "Place the rating". */
export function placeRating(d: PageCardDesign, slot: string): PageCardDesign {
  return { ...d, pos: { ...(d.pos ?? {}), rating: slot } };
}

/** His Show stars, Show number, Show review count, Star size and Star colour. */
export function rateLook(d: PageCardDesign, patch: RatingLook): PageCardDesign {
  return { ...d, rt: { ...(d.rt ?? {}), ...patch } };
}

/** Whether the cards need the design inside them: words, icons, or this card's own words. Looks and switches are drawn by CSS. */
export function hasPartContent(d: PageCardDesign): boolean {
  return [d.tx, d.ico, d.card].some((o) => o !== undefined && Object.keys(o).length > 0);
}

/** Each page's card element (0216's rules reach the same): a part's rule applies inside a card, never to the rest of the page the wrapper holds. */
const CARD_ROOT: Record<CardPage, string> = { shop: '.sv-sc-card', market: '.sv-mk-card', fl: '.sv-ld-c.sv-tc', merch: '.cms-cpv', ds: '.cms-cpv' };

/**
 * Each part's look and switch as CSS for one page's wrapper. Every value is
 * checked again here (a hex, a number in range, a font of the list, a part of
 * the card), so nothing else can reach the stylesheet. The cards' own
 * stylesheets use !important, so these do too, and `:not(#pp)` lifts them
 * above any class-only rule: a part's own look wins over the page's and the
 * whole design's.
 */
export function partsCss(page: CardPage, d: PageCardDesign, selected: string | null = null): string {
  const at = (k: string, edit = false): string => `.pcd[data-pcd="${page}"]${edit ? '[data-pcd-parts="edit"]' : ''} ${CARD_ROOT[page]} [data-part="${k}"]:not(#pp)`;
  const rules: string[] = [];
  for (const p of CARD_PART_LIST[page]) {
    const e = d.el?.[p.k];
    if (e === undefined || p.kind === 'rt') continue;
    const r: string[] = [];
    if (p.kind === 'x') {
      if (e.col !== undefined && HEX.test(e.col)) r.push(`background:${e.col}!important`);
      if (inRange(e.rad, 0, 40)) r.push(`border-radius:${e.rad}px!important`);
      if (e.tr === true) r.push('background:transparent!important', 'box-shadow:none!important');
    } else {
      if (e.col !== undefined && HEX.test(e.col)) r.push(`color:${e.col}!important`);
      if (inRange(e.sz, PART_SIZE[0], PART_SIZE[1])) r.push(`font-size:${e.sz}px!important`);
      if (typeof e.b === 'boolean') r.push(`font-weight:${e.b ? 800 : 400}!important`);
      const f = e.f === undefined ? undefined : CARD_FONTS[e.f];
      if (f !== undefined) r.push(`font-family:${f}!important`);
      if (e.i === true) r.push('font-style:italic!important');
      if (e.u === true) r.push('text-transform:uppercase!important', 'letter-spacing:.04em!important');
    }
    if (r.length > 0) rules.push(`${at(p.k)}{${r.join(';')}}`);
  }
  for (const k of d.hide ?? []) if (partOf(page, k) !== undefined) rules.push(`${at(k)}{display:none!important}`);
  if (selected !== null && partOf(page, selected) !== undefined) rules.push(`${at(selected, true)}{outline:2px solid #6a4fd0!important;outline-offset:2px!important}`);
  return rules.join('\n');
}
