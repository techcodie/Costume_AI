import type { ClassifiedLine } from '../types.js';
import { FontTables, settled } from './font-tables.js';
import { appendObjects, latin1, PdfName, PdfObjects, PdfRef, writeValue, type PdfDict, type PdfValue } from './pdf-objects.js';

/**
 * TEXT A PDF DRAWS CORRECTLY AND SPELLS WRONGLY.
 *
 * // A PDF shows glyphs, and says what they mean in a separate map
 * // (ToUnicode, PDF 32000 9.10.3). Many exporters map only the glyphs that
 * // are characters by themselves. The shaped ones — half forms, conjuncts,
 * // joined Arabic letters — are left out, and pdfjs then prints the glyph's
 * // own NUMBER as if it were a character: a Latin letter or a symbol in the
 * // middle of a Hindi word.
 *
 * Two places in the file still say what such a glyph is, and nothing else is
 * asked: the tables of the embedded font (font-tables.ts), and the text some
 * exporters attach to a run of glyphs (/ActualText, 14.9.4). A glyph neither
 * explains is shown as U+FFFD. No word is ever guessed.
 *
 * A file whose map leaves nothing out reads exactly as it did.
 */

/** Private marks for this file's own use, taken out again before any text leaves the extractor. */
const BLANK = '\u{F0000}';
const SET_ASIDE = 0xf0001;
const RE_MARK = /[\u{F0000}-\u{FFFFD}]/gu;
/** A glyph nothing explained. */
const HOLE = '\ufffd';

const ARABIC = /\p{Script=Arabic}/u;
const RIGHT_TO_LEFT = /[\p{Script=Arabic}\p{Script=Hebrew}]/u;
/** Several letters and no mark: what a joined shape such as // lam-alef (لا) is mapped to. */
const ARABIC_LETTERS = /^(?:(?=\p{L})\p{Script=Arabic}){2,}$/u;
/** // Alef never joins the letter after it, so no one shape is alef + lam: a map that says so is written backwards. */
const BACKWARDS = /^[\u0622\u0623\u0625\u0627]\u0644$/;
const reversed = (text: string): string => [...text].reverse().join('');

const hex4 = (n: number): string => n.toString(16).padStart(4, '0');
const units = (hex: string): string =>
  (hex.match(/.{1,4}/g) ?? []).map((h) => String.fromCharCode(parseInt(h, 16))).join('');

/** The codes a ToUnicode map gives text to. */
function readToUnicode(map: Uint8Array): Map<number, string> {
  const out = new Map<number, string>();
  for (const section of latin1(map).matchAll(/beginbf(char|range)([\s\S]*?)endbf/g)) {
    const tokens = (section[2] ?? '').match(/<[^>]*>|[[\]]/g)?.map((t) => t.replace(/[<>\s]/g, '')) ?? [];
    for (let i = 0; i < tokens.length;) {
      const from = parseInt(tokens[i] ?? '', 16);
      if (section[1] === 'char') {
        out.set(from, units(tokens[i + 1] ?? ''));
        i += 2;
        continue;
      }
      const to = Math.min(parseInt(tokens[i + 1] ?? '', 16), 0xffff);
      i += 2;
      if (tokens[i] === '[') {
        i += 1;
        for (let code = from; tokens[i] !== ']' && i < tokens.length; code += 1, i += 1) out.set(code, units(tokens[i] ?? ''));
        i += 1;
        continue;
      }
      const first = units(tokens[i] ?? '');
      const last = first.charCodeAt(first.length - 1);
      for (let code = from; code <= to; code += 1) {
        out.set(code, first.slice(0, -1) + String.fromCharCode(last + code - from));
      }
      i += 1;
    }
  }
  return out;
}

const newMap = '/CIDInit /ProcSet findresource begin\n12 dict begin\nbegincmap\n/CMapName /Repaired def\n/CMapType 2 def\n'
  + '1 begincodespacerange\n<0000> <FFFF>\nendcodespacerange\nendcmap\nend\nend';

