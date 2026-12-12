/**
 * SIR'S PAGE SECTIONS (design/uploads/costume-cms-7dec.html: `bt`, `BLK`,
 * `peBlock`, `pePv`), shared by his page editor and the site that shows a
 * published page. The API checks every field (apps/api/src/cms/blocks.ts).
 *
 * The four long texts may carry their formatting beside them (`subRich`,
 * `bodyRich`, `textRich`, `aRich`; lib/rich-text.ts). Without it a field is its
 * plain words, as before; with it, the plain words are the document's words.
 */
import { asRichDoc, type RichDoc } from './rich-text';

export type Block =
  | { t: 'hero'; title: string; sub: string; subRich?: RichDoc; img: string; btn: string; link: string }
  | { t: 'text'; h: string; body: string; bodyRich?: RichDoc }
  | { t: 'image'; img: string; cap: string }
  | { t: 'cards'; h: string; items: CardItem[] }
  | { t: 'faq'; h: string; items: FaqItem[] }
  | { t: 'cta'; h: string; btn: string; link: string };

export interface CardItem { img: string; tag: string; title: string; text: string; textRich?: RichDoc }
export interface FaqItem { q: string; a: string; aRich?: RichDoc }
export type BlockKind = Block['t'];

/** His `bt`: each section's name, in his order (the "+ Add section" select lists them so). */
export const BLOCK_NAMES: Readonly<Record<BlockKind, string>> = {
  hero: 'Hero banner', text: 'Text', image: 'Image', cards: 'Cards', faq: 'Questions', cta: 'Call to action',
};
export const BLOCK_KINDS = Object.keys(BLOCK_NAMES) as BlockKind[];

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
  }
}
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
      default: return [];
    }
  });
}

/** A published page, as the site reads it (GET /v1/site/pages/:slug). */
export interface SitePage { id: string; title: string; slug: string; seo: string | null; blocks: Block[]; updatedAt: string }

/**
 * The coded pages a CMS page stands in for once it is published. Every page is
 * also at /p/<address>.
 */
export const CODED_PAGE_OF: Readonly<Record<string, string>> = {
  'about-us': '/about/us', innovations: '/about/innovations',
  terms: '/legal/terms', privacy: '/legal/privacy', cookies: '/legal/cookies', refunds: '/legal/refunds',
};
