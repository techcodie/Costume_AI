/**
 * FORMATTED TEXT IN A PAGE SECTION — sir asked for "an HTML editor" so he can
 * set fonts and some formatting in his page text.
 *
 * No HTML is stored. A long text field keeps its words as plain text, as it
 * always has, and may carry its formatting beside them as a small document
 * under the same name plus `Rich` (`body` and `bodyRich`):
 *
 *   doc    a list of paragraphs, subheadings and lists
 *   block  { t: 'p' | 'h3', align?, runs } or { t: 'ul' | 'ol', items: runs[] }
 *   run    { text, b?, i?, u?, font?, size?, color?, href? }
 *
 * Every value is one of a short list (fonts and sizes by key, a #rrggbb
 * colour, a link by the same rule as a button's). Anything else is refused by
 * sentence. The plain words are DERIVED from the document here, so the page
 * list, search and anything else reading the plain field read the same words
 * the site shows: the client's copy of them is not trusted.
 *
 * The site draws a document as React elements (apps/web/components/site/CmsBlocks.tsx);
 * apps/web/lib/rich-text.ts reads the same shape back and keeps these lists in step
 * (apps/web/unit/rich-text.test.ts compares them).
 */

export const FONT_KEYS = ['display', 'serif', 'editorial', 'mono', 'typewriter', 'georgia', 'arial'] as const;
export const SIZE_KEYS = ['sm', 'md', 'lg', 'xl'] as const;
export const ALIGNS = ['left', 'center', 'right'] as const;
export type FontKey = typeof FONT_KEYS[number];
export type SizeKey = typeof SIZE_KEYS[number];
export type Align = typeof ALIGNS[number];

export interface Run { text: string; b?: true; i?: true; u?: true; font?: FontKey; size?: SizeKey; color?: string; href?: string }
export interface RichPara { t: 'p' | 'h3'; align?: Align; runs: Run[] }
export interface RichList { t: 'ul' | 'ol'; items: Run[][] }
export type RichBlock = RichPara | RichList;
export type RichDoc = RichBlock[];

/** Paragraphs, subheadings and lists in one field; list items count against the same bound. */
export const MAX_RICH_BLOCKS = 200;
/** Styled pieces of text in one field, across all its paragraphs and items. */
export const MAX_RICH_RUNS = 2000;

