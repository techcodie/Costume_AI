/**
 * THE TEXT OF A RESEARCH DOCUMENT — the research box's "Attach" and "Search
 * books" (sir's 30 November file).
 *
 * What a file's text comes to, read once when it is added, never guessed at
 * search time:
 *
 *   - a PDF: each page's text layer (pdfjs, the version the parser uses), so a
 *     passage carries its page and a citation can say "p. 12";
 *   - a Word document (.docx): the paragraphs of word/document.xml, read out of
 *     the zip with Node's own inflate — no page numbers exist in the file, so
 *     none are claimed;
 *   - a picture: no text to read (`no_text`), said so rather than described by
 *     a model nobody asked to look at it.
 *
 * A PDF with almost no text is a scan (`no_text`); one whose text is mostly
 * unreadable characters is a subset font with no Unicode map (`unreadable`) —
 * the parser's two honest failures (packages/screenplay-parser/src/extract/
 * pdf.ts), kept the same here, because a confident passage of garbage is
 * worse than none.
 *
 * Passages are at most PASSAGE_CHARS long: the answer model reads 1,500
 * characters of each source, so a passage is one whole source.
 */
import { createRequire } from 'node:module';
import { inflateRawSync } from 'node:zlib';

export const PASSAGE_CHARS = 1400;
/** Under this many non-space characters a PDF has no usable text layer. */
const MIN_TEXT_CHARS = 50;
/** Above this share of unreadable characters the text layer is not trusted. */
export const MAX_UNREADABLE_SHARE = 0.2;
const MAX_PAGES = 2000;
const MAX_PASSAGES = 20000;
/** No more text than the passages kept can hold is read out of a PDF: the pages after it are not read at all. */
const MAX_TEXT_CHARS = MAX_PASSAGES * PASSAGE_CHARS;
/** How long one file may take to read before the request gives up on it (a damaged or hostile PDF can take minutes). */
export const EXTRACT_TIME_MS = 30_000;
/** A Word document's text, unpacked, is read up to this size. */
export const MAX_XML_BYTES = 40 * 1024 * 1024;

export const DOCX_TYPE = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

export type TextState = 'text' | 'no_text' | 'unreadable';

export interface Passage { pageNo: number | null; text: string }

/** The file took longer than its time to read: nothing is recorded, and the person is told (the route answers 422). */
export class ExtractTimeout extends Error {
  constructor() { super('the file took too long to read'); this.name = 'ExtractTimeout'; }
}

export interface Extracted {
  state: TextState;
  /** True for a PDF: its passages carry their page. */
  pagesKnown: boolean;
  passages: Passage[];
}

// Replacement character, private-use area, and C0/C1 controls other than tab and newlines.
const RE_UNREADABLE = /[�-\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F]/gu;

/*
 * Control characters other than tab and the newlines become spaces before a passage is cut: a PDF's text layer
 * can carry NUL, which Postgres cannot store in text (22021), so one stray character would fail the whole file.
 */
const RE_CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;
const flat = (s: string): string => s.replace(RE_CONTROL, ' ').replace(/\s+/g, ' ').trim();

/**
 * A numeric character reference as text: NUL is dropped (XML forbids it and Postgres cannot store it), and a
 * code point that does not exist (a surrogate, or above U+10FFFF) is the replacement character, which counts as
 * unreadable — `String.fromCodePoint` would throw on it and fail the request.
 */
export function codePointText(cp: number): string {
  if (!Number.isInteger(cp) || cp === 0) return '';
  if (cp < 0 || cp > 0x10ffff || (cp >= 0xd800 && cp <= 0xdfff)) return '\uFFFD';
  return String.fromCodePoint(cp);
}

/**
 * Text cut into passages of at most PASSAGE_CHARS, broken between words (a
 * sentence end preferred when one falls in the last third), never mid-word
 * unless one word alone is longer than a passage.
 */
