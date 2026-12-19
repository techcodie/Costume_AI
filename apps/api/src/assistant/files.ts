/**
 * A FILE FOR THE ASSISTANT: an admin's upload to the library, or a customer's attachment to one question. Both
 * arrive as base64 in JSON (contract.ts `AssistantFile`) and are read here the same way; only the library keeps
 * what was read.
 *
 * Sir's tab 02 takes PDF, Word (.doc, .docx) and .txt up to 5 MB. A PDF and a .docx are read by the research
 * reader (research/extract.ts); a .txt is UTF-8; an old .doc is kept but cannot be read, and says so.
 *
 * Before a file is cut into passages, its page furniture — a header, a footer or a page number repeated down its
 * pages — is left out (furniture.ts), and so is a passage that repeats an earlier one word for word. Both are
 * counted, and the library says how many. A PDF's passages keep the page each is on, so an answer can say "p. 47".
 */
import { DOCX_TYPE, ExtractTimeout, docxText, extractPdfPages, extractText, toPassages, zipEntry } from '../research/extract.js';
import { split } from './engine.js';
import { dropFurniture, dropRepeats } from './furniture.js';

/** Sir's limit for a library file, and the most a customer's limit can be set to (tab 06). */
export const FILE_MAX_BYTES = 5 * 1024 * 1024;
/** A route that takes a file: 5 MB as base64 is about 6.7 MB, plus the JSON around it. */
export const FILE_BODY_LIMIT = Math.ceil(FILE_MAX_BYTES * 1.4) + 64 * 1024;
/**
 * What one item's text may come to (`assistant_items_body_bounded`: 0232, raised by 0236); a customer's file is held
 * to the same.
 *
 * As many characters as FILE_MAX_BYTES has bytes. A .txt is UTF-8, at least one byte a character, so one within 5 MB
 * is within this by construction. The PDFs measured hold less (docs/big-files.md, scripts/qa/big-handbook.mts,
 * 19 Dec 2026): A4 pages set close in 9.5 pt keep about 5,200 characters each; 200 of them with a picture a page come
 * to 4.86 MB and 1,036,386 characters, and 900 of them with 8-pixel pictures to 4.93 MB and 4,677,792 characters. A
 * zipped .docx, or a PDF written by a program that stores its text more compactly (not measured), can hold more than
 * this within 5 MB: such a file is refused whole with TOO_LONG, never cut. The bound was 500,000, under half the
 * 200-page book: the library took the file, then told the admin to split it.
 */
export const TEXT_MAX_CHARS = FILE_MAX_BYTES;
/** What one item may be cut into (0232 `assistant_items_passages_list`). */
export const PASSAGES_MAX = 50_000;
/** A note typed into tab 02 (contract.ts `AssistantNoteInput`). */
export const NOTE_MAX_CHARS = 20_000;
/** The longest file name kept; a title is 200 characters at most. */
const NAME_MAX = 255;

export type FileExt = 'pdf' | 'docx' | 'doc' | 'txt';
export const KIND_OF: Readonly<Record<FileExt, 'pdf' | 'word' | 'txt'>> = { pdf: 'pdf', docx: 'word', doc: 'word', txt: 'txt' };

const BY_TYPE: Readonly<Record<string, FileExt>> = {
  'application/pdf': 'pdf', [DOCX_TYPE]: 'docx', 'application/msword': 'doc', 'text/plain': 'txt',
};

export interface DecodedFile { name: string; ext: FileExt; bytes: Uint8Array }

/**
 * What became of a file sent: `shape` when it is not a file at all (no name, or data that is not base64), `type`
 * when it is not one sir's tab 02 takes, `size` when it is over the limit; else its bytes.
 */
export type Decoded = { ok: true; file: DecodedFile } | { ok: false; why: 'shape' | 'type' | 'size'; name: string | null };

const BASE64 = /^[A-Za-z0-9+/]*={0,2}$/;

