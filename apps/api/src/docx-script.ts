/**
 * A WORD (.docx) SCRIPT, AS THE PLAIN TEXT A READER OF IT SEES.
 *
 * Indian writers mostly type scripts in Microsoft Word. The parser reads plain
 * text and stays dependency-free, so the API turns a Word file into the text
 * format the parser already reads, and the parser never learns Word existed.
 * Every rule here keeps something the TEXT format measures
 * (packages/screenplay-parser/src/extract/text.ts): one line per line a reader
 * sees, a blank line where a reader sees a gap, a line's left edge in character
 * columns, and a form feed where a page ends.
 *
 *   - One line per ROW a reader sees: each paragraph (`w:p`), a new line at
 *     every `w:br` / `w:cr` inside one, and a paragraph longer than the text
 *     block wrapped at a space the way Word wraps it (`layLine`).
 *   - An empty paragraph is a blank line. So is paragraph spacing of a whole
 *     row or more (`gapRows`).
 *   - Indentation is LEADING SPACES at ten columns to the inch. The text
 *     format's x is columns x 7.2pt by definition (12pt Courier, ten
 *     characters to the inch), so an indent set on Word's ruler at 2.2in lands
 *     at column 22, where a typed screenplay puts a cue.
 *   - A tab moves to the next tab stop (the paragraph's own, then Word's
 *     default interval) and is written as spaces. A `\t` would be expanded by
 *     the text extractor to 8-column stops, a typewriter's rule and not Word's.
 *   - A page start is a FORM FEED, the one pagination signal the text
 *     extractor takes without interpreting content. A hard break always is
 *     (`w:br w:type="page"`, `w:pageBreakBefore`, a section that starts on a
 *     new page). So is `w:lastRenderedPageBreak`, Word's own record of where
 *     each page began when it last laid the file out: a Word document's pages
 *     are otherwise nowhere in the file, and without it a hundred-page script
 *     reads as one page. Where a hard break and Word's record mark the same
 *     page start, it is one page.
 *   - Text formatted all capitals (`w:caps`, `w:smallCaps`) is written in
 *     capitals, because capitals are what is on the page and the parser reads
 *     case. Hidden text (`w:vanish`), deleted revisions and the old half of a
 *     tracked move are not on the page, and are dropped.
 *   - Centred and right-aligned paragraphs sit where Word puts them, when the
 *     section states its page and margins; otherwise at their left indent.
 *
 * WHAT IS DELIBERATELY NOT READ:
 *   - Automatic list numbering (`w:numPr`). Word draws those numbers; they are
 *     not text in the file. Drawing them means re-implementing Word's counters,
 *     and a wrong counter is an invented scene number. A heading numbered that
 *     way arrives without its number, and the parser then claims none, which is
 *     true.
 *   - Headers, footers, footnotes and comments: other parts of the package,
 *     not the script.
 *
 * Reading is by pattern over Word's own XML, like research/extract.ts, with
 * the zip read by Node's own inflate. No dependency.
 */
import { ParseError } from '@costume/screenplay-parser';

import { decodeXml, MAX_XML_BYTES, zipLookup } from './research/extract.js';

/**
 * Twips (1/20 pt) per text column: 1440 twips to the inch, ten columns to the
 * inch. The same definition as the text extractor's POINTS_PER_COLUMN (7.2pt),
 * in Word's unit.
 */
const TWIPS_PER_COLUMN = 144;

/** One row of the text format, 12pt Courier on 12pt leading, in twips. */
const ROW_TWIPS = 240;

/**
 * Paragraph spacing counts as a blank row from 11pt.
 *
 * Two populations, and the threshold sits between them. Word's own defaults
 * put space after EVERY paragraph: 8pt (Word 2013 on) or 10pt (Word 2007). That
 * is on every paragraph, so it separates nothing, and counting it would put a
 * blank line between each cue and its dialogue, which the parser reads as the
 * end of the dialogue run. A writer, or a screenplay template, who wants a
 * blank line sets a whole line: 12pt, or "1 line". 11pt is the middle of the
 * 10-12 gap, so a row is counted for each 12pt, starting 1pt early.
 */
