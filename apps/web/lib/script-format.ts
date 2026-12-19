/**
 * A script's format as a person names it — ONE spelling for every surface that
 * shows it (Scene Studio's profile strip, the Scripts tab). Two spellings of one
 * fact drift apart.
 *
 * A Word file says both things that are true of it. The API reads a .docx by
 * taking its text out and handing that to the parser as text
 * (apps/api/src/script-source.ts): the row says `source_format = 'text'` and
 * records the Word type in `mime`. "Plain text" alone would tell the person who
 * uploaded a Word file that it was taken for something else; "Word" alone would
 * hide that the parser read it as text.
 */
import { DOCX_MIME } from './docx';

/** `scripts.source_format` (0000_initial: fdx, fountain, pdf, text). A Map, so no name on Object.prototype reads as a label. */
const FORMAT: ReadonlyMap<string, string> = new Map([
  ['fdx', 'Final Draft'],
  ['fountain', 'Fountain'],
  ['pdf', 'PDF'],
  ['text', 'Plain text'],
]);

/** `mime` is absent, not null, from an API older than the field. */
export function scriptFormatLabel(sourceFormat: string, mime: string | null | undefined): string {
  /*
   * Both halves, not the type alone. The API records the Word type only for a
   * file it read as Word, and reads that only as text. A row from before it
   * checked the bytes holds what the browser claimed, and a Word file sent then
   * was read as something else: it is named by how the parser read it, because
   * "read as text" would not be true of it.
   */
  if (mime === DOCX_MIME && sourceFormat === 'text') return 'Word (.docx) · read as text';
  return FORMAT.get(sourceFormat) ?? sourceFormat;
}