/** The extension sir's file pickers go by; the declared type only when the name has none. */
export function extOf(name: string, type: string): FileExt | null {
  const m = /\.([A-Za-z0-9]+)$/.exec(name);
  if (m !== null) {
    const e = (m[1] ?? '').toLowerCase();
    return e === 'pdf' || e === 'docx' || e === 'doc' || e === 'txt' ? e : null;
  }
  return BY_TYPE[type.toLowerCase().split(';')[0]?.trim() ?? ''] ?? null;
}

/**
 * A contract `AssistantFile`: `data` is base64, with or without a `data:<type>;base64,` prefix. The kind is checked
 * first, then the size (from the encoded length, before anything is decoded), as the pages check them.
 */
export function decodeFile(raw: unknown, maxBytes: number): Decoded {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return { ok: false, why: 'shape', name: null };
  const f = raw as Record<string, unknown>;
  const name = typeof f['name'] === 'string' ? f['name'].trim() : '';
  const type = typeof f['type'] === 'string' ? f['type'] : '';
  const data = f['data'];
  if (name === '' || name.length > NAME_MAX || typeof data !== 'string') return { ok: false, why: 'shape', name: name === '' ? null : name };
  const ext = extOf(name, type);
  if (ext === null) return { ok: false, why: 'type', name };
  const body = data.replace(/^data:[^,]*;base64,/, '').replace(/\s+/g, '');
  if (body.length % 4 !== 0 || !BASE64.test(body)) return { ok: false, why: 'shape', name };
  const padding = body.endsWith('==') ? 2 : body.endsWith('=') ? 1 : 0;
  if ((body.length / 4) * 3 - padding > maxBytes) return { ok: false, why: 'size', name };
  return { ok: true, file: { name, ext, bytes: Buffer.from(body, 'base64') } };
}

export type ReadStatus = 'indexed' | 'no_text' | 'unreadable';
/** What was left out of a file before it was cut (contract.ts `AssistantItem.cleaned`). */
export interface Cleaned { repeatedLines: number; duplicatePassages: number }
/** A file's text and its passages; `reason` says why there are none, in the words the person sees. */
export interface ReadFile {
  status: ReadStatus;
  text: string;
  passages: string[];
  /**
   * A PDF's: the page each passage is on, one for one with `passages` and written with them. Null for a Word or
   * text file, whose pages are not the printed ones, and whenever nothing was read.
   */
  pages: number[] | null;
  /** What was left out before the passages were cut; null whenever nothing was read. */
  cleaned: Cleaned | null;
  reason: string | null;
}

export const OLD_DOC = 'This is an old Word file (.doc), which cannot be read here. Save it as .docx or PDF and try again.';
export const NO_TEXT = 'No text could be read from this file. It may be a scan, or empty.';
export const UNREADABLE = 'The text in this file could not be read as letters.';
export const NOT_UTF8 = 'This text file is not saved as UTF-8, so it cannot be read. Save it as UTF-8 text and try again.';
/** Either bound refuses a file, so the sentence names both: a list of short lines reaches the passages first. */
export const TOO_LONG = `This file has more text than can be kept (${TEXT_MAX_CHARS.toLocaleString('en-GB')} characters, or ${PASSAGES_MAX.toLocaleString('en-GB')} passages). Split it into smaller files.`;
export const TOO_SLOW = 'This file took too long to read. Try a smaller file, or one saved again from its own program.';

/** Characters Postgres cannot keep (NUL) or that are not text; a tab and a line break stay. */
const CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;
export const clean = (s: string): string => s.replace(/\r\n?/g, '\n').replace(CONTROL, ' ');

/** A .docx paragraph by paragraph: sir's `split` treats a line break as the end of a sentence, so a heading stays its own. */
const DOCX_XML_MAX = 40 * 1024 * 1024;

/**
 * A Word document's explicit page breaks (`<w:br w:type="page"/>`), the only pages its body names. Its running
 * header and footer are parts of the zip of their own (word/header1.xml …), which are never read.
 */
