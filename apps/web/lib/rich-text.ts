/**
 * FORMATTED TEXT IN A CMS PAGE SECTION — sir asked for "an HTML editor" so he
 * can set fonts and some formatting in his page text.
 *
 * No HTML is stored and none is injected. A long text field keeps its words as
 * plain text and may carry its formatting beside them (`bodyRich` beside
 * `body`): paragraphs, subheadings and lists, made of runs with bold, italic,
 * underline, a font and a size from the lists below, a #rrggbb colour and a
 * link. The API checks every value and derives the plain words from the
 * document (apps/api/src/cms/rich.ts); unit/rich-text.test.ts holds the two
 * lists of fonts and sizes in step.
 *
 * Here: the fonts and sizes and what they mean in CSS (one place, for the
 * editor and the site alike), the reader that drops a malformed document, the
 * plain words of a document, the editor's starting HTML (escaped, built only
 * from these lists), and the walk that reads the editor's DOM back into a
 * document — reading only what it understands and keeping the words of
 * anything else.
 */

export type FontKey = 'display' | 'serif' | 'editorial' | 'mono' | 'typewriter' | 'georgia' | 'arial';
export type SizeKey = 'sm' | 'md' | 'lg' | 'xl';
export type Align = 'left' | 'center' | 'right';

export interface Run { text: string; b?: true; i?: true; u?: true; font?: FontKey; size?: SizeKey; color?: string; href?: string }
export interface RichPara { t: 'p' | 'h3'; align?: Align; runs: Run[] }
export interface RichList { t: 'ul' | 'ol'; items: Run[][] }
export type RichBlock = RichPara | RichList;
export type RichDoc = RichBlock[];

/** What a rich field hands its page: the words, and the formatting when there is any. */
export interface RichValue { text: string; rich: RichDoc | undefined }

/**
 * The fonts, each with the face it names first. The first five are the faces
 * the app already loads (app/layout.tsx asks Google Fonts for them; the CMS's
 * own heading and text faces are Antonio and Inter, app/cms.css). Georgia and
 * Arial are on nearly every computer. With no font a run is in the field's own
 * face, the site's text face.
 */
export const FONTS: Readonly<Record<FontKey, { label: string; family: string; stack: string }>> = {
  display: { label: 'Antonio (headings)', family: 'Antonio', stack: "'Antonio', 'Arial Narrow', sans-serif" },
  serif: { label: 'Instrument Serif', family: 'Instrument Serif', stack: "'Instrument Serif', Georgia, serif" },
  editorial: { label: 'Fraunces', family: 'Fraunces', stack: "'Fraunces', Georgia, serif" },
  mono: { label: 'JetBrains Mono', family: 'JetBrains Mono', stack: "'JetBrains Mono', ui-monospace, monospace" },
  typewriter: { label: 'Courier Prime (typewriter)', family: 'Courier Prime', stack: "'Courier Prime', 'Courier New', monospace" },
  georgia: { label: 'Georgia', family: 'Georgia', stack: "Georgia, 'Times New Roman', serif" },
  arial: { label: 'Arial', family: 'Arial', stack: 'Arial, Helvetica, sans-serif' },
};
export const FONT_KEYS = Object.keys(FONTS) as FontKey[];

/** The sizes. With no size a run is the field's own size. */
export const SIZES: Readonly<Record<SizeKey, { label: string; css: string }>> = {
  sm: { label: 'Small', css: '0.75rem' },
  md: { label: 'Medium', css: '1rem' },
  lg: { label: 'Large', css: '1.25rem' },
  xl: { label: 'Extra large', css: '1.75rem' },
};
export const SIZE_KEYS = Object.keys(SIZES) as SizeKey[];
export const ALIGNS: readonly Align[] = ['left', 'center', 'right'];

/** The API's bounds on one field (apps/api/src/cms/rich.ts). */
export const MAX_RICH_BLOCKS = 200;
export const MAX_RICH_RUNS = 2000;