/** The font's own map with entries added. What it already says is kept to the byte. */
function extendMap(own: Uint8Array | null, added: ReadonlyMap<number, string>): string {
  const base = own === null ? newMap : latin1(own);
  const rows = [...added].map(([code, text]) =>
    `<${hex4(code)}> <${Array.from({ length: text.length }, (_, i) => hex4(text.charCodeAt(i))).join('')}>`);
  let sections = '';
  // A section holds at most 100 entries.
  for (let i = 0; i < rows.length; i += 100) {
    const part = rows.slice(i, i + 100);
    sections += `${part.length} beginbfchar\n${part.join('\n')}\nendbfchar\n`;
  }
  const end = base.lastIndexOf('endcmap');
  return end < 0 ? `${base}\n${sections}` : base.slice(0, end) + sections + base.slice(end);
}

/** A PDF string as text: UTF-16 when it says so, else one byte a character. */
function decodeString(raw: string): string {
  const bytes = raw.startsWith('<')
    ? Buffer.from(raw.replace(/[<>\s]/g, ''), 'hex')
    : Buffer.from(raw.slice(1, -1).replace(/\\(?:([0-7]{1,3})|\r\n|([\s\S]))/g, (_m, octal?: string, c?: string) =>
      (octal !== undefined ? String.fromCharCode(parseInt(octal, 8))
        : c === undefined || c === '\n' || c === '\r' ? ''
          : ({ n: '\n', r: '\r', t: '\t', b: '\b', f: '\f' })[c] ?? c)), 'latin1');
  return bytes[0] === 0xfe && bytes[1] === 0xff
    ? Buffer.from(bytes.subarray(2, 2 + ((bytes.length - 2) & ~1))).swap16().toString('utf16le')
    : bytes.toString('latin1');
}

/** For each page, the text stated for each marked run of glyphs in order; null for a run with none. */
type Labels = Map<number, (string | null)[]>;

function readLabels(pdf: PdfObjects): Labels {
  const out: Labels = new Map();
  const str = String.raw`<[0-9A-Fa-f\s]*>|\((?:\\[\s\S]|[^\\()])*\)`;
  const run = new RegExp(String.raw`(?:<<((?:[^<>()]|${str})*)>>|\/[^\s/<>()[\]]+)\s*BDC\b|\bBMC\b`, 'g');
  const label = new RegExp(String.raw`\/ActualText\s*(${str})`);
  pdf.pages().forEach((page, i) => {
    const contents = pdf.contents(page);
    if (!contents.includes('/ActualText')) return;
    out.set(i + 1, [...contents.matchAll(run)].map((m) => {
      const stated = label.exec(m[1] ?? '')?.[1];
      return stated === undefined ? null : decodeString(stated);
    }));
  });
  return out;
}

interface TextItem { str: string; width: number; height: number; transform: number[] }
/** What pdfjs returns when asked for marked content too. */
export type PageItem = TextItem | { type: string };
const isText = (item: PageItem): item is TextItem => 'str' in item;

/** A stand-in for an ordinary character: a Kangxi radical, a presentation form, a ligature. */
const standsIn = (text: string, label: string): boolean =>
  text !== label && text.normalize('NFKC') !== text && text.normalize('NFKC') === label.normalize('NFKC');

/**
 * The items of every page, with a run's stated text in place of what its
 * glyphs spelled. Only for a document where some run is seen to be spelled
 * wrongly: elsewhere the glyphs are right and the label is a second copy.
 *
 * // Never for Arabic or Hebrew. Their labels name one letter shape at a time, drawn
 * // from the last to the first with dots placed on their own, and put together
 * // they made words with letters out of order and spaces inside: wrong, and
 * // nothing to show it.
 */
