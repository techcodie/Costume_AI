/**
 * SIR'S PAGE SECTIONS (design/uploads/costume-cms-7dec.html: `bt`, `BLK`,
 * `peBlock`, `pePv`), shared by his page editor and the site that shows a
 * published page. The API checks every field (apps/api/src/cms/blocks.ts).
 *
 * The four long texts may carry their formatting beside them (`subRich`,
 * `bodyRich`, `textRich`, `aRich`; lib/rich-text.ts). Without it a field is its
 * plain words, as before; with it, the plain words are the document's words.
 *
 * His 14 December page designer (0217, `SCH`) adds eight sections: a button,
 * image and text, features, quotes, a gallery, a spacer, a divider, and a grid
 * of real records (Design Studio designs or Movie Merchandise products, chosen
 * by id and drawn with the pages' own cards). The page editor of 7 December
 * adds only his first six; it keeps the others as they are.
 */
import { asRichDoc, type RichDoc } from './rich-text';

export type Block =
  | { t: 'hero'; title: string; sub: string; subRich?: RichDoc; img: string; btn: string; link: string }
  | { t: 'text'; h: string; body: string; bodyRich?: RichDoc }
  | { t: 'image'; img: string; cap: string }
  | { t: 'cards'; h: string; items: CardItem[] }
  | { t: 'faq'; h: string; items: FaqItem[] }
  | { t: 'cta'; h: string; btn: string; link: string }
  | { t: 'button'; label: string; link: string; align: Align }
  | { t: 'split'; h: string; body: string; img: string; btn: string; link: string; side: 'right' | 'left' }
  | { t: 'features'; h: string; sub: string; items: FeatureItem[] }
  | { t: 'quotes'; h: string; items: QuoteItem[] }
  | { t: 'gallery'; h: string; items: GalleryItem[] }
  | { t: 'spacer'; px: number }
  | { t: 'divider' }
  | { t: 'records'; h: string; of: RecordsOf; ids: string[] };

export type Align = 'center' | 'left' | 'right';
/** The pages whose records a grid can show: the Design Studio library, the Movie Merchandise catalogue. */
export type RecordsOf = 'ds' | 'merch';
export interface FeatureItem { icon: string; title: string; text: string }
export interface QuoteItem { q: string; name: string; role: string }
export interface GalleryItem { img: string; cap: string }
export interface CardItem { img: string; tag: string; title: string; text: string; textRich?: RichDoc }
export interface FaqItem { q: string; a: string; aRich?: RichDoc }
export type BlockKind = Block['t'];

/** His `bt`: each section's name, in his order (the "+ Add section" select lists them so). */
export const BLOCK_NAMES: Readonly<Record<BlockKind, string>> = {
  hero: 'Hero banner', text: 'Text', image: 'Image', cards: 'Cards', faq: 'Questions', cta: 'Call to action',
  button: 'Button', split: 'Image and text', features: 'Features', quotes: 'Quotes', gallery: 'Gallery',
  spacer: 'Spacer', divider: 'Divider', records: 'Cards from the site',
};
/** The 7 December page editor's six, in his order: the sections it can add and edit. */
export const BLOCK_KINDS: readonly BlockKind[] = ['hero', 'text', 'image', 'cards', 'faq', 'cta'];
export const RECORDS_OF: Readonly<Record<RecordsOf, string>> = { ds: 'Design Studio designs', merch: 'Movie Merchandise products' };
/** A grid of real records shows a row of a page, not the whole catalogue (apps/api/src/cms/blocks.ts). */
export const MAX_RECORDS = 12;

/**
 * His `BLK`: a new section of each kind, with his starter words. His links are
 * his prototype's addresses; "Contact us" points where the app keeps Contact
 * us (About us, Contact).
 */
export function newBlock(t: BlockKind): Block {
  switch (t) {
    case 'hero': return { t, title: 'New heading', sub: 'Short supporting text.', img: '', btn: 'Learn more', link: '/' };
    case 'text': return { t, h: 'New section', body: 'Write your text here.' };
    case 'image': return { t, img: '', cap: 'Caption' };
    case 'cards': return { t, h: 'New cards', items: [newCard()] };
    case 'faq': return { t, h: 'Questions', items: [newQuestion()] };
    case 'cta': return { t, h: 'Ready to start?', btn: 'Contact us', link: '/about/us#contact' };
    case 'button': return { t, label: 'Click here', link: '/', align: 'center' };
    case 'split': return { t, h: 'Tell one story well', body: 'Pair a picture with a short paragraph.', img: '', btn: '', link: '', side: 'right' };
    case 'features': return { t, h: 'A section heading', sub: '', items: [newFeature(), newFeature(), newFeature()] };
    case 'quotes': return { t, h: 'A section heading', items: [newQuote()] };
    case 'gallery': return { t, h: 'Gallery', items: [newPicture(), newPicture(), newPicture()] };
    case 'spacer': return { t, px: 48 };
    case 'divider': return { t };
    case 'records': return { t, h: '', of: 'ds', ids: [] };
  }
}
/** A new feature, quote or picture: words that say what goes there, never a claim (a quote nobody said is not drawn). */
export const newFeature = (): FeatureItem => ({ icon: '★', title: 'Feature', text: 'Describe it.' });
export const newQuote = (): QuoteItem => ({ q: '', name: '', role: '' });
export const newPicture = (): GalleryItem => ({ img: '', cap: '' });
export const newCard = (): CardItem => ({ img: '', tag: 'Tag', title: 'Title', text: 'Text' });
export const newQuestion = (): FaqItem => ({ q: 'Question?', a: 'Answer.' });