const COLOR = /^#[0-9a-fA-F]{6}$/;
/** A link inside text: the button link's rule (blocks.ts) without its empty case — no link is no `href`. */
export const RICH_LINK = /^(\/(?!\/)[^\s]*|#[A-Za-z0-9_-]+|https?:\/\/[^\s]+|mailto:[^\s]+)$/;
const RUN_KEYS = new Set(['text', 'b', 'i', 'u', 'font', 'size', 'color', 'href']);
const PARA_KEYS = new Set(['t', 'align', 'runs']);
const LIST_KEYS = new Set(['t', 'items']);

export class RichRefused extends Error {}

const record = (v: unknown): Record<string, unknown> | null => (typeof v === 'object' && v !== null && !Array.isArray(v) ? v as Record<string, unknown> : null);
const oneOf = <T extends string>(list: readonly T[], v: unknown): v is T => typeof v === 'string' && (list as readonly string[]).includes(v);

function only(o: Record<string, unknown>, allowed: ReadonlySet<string>, sentence: string): void {
  for (const k of Object.keys(o)) if (!allowed.has(k)) throw new RichRefused(sentence);
}

function run(raw: unknown, count: { runs: number }): Run {
  const o = record(raw);
  if (o === null) throw new RichRefused('A piece of formatted text is a set of fields.');
  only(o, RUN_KEYS, 'Formatted text carries only its words, bold, italic, underline, a font, a size, a colour and a link.');
  count.runs += 1;
  if (count.runs > MAX_RICH_RUNS) throw new RichRefused(`A text field has ${MAX_RICH_RUNS.toLocaleString('en-IN')} styled pieces at most.`);
  const text = o['text'];
  if (typeof text !== 'string') throw new RichRefused('Formatted text is text.');
  // A line break inside a paragraph would read as a new paragraph in the plain words and as a space on the page.
  if (/[\r\n]/.test(text)) throw new RichRefused('A new line in formatted text starts a new paragraph.');
  const out: Run = { text };
  for (const k of ['b', 'i', 'u'] as const) {
    const v = o[k];
    if (v === undefined) continue;
    if (v !== true) throw new RichRefused('Bold, italic and underline are either on or left out.');
    out[k] = true;
  }
  if (o['font'] !== undefined) {
    if (!oneOf(FONT_KEYS, o['font'])) throw new RichRefused('A font is one of the fonts the editor offers.');
    out.font = o['font'];
  }
  if (o['size'] !== undefined) {
    if (!oneOf(SIZE_KEYS, o['size'])) throw new RichRefused('A text size is small, medium, large or extra large.');
    out.size = o['size'];
  }
  if (o['color'] !== undefined) {
    const c = o['color'];
    if (typeof c !== 'string' || !COLOR.test(c)) throw new RichRefused('A text colour is a colour code such as #6a4fd0.');
    out.color = c.toLowerCase();
  }
  if (o['href'] !== undefined) {
    const h = o['href'];
    if (typeof h !== 'string' || h.length > 500 || !RICH_LINK.test(h)) {
      throw new RichRefused('A link is an address on this site (starting with /), or an http, mailto or # link.');
    }
    out.href = h;
  }
  return out;
}

function runs(raw: unknown, count: { runs: number }): Run[] {
  if (!Array.isArray(raw)) throw new RichRefused('A paragraph’s text is a list of styled pieces.');
  return raw.map((r) => run(r, count));
}

function richBlock(raw: unknown, count: { runs: number; blocks: number }): RichBlock {
  const o = record(raw);
  if (o === null) throw new RichRefused('A paragraph or a list is a set of fields.');
  const t = o['t'];
  if (t === 'p' || t === 'h3') {
    only(o, PARA_KEYS, 'A paragraph carries only its kind, its alignment and its text.');
    count.blocks += 1;
    if (count.blocks > MAX_RICH_BLOCKS) throw new RichRefused(`A text field has ${MAX_RICH_BLOCKS} paragraphs and list items at most.`);
    const out: RichPara = { t, runs: runs(o['runs'], count) };
    if (o['align'] !== undefined) {
      if (!oneOf(ALIGNS, o['align'])) throw new RichRefused('Text is aligned left, centre or right.');
      out.align = o['align'];
    }
    return out;
  }
  if (t === 'ul' || t === 'ol') {
    only(o, LIST_KEYS, 'A list carries only its kind and its items.');
    const items = o['items'];
    if (!Array.isArray(items)) throw new RichRefused('A list’s items are a list.');
    count.blocks += items.length;
    if (count.blocks > MAX_RICH_BLOCKS) throw new RichRefused(`A text field has ${MAX_RICH_BLOCKS} paragraphs and list items at most.`);
    return { t, items: items.map((item) => runs(item, count)) };
  }
  throw new RichRefused('Formatted text is made of paragraphs, subheadings and lists.');
}

/** A field's formatting, checked; or a RichRefused naming what is wrong. */
export function readRich(raw: unknown): RichDoc {
  if (!Array.isArray(raw)) throw new RichRefused('Formatted text is a list of paragraphs, subheadings and lists.');
  if (raw.length > MAX_RICH_BLOCKS) throw new RichRefused(`A text field has ${MAX_RICH_BLOCKS} paragraphs and list items at most.`);
  const count = { runs: 0, blocks: 0 };
  return raw.map((b) => richBlock(b, count));
}

/** The plain words of a document: a paragraph or a subheading per line, and each list item on its own line. */
export function richPlain(doc: RichDoc): string {
  const line = (rs: readonly Run[]): string => rs.map((r) => r.text).join('');
  return doc.flatMap((b) => ('items' in b ? b.items.map(line) : [line(b.runs)])).join('\n');
}