export function toPassages(text: string): string[] {
  const words = flat(text).split(' ').filter((w) => w !== '');
  const out: string[] = [];
  let cur = '';
  const push = (): void => { if (cur.trim() !== '') out.push(cur.trim()); cur = ''; };
  for (const word of words) {
    if (word.length > PASSAGE_CHARS) {
      push();
      for (let i = 0; i < word.length; i += PASSAGE_CHARS) out.push(word.slice(i, i + PASSAGE_CHARS));
      continue;
    }
    if (cur.length + 1 + word.length > PASSAGE_CHARS) {
      // Prefer ending on a sentence when one finished in the last third of the passage.
      const end = Math.max(cur.lastIndexOf('. '), cur.lastIndexOf('? '), cur.lastIndexOf('! '));
      if (end > PASSAGE_CHARS * 0.66) {
        const rest = cur.slice(end + 2);
        cur = cur.slice(0, end + 1);
        push();
        cur = rest;
        // The sentence's tail and this word may still not fit together: the tail is a passage of its own then.
        if (cur.length + 1 + word.length > PASSAGE_CHARS) push();
      } else {
        push();
      }
    }
    cur = cur === '' ? word : `${cur} ${word}`;
  }
  push();
  return out;
}

export function unreadableShare(text: string): number {
  const visible = text.replace(/\s+/g, '');
  if (visible.length === 0) return 0;
  return (visible.match(RE_UNREADABLE)?.length ?? 0) / visible.length;
}

/* ── PDF ─────────────────────────────────────────────────────────────── */

/** The one constant pdfjs's legacy build evaluates at import; a stub, installed only when absent (as the parser does). */
class MinimalDOMMatrix {
  a = 1; b = 0; c = 0; d = 1; e = 0; f = 0;
  constructor(init?: number[]) {
    if (Array.isArray(init) && init.length >= 6) [this.a, this.b, this.c, this.d, this.e, this.f] = init as [number, number, number, number, number, number];
  }
  scaleSelf(x = 1, y = x): this { this.a *= x; this.d *= y; return this; }
  translateSelf(x = 0, y = 0): this { this.e += x; this.f += y; return this; }
  multiplySelf(): this { return this; }
  invertSelf(): this { return this; }
}

interface PdfTextItem { str?: string; hasEOL?: boolean }
interface PdfPage { getTextContent: () => Promise<{ items: PdfTextItem[] }> }
interface PdfDocument { numPages: number; getPage: (n: number) => Promise<PdfPage>; destroy?: () => Promise<void> }
interface Pdfjs { getDocument: (opts: Record<string, unknown>) => { promise: Promise<PdfDocument>; destroy?: () => Promise<void> } }

/** `work`, or ExtractTimeout once `deadline` (epoch ms) passes — whichever comes first. */
export function within<T>(work: Promise<T>, deadline: number): Promise<T> {
  const left = deadline - Date.now();
  if (left <= 0) return Promise.reject(new ExtractTimeout());
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new ExtractTimeout()), left); });
  return Promise.race([work, late]).finally(() => clearTimeout(timer));
}

function loadPdfjs(): { pdfjs: Pdfjs; fonts: string } {
  const globals = globalThis as Record<string, unknown>;
  if (globals['DOMMatrix'] === undefined) globals['DOMMatrix'] = MinimalDOMMatrix;
  const require = createRequire(import.meta.url);
  const pdfjs = require('pdfjs-dist/legacy/build/pdf.mjs') as Pdfjs;
  const fonts = require.resolve('pdfjs-dist/package.json').replace(/package\.json$/, 'standard_fonts/');
  return { pdfjs, fonts };
}

/**
 * A PDF's text page by page, each page's lines ended where its text layer ends them (pdfjs's `hasEOL`), and the
 * same `no_text` / `unreadable` verdict extractText gives. For a reader that needs the lines before they are run
 * together into passages: the assistant leaves out a page's running header and footer (assistant/furniture.ts).
 * `pages` holds pages 1 to n in order, and is empty unless the state is `text`.
 */
export interface PdfPages { state: TextState; pages: { pageNo: number; text: string }[] }