/**
 * A block as read back from the server, checked; anything else is dropped rather than drawn wrongly.
 * A malformed formatting document is dropped the same way, and its field is drawn from its plain words.
 */
export function asBlocks(raw: unknown): Block[] {
  if (!Array.isArray(raw)) return [];
  const s = (o: Record<string, unknown>, k: string): string => (typeof o[k] === 'string' ? o[k] as string : '');
  const list = (o: Record<string, unknown>): Record<string, unknown>[] =>
    (Array.isArray(o['items']) ? (o['items'] as unknown[]).filter((x): x is Record<string, unknown> => typeof x === 'object' && x !== null) : []);
  const rich = (o: Record<string, unknown>, k: string): RichDoc | undefined => asRichDoc(o[k]) ?? undefined;
  return raw.flatMap((x): Block[] => {
    if (typeof x !== 'object' || x === null) return [];
    const o = x as Record<string, unknown>;
    switch (o['t']) {
      case 'hero': {
        const subRich = rich(o, 'subRich');
        return [{ t: 'hero', title: s(o, 'title'), sub: s(o, 'sub'), ...(subRich === undefined ? {} : { subRich }), img: s(o, 'img'), btn: s(o, 'btn'), link: s(o, 'link') }];
      }
      case 'text': {
        const bodyRich = rich(o, 'bodyRich');
        return [{ t: 'text', h: s(o, 'h'), body: s(o, 'body'), ...(bodyRich === undefined ? {} : { bodyRich }) }];
      }
      case 'image': return [{ t: 'image', img: s(o, 'img'), cap: s(o, 'cap') }];
      case 'cards': return [{ t: 'cards', h: s(o, 'h'), items: list(o).map((i): CardItem => {
        const textRich = rich(i, 'textRich');
        return { img: s(i, 'img'), tag: s(i, 'tag'), title: s(i, 'title'), text: s(i, 'text'), ...(textRich === undefined ? {} : { textRich }) };
      }) }];
      case 'faq': return [{ t: 'faq', h: s(o, 'h'), items: list(o).map((i): FaqItem => {
        const aRich = rich(i, 'aRich');
        return { q: s(i, 'q'), a: s(i, 'a'), ...(aRich === undefined ? {} : { aRich }) };
      }) }];
      case 'cta': return [{ t: 'cta', h: s(o, 'h'), btn: s(o, 'btn'), link: s(o, 'link') }];
      case 'button': {
        const al = o['align'];
        return [{ t: 'button', label: s(o, 'label'), link: s(o, 'link'), align: al === 'left' || al === 'right' ? al : 'center' }];
      }
      case 'split': return [{ t: 'split', h: s(o, 'h'), body: s(o, 'body'), img: s(o, 'img'), btn: s(o, 'btn'), link: s(o, 'link'), side: o['side'] === 'left' ? 'left' : 'right' }];
      case 'features': return [{ t: 'features', h: s(o, 'h'), sub: s(o, 'sub'), items: list(o).map((i): FeatureItem => ({ icon: s(i, 'icon'), title: s(i, 'title'), text: s(i, 'text') })) }];
      case 'quotes': return [{ t: 'quotes', h: s(o, 'h'), items: list(o).map((i): QuoteItem => ({ q: s(i, 'q'), name: s(i, 'name'), role: s(i, 'role') })) }];
      case 'gallery': return [{ t: 'gallery', h: s(o, 'h'), items: list(o).map((i): GalleryItem => ({ img: s(i, 'img'), cap: s(i, 'cap') })) }];
      case 'spacer': {
        const px = o['px'];
        return typeof px === 'number' && Number.isInteger(px) && px >= 8 && px <= 240 ? [{ t: 'spacer', px }] : [];
      }
      case 'divider': return [{ t: 'divider' }];
      case 'records': {
        const of = o['of'];
        const ids = Array.isArray(o['ids']) ? (o['ids'] as unknown[]).filter((x): x is string => typeof x === 'string') : [];
        return of === 'ds' || of === 'merch' ? [{ t: 'records', h: s(o, 'h'), of, ids }] : [];
      }
      default: return [];
    }
  });
}

