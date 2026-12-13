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

export type CardPage = 'shop' | 'merch' | 'ds' | 'market' | 'fl';

export interface PageCardDesign {
  accent?: string; bg?: string; btn?: string; btx?: string; tc?: string;
  rad?: number; ts?: number; tf?: string; w?: number; fit?: 'contain' | 'cover';
  hide?: string[];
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
    const parts = new Set(CARD_PARTS[page].map(([k]) => k));
    d.hide = o['hide'].filter((x): x is string => typeof x === 'string' && parts.has(x));
  }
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