function applyLabels<T extends PageItem>(pages: readonly T[][], labels: Labels): T[][] {
  interface Run { label: string | null; items: T[] }
  const runs = pages.map((items, n): Run[] => {
    const texts = labels.get(n + 1);
    const begins = items.filter((item) => !isText(item) && item.type.startsWith('begin')).length;
    if (texts === undefined || texts.length !== begins) return [{ label: null, items: items.filter(isText) }];
    const out: Run[] = [{ label: null, items: [] }];
    let seen = 0;
    let depth = 0;
    let labelledAt = 0;
    for (const item of items) {
      if (isText(item)) { out.at(-1)?.items.push(item); continue; }
      if (item.type.startsWith('begin')) {
        depth += 1;
        const label = texts[seen] ?? null;
        seen += 1;
        if (labelledAt === 0 && label !== null) { labelledAt = depth; out.push({ label, items: [] }); }
      } else {
        if (labelledAt === depth) { labelledAt = 0; out.push({ label: null, items: [] }); }
        depth -= 1;
      }
    }
    return out;
  });
  const spelled = (run: Run): string => run.items.map((item) => (isText(item) ? item.str : '')).join('');
  const holed = (text: string): boolean => text.includes(HOLE) || text.search(RE_MARK) >= 0;
  const wrong = runs.flat().some((run) => run.label !== null
    && (holed(spelled(run)) || standsIn(spelled(run).trim(), run.label.trim())));

  const read = runs.map((page) => page.flatMap(({ label, items }) => {
    if (!wrong || label === null || !/\p{L}/u.test(label) || RIGHT_TO_LEFT.test(label) || spelled({ label, items }).trim() === label.trim()) return items;
    const at = items.findIndex((item) => isText(item) && item.str.trim() !== '');
    const first = items[at];
    if (first === undefined || !isText(first)) return items;
    const right = Math.max(...items.slice(at).map((item) => (isText(item) ? (item.transform[4] ?? 0) + item.width : 0)));
    return [...items.slice(0, at), { ...first, str: label.trim(), width: Math.max(first.width, right - (first.transform[4] ?? 0)) }];
  }));
  // A glyph with no text has no width either, so a labelled run can stop short of
  // the next one. pdfjs prints a space wherever there is one; where it did not,
  // the two are one word.
  if (wrong) {
    for (const page of read) {
      page.forEach((item, i) => {
        const next = page[i + 1];
        if (next === undefined || !isText(item) || !isText(next) || item.str.trim() === '' || !/^\S/.test(next.str)) return;
        const gap = (next.transform[4] ?? 0) - (item.transform[4] ?? 0) - item.width;
        if (next.transform[5] === item.transform[5] && gap > 0 && gap < item.height / 2) item.width += gap;
      });
    }
  }
  return read;
}

export class TextRepair {
  private readonly aside = new Set<number>();

  private constructor(
    private readonly pdf: PdfObjects,
    private readonly labels: Labels,
    /** What pdfjs reads from the file as it is. */
    private readonly today: string,
  ) {}

  /** Null when the file cannot be looked into: a password-protected one is read by pdfjs alone. */
  static open(bytes: Uint8Array, today: string): TextRepair | null {
    const pdf = new PdfObjects(bytes);
    return pdf.encrypted ? null : new TextRepair(pdf, readLabels(pdf), today);
  }

  get readsLabels(): boolean { return this.labels.size > 0; }

  apply<T extends PageItem>(pages: readonly T[][]): T[][] { return applyLabels(pages, this.labels); }

