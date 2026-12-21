/**
 * THE FONTS A SERVER-MADE PDF PRINTS WITH, AND WHICH CHARACTERS EACH ONE HAS.
 *
 * A PDF carries its own fonts: unlike a page, it cannot borrow the reader's. So
 * a breakdown with a Hindi heading, a Bengali cue or an accented surname prints
 * only what the embedded fonts hold, and anything they do not hold prints as an
 * empty box. pdfkit's built-in Helvetica holds Western European letters only
 * (WinAnsi), which is why the approval PDF embeds these instead.
 *
 * ── THE FILES (apps/web/assets/fonts/noto/, SIL Open Font License 1.1, OFL.txt) ──
 *
 * Static TrueType files as Google Fonts serves them (fonts.googleapis.com/css2,
 * read 20 December 2026). Every one of them also carries Latin, so a run of
 * English inside a Telugu cue never changes typeface mid-word.
 *
 *   NotoSansDevanagari-Regular/Bold   v2.007   Latin, Latin Extended, Devanagari: the body face
 *   NotoSans<Script>-Regular          v2.004–3.011   Bengali, Gurmukhi, Gujarati, Oriya, Tamil, Telugu, Kannada, Malayalam
 *
 * Only Devanagari has a bold file. The other scripts' bold is drawn by
 * stroking the regular outline (the renderer's `fauxBold`), which keeps 1.2 MB
 * of near-duplicate files out of the repository at the cost of a slightly
 * softer bold in those scripts.
 *
 * ── COVERAGE IS READ FROM THE FONT, NEVER ASSUMED ──
 *
 * `cmapCoverage` reads each file's own character map (its `cmap` table), so
 * "this font has that letter" is the font's answer. A character no font holds
 * is COUNTED by the renderer and the PDF says how many there were, rather than
 * printing boxes nobody explains.
 */

/** A family the PDF can print with: its key, its files, and the script it is chosen for. */
export interface PdfFontFamily {
  /** Stable name, used as pdfkit's registered font name. */
  key: string;
  regular: string;
  /** Null: no bold file; bold is drawn by stroking the regular outline. */
  bold: string | null;
  /** The Unicode blocks this family is the first choice for. The body family has none: it is the default. */
  blocks: readonly (readonly [number, number])[];
}

/**
 * The body face first, then one family per script, in Unicode block order.
 * Block ranges from the Unicode Standard's block list (Devanagari is the body
 * face's own; Vedic Extensions and Devanagari Extended belong with it).
 */
export const PDF_FONT_FAMILIES: readonly PdfFontFamily[] = [
  { key: 'body', regular: 'NotoSansDevanagari-Regular.ttf', bold: 'NotoSansDevanagari-Bold.ttf', blocks: [] },
  { key: 'bengali', regular: 'NotoSansBengali-Regular.ttf', bold: null, blocks: [[0x0980, 0x09ff]] },
  { key: 'gurmukhi', regular: 'NotoSansGurmukhi-Regular.ttf', bold: null, blocks: [[0x0a00, 0x0a7f]] },
  { key: 'gujarati', regular: 'NotoSansGujarati-Regular.ttf', bold: null, blocks: [[0x0a80, 0x0aff]] },
  { key: 'oriya', regular: 'NotoSansOriya-Regular.ttf', bold: null, blocks: [[0x0b00, 0x0b7f]] },
  { key: 'tamil', regular: 'NotoSansTamil-Regular.ttf', bold: null, blocks: [[0x0b80, 0x0bff]] },
  { key: 'telugu', regular: 'NotoSansTelugu-Regular.ttf', bold: null, blocks: [[0x0c00, 0x0c7f]] },
  { key: 'kannada', regular: 'NotoSansKannada-Regular.ttf', bold: null, blocks: [[0x0c80, 0x0cff]] },
  { key: 'malayalam', regular: 'NotoSansMalayalam-Regular.ttf', bold: null, blocks: [[0x0d00, 0x0d7f]] },
];