const DOCX_PAGE_BREAK = /<w:br\b[^>]*\bw:type=["']page["'][^>]*\/>/g;
export const docxPages = (xml: string): string[] => xml.split(DOCX_PAGE_BREAK).map(docxText);

/** A form feed is a plain-text file's page break, the one way it marks pages. */
export const txtPages = (text: string): string[] => text.split('\f');

/**
 * Read a file's text, leave out its page furniture, cut it with sir's `split` page by page, and leave out the
 * passages that repeat an earlier one. Throws ExtractTimeout when a PDF takes too long; every other failure is a
 * status with its reason. `tooLong` is a refusal the caller words, never a cut-short text.
 */
export async function readFile(file: DecodedFile): Promise<ReadFile | 'tooLong'> {
  const none = (status: 'no_text' | 'unreadable', reason: string): ReadFile => ({ status, text: '', passages: [], pages: null, cleaned: null, reason });
  /** The file's pages in order from the first; one page for a file that marks none. */
  let pages: string[];
  if (file.ext === 'doc') return none('unreadable', OLD_DOC);
  if (file.ext === 'txt') {
    let raw: string;
    try {
      // `fatal`: a file that is not UTF-8 is unreadable rather than a page of replacement characters. The BOM is dropped.
      raw = new TextDecoder('utf-8', { fatal: true }).decode(file.bytes);
    } catch {
      return none('unreadable', NOT_UTF8);
    }
    // Split before `clean`, which turns a form feed into a space.
    pages = txtPages(raw);
  } else if (file.ext === 'pdf') {
    const got = await extractPdfPages(file.bytes);
    if (got.state === 'no_text') return none('no_text', NO_TEXT);
    if (got.state === 'unreadable') return none('unreadable', UNREADABLE);
    // Its pages are read 1 to n in order; a gap would put every passage after it on the wrong page, confidently.
    if (got.pages.some((p, i) => p.pageNo !== i + 1)) throw new Error('impossible: a PDF was read with a page missing or out of order');
    pages = got.pages.map((p) => p.text);
  } else {
    const got = await extractText(file.bytes, DOCX_TYPE);
    if (got.state === 'no_text') return none('no_text', NO_TEXT);
    if (got.state === 'unreadable') return none('unreadable', UNREADABLE);
    const xml = zipEntry(file.bytes, 'word/document.xml', DOCX_XML_MAX);
    if (xml === null) throw new Error('impossible: a .docx read as text has no word/document.xml');
    pages = docxPages(new TextDecoder('utf-8').decode(xml));
  }
  const furnished = dropFurniture(pages.map(clean));
  /*
   * A PDF's text layer ends a line where the page ran out of width, not where a sentence ends, so a page's lines are
   * run together and cut by the research reader into pieces of at most 1,400 characters, one to a line: no sentence
   * runs on for pages. A Word or text file's line breaks are its own paragraphs, kept as sentence ends.
   */
  const bodies = file.ext === 'pdf' ? furnished.pages.map((p) => toPassages(p).join('\n')) : furnished.pages;
  const text = bodies.filter((b) => b.trim() !== '').join('\n');
  if (text.trim() === '') return none('no_text', NO_TEXT);
  if (text.length > TEXT_MAX_CHARS) return 'tooLong';
  // Cut page by page, so a passage is on one page: "p. 47" never names half of it. A PDF's pages are 1 to n in order.
  const { kept, repeated } = dropRepeats(bodies.flatMap((b, i) => split(b).map((t) => ({ text: t, page: i + 1 }))));
  if (kept.length === 0) return none('no_text', NO_TEXT);
  if (kept.length > PASSAGES_MAX) return 'tooLong';
  return {
    status: 'indexed', text, passages: kept.map((p) => p.text), pages: file.ext === 'pdf' ? kept.map((p) => p.page) : null,
    cleaned: { repeatedLines: furnished.repeatedLines, duplicatePassages: repeated }, reason: null,
  };
}

export { ExtractTimeout };