  /** The file with the gaps in its fonts' maps filled in. Null when there are none and no labels to read. */
  patched(): Uint8Array | null {
    const { pdf } = this;
    const fonts = [...pdf.dictionaries()].filter(({ dict }) => pdf.name(dict.get('Subtype')) === 'Type0');
    // The letters this document's own maps and pages agree it prints.
    const printed = new Set<string>();
    for (const { dict } of fonts) {
      const map = pdf.stream(dict.get('ToUnicode'));
      if (map !== null) for (const text of readToUnicode(map).values()) for (const c of text) if (this.today.includes(c)) printed.add(c);
    }
    const added: { num: number; gen: number; body: string }[] = [];
    let next = pdf.nextNumber;
    const extend = (num: number, gen: number, dict: PdfDict, own: Uint8Array | null, gaps: ReadonlyMap<number, string>): void => {
      if (gaps.size === 0) return;
      const map = extendMap(own, gaps);
      added.push({ num: next, gen: 0, body: `<</Length ${map.length}>>\nstream\n${map}\nendstream` });
      added.push({ num, gen, body: writeValue(new Map([...dict, ['ToUnicode', new PdfRef(next, 0)]])) });
      next += 1;
    };

    fonts.forEach(({ num, gen, dict }, i) => {
      const own = pdf.stream(dict.get('ToUnicode'));
      // A map that is there and cannot be read is not a map with gaps.
      if (this.aside.has(i) || (own === null && pdf.get(dict.get('ToUnicode')) !== null)) return;
      try { extend(num, gen, dict, own, this.gapsOf(dict, own, printed, i)); } catch { /* an unreadable font keeps today's text */ }
    });
    if (this.readsLabels) {
      // // A Type 3 font draws its glyphs with page instructions and has no tables.
      // // Its unmapped glyphs vanish from the text; marked, the label's run is seen to be wrong.
      for (const { num, gen, dict } of pdf.dictionaries()) {
        const own = pdf.name(dict.get('Subtype')) === 'Type3' ? pdf.stream(dict.get('ToUnicode')) : null;
        if (own === null) continue;
        const mapped = readToUnicode(own);
        const gaps = new Map<number, string>();
        const last = Math.min(Number(pdf.get(dict.get('LastChar')) ?? -1), 255);
        for (let code = Number(pdf.get(dict.get('FirstChar')) ?? 0); code <= last; code += 1) if (/^\0*$/.test(mapped.get(code) ?? '')) gaps.set(code, HOLE);
        extend(num, gen, dict, own, gaps);
      }
    }
    return added.length > 0 ? appendObjects(pdf, added) : this.readsLabels ? pdf.bytes : null;
  }

  /** What to add to one font's map: every glyph it leaves out, as its letters or as a hole. */
  private gapsOf(dict: PdfDict, own: Uint8Array | null, printed: ReadonlySet<string>, fontIndex: number): Map<number, string> {
    const { pdf } = this;
    const gaps = new Map<number, string>();
    // // Identity-H and Identity-V: a two-byte code IS the glyph's CID.
    if (!/^Identity-[HV]$/.test(pdf.name(dict.get('Encoding')))) return gaps;
    const descendants = pdf.get(dict.get('DescendantFonts'));
    const cid = pdf.dict(Array.isArray(descendants) ? descendants[0] : null);
    const descriptor = pdf.dict(cid?.get('FontDescriptor'));
    const ordering = pdf.get(pdf.dict(cid?.get('CIDSystemInfo'))?.get('Ordering'));
    if (cid === null || descriptor === null || (typeof ordering === 'string' && decodeString(ordering) !== 'Identity')) return gaps;
    const file: PdfValue | undefined = descriptor.get('FontFile2') ?? descriptor.get('FontFile3');
    const bytes = pdf.stream(file);
    if (bytes === null || bytes.length < 12) return gaps;
    const font = new FontTables(bytes);

    const glyphs = new Map<number, number>();
    const toGlyph = pdf.stream(cid.get('CIDToGIDMap'));
    const cids = font.cidOfGlyph();
    if (toGlyph !== null) for (let i = 0; i + 1 < toGlyph.length; i += 2) glyphs.set(i / 2, (toGlyph[i] ?? 0) * 256 + (toGlyph[i + 1] ?? 0));
    else for (let g = 1; g < font.glyphCount; g += 1) glyphs.set(cids?.[g] ?? g, g);

    const mapped = own === null ? new Map<number, string>() : readToUnicode(own);
    const says = (code: number): string | null => {
      const text = mapped.get(code);
      // An entry that is nothing but private-use characters or NULs says nothing.
      return text === undefined || /^[\0\ue000-\uf8ff\ufffd]*$/.test(text) ? null : text;
    };
    const known = new Map<number, string>();
    for (const [code, glyph] of glyphs) { const text = says(code); if (text !== null) known.set(glyph, text); }
    // // Right-to-left text is drawn from its last letter and pdfjs turns each run
    // // round letter by letter, which also turns round the letters of one joined
    // // shape: الصلاة came back as الصالة. Given to it reversed, they come back right.
    const joined = [...mapped].filter(([, text]) => ARABIC_LETTERS.test(text));
    if (!joined.some(([, text]) => BACKWARDS.test(text))) for (const [code, text] of joined) gaps.set(code, reversed(text));
    if (known.size >= glyphs.size) return gaps;
    const { readings, pieces } = font.readings(known);

    for (const [code, glyph] of glyphs) {
      if (glyph === 0 || says(code) !== null) continue;
      const read = readings.get(glyph) ?? new Set<string>();
      const text = [...read].some((r) => ARABIC.test(r))
        ? arabic(read, pieces.has(glyph))
        : settled(read) ?? settled(evident(read, printed));
      if (text !== null) gaps.set(code, text);
      else if (/[^\0]/.test(mapped.get(code) ?? '')) continue;
      else if (font.isBlank(glyph)) gaps.set(code, font.advance(glyph) > 0 ? ' ' : BLANK);
      // Which of a font's glyphs a page uses is known once the page is read. See `setAside`.
      else gaps.set(code, String.fromCodePoint(SET_ASIDE + fontIndex));
    }
    return gaps;
  }