/** A link inside text: an address on this site, an anchor, an http(s) or mailto: address. Never `javascript:`. */
export const RICH_LINK = /^(\/(?!\/)[^\s]*|#[A-Za-z0-9_-]+|https?:\/\/[^\s]+|mailto:[^\s]+)$/;
export const linkOk = (href: string): boolean => href.length <= 500 && RICH_LINK.test(href);
/** An address on this site, which the site opens with Next's Link (as a section's button does). */
export const isSitePath = (href: string): boolean => href.startsWith('/') && !href.startsWith('//');

const COLOR = /^#[0-9a-f]{6}$/;
const fontOf = (k: unknown): { family: string; stack: string } | undefined =>
  (typeof k === 'string' && (FONT_KEYS as readonly string[]).includes(k) ? FONTS[k as FontKey] : undefined);
const sizeOf = (k: unknown): string | undefined =>
  (typeof k === 'string' && (SIZE_KEYS as readonly string[]).includes(k) ? SIZES[k as SizeKey].css : undefined);

/** A run's CSS, from the lists only: its font's stack, its size, its colour. Nothing else reaches a style. */
export function runCss(r: Run): { fontFamily?: string; fontSize?: string; color?: string } {
  const out: { fontFamily?: string; fontSize?: string; color?: string } = {};
  const f = fontOf(r.font);
  if (f !== undefined) out.fontFamily = f.stack;
  const s = sizeOf(r.size);
  if (s !== undefined) out.fontSize = s;
  if (typeof r.color === 'string' && COLOR.test(r.color)) out.color = r.color;
  return out;
}

// ── reading a stored document back ──

class Malformed extends Error {}
const RUN_KEYS = new Set(['text', 'b', 'i', 'u', 'font', 'size', 'color', 'href']);
const record = (v: unknown): Record<string, unknown> => {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new Malformed();
  return v as Record<string, unknown>;
};
const only = (o: Record<string, unknown>, keys: readonly string[]): void => {
  for (const k of Object.keys(o)) if (!keys.includes(k)) throw new Malformed();
};

/**
 * A stored document, checked as the API checks it; null for anything else, so
 * the field is drawn from its plain words rather than drawn wrongly.
 */
export function asRichDoc(raw: unknown): RichDoc | null {
  if (!Array.isArray(raw) || raw.length > MAX_RICH_BLOCKS) return null;
  let runs = 0;
  let blocks = 0;
  const run = (x: unknown): Run => {
    const o = record(x);
    for (const k of Object.keys(o)) if (!RUN_KEYS.has(k)) throw new Malformed();
    runs += 1;
    if (runs > MAX_RICH_RUNS || typeof o['text'] !== 'string' || /[\r\n]/.test(o['text'])) throw new Malformed();
    const out: Run = { text: o['text'] };
    for (const k of ['b', 'i', 'u'] as const) {
      if (o[k] === undefined) continue;
      if (o[k] !== true) throw new Malformed();
      out[k] = true;
    }
    if (o['font'] !== undefined) {
      if (fontOf(o['font']) === undefined) throw new Malformed();
      out.font = o['font'] as FontKey;
    }
    if (o['size'] !== undefined) {
      if (sizeOf(o['size']) === undefined) throw new Malformed();
      out.size = o['size'] as SizeKey;
    }
    if (o['color'] !== undefined) {
      const c = o['color'];
      if (typeof c !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(c)) throw new Malformed();
      out.color = c.toLowerCase();
    }
    if (o['href'] !== undefined) {
      const h = o['href'];
      if (typeof h !== 'string' || !linkOk(h)) throw new Malformed();
      out.href = h;
    }
    return out;
  };
  const line = (x: unknown): Run[] => {
    if (!Array.isArray(x)) throw new Malformed();
    return x.map(run);
  };
  try {
    return raw.map((x): RichBlock => {
      const o = record(x);
      const t = o['t'];
      if (t === 'p' || t === 'h3') {
        only(o, ['t', 'align', 'runs']);
        blocks += 1;
        if (blocks > MAX_RICH_BLOCKS) throw new Malformed();
        const out: RichPara = { t, runs: line(o['runs']) };
        if (o['align'] !== undefined) {
          const a = ALIGNS.find((v) => v === o['align']);
          if (a === undefined) throw new Malformed();
          out.align = a;
        }
        return out;
      }
      if (t === 'ul' || t === 'ol') {
        only(o, ['t', 'items']);
        const items = o['items'];
        if (!Array.isArray(items)) throw new Malformed();
        blocks += items.length;
        if (blocks > MAX_RICH_BLOCKS) throw new Malformed();
        return { t, items: items.map(line) };
      }
      throw new Malformed();
    });
  } catch (e) {
    if (e instanceof Malformed) return null;
    throw e;
  }
}

// ── the words of a document ──

/** The plain words, as the API derives them: a paragraph or subheading per line, each list item on its own line. */
export function richPlain(doc: RichDoc): string {
  const line = (rs: readonly Run[]): string => rs.map((r) => r.text).join('');
  return doc.flatMap((b) => ('items' in b ? b.items.map(line) : [line(b.runs)])).join('\n');
}

/** A document with nothing in it but plain paragraphs: stored as its words alone, as a field always was. */
export function isPlainDoc(doc: RichDoc): boolean {
  return doc.every((b) => !('items' in b) && b.t === 'p' && b.align === undefined && b.runs.every((r) => Object.keys(r).every((k) => k === 'text')));
}

/** Plain words as a document: a new line is a new paragraph (the site's `Lines`). */
export function docOfPlain(text: string): RichDoc {
  return text.split('\n').map((line): RichPara => ({ t: 'p', runs: line === '' ? [] : [{ text: line }] }));
}

// ── the editor's starting HTML ──

/** Every character that means something in HTML text or in a quoted attribute. */
export const escapeHtml = (s: string): string =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

const CSS_PROP = { fontFamily: 'font-family', fontSize: 'font-size', color: 'color' } as const;

function runHtml(r: Run): string {
  let h = escapeHtml(r.text);
  if (r.u === true) h = `<u>${h}</u>`;
  if (r.i === true) h = `<i>${h}</i>`;
  if (r.b === true) h = `<b>${h}</b>`;
  const css = Object.entries(runCss(r)).map(([k, v]) => `${CSS_PROP[k as keyof typeof CSS_PROP]}: ${v}`).join('; ');
  if (css !== '') h = `<span style="${escapeHtml(css)}">${h}</span>`;
  if (typeof r.href === 'string' && linkOk(r.href)) h = `<a href="${escapeHtml(r.href)}">${h}</a>`;
  return h;
}
/** An empty line holds a <br>, as a browser's own editor keeps one, so it can be typed into. */
const lineHtml = (runs: readonly Run[]): string => (runs.length === 0 ? '<br>' : runs.map(runHtml).join(''));

/**
 * A document as the rich field's starting HTML. Every word is escaped; every
 * tag, style and attribute comes from the lists above, so nothing stored is
 * ever read as markup.
 */
export function richToHtml(doc: RichDoc): string {
  return doc.map((b) => {
    if ('items' in b) {
      const tag = b.t === 'ol' ? 'ol' : 'ul';
      return `<${tag}>${b.items.map((item) => `<li>${lineHtml(item)}</li>`).join('')}</${tag}>`;
    }
    const tag = b.t === 'h3' ? 'h3' : 'p';
    const align = ALIGNS.find((a) => a === b.align);
    return `<${tag}${align === undefined ? '' : ` style="text-align: ${align}"`}>${lineHtml(b.runs)}</${tag}>`;
  }).join('');
}

// ── reading the editor's DOM ──

/** The few style properties the walk reads; a DOM element's `style` has them all. */
export interface WalkStyle { fontWeight?: string; fontStyle?: string; textDecoration?: string; textDecorationLine?: string; color?: string; fontFamily?: string; fontSize?: string; textAlign?: string }
/** The part of a DOM node the walk reads. A real `Node` is one; the unit tests build their own. */
export interface WalkNode {
  readonly nodeType: number;
  readonly nodeName: string;
  readonly nodeValue: string | null;
  readonly childNodes: ArrayLike<WalkNode>;
  getAttribute?(name: string): string | null;
  readonly style?: WalkStyle;
}

const ELEMENT = 1;
const TEXT = 3;
/** Elements that start their own line. Anything not listed and not skipped is read as inline: its words kept, its own styling read if it is one the walk knows. */
const BLOCK_TAGS = new Set(['P', 'DIV', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'BLOCKQUOTE', 'PRE', 'SECTION', 'ARTICLE', 'HEADER', 'FOOTER', 'ASIDE', 'NAV', 'MAIN',
  'FIGURE', 'FIGCAPTION', 'ADDRESS', 'DL', 'DT', 'DD', 'TABLE', 'THEAD', 'TBODY', 'TFOOT', 'TR', 'TD', 'TH', 'CAPTION', 'DETAILS', 'SUMMARY', 'HR']);
/** Elements whose content is not words on the page. */
const SKIP_TAGS = new Set(['SCRIPT', 'STYLE', 'TEMPLATE', 'NOSCRIPT', 'IFRAME', 'OBJECT', 'EMBED', 'HEAD', 'TITLE', 'META', 'LINK', 'SVG', 'MATH', 'CANVAS',
  'VIDEO', 'AUDIO', 'IMG', 'INPUT', 'TEXTAREA', 'SELECT', 'BUTTON']);

/** A CSS font-family's first face, as one of the fonts; undefined for any other face. */
export function fontKeyOf(family: string): FontKey | undefined {
  const first = (family.split(',')[0] ?? '').trim().replace(/^["']+|["']+$/g, '').trim().toLowerCase();
  if (first === '') return undefined;
  return FONT_KEYS.find((k) => FONTS[k].family.toLowerCase() === first);
}
/** A CSS font-size, as one of the sizes; undefined for any other. */
export const sizeKeyOf = (css: string): SizeKey | undefined => SIZE_KEYS.find((k) => SIZES[k].css === css.trim());
/** A CSS colour a browser's editor writes (#rgb, #rrggbb, rgb(), an opaque rgba()), as #rrggbb; undefined for any other. */
export function colourOf(css: string): string | undefined {
  const s = css.trim().toLowerCase();
  if (COLOR.test(s)) return s;
  const short = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/.exec(s);
  if (short !== null) return `#${short.slice(1).map((d) => d + d).join('')}`;
  const m = /^rgba?\(\s*(\d{1,3})\s*[,\s]\s*(\d{1,3})\s*[,\s]\s*(\d{1,3})\s*(?:[,/]\s*([\d.]+)(%?)\s*)?\)$/.exec(s);
  if (m === null) return undefined;
  if (m[4] !== undefined && Number(m[4]) < (m[5] === '%' ? 100 : 1)) return undefined;
  const rgb = [m[1], m[2], m[3]].map(Number);
  if (rgb.some((n) => !(n >= 0 && n <= 255))) return undefined;
  return `#${rgb.map((n) => n.toString(16).padStart(2, '0')).join('')}`;
}
const alignOf = (n: WalkNode): Align | undefined => {
  const v = (n.style?.textAlign || n.getAttribute?.('align') || '').trim().toLowerCase();
  return ALIGNS.find((a) => a === v);
};

interface Style { b: boolean; i: boolean; u: boolean; font?: FontKey; size?: SizeKey; color?: string; href?: string }
interface Place { para: 'p' | 'h3'; align?: Align; list?: { t: 'ul' | 'ol'; id: number } }
interface Line { place: Place; runs: Run[] }

/** An element's own styling over what it sits in. Values the walk does not know leave the inherited ones alone. */
function styled(c: Style, n: WalkNode, tag: string): Style {
  const o: Style = { ...c };
  if (tag === 'B' || tag === 'STRONG') o.b = true;
  else if (tag === 'I' || tag === 'EM') o.i = true;
  else if (tag === 'U' || tag === 'INS') o.u = true;
  else if (tag === 'A') {
    const h = (n.getAttribute?.('href') ?? '').trim();
    o.href = linkOk(h) ? h : undefined;
  } else if (tag === 'FONT') {
    const f = fontKeyOf(n.getAttribute?.('face') ?? '');
    if (f !== undefined) o.font = f;
    const col = colourOf(n.getAttribute?.('color') ?? '');
    if (col !== undefined) o.color = col;
  }
  const s = n.style;
  if (s === undefined) return o;
  const w = (s.fontWeight ?? '').trim();
  if (/^(bold|bolder|[6-9]00)$/.test(w)) o.b = true;
  else if (/^(normal|lighter|[1-5]00)$/.test(w)) o.b = false;
  const fs = (s.fontStyle ?? '').trim();
  if (fs === 'italic' || fs.startsWith('oblique')) o.i = true;
  else if (fs === 'normal') o.i = false;
  const deco = `${s.textDecorationLine ?? ''} ${s.textDecoration ?? ''}`;
  if (/\bunderline\b/.test(deco)) o.u = true;
  else if (/\bnone\b/.test(deco)) o.u = false;
  const col = colourOf(s.color ?? '');
  if (col !== undefined) o.color = col;
  const f = fontKeyOf(s.fontFamily ?? '');
  if (f !== undefined) o.font = f;
  const z = sizeKeyOf(s.fontSize ?? '');
  if (z !== undefined) o.size = z;
  return o;
}

function runOf(text: string, c: Style): Run {
  const r: Run = { text };
  if (c.b) r.b = true;
  if (c.i) r.i = true;
  if (c.u) r.u = true;
  if (c.font !== undefined) r.font = c.font;
  if (c.size !== undefined) r.size = c.size;
  if (c.color !== undefined) r.color = c.color;
  if (c.href !== undefined) r.href = c.href;
  return r;
}
const sameStyle = (a: Run, b: Run): boolean =>
  a.b === b.b && a.i === b.i && a.u === b.u && a.font === b.font && a.size === b.size && a.color === b.color && a.href === b.href;

/**
 * The editor's DOM as a document. A block element or a <br> starts a new line
 * (a <br> that ends a block adds none, as the browser draws it); <ul>/<ol>
 * items are list items, a list inside a list continues it; bold, italic,
 * underline, links, fonts, sizes and colours are read from tags and inline
 * styles. Anything else keeps its words and loses its styling, so pasted or
 * dropped markup degrades to text. Non-breaking spaces are read as spaces.
 */
export function walkRich(root: WalkNode): RichDoc {
  const lines: Line[] = [];
  let open: Line | null = null;
  let lists = 0;
  const at = (place: Place): Line => {
    if (open === null) {
      open = { place, runs: [] };
      lines.push(open);
    }
    return open;
  };
  const close = (): void => { open = null; };

  const walk = (n: WalkNode, c: Style, place: Place, structural: boolean): void => {
    if (n.nodeType === TEXT) {
      const text = (n.nodeValue ?? '').replace(/[​﻿]/g, '').replace(/\s/g, ' ');
      // Whitespace between the items of a list or the rows of a table is layout, not words.
      if (text === '' || (structural && open === null && text.trim() === '')) return;
      const line = at(place);
      const r = runOf(text, c);
      const last = line.runs[line.runs.length - 1];
      if (last !== undefined && sameStyle(last, r)) last.text += text;
      else line.runs.push(r);
      return;
    }
    if (n.nodeType !== ELEMENT) return;
    const tag = n.nodeName.toUpperCase();
    if (SKIP_TAGS.has(tag)) return;
    if (tag === 'BR') {
      at(place);
      close();
      return;
    }
    const c2 = styled(c, n, tag);
    const kids = (p: Place, s: boolean): void => {
      for (let k = 0; k < n.childNodes.length; k += 1) {
        const child = n.childNodes[k];
        if (child !== undefined) walk(child, c2, p, s);
      }
    };
    if (tag === 'UL' || tag === 'OL') {
      close();
      if (place.list === undefined) lists += 1;
      kids({ para: 'p', list: place.list ?? { t: tag === 'OL' ? 'ol' : 'ul', id: lists } }, true);
      close();
      return;
    }
    if (tag === 'LI' || BLOCK_TAGS.has(tag)) {
      close();
      kids(place.list !== undefined ? place : { para: tag === 'H3' ? 'h3' : 'p', align: alignOf(n) ?? place.align }, false);
      close();
      return;
    }
    kids(place, false);
  };

  const base: Style = { b: false, i: false, u: false };
  for (let k = 0; k < root.childNodes.length; k += 1) {
    const child = root.childNodes[k];
    if (child !== undefined) walk(child, base, { para: 'p' }, false);
  }

  const doc: RichDoc = [];
  let list: { id: number; block: RichList } | null = null;
  for (const l of lines) {
    const inList = l.place.list;
    if (inList !== undefined) {
      if (list === null || list.id !== inList.id) {
        list = { id: inList.id, block: { t: inList.t, items: [] } };
        doc.push(list.block);
      }
      list.block.items.push(l.runs);
      continue;
    }
    list = null;
    doc.push(l.place.align === undefined ? { t: l.place.para, runs: l.runs } : { t: l.place.para, align: l.place.align, runs: l.runs });
  }
  return doc;
}