async function readPdf(bytes: Uint8Array, deadline: number, onPage?: (done: number, total: number) => void): Promise<PdfPages> {
  const { pdfjs, fonts } = loadPdfjs();
  let doc: PdfDocument;
  // A copy: pdfjs detaches the buffer it is given.
  const task = pdfjs.getDocument({ data: new Uint8Array(bytes), disableWorker: true, isEvalSupported: false, useSystemFonts: false, standardFontDataUrl: fonts, verbosity: 0 });
  try {
    doc = await within(task.promise, deadline);
  } catch (error) {
    if (error instanceof ExtractTimeout) { await task.destroy?.().catch(() => undefined); throw error; }
    // Encrypted, damaged, or not a PDF after all: nothing it says can be read.
    return { state: 'unreadable', pages: [] };
  }
  const pages: { pageNo: number; text: string }[] = [];
  try {
    const n = Math.min(doc.numPages, MAX_PAGES);
    let chars = 0;
    for (let p = 1; p <= n && chars < MAX_TEXT_CHARS; p += 1) {
      const content = await within(doc.getPage(p).then((page) => page.getTextContent()), deadline);
      const text = content.items.map((it) => `${it.str ?? ''}${it.hasEOL === true ? '\n' : ''}`).join(' ');
      chars += text.length;
      pages.push({ pageNo: p, text });
      onPage?.(p, n);
    }
  } catch (error) {
    if (error instanceof ExtractTimeout) throw error;
    return { state: 'unreadable', pages: [] };
  } finally {
    await doc.destroy?.().catch(() => undefined);
  }
  const all = pages.map((p) => p.text).join(' ');
  if (all.replace(/\s+/g, '').length < MIN_TEXT_CHARS) return { state: 'no_text', pages: [] };
  if (unreadableShare(all) > MAX_UNREADABLE_SHARE) return { state: 'unreadable', pages: [] };
  return { state: 'text', pages };
}

async function fromPdf(bytes: Uint8Array, deadline: number): Promise<Extracted> {
  const read = await readPdf(bytes, deadline);
  if (read.state !== 'text') return { state: read.state, pagesKnown: true, passages: [] };
  const passages = read.pages.flatMap((p) => toPassages(p.text).map((text) => ({ pageNo: p.pageNo, text })));
  return finish(passages, true);
}

/**
 * A PDF's pages with their lines (PdfPages). Throws ExtractTimeout as extractText does; every other failure is a state.
 * `onPage` hears each page as it is read (0244: a visitor's file shows "Reading page 340 of 1000").
 */
export async function extractPdfPages(bytes: Uint8Array, timeMs: number = EXTRACT_TIME_MS, onPage?: (done: number, total: number) => void): Promise<PdfPages> {
  return readPdf(bytes, Date.now() + timeMs, onPage);
}

/* ── Word (.docx) ────────────────────────────────────────────────────── */

/**
 * One named entry of a zip, and WHY when it cannot be had. Three answers, because a script upload sends a person to
 * different places for each: `absent` is "this zip is not a Word document" (save it as one), `unreadable` is "this
 * file is damaged" (upload it again), `too_large` is "longer than we read in one piece".
 */
export type ZipLookup =
  | { state: 'found'; bytes: Uint8Array }
  | { state: 'absent' }
  | { state: 'too_large' }
  | { state: 'unreadable' };

