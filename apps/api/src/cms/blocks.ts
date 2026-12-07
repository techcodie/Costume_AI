/**
 * SIR'S PAGE SECTIONS (design/uploads/costume-cms-7dec.html: mkBlocks, BLK,
 * peBlock). Six kinds, each with his fields and nothing else:
 *
 *   hero   heading, text under it, image, button label, button link
 *   text   heading, text (a new line is a new paragraph)
 *   image  image, caption
 *   cards  section heading, cards of image, small tag, title, text
 *   faq    section heading, questions of question and answer
 *   cta    heading, button label, button link
 *
 * A page is saved only as these shapes, every field a string of bounded
 * length. His file keeps an image as a data: URL read in the browser; here an
 * image is the address of a stored picture, and a link is an address on this
 * site, an anchor, or an http(s) or mailto: address — never `javascript:`.
 */
export type Block =
  | { t: 'hero'; title: string; sub: string; img: string; btn: string; link: string }
  | { t: 'text'; h: string; body: string }
  | { t: 'image'; img: string; cap: string }
  | { t: 'cards'; h: string; items: { img: string; tag: string; title: string; text: string }[] }
  | { t: 'faq'; h: string; items: { q: string; a: string }[] }
  | { t: 'cta'; h: string; btn: string; link: string };

export const BLOCK_KINDS = ['hero', 'text', 'image', 'cards', 'faq', 'cta'] as const;
const MAX_BLOCKS = 60;
const MAX_ITEMS = 40;

/** An image: none, a path on this site, or an http(s) address. */
const IMAGE = /^(|\/(?!\/)[^\s]*|https?:\/\/[^\s]+)$/;
/** A button's link: none, a path on this site, an anchor, an http(s) or mailto: address. */
const LINK = /^(|\/(?!\/)[^\s]*|#[A-Za-z0-9_-]+|https?:\/\/[^\s]+|mailto:[^\s]+)$/;

class Refused extends Error {}

function field(o: Record<string, unknown>, k: string, max: number, what: string): string {
  const v = o[k];
  if (v === undefined || v === null) return '';
  if (typeof v !== 'string') throw new Refused(`${what} is text.`);
  if (v.length > max) throw new Refused(`${what} is ${max.toLocaleString('en-IN')} characters at most.`);
  return v;
}

function image(o: Record<string, unknown>, k: string): string {
  const v = field(o, k, 1000, 'An image address').trim();
  if (!IMAGE.test(v)) throw new Refused('An image is a picture stored here, or an http address.');
  return v;
}

function link(o: Record<string, unknown>, k: string): string {
  const v = field(o, k, 500, 'A button link').trim();
  if (!LINK.test(v)) throw new Refused('A button link is an address on this site (starting with /), or an http, mailto or # link.');
  return v;
}

const obj = (v: unknown): Record<string, unknown> | null => (typeof v === 'object' && v !== null && !Array.isArray(v) ? v as Record<string, unknown> : null);

function items<T>(o: Record<string, unknown>, read: (x: Record<string, unknown>) => T): T[] {
  const v = o['items'];
  if (v === undefined || v === null) return [];
  if (!Array.isArray(v)) throw new Refused('A section’s cards and questions are a list.');
  if (v.length > MAX_ITEMS) throw new Refused(`A section has ${MAX_ITEMS} cards or questions at most.`);
  return v.map((x) => {
    const it = obj(x);
    if (it === null) throw new Refused('A card or a question is a set of fields.');
    return read(it);
  });
}

function block(raw: unknown): Block {
  const o = obj(raw);
  if (o === null) throw new Refused('A section is a set of fields.');
  switch (o['t']) {
    case 'hero':
      return { t: 'hero', title: field(o, 'title', 200, 'A heading'), sub: field(o, 'sub', 2000, 'The text under a heading'), img: image(o, 'img'),
        btn: field(o, 'btn', 80, 'A button label'), link: link(o, 'link') };
    case 'text':
      return { t: 'text', h: field(o, 'h', 200, 'A heading'), body: field(o, 'body', 20000, 'A section’s text') };
    case 'image':
      return { t: 'image', img: image(o, 'img'), cap: field(o, 'cap', 300, 'A caption') };
    case 'cards':
      return { t: 'cards', h: field(o, 'h', 200, 'A section heading'), items: items(o, (it) => ({
        img: image(it, 'img'), tag: field(it, 'tag', 80, 'A small tag'), title: field(it, 'title', 200, 'A card’s title'), text: field(it, 'text', 2000, 'A card’s text'),
      })) };
    case 'faq':
      return { t: 'faq', h: field(o, 'h', 200, 'A section heading'), items: items(o, (it) => ({
        q: field(it, 'q', 300, 'A question'), a: field(it, 'a', 4000, 'An answer'),
      })) };
    case 'cta':
      return { t: 'cta', h: field(o, 'h', 200, 'A heading'), btn: field(o, 'btn', 80, 'A button label'), link: link(o, 'link') };
    default:
      throw new Refused('A section is a hero, text, image, cards, questions or a call to action.');
  }
}

/** The page's sections, each in his shape; or the sentence that says what is wrong. */
export function readBlocks(raw: unknown): { blocks: Block[] } | { error: string } {
  if (!Array.isArray(raw)) return { error: 'A page is a list of sections.' };
  if (raw.length > MAX_BLOCKS) return { error: `A page has ${MAX_BLOCKS} sections at most.` };
  try {
    return { blocks: raw.map(block) };
  } catch (e) {
    if (e instanceof Refused) return { error: e.message };
    throw e;
  }
}