const GAP_SLACK_TWIPS = 20;

/**
 * Word's tab interval when settings.xml states none: half an inch, as the
 * standard (ECMA-376 Part 1, `defaultTabStop`) and Word both have it.
 */
const DEFAULT_TAB_TWIPS = 720;

/** Guards a `w:basedOn` cycle in a hostile or damaged styles.xml. */
const MAX_STYLE_DEPTH = 32;

interface Indent { left?: number; right?: number; firstLine?: number; hanging?: number }
interface TabOp { pos: number; val: string }
interface ParaProps {
  ind: Indent;
  before?: number;
  after?: number;
  contextual?: boolean;
  pageBreakBefore?: boolean;
  jc?: string;
  tabs: TabOp[];
}
interface RunProps { caps?: boolean; vanish?: boolean }

interface StyleDef { basedOn: string | null; p: ParaProps; r: RunProps }
interface Styles {
  defaults: { p: ParaProps; r: RunProps };
  byId: Map<string, StyleDef>;
  /** The style a paragraph with no `w:pStyle` has: the one marked `w:default`. */
  defaultParagraph: string | null;
}

interface Section {
  /** `w:type` of the section's start: nextPage (the default), continuous, oddPage, evenPage, nextColumn. */
  type: string;
  /** Width of the text block in twips, or null when the section does not state page and margins. */
  textWidth: number | null;
}

/**
 * `page` is a break Word will always draw (a hard break); `softPage` is where
 * Word itself last laid a page boundary (`w:lastRenderedPageBreak`).
 */
type Segment = { kind: 'text'; text: string } | { kind: 'tab' } | { kind: 'line' } | { kind: 'page' } | { kind: 'softPage' };

interface Paragraph {
  style: string | null;
  props: ParaProps;
  segments: Segment[];
  /** Index into the document's sections of the section this paragraph is in. */
  section: number;
  /** True when this paragraph carries the `w:sectPr` that ends its section. */
  endsSection: boolean;
}

/* ── reading attributes ─────────────────────────────────────────────── */

/** The first start tag of `name` in `xml` (`<w:ind .../>`), or null. */
function tag(xml: string, name: string): string | null {
  const m = new RegExp(`<${name}(?=[\\s/>])[^>]*>`).exec(xml);
  return m === null ? null : m[0];
}