export function zipLookup(zip: Uint8Array, name: string, maxBytes: number): ZipLookup {
  const buf = Buffer.from(zip.buffer, zip.byteOffset, zip.byteLength);
  // The end-of-central-directory record: within the last 64 KiB plus its 22 bytes.
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 22 - 65535); i -= 1) {
    if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) return { state: 'unreadable' };
  const entries = buf.readUInt16LE(eocd + 10);
  let at = buf.readUInt32LE(eocd + 16);
  for (let e = 0; e < entries; e += 1) {
    if (at + 46 > buf.length || buf.readUInt32LE(at) !== 0x02014b50) return { state: 'unreadable' };
    const method = buf.readUInt16LE(at + 10);
    const compressed = buf.readUInt32LE(at + 20);
    const size = buf.readUInt32LE(at + 24);
    const nameLen = buf.readUInt16LE(at + 28);
    const extraLen = buf.readUInt16LE(at + 30);
    const commentLen = buf.readUInt16LE(at + 32);
    const local = buf.readUInt32LE(at + 42);
    const entryName = buf.toString('utf8', at + 46, at + 46 + nameLen);
    if (entryName === name) {
      if (size > maxBytes) return { state: 'too_large' };
      if (local + 30 > buf.length || buf.readUInt32LE(local) !== 0x04034b50) return { state: 'unreadable' };
      const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
      const data = buf.subarray(start, start + compressed);
      try {
        if (method === 0) return { state: 'found', bytes: new Uint8Array(data) };
        if (method === 8) return { state: 'found', bytes: new Uint8Array(inflateRawSync(data, { maxOutputLength: maxBytes })) };
      } catch {
        return { state: 'unreadable' };
      }
      return { state: 'unreadable' };
    }
    at += 46 + nameLen + extraLen + commentLen;
  }
  return { state: 'absent' };
}

/** One named entry of a zip, unpacked; null when the zip has no such entry or cannot be read. */
export function zipEntry(zip: Uint8Array, name: string, maxBytes: number): Uint8Array | null {
  const found = zipLookup(zip, name, maxBytes);
  return found.state === 'found' ? found.bytes : null;
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
export function decodeXml(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, code: string) => {
    if (code.startsWith('#x') || code.startsWith('#X')) return codePointText(Number.parseInt(code.slice(2), 16));
    if (code.startsWith('#')) return codePointText(Number.parseInt(code.slice(1), 10));
    return ENTITIES[code.toLowerCase()] ?? whole;
  });
}

/**
 * The words of a word/document.xml: in each paragraph, the text of its runs
 * (`<w:t>`) in order, a tab or a break as a space. Nothing outside `<w:t>` is
 * text — field codes, styles and the rest are markup.
 */
export function docxText(xml: string): string {
  const run = /<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>|<w:tab\b[^>]*\/>|<w:(?:br|cr)\b[^>]*\/>/g;
  return xml.split(/<\/w:p>/).map((para) => {
    const parts: string[] = [];
    for (const m of para.matchAll(run)) parts.push(m[1] === undefined ? ' ' : decodeXml(m[1]));
    return parts.join('');
  }).filter((t) => t.trim() !== '').join('\n');
}

function fromDocx(bytes: Uint8Array): Extracted {
  const xml = zipEntry(bytes, 'word/document.xml', MAX_XML_BYTES);
  if (xml === null) return { state: 'unreadable', pagesKnown: false, passages: [] };
  const text = docxText(new TextDecoder('utf-8').decode(xml));
  if (text.replace(/\s+/g, '').length === 0) return { state: 'no_text', pagesKnown: false, passages: [] };
  if (unreadableShare(text) > MAX_UNREADABLE_SHARE) return { state: 'unreadable', pagesKnown: false, passages: [] };
  return finish(toPassages(text).map((t) => ({ pageNo: null, text: t })), false);
}

function finish(passages: Passage[], pagesKnown: boolean): Extracted {
  const kept = passages.slice(0, MAX_PASSAGES);
  return kept.length === 0 ? { state: 'no_text', pagesKnown, passages: [] } : { state: 'text', pagesKnown, passages: kept };
}

/**
 * What a stored file's text comes to, by the type the server sniffed when it was kept. Throws ExtractTimeout when
 * reading takes longer than `timeMs`; every other failure to read is a state, never a throw.
 */
export async function extractText(bytes: Uint8Array, contentType: string, timeMs: number = EXTRACT_TIME_MS): Promise<Extracted> {
  if (contentType === 'application/pdf') return fromPdf(bytes, Date.now() + timeMs);
  if (contentType === DOCX_TYPE) return fromDocx(bytes);
  // A picture, or anything else: there is no text in it to read.
  return { state: 'no_text', pagesKnown: false, passages: [] };
}