  /**
   * // Arabic letters change shape with their neighbours, and different letters
   * // share shapes (ي and ی, ك and ک), so a wrong reading is a real word and
   * // looks right. A font that prints Arabic is therefore repaired whole or
   * // not at all: one glyph in use that cannot be verified, and all of that
   * // font's text stays as the file gives it.
   *
   * True when a font was set aside, and the file must be read again without it.
   */
  setAside(text: string): boolean {
    if (!ARABIC.test(text)) return false;
    const before = this.aside.size;
    for (const mark of text.match(RE_MARK) ?? []) if (mark !== BLANK) this.aside.add((mark.codePointAt(0) ?? 0) - SET_ASIDE);
    return this.aside.size > before;
  }

  /** Some of the text was found wrong and left as the file gives it. */
  get left(): boolean { return this.aside.size > 0; }
}

/** The one Arabic text every reading agrees on, reversed as above; null when there is none. */
function arabic(readings: ReadonlySet<string>, isPiece: boolean): string | null {
  const [only, ...others] = [...new Set([...readings].map((r) => r.normalize('NFKC')))];
  if (isPiece || only === undefined || others.length > 0) return null;
  return [...only].length === 1 ? only : ARABIC_LETTERS.test(only) ? reversed(only) : null;
}

/** The readings made of letters the document is known to print; all of them when none is. */
function evident(readings: ReadonlySet<string>, printed: ReadonlySet<string>): ReadonlySet<string> {
  const known = [...readings].filter((r) => [...r.normalize('NFC')].every((c) => printed.has(c) || /[\p{M}\u200c\u200d]/u.test(c)));
  return known.length > 0 ? new Set(known) : readings;
}

/** Letters only: the same text drawn in different pieces is the same text. */
const lettersOf = (text: string): string => text.replace(/[\s\p{Cc}]+/gu, '');

/**
 * Did the repair change what the document says? A glyph with no text in either
 * reading is not a change: that file reads as it always did.
 */
export const saysMore = (today: string, repaired: string): boolean =>
  lettersOf(today) !== lettersOf(repaired.replace(RE_MARK, '').replaceAll(HOLE, ''));

/** Take this file's marks out of one item's text. */
export const withoutMarks = (text: string): string => text.replace(RE_MARK, HOLE);

/**
 * // Marks a font draws in two parts, written as the one sign Unicode has:
 * // Thai sara am (◌ํ + tone + า), and Devanagari and Gujarati ो
 * // and ौ (ा + े, ा + ै). None is ever typed in parts.
 */
export const joinParts = (text: string): string => text
  .replace(/\u0e4d([\u0e48-\u0e4b]?)\u0e32/gu, '$1\u0e33')
  .replace(/\u093e\u0947/gu, '\u094b')
  .replace(/\u093e\u0948/gu, '\u094c')
  .replace(/\u0abe\u0ac7/gu, '\u0acb')
  .replace(/\u0abe\u0ac8/gu, '\u0acc');

const wordsOf = (text: string): string[] => text.split(/\s+/).filter((w) => w !== '');