const u16 = (b: Uint8Array, at: number): number => ((b[at] ?? 0) << 8) | (b[at + 1] ?? 0);
const i16 = (b: Uint8Array, at: number): number => { const v = u16(b, at); return v >= 0x8000 ? v - 0x10000 : v; };
const u32 = (b: Uint8Array, at: number): number => (((b[at] ?? 0) << 24) >>> 0) + (((b[at + 1] ?? 0) << 16) | ((b[at + 2] ?? 0) << 8) | (b[at + 3] ?? 0));

/**
 * Every code point the font maps to a real glyph (glyph 0 is `.notdef`, the
 * empty box, and does not count), read from its `cmap` table.
 *
 * Reads the Unicode subtables the OpenType spec defines for this: format 12
 * (platform 3 encoding 10, or platform 0) for the full range, else format 4
 * (platform 3 encoding 1, or platform 0) for the Basic Multilingual Plane.
 * Throws on bytes that are not a font with one of those: a font file that
 * cannot be read is a broken build, not a document with fewer letters.
 */
export function cmapCoverage(font: Uint8Array): Set<number> {
  const tables = u16(font, 4);
  let cmap = -1;
  for (let i = 0; i < tables; i += 1) {
    const rec = 12 + i * 16;
    const tag = String.fromCharCode(font[rec] ?? 0, font[rec + 1] ?? 0, font[rec + 2] ?? 0, font[rec + 3] ?? 0);
    if (tag === 'cmap') cmap = u32(font, rec + 8);
  }
  if (cmap < 0) throw new Error('not a font this PDF can read: it has no cmap table');
  const subtables = u16(font, cmap + 2);
  let format12 = -1;
  let format4 = -1;
  for (let i = 0; i < subtables; i += 1) {
    const rec = cmap + 4 + i * 8;
    const platform = u16(font, rec);
    const encoding = u16(font, rec + 2);
    const at = cmap + u32(font, rec + 4);
    const format = u16(font, at);
    const unicode = platform === 0 || (platform === 3 && (encoding === 1 || encoding === 10));
    if (!unicode) continue;
    if (format === 12 && format12 < 0) format12 = at;
    if (format === 4 && format4 < 0) format4 = at;
  }
  const out = new Set<number>();
  if (format12 >= 0) {
    const groups = u32(font, format12 + 12);
    for (let g = 0; g < groups; g += 1) {
      const rec = format12 + 16 + g * 12;
      const start = u32(font, rec);
      const end = u32(font, rec + 4);
      const glyph = u32(font, rec + 8);
      for (let c = start; c <= end; c += 1) if (glyph + (c - start) !== 0) out.add(c);
    }
    return out;
  }
  if (format4 < 0) throw new Error('not a font this PDF can read: it has no Unicode cmap subtable');
  const segX2 = u16(font, format4 + 6);
  const ends = format4 + 14;
  const starts = ends + segX2 + 2;
  const deltas = starts + segX2;
  const offsets = deltas + segX2;
  for (let s = 0; s < segX2 / 2; s += 1) {
    const end = u16(font, ends + s * 2);
    const start = u16(font, starts + s * 2);
    const delta = i16(font, deltas + s * 2);
    const rangeOffset = u16(font, offsets + s * 2);
    for (let c = start; c <= end && c !== 0xffff; c += 1) {
      let glyph: number;
      if (rangeOffset === 0) glyph = (c + delta) & 0xffff;
      else {
        // The spec's pointer arithmetic: from the idRangeOffset entry itself, into glyphIdArray.
        const at = offsets + s * 2 + rangeOffset + (c - start) * 2;
        const raw = u16(font, at);
        glyph = raw === 0 ? 0 : (raw + delta) & 0xffff;
      }
      if (glyph !== 0) out.add(c);
    }
  }
  return out;
}

/** The family a code point's own script asks for, or null when it belongs to no script family (the body face takes it). */
export function scriptFamilyOf(cp: number, families: readonly PdfFontFamily[] = PDF_FONT_FAMILIES): string | null {
  for (const f of families) {
    for (const [from, to] of f.blocks) if (cp >= from && cp <= to) return f.key;
  }
  return null;
}
