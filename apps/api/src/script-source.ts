/**
 * WHAT THE PARSER IS HANDED FOR A STORED SCRIPT FILE.
 *
 * The parser decodes whatever bytes it is given as UTF-8 and reads them as a
 * PDF, Final Draft, Fountain or plain text. It cannot refuse a file it does not
 * recognise: a Word document went in, came out as "Fountain, 0 scenes", and
 * nothing said why. A breakdown of nothing that looks like a breakdown is the
 * failure this product exists to avoid, so the file is looked at FIRST, here:
 *
 *   - a Word document (.docx, a zip holding word/document.xml) becomes the
 *     plain text a reader of it sees (docx-script.ts), handed over as text;
 *   - an older Word file (.doc), a Word file locked with a password (Word
 *     seals those in the same old container), and an RTF are REFUSED, never
 *     parsed: there is no text in them the parser can read;
 *   - anything else whose bytes are not text (an image, a spreadsheet, random
 *     bytes) is refused the same way;
 *   - a PDF, a Final Draft file, Fountain and plain text go to the parser
 *     untouched, exactly as before.
 *
 * Every parse of stored bytes goes through this (the upload, a re-parse and
 * its preview), so a Word script re-parses as it first parsed.
 */
import { ParseError, type ParseOptions } from '@costume/screenplay-parser';

import { docxScriptText } from './docx-script.js';
import { DOCX_TYPE, MAX_UNREADABLE_SHARE, unreadableShare } from './research/extract.js';

/** A zip's local file header. Every .docx starts with one. */
const ZIP_MAGIC = [0x50, 0x4b, 0x03, 0x04];
/** An OLE2 compound file: a Word 97-2003 .doc, or any Office file encrypted with a password. */
const OLE_MAGIC = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];
/** Rich Text Format. Text, but control words, not a script: `{\rtf1\ansi ...`. */
const RTF_MAGIC = [...'{\\rtf'].map((c) => c.charCodeAt(0));
/** Matches the parser's own PDF sniff (packages/screenplay-parser/src/parse.ts). */
const PDF_MAGIC = [...'%PDF-'].map((c) => c.charCodeAt(0));

export interface ScriptSource {
  /** What to give `parseScreenplay`. */
  input: string | Uint8Array;
  /** Spread into the parse options: a Word file's text is read as text, never sniffed as Fountain. */
  options: Pick<ParseOptions, 'format'>;
  /** The container the parser never saw, when there was one. */
  container: 'docx' | null;
}

function startsWith(bytes: Uint8Array, magic: number[]): boolean {
  return bytes.length >= magic.length && magic.every((b, i) => bytes[i] === b);
}

/**
 * Throws a ParseError (code UNSUPPORTED_FORMAT, CORRUPT_FILE or TOO_MANY_PAGES)
 * for a file that cannot be read; the routes already turn that into a refusal
 * and roll the transaction back.
 */
export function scriptSource(bytes: Uint8Array): ScriptSource {
  if (startsWith(bytes, ZIP_MAGIC)) {
    return { input: docxScriptText(bytes), options: { format: 'text' }, container: 'docx' };
  }
  if (startsWith(bytes, OLE_MAGIC)) {
    throw new ParseError(
      'UNSUPPORTED_FORMAT',
      'An OLE2 compound file: a Word 97-2003 .doc, or an Office file locked with a password.',
    );
  }
  if (startsWith(bytes, RTF_MAGIC)) {
    throw new ParseError('UNSUPPORTED_FORMAT', 'An RTF file: control words, not a script the parser can read.');
  }
  if (startsWith(bytes, PDF_MAGIC)) return { input: bytes, options: {}, container: null };

  // The same test, and the same line, the research box uses to call a text
  // layer unreadable: replacement characters, private use and control codes.
  // Real text in any language has next to none; binary bytes read as UTF-8 are
  // mostly that.
  const text = new TextDecoder('utf-8', { fatal: false }).decode(bytes);
  if (unreadableShare(text) > MAX_UNREADABLE_SHARE) {
    throw new ParseError('UNSUPPORTED_FORMAT', 'The bytes are not text and match no format the parser reads.');
  }
  return { input: bytes, options: {}, container: null };
}

/**
 * The `scripts.mime` to record. The server KNOWS a Word file when it has read
 * one, so that is what is written, whatever the browser claimed; and a claim
 * of Word for bytes that were not Word is not written, because the CMS names a
 * script's format from this column (app.cms_script_format) and would call a
 * text file "DOCX". `source_format` stays the parser's own reading ('text'),
 * which is true: the parser read text.
 */
export function recordedMime(source: ScriptSource, claimed: string | null): string | null {
  if (source.container === 'docx') return DOCX_TYPE;
  return claimed === DOCX_TYPE ? null : claimed;
}