/** How many words of `lines` are not in `other`, counting repeats. */
export function wordsChanged(lines: readonly ClassifiedLine[], other: readonly ClassifiedLine[]): number {
  const left = new Map<string, number>();
  for (const line of other) for (const w of wordsOf(line.text)) left.set(w, (left.get(w) ?? 0) + 1);
  let changed = 0;
  for (const line of lines) {
    for (const w of wordsOf(line.text)) {
      const n = left.get(w) ?? 0;
      if (n === 0) changed += 1;
      else left.set(w, n - 1);
    }
  }
  return changed;
}

export const wordsWithHoles = (lines: readonly ClassifiedLine[]): number =>
  lines.reduce((n, line) => n + wordsOf(line.text).filter((w) => w.includes(HOLE)).length, 0);

/**
 * Words with something inside them that no word has: // a letter of another
 * script between two letters of an Indic, Thai, Arabic or Hebrew word, or a
 * private-use character between letters.
 *
 * A line that mixes languages has each in words of its own, and a Latin word
 * with a Hindi ending (`script-वाला`) changes script once; neither is flagged.
 */
const RE_BROKEN = new RegExp([
  ...['Devanagari', 'Bengali', 'Gurmukhi', 'Gujarati', 'Oriya', 'Tamil', 'Telugu', 'Kannada', 'Malayalam', 'Sinhala', 'Thai', 'Arabic', 'Hebrew']
    .map((s) => String.raw`[\p{Script=${s}}][^\p{Script=${s}}\p{Script=Common}\p{Script=Inherited}]+\p{Script=${s}}`),
  String.raw`\p{L}\p{M}*[\ue000-\uf8ff]+[\p{L}\p{M}]`,
  // // An Arabic letter's drawn shape in place of the letter: nothing typed matches it.
  String.raw`[\ufb50-\ufbff\ufe70-\ufefc]`,
].join('|'), 'u');
/** This many broken words, and this share of all of them, before a document is called garbled. */
const MIN_BROKEN_WORDS = 3;
const MIN_BROKEN_SHARE = 0.01;
export function looksGarbled(lines: readonly ClassifiedLine[]): boolean {
  const words = lines.flatMap((line) => wordsOf(line.text));
  const broken = words.filter((w) => RE_BROKEN.test(w)).length;
  return broken >= MIN_BROKEN_WORDS && broken >= words.length * MIN_BROKEN_SHARE;
}

/** The same printed row in both readings of one file. */
export const rowOf = (line: ClassifiedLine): string => `${line.page}/${line.y.toFixed(1)}`;

/**
 * A word of today's text as the repaired text has it, learned from the same
 * printed lines read both ways. Heading hints saved from the garbled text name
 * garbled words, and are matched as literals.
 */
export function wordRepairer(today: readonly ClassifiedLine[], repaired: readonly ClassifiedLine[]): (words: string) => string {
  const bare = (w: string): string => w.normalize('NFC').replace(/^[^\p{L}\p{M}\p{N}]+|[^\p{L}\p{M}\p{N}]+$/gu, '');
  const rows = new Map<string, ClassifiedLine[]>();
  for (const line of repaired) rows.set(rowOf(line), [...rows.get(rowOf(line)) ?? [], line]);
  const printed = new Set<string>();
  for (const line of repaired) for (const w of wordsOf(line.text)) printed.add(bare(w));
  const became = new Map<string, Map<string, number>>();
  for (const line of today) {
    const from = wordsOf(line.text);
    const same = (rows.get(rowOf(line)) ?? []).map((l) => wordsOf(l.text)).filter((to) => to.length === from.length);
    const [to] = same;
    if (to === undefined || same.length > 1) continue;
    from.forEach((word, i) => {
      const counts = became.get(bare(word)) ?? new Map<string, number>();
      const now = bare(to[i] ?? '');
      counts.set(now, (counts.get(now) ?? 0) + 1);
      became.set(bare(word), counts);
    });
  }
  return (words) => words.split(' ').map((word) => {
    const counts = became.get(bare(word));
    if (counts === undefined || printed.has(bare(word))) return word;
    return [...counts].reduce((a, b) => (b[1] > a[1] ? b : a))[0];
  }).join(' ');
}