/** His Look and feel (0217): an accent, a page background, a font. A key that is not there is the site's own look. */
export interface PageTheme { accent?: string; bg?: string; font?: PageFont }
export type PageFont = 'Inter' | 'Antonio' | 'Serif';
export const PAGE_FONTS: Readonly<Record<PageFont, string>> = {
  Inter: "'Inter', system-ui, sans-serif",
  Antonio: "'Antonio', 'Arial Narrow', sans-serif",
  Serif: "Georgia, 'Times New Roman', serif",
};
const COLOUR = /^#[0-9a-f]{6}$/;
/** A look as read back from the server, checked key by key; anything else is the site's own. */
export function asTheme(raw: unknown): PageTheme {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return {};
  const o = raw as Record<string, unknown>;
  const t: PageTheme = {};
  if (typeof o['accent'] === 'string' && COLOUR.test(o['accent'])) t.accent = o['accent'];
  if (typeof o['bg'] === 'string' && COLOUR.test(o['bg'])) t.bg = o['bg'];
  const f = o['font'];
  if (f === 'Inter' || f === 'Antonio' || f === 'Serif') t.font = f;
  return t;
}
/** The look as CSS variables on the page (app/site-blocks.css reads them). */
export function themeStyle(t: PageTheme): Record<string, string> {
  const css: Record<string, string> = {};
  if (t.accent !== undefined) css['--pg-ac'] = t.accent;
  if (t.bg !== undefined) css['--pg-bg'] = t.bg;
  // The page's text is drawn in var(--cms-fb), so the page font is that variable, for this page only.
  if (t.font !== undefined) { css['--pg-font'] = PAGE_FONTS[t.font]; css['--cms-fb'] = PAGE_FONTS[t.font]; }
  return css;
}

/** His content pages (0217): what kind of page it is. A site page is 'page'. */
export type PageKind = 'page' | 'article' | 'lookbook' | 'guide';
export const PAGE_KINDS: Readonly<Record<PageKind, string>> = { page: 'Site page', article: 'Article', lookbook: 'Lookbook', guide: 'Guide' };
export const asKind = (v: unknown): PageKind => (v === 'article' || v === 'lookbook' || v === 'guide' ? v : 'page');

/**
 * His content pages' starting layouts (pdNew('content'), PTP and pdBlocks), in
 * his order, with his starter words. His Landing has a Numbers strip, which the
 * site cannot fill with figures it does not keep, so it is left out; its quotes
 * start empty, as every quote here does, because a quote nobody gave is not
 * drawn. A layout that is a kind starts as that kind; Landing and Blank start
 * as an article, and the kind can be changed before creating.
 */
export type ContentLayout = 'Article' | 'Lookbook' | 'Guide' | 'Landing' | 'Blank';
export const CONTENT_LAYOUTS: readonly (readonly [ContentLayout, string, Exclude<PageKind, 'page'>])[] = [
  ['Article', 'Hero, text, picture', 'article'],
  ['Lookbook', 'Hero and gallery', 'lookbook'],
  ['Guide', 'Steps, split, questions', 'guide'],
  ['Landing', 'Hero, features, split, quotes', 'article'],
  ['Blank', 'Empty canvas', 'article'],
];
export function layoutBlocks(layout: ContentLayout, title: string): Block[] {
  const hero = (sub: string, btn = ''): Block => ({ ...(newBlock('hero') as Extract<Block, { t: 'hero' }>), title, sub, btn, link: btn === '' ? '' : '/' });
  const b = (k: BlockKind): Block => newBlock(k);
  switch (layout) {
    case 'Article': return [hero('A short summary of the story.'), b('text'), b('image'), b('text'), b('cta')];
    case 'Lookbook': return [hero('Looks from the season.'), b('gallery'), b('text'), b('cards'), b('cta')];
    case 'Guide': return [hero('A guide for costume teams.'), b('text'), b('split'), b('faq'), b('cta')];
    case 'Landing': return [hero('Say what this page is about in one line.', 'Learn more'), b('features'), b('split'), b('quotes'), b('cta')];
    case 'Blank': return [];
  }
}

/** A published page, as the site reads it (GET /v1/site/pages/:slug). */
export interface SitePage {
  id: string; title: string; slug: string; seo: string | null; blocks: Block[]; updatedAt: string;
  kind: PageKind; theme: PageTheme; description: string | null;
}

/**
 * The coded pages a CMS page stands in for once it is published. Every page is
 * also at /p/<address>. Sir's designed pages — the Home page, About us and
 * Innovations — are not here: a block page never stands in for them, and their
 * words are changed on the pages themselves (0228, lib/site-words.ts).
 */
export const CODED_PAGE_OF: Readonly<Record<string, string>> = {
  terms: '/legal/terms', privacy: '/legal/privacy', cookies: '/legal/cookies', refunds: '/legal/refunds',
};
