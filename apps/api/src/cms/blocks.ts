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
 *
 * The four long texts (the hero's text, a text section's text, a card's text,
 * an answer) may carry formatting beside them (`subRich`, `bodyRich`,
 * `textRich`, `aRich`; cms/rich.ts). When one does, the plain text is derived
 * from it here and the client's plain text is not used.
 *
 * His 14 December page designer (0217, VIEWS.pdesign and its SCH) adds eight:
 *
 *   button    label, link, alignment
 *   split     his "Image and text": heading, text, image, button label and link, which side the image is on
 *   features  heading, text under it, items of a short symbol, title and text
 *   quotes    his "Testimonials": heading, items of a quote, a name and a role
 *   gallery   heading, pictures with captions
 *   spacer    a height in pixels, 8 to 240
 *   divider   nothing but itself
 *   records   heading, and real Design Studio designs or Movie Merchandise
 *             products chosen one by one (`of`, `ids`); the site draws them with
 *             the pages' own cards, so nothing about a record is copied here
 */
import { RichRefused, readRich, richPlain, type RichDoc } from './rich.js';

export type Block =
  | { t: 'hero'; title: string; sub: string; subRich?: RichDoc; img: string; btn: string; link: string }
  | { t: 'text'; h: string; body: string; bodyRich?: RichDoc }
  | { t: 'image'; img: string; cap: string }
  | { t: 'cards'; h: string; items: { img: string; tag: string; title: string; text: string; textRich?: RichDoc }[] }
  | { t: 'faq'; h: string; items: { q: string; a: string; aRich?: RichDoc }[] }
  | { t: 'cta'; h: string; btn: string; link: string }
  | { t: 'button'; label: string; link: string; align: Align }
  | { t: 'split'; h: string; body: string; img: string; btn: string; link: string; side: 'right' | 'left' }
  | { t: 'features'; h: string; sub: string; items: { icon: string; title: string; text: string }[] }
  | { t: 'quotes'; h: string; items: { q: string; name: string; role: string }[] }
  | { t: 'gallery'; h: string; items: { img: string; cap: string }[] }
  | { t: 'spacer'; px: number }
  | { t: 'divider' }
  | { t: 'records'; h: string; of: 'ds' | 'merch'; ids: string[] };

type Align = 'center' | 'left' | 'right';
export const BLOCK_KINDS = ['hero', 'text', 'image', 'cards', 'faq', 'cta', 'button', 'split', 'features', 'quotes', 'gallery', 'spacer', 'divider', 'records'] as const;
const ALIGNS: readonly Align[] = ['center', 'left', 'right'];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
/** Real records a grid may show: a row of a page, not a catalogue. */
const MAX_RECORDS = 12;
const MAX_BLOCKS = 60;
const MAX_ITEMS = 40;