function attr(start: string | null, name: string): string | null {
  if (start === null) return null;
  const m = new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`).exec(start);
  if (m === null) return null;
  return m[1] ?? m[2] ?? null;
}

/**
 * A length in twips. Transitional OOXML writes a bare integer of twips;
 * Strict may write a universal measure (`1in`, `72pt`, `2.54cm`).
 */
function twips(value: string | null): number | undefined {
  if (value === null) return undefined;
  const m = /^\s*(-?\d+(?:\.\d+)?)\s*(mm|cm|in|pt|pc|pi)?\s*$/.exec(value);
  if (m === null || m[1] === undefined) return undefined;
  const n = Number.parseFloat(m[1]);
  switch (m[2]) {
    case undefined: return n;
    case 'in': return n * 1440;
    case 'pt': return n * 20;
    case 'pc': case 'pi': return n * 240;
    case 'cm': return (n / 2.54) * 1440;
    case 'mm': return (n / 25.4) * 1440;
    default: return undefined;
  }
}

/** An on/off property: present means on, unless `w:val` says false, 0 or off. Absent is undefined, not false. */
function onOff(xml: string, name: string): boolean | undefined {
  const start = tag(xml, name);
  if (start === null) return undefined;
  const val = attr(start, 'w:val');
  return !(val === 'false' || val === '0' || val === 'off');
}

/** Hundredths of a character (`w:leftChars`) or of a line (`w:beforeLines`) to twips. */
const hundredths = (value: string | null, unit: number): number | undefined => {
  const n = value === null ? Number.NaN : Number.parseInt(value, 10);
  return Number.isFinite(n) ? (n / 100) * unit : undefined;
};

/** A `w:pPr` body, read for what decides where a line sits. */
function paraProps(pPr: string): ParaProps {
  // The paragraph mark's run properties and the section properties sit inside
  // pPr; neither says anything about this paragraph's layout, and rPr's
  // `w:spacing` is CHARACTER spacing, which would read as paragraph spacing.
  const body = pPr
    .replace(/<w:rPr\b[^>]*\/>/g, '').replace(/<w:rPr\b[\s\S]*?<\/w:rPr>/g, '')
    .replace(/<w:sectPr\b[^>]*\/>/g, '').replace(/<w:sectPr\b[\s\S]*?<\/w:sectPr>/g, '');
  const props: ParaProps = { ind: {}, tabs: [] };

  const ind = tag(body, 'w:ind');
  if (ind !== null) {
    // `*Chars` is in hundredths of a character and, when present, is the one
    // Word uses; a character is one column here by definition.
    const left = hundredths(attr(ind, 'w:leftChars') ?? attr(ind, 'w:startChars'), TWIPS_PER_COLUMN)
      ?? twips(attr(ind, 'w:left') ?? attr(ind, 'w:start'));
    const right = hundredths(attr(ind, 'w:rightChars') ?? attr(ind, 'w:endChars'), TWIPS_PER_COLUMN)
      ?? twips(attr(ind, 'w:right') ?? attr(ind, 'w:end'));
    const firstLine = hundredths(attr(ind, 'w:firstLineChars'), TWIPS_PER_COLUMN) ?? twips(attr(ind, 'w:firstLine'));
    const hanging = hundredths(attr(ind, 'w:hangingChars'), TWIPS_PER_COLUMN) ?? twips(attr(ind, 'w:hanging'));
    if (left !== undefined) props.ind.left = left;
    if (right !== undefined) props.ind.right = right;
    if (firstLine !== undefined) props.ind.firstLine = firstLine;
    if (hanging !== undefined) props.ind.hanging = hanging;
  }

  const spacing = tag(body, 'w:spacing');
  if (spacing !== null) {
    const before = hundredths(attr(spacing, 'w:beforeLines'), ROW_TWIPS) ?? twips(attr(spacing, 'w:before'));
    const after = hundredths(attr(spacing, 'w:afterLines'), ROW_TWIPS) ?? twips(attr(spacing, 'w:after'));
    if (before !== undefined) props.before = before;
    if (after !== undefined) props.after = after;
  }

  const contextual = onOff(body, 'w:contextualSpacing');
  if (contextual !== undefined) props.contextual = contextual;
  const pageBreakBefore = onOff(body, 'w:pageBreakBefore');
  if (pageBreakBefore !== undefined) props.pageBreakBefore = pageBreakBefore;
  const jc = attr(tag(body, 'w:jc'), 'w:val');
  if (jc !== null) props.jc = jc;

  const tabs = /<w:tabs\b[^>]*>([\s\S]*?)<\/w:tabs>/.exec(body);
  if (tabs !== null && tabs[1] !== undefined) {
    for (const m of tabs[1].matchAll(/<w:tab\b[^>]*>/g)) {
      const pos = twips(attr(m[0], 'w:pos'));
      const val = attr(m[0], 'w:val') ?? 'left';
      if (pos !== undefined) props.tabs.push({ pos, val });
    }
  }
  return props;
}

/** A `w:rPr` body, read for what changes the characters on the page. */
function runProps(rPr: string): RunProps {
  const props: RunProps = {};
  // Small capitals ARE capitals on the page: every letter has a capital's
  // shape, and that shape is what the parser's case rules read.
  const caps = onOff(rPr, 'w:caps') ?? onOff(rPr, 'w:smallCaps');
  if (caps !== undefined) props.caps = caps;
  const vanish = onOff(rPr, 'w:vanish');
  if (vanish !== undefined) props.vanish = vanish;
  return props;
}

/** Later layers win, attribute by attribute. A first-line indent and a hanging one exclude each other. */
function mergePara(layers: ParaProps[]): ParaProps {
  const out: ParaProps = { ind: {}, tabs: [] };
  for (const l of layers) {
    if (l.ind.left !== undefined) out.ind.left = l.ind.left;
    if (l.ind.right !== undefined) out.ind.right = l.ind.right;
    if (l.ind.firstLine !== undefined) { out.ind.firstLine = l.ind.firstLine; delete out.ind.hanging; }
    if (l.ind.hanging !== undefined) { out.ind.hanging = l.ind.hanging; delete out.ind.firstLine; }
    if (l.before !== undefined) out.before = l.before;
    if (l.after !== undefined) out.after = l.after;
    if (l.contextual !== undefined) out.contextual = l.contextual;
    if (l.pageBreakBefore !== undefined) out.pageBreakBefore = l.pageBreakBefore;
    if (l.jc !== undefined) out.jc = l.jc;
    out.tabs.push(...l.tabs);
  }
  return out;
}

function mergeRun(layers: RunProps[]): RunProps {
  const out: RunProps = {};
  for (const l of layers) {
    if (l.caps !== undefined) out.caps = l.caps;
    if (l.vanish !== undefined) out.vanish = l.vanish;
  }
  return out;
}

/* ── styles.xml and settings.xml ────────────────────────────────────── */

function readStyles(xml: string | null): Styles {
  const styles: Styles = { defaults: { p: { ind: {}, tabs: [] }, r: {} }, byId: new Map(), defaultParagraph: null };
  if (xml === null) return styles;
  const clean = withoutRevisions(xml);
  const defaults = /<w:docDefaults\b[^>]*>([\s\S]*?)<\/w:docDefaults>/.exec(clean)?.[1] ?? '';
  const pDefault = /<w:pPrDefault\b[^>]*>([\s\S]*?)<\/w:pPrDefault>/.exec(defaults)?.[1] ?? '';
  const rDefault = /<w:rPrDefault\b[^>]*>([\s\S]*?)<\/w:rPrDefault>/.exec(defaults)?.[1] ?? '';
  styles.defaults.p = paraProps(/<w:pPr\b[^>]*>([\s\S]*?)<\/w:pPr>/.exec(pDefault)?.[1] ?? '');
  styles.defaults.r = runProps(/<w:rPr\b[^>]*>([\s\S]*?)<\/w:rPr>/.exec(rDefault)?.[1] ?? '');

  for (const m of clean.matchAll(/<w:style\b([^>]*)>([\s\S]*?)<\/w:style>/g)) {
    const head = `<w:style${m[1] ?? ''}>`;
    const body = m[2] ?? '';
    const id = attr(head, 'w:styleId');
    if (id === null) continue;
    const pPr = /<w:pPr\b[^>]*>([\s\S]*?)<\/w:pPr>/.exec(body)?.[1] ?? '';
    const rPr = /<w:rPr\b[^>]*>([\s\S]*?)<\/w:rPr>/.exec(body)?.[1] ?? '';
    styles.byId.set(id, { basedOn: attr(tag(body, 'w:basedOn'), 'w:val'), p: paraProps(pPr), r: runProps(rPr) });
    const isDefault = attr(head, 'w:default');
    if (attr(head, 'w:type') === 'paragraph' && (isDefault === '1' || isDefault === 'true' || isDefault === 'on')) {
      styles.defaultParagraph = id;
    }
  }
  return styles;
}

/** A style and the styles it is based on, root first. */
function chain(styles: Styles, id: string | null): StyleDef[] {
  const out: StyleDef[] = [];
  const seen = new Set<string>();
  let at = id;
  while (at !== null && !seen.has(at) && out.length < MAX_STYLE_DEPTH) {
    seen.add(at);
    const style = styles.byId.get(at);
    if (style === undefined) break;
    out.unshift(style);
    at = style.basedOn;
  }
  return out;
}

function defaultTabTwips(settings: string | null): number {
  const value = twips(attr(settings === null ? null : tag(settings, 'w:defaultTabStop'), 'w:val'));
  return value !== undefined && value > 0 ? value : DEFAULT_TAB_TWIPS;
}

function readSection(sectPr: string): Section {
  const type = attr(tag(sectPr, 'w:type'), 'w:val') ?? 'nextPage';
  const width = twips(attr(tag(sectPr, 'w:pgSz'), 'w:w'));
  const margin = tag(sectPr, 'w:pgMar');
  const left = twips(attr(margin, 'w:left') ?? attr(margin, 'w:start'));
  const right = twips(attr(margin, 'w:right') ?? attr(margin, 'w:end'));
  const textWidth = width === undefined || left === undefined || right === undefined ? null : width - left - right;
  return { type, textWidth: textWidth !== null && textWidth > 0 ? textWidth : null };
}

/* ── document.xml ───────────────────────────────────────────────────── */

/**
 * What is not on the page: a deletion, the source of a move, the previous
 * properties of a tracked formatting change, and the fallback copy of
 * alternate content (a text box is written twice, once per renderer).
 * The self-closing forms go first: `<w:del .../>` marks a deleted paragraph
 * mark, and a paired pattern starting there would run to the next deletion.
 */
function withoutRevisions(xml: string): string {
  let out = xml;
  for (const name of ['w:del', 'w:moveFrom', 'w:pPrChange', 'w:rPrChange', 'w:sectPrChange', 'w:tblPrChange',
    'w:trPrChange', 'w:tcPrChange', 'w:tblGridChange', 'w:numberingChange', 'mc:Fallback']) {
    out = out
      .replace(new RegExp(`<${name}\\b[^>]*/>`, 'g'), '')
      .replace(new RegExp(`<${name}\\b[^>]*>[\\s\\S]*?</${name}>`, 'g'), '');
  }
  return out;
}

/** The XML from `at` (just past a start tag) to the element's closing tag, and where reading resumes. */
function inner(xml: string, name: string, at: number): { body: string; next: number } {
  const end = xml.indexOf(`</${name}>`, at);
  if (end < 0) return { body: xml.slice(at), next: xml.length };
  return { body: xml.slice(at, end), next: end + name.length + 3 };
}

function readDocument(xml: string, styles: Styles): { paragraphs: Paragraph[]; sections: Section[] } {
  const clean = withoutRevisions(xml);
  const paragraphs: Paragraph[] = [];
  const sections: Section[] = [];
  // A stack, because a text box holds paragraphs inside a run of another one.
  const open: Paragraph[] = [];
  let run: RunProps | null = null;

  const runBase = (p: Paragraph): RunProps =>
    mergeRun([styles.defaults.r, ...chain(styles, p.style ?? styles.defaultParagraph).map((s) => s.r)]);

  // Local, not module-level: the scan moves lastIndex by hand past each element it reads whole.
  const TAG = /<(\/?)([A-Za-z][\w.-]*:[\w.-]+)([^>]*?)(\/?)>/g;
  for (let m = TAG.exec(clean); m !== null; m = TAG.exec(clean)) {
    const closing = m[1] === '/';
    const name = m[2] ?? '';
    const selfClosing = m[4] === '/';
    const para = open[open.length - 1];

    if (name === 'w:p') {
      if (closing) {
        const done = open.pop();
        if (done !== undefined) paragraphs.push(done);
        run = null;
      } else {
        const fresh: Paragraph = { style: null, props: { ind: {}, tabs: [] }, segments: [], section: sections.length, endsSection: false };
        if (selfClosing) paragraphs.push(fresh);
        else open.push(fresh);
      }
      continue;
    }

    if (name === 'w:sectPr' && !closing) {
      // Inside a paragraph's pPr it has already been read with the pPr; here it
      // is the body's own, which describes the LAST section.
      const body = selfClosing ? { body: '', next: TAG.lastIndex } : inner(clean, name, TAG.lastIndex);
      sections.push(readSection(body.body));
      TAG.lastIndex = body.next;
      continue;
    }

    if (para === undefined) continue;

    if (name === 'w:pPr' && !closing) {
      if (selfClosing) continue;
      const body = inner(clean, name, TAG.lastIndex);
      para.style = attr(tag(body.body, 'w:pStyle'), 'w:val');
      para.props = paraProps(body.body);
      const sectPr = /<w:sectPr\b[^>]*\/>|<w:sectPr\b[^>]*>([\s\S]*?)<\/w:sectPr>/.exec(body.body);
      if (sectPr !== null) {
        para.endsSection = true;
        sections.push(readSection(sectPr[1] ?? ''));
      }
      TAG.lastIndex = body.next;
      continue;
    }

    if (name === 'w:r') {
      run = closing ? null : selfClosing ? null : runBase(para);
      continue;
    }

    if (name === 'w:rPr' && !closing && run !== null) {
      if (selfClosing) continue;
      const body = inner(clean, name, TAG.lastIndex);
      const rStyle = attr(tag(body.body, 'w:rStyle'), 'w:val');
      run = mergeRun([runBase(para), ...chain(styles, rStyle).map((s) => s.r), runProps(body.body)]);
      TAG.lastIndex = body.next;
      continue;
    }

    if (closing || run === null) continue;
    const hidden = run.vanish === true;

    switch (name) {
      case 'w:t': {
        if (selfClosing) break;
        const body = inner(clean, name, TAG.lastIndex);
        TAG.lastIndex = body.next;
        if (hidden) break;
        const text = decodeXml(body.body);
        if (text !== '') para.segments.push({ kind: 'text', text: run.caps === true ? text.toUpperCase() : text });
        break;
      }
      case 'w:tab': case 'w:ptab':
        if (!hidden) para.segments.push({ kind: 'tab' });
        break;
      case 'w:br':
        para.segments.push({ kind: attr(m[0], 'w:type') === 'page' ? 'page' : 'line' });
        break;
      case 'w:cr':
        para.segments.push({ kind: 'line' });
        break;
      case 'w:lastRenderedPageBreak':
        para.segments.push({ kind: 'softPage' });
        break;
      case 'w:noBreakHyphen':
        if (!hidden) para.segments.push({ kind: 'text', text: '-' });
        break;
      default:
        break;
    }
  }
  // A paragraph left open by a truncated file is still text a reader saw.
  while (open.length > 0) {
    const left = open.shift();
    if (left !== undefined) paragraphs.push(left);
  }
  return { paragraphs, sections };
}

/* ── laying the text out ────────────────────────────────────────────── */

/** Rows of blank between two paragraphs, from the space after one and before the next. */
function gapRows(prev: { props: ParaProps; style: string | null }, next: { props: ParaProps; style: string | null }): number {
  // contextualSpacing: a paragraph ignores its own spacing next to a paragraph of the same style.
  const same = prev.style === next.style;
  const after = prev.props.contextual === true && same ? 0 : prev.props.after ?? 0;
  const before = next.props.contextual === true && same ? 0 : next.props.before ?? 0;
  return Math.max(0, Math.floor((after + before + GAP_SLACK_TWIPS) / ROW_TWIPS));
}

function columns(twipsValue: number): number {
  return Math.max(0, Math.round(twipsValue / TWIPS_PER_COLUMN));
}

/** The paragraph's tab stops after its layers' clears, in position order. Bar tabs draw a line; they are not stops. */
function stopsOf(props: ParaProps): TabOp[] {
  const stops = new Map<number, TabOp>();
  for (const op of props.tabs) {
    if (op.val === 'clear') stops.delete(op.pos);
    else if (op.val !== 'bar') stops.set(op.pos, op);
  }
  return [...stops.values()].sort((a, b) => a.pos - b.pos);
}

/** Width in columns of the text from `from` to the next tab or the end of the line. */
function runWidth(segments: Segment[], from: number): number {
  let width = 0;
  for (let i = from; i < segments.length; i += 1) {
    const s = segments[i];
    if (s === undefined || s.kind !== 'text') break;
    width += s.text.length;
  }
  return width;
}

/**
 * One line of a paragraph (up to a soft return or a page break), as the rows
 * the page shows. Positions are in TEXT COLUMNS: a character is one column,
 * exact for 12pt Courier (the screenplay face, and the text format's own
 * definition) and an approximation for a proportional face, which fits more
 * on a row than this counts.
 *
 * A line longer than the text block WRAPS, at a space, onto rows starting at
 * the left indent, as Word wraps it. The parser's unit is a rendered line, not
 * a paragraph (`PositionedLine`: "a three-line block of action is three
 * PositionedLines"), and a scene's eighths count those lines, so a four-row
 * action paragraph written as one line would cost the scene three quarters of
 * its length. When the section states no page size and margins, the block's
 * width is unknown and nothing is wrapped: guessing a page would move every
 * line break.
 */
function layLine(
  segments: Segment[], indent: number, props: ParaProps, firstLine: boolean,
  textWidth: number | null, defaultTab: number,
): string[] {
  const left = props.ind.left ?? 0;
  const rightEdge = textWidth === null ? null : Math.floor((textWidth - (props.ind.right ?? 0)) / TWIPS_PER_COLUMN);
  const hasTab = segments.some((s) => s.kind === 'tab');
  const jc = props.jc ?? 'left';
  const aligned = !hasTab && textWidth !== null && (jc === 'center' || jc === 'right' || jc === 'end');

  let out = ' '.repeat(columns(indent));
  const stops = stopsOf(props);
  segments.forEach((s, i) => {
    if (s.kind === 'text') { out += s.text; return; }
    if (s.kind !== 'tab') return;
    const at = out.length * TWIPS_PER_COLUMN;
    // A hanging indent is a tab stop of its own on the first line.
    const hangingStop = firstLine && (props.ind.hanging ?? 0) > 0 && left > at ? left : null;
    const custom = stops.find((t) => t.pos > at);
    let target: number;
    let align = 'left';
    if (hangingStop !== null && (custom === undefined || hangingStop <= custom.pos)) {
      target = hangingStop;
    } else if (custom !== undefined) {
      target = custom.pos;
      align = custom.val;
    } else {
      // Past every custom stop, Word's default stops apply (before the last
      // custom stop they do not).
      target = (Math.floor(at / defaultTab) + 1) * defaultTab;
    }
    const follow = runWidth(segments, i + 1);
    let column = columns(target);
    if (align === 'right' || align === 'end') column -= follow;
    else if (align === 'center') column -= Math.floor(follow / 2);
    out += ' '.repeat(Math.max(1, column - out.length));
  });
  out = out.replace(/\s+$/, '');

  const rows = rightEdge === null ? [out] : wrap(out, rightEdge, columns(left));
  if (!aligned || rightEdge === null) return rows;
  // Centred or set right: each row sits in the space between the indents.
  return rows.map((row) => {
    const content = row.trim();
    const from = columns(indent);
    const start = jc === 'center' ? from + Math.floor((rightEdge - from - content.length) / 2) : rightEdge - content.length;
    return ' '.repeat(Math.max(from, start)) + content;
  });
}

/** Greedy word wrap at `rightEdge` columns; continuation rows start at `leftColumn`. */
function wrap(line: string, rightEdge: number, leftColumn: number): string[] {
  const rows: string[] = [];
  let rest = line;
  while (rest.length > rightEdge) {
    const indent = rest.length - rest.trimStart().length;
    // The last space that leaves the row within the block, past the indent.
    let cut = rest.lastIndexOf(' ', rightEdge);
    if (cut <= indent) {
      // One word wider than the block: Word breaks it at the edge.
      cut = rightEdge;
      if (cut <= indent) break;
      rows.push(rest.slice(0, cut));
      rest = ' '.repeat(leftColumn) + rest.slice(cut);
      continue;
    }
    rows.push(rest.slice(0, cut).replace(/\s+$/, ''));
    rest = ' '.repeat(leftColumn) + rest.slice(cut + 1).trimStart();
    if (rest.trim() === '') return rows;
  }
  rows.push(rest);
  return rows;
}

function layOut(paragraphs: Paragraph[], sections: Section[], styles: Styles, defaultTab: number): string {
  const lines: string[] = [];
  let pendingPage = false;
  // Whether anything but blank rows has been written since the current page began.
  let contentOnPage = false;
  const push = (line: string): void => {
    const blank = line.trim() === '';
    if (pendingPage) contentOnPage = !blank;
    else if (!blank) contentOnPage = true;
    lines.push(pendingPage ? `\f${line}` : line);
    pendingPage = false;
  };

  let prev: { props: ParaProps; style: string | null } | null = null;
  for (const paragraph of paragraphs) {
    const styleId = paragraph.style ?? styles.defaultParagraph;
    const props = mergePara([styles.defaults.p, ...chain(styles, styleId).map((s) => s.p), paragraph.props]);
    const here = { props, style: styleId };

    if (props.pageBreakBefore === true && lines.length > 0) pendingPage = true;
    // Space before at the top of a new page is not a gap anybody sees.
    if (prev !== null && !pendingPage) for (let n = gapRows(prev, here); n > 0; n -= 1) push('');

    const section = sections[paragraph.section] ?? sections[sections.length - 1];
    const textWidth = section?.textWidth ?? null;
    const left = props.ind.left ?? 0;
    const first = left + (props.ind.firstLine ?? 0) - (props.ind.hanging ?? 0);

    let current: Segment[] = [];
    let lineNo = 0;
    const flush = (): void => {
      for (const row of layLine(current, lineNo === 0 ? first : left, props, lineNo === 0, textWidth, defaultTab)) push(row);
      current = [];
      lineNo += 1;
    };
    for (const s of paragraph.segments) {
      if (s.kind === 'line') { flush(); continue; }
      if (s.kind === 'page' || s.kind === 'softPage') {
        // Word's own record of a page start counts only when the page it
        // starts is not already started: after a hard break Word marks the
        // same page again, and that is one page, not two.
        if (s.kind === 'softPage' && (pendingPage || !contentOnPage)) continue;
        // A break before anything on the line leaves no row behind on the
        // page it ends, and the line keeps its first-line indent.
        if (current.length > 0) flush();
        // Two hard breaks in a row are a page with nothing on it, which is
        // still a page: one empty row holds its place.
        else if (pendingPage) push('');
        pendingPage = true;
        continue;
      }
      current.push(s);
    }
    flush();

    if (paragraph.endsSection) {
      // A section break is a page break unless the NEXT section starts
      // continuously (or in the next column, which is the same page).
      const next = sections[paragraph.section + 1];
      const type = next?.type ?? 'nextPage';
      if (type !== 'continuous' && type !== 'nextColumn') pendingPage = true;
    }
    prev = here;
  }
  // A break still pending here would start a page with nothing on it, so it is not written.
  return lines.join('\n');
}

/* ── the entry point ────────────────────────────────────────────────── */

/** A part of the package, or the refusal its absence or damage calls for. `required` decides absence. */
function part(bytes: Uint8Array, name: string, required: boolean): string | null {
  const found = zipLookup(bytes, name, MAX_XML_BYTES);
  switch (found.state) {
    case 'found': return new TextDecoder('utf-8', { fatal: false }).decode(found.bytes);
    case 'absent':
      if (!required) return null;
      // A zip, and not a Word document: a spreadsheet, a slide deck, an
      // OpenDocument or Pages file, an archive of something else.
      throw new ParseError('UNSUPPORTED_FORMAT', `This zip has no ${name}: it is not a Word document.`);
    case 'too_large':
      throw new ParseError('TOO_MANY_PAGES', `${name} unpacks to more than ${MAX_XML_BYTES} bytes.`);
    case 'unreadable':
      throw new ParseError('CORRUPT_FILE', `${name} could not be read out of the zip.`);
  }
}

/**
 * The plain text of a .docx, for the parser's text format. Throws a
 * ParseError, which the routes already turn into a refusal, when the zip is
 * not a Word document or cannot be read.
 */
export function docxScriptText(bytes: Uint8Array): string {
  const document = part(bytes, 'word/document.xml', true) ?? '';
  const styles = readStyles(part(bytes, 'word/styles.xml', false));
  const defaultTab = defaultTabTwips(part(bytes, 'word/settings.xml', false));
  const { paragraphs, sections } = readDocument(document, styles);
  return layOut(paragraphs, sections, styles, defaultTab);
}

/** The XML-level conversion, for tests that state a document's XML directly. */
export function docxXmlText(document: string, styles: string | null = null, settings: string | null = null): string {
  const read = readStyles(styles);
  const { paragraphs, sections } = readDocument(document, read);
  return layOut(paragraphs, sections, read, defaultTabTwips(settings));
}