/** An image: none, a path on this site, or an http(s) address. */
const IMAGE = /^(|\/(?!\/)[^\s]*|https?:\/\/[^\s]+)$/;
/** A button's link: none, a path on this site, an anchor, an http(s) or mailto: address. */
const LINK = /^(|\/(?!\/)[^\s]*|#[A-Za-z0-9_-]+|https?:\/\/[^\s]+|mailto:[^\s]+)$/;

class Refused extends Error {}

/**
 * A long text and its formatting. With no formatting it is the plain field,
 * exactly as before. With formatting, the words are the document's words, held
 * to the field's own length.
 */
function longText(o: Record<string, unknown>, k: string, max: number, what: string): { text: string; rich?: RichDoc } {
  const raw = o[`${k}Rich`];
  if (raw === undefined || raw === null) return { text: field(o, k, max, what) };
  let rich: RichDoc;
  try {
    rich = readRich(raw);
  } catch (e) {
    if (e instanceof RichRefused) throw new Refused(e.message);
    throw e;
  }
  const text = richPlain(rich);
  if (text.length > max) throw new Refused(`${what} is ${max.toLocaleString('en-IN')} characters at most.`);
  return { text, rich };
}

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
    case 'hero': {
      const title = field(o, 'title', 200, 'A heading');
      const sub = longText(o, 'sub', 2000, 'The text under a heading');
      return { t: 'hero', title, sub: sub.text, ...(sub.rich === undefined ? {} : { subRich: sub.rich }), img: image(o, 'img'),
        btn: field(o, 'btn', 80, 'A button label'), link: link(o, 'link') };
    }
    case 'text': {
      const h = field(o, 'h', 200, 'A heading');
      const body = longText(o, 'body', 20000, 'A section’s text');
      return { t: 'text', h, body: body.text, ...(body.rich === undefined ? {} : { bodyRich: body.rich }) };
    }
    case 'image':
      return { t: 'image', img: image(o, 'img'), cap: field(o, 'cap', 300, 'A caption') };
    case 'cards':
      return { t: 'cards', h: field(o, 'h', 200, 'A section heading'), items: items(o, (it) => {
        const img = image(it, 'img'), tag = field(it, 'tag', 80, 'A small tag'), title = field(it, 'title', 200, 'A card’s title');
        const text = longText(it, 'text', 2000, 'A card’s text');
        return { img, tag, title, text: text.text, ...(text.rich === undefined ? {} : { textRich: text.rich }) };
      }) };
    case 'faq':
      return { t: 'faq', h: field(o, 'h', 200, 'A section heading'), items: items(o, (it) => {
        const q = field(it, 'q', 300, 'A question');
        const a = longText(it, 'a', 4000, 'An answer');
        return { q, a: a.text, ...(a.rich === undefined ? {} : { aRich: a.rich }) };
      }) };
    case 'cta':
      return { t: 'cta', h: field(o, 'h', 200, 'A heading'), btn: field(o, 'btn', 80, 'A button label'), link: link(o, 'link') };
    case 'button': {
      const align = o['align'] === undefined ? 'center' : o['align'];
      if (!ALIGNS.some((a) => a === align)) throw new Refused('A button sits in the centre, on the left or on the right.');
      return { t: 'button', label: field(o, 'label', 80, 'A button label'), link: link(o, 'link'), align: align as Align };
    }
    case 'split': {
      const side = o['side'] === undefined ? 'right' : o['side'];
      if (side !== 'right' && side !== 'left') throw new Refused('The picture sits on the right or on the left.');
      return { t: 'split', h: field(o, 'h', 200, 'A heading'), body: field(o, 'body', 4000, 'The text'), img: image(o, 'img'),
        btn: field(o, 'btn', 80, 'A button label'), link: link(o, 'link'), side };
    }
    case 'features':
      return { t: 'features', h: field(o, 'h', 200, 'A section heading'), sub: field(o, 'sub', 600, 'The text under a heading'), items: items(o, (it) => ({
        icon: field(it, 'icon', 4, 'A symbol'), title: field(it, 'title', 200, 'A feature’s title'), text: field(it, 'text', 1000, 'A feature’s text'),
      })) };
    case 'quotes':
      return { t: 'quotes', h: field(o, 'h', 200, 'A section heading'), items: items(o, (it) => ({
        q: field(it, 'q', 1000, 'A quote'), name: field(it, 'name', 120, 'A name'), role: field(it, 'role', 120, 'A role'),
      })) };
    case 'gallery':
      return { t: 'gallery', h: field(o, 'h', 200, 'A section heading'), items: items(o, (it) => ({ img: image(it, 'img'), cap: field(it, 'cap', 300, 'A caption') })) };
    case 'spacer': {
      const px = o['px'];
      if (typeof px !== 'number' || !Number.isInteger(px) || px < 8 || px > 240) throw new Refused('A spacer is 8 to 240 pixels high.');
      return { t: 'spacer', px };
    }
    case 'divider':
      return { t: 'divider' };
    case 'records': {
      const of = o['of'];
      if (of !== 'ds' && of !== 'merch') throw new Refused('A grid shows Design Studio designs or Movie Merchandise products.');
      const ids = o['ids'];
      if (!Array.isArray(ids) || ids.length > MAX_RECORDS) throw new Refused(`A grid shows up to ${MAX_RECORDS} chosen records.`);
      if (!ids.every((x): x is string => typeof x === 'string' && UUID.test(x))) throw new Refused('A grid’s records are chosen from the list.');
      if (new Set(ids).size !== ids.length) throw new Refused('A record is in a grid once.');
      return { t: 'records', h: field(o, 'h', 200, 'A section heading'), of, ids };
    }
    default:
      throw new Refused('That section cannot be kept on a page.');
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
