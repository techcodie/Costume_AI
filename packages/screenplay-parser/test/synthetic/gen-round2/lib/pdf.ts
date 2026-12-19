/**
 * One positioned-run PDF writer for the round-2 synthetic scripts: the layouts
 * test/tools/render-pdf.ts does not draw. Page sizes (Letter, A4, landscape),
 * a font per run (the standard Courier/Times/Helvetica faces or an embedded
 * TrueType face for Indic text and decomposed accents), underline, drawn
 * rectangles (storyboard frames), image-only pages (a scan), and encryption.
 *
 * DETERMINISTIC. Metadata is pinned by baseDocOptions(); encryption is RC4-128
 * (PDF 1.4), whose file ID and keys pdfkit derives from that pinned metadata,
 * so two builds are byte-identical. AES (PDF 1.7) draws random salts and is
 * deliberately not offered.
 *
 * Like render-a-h and gen-i-o, nothing here reads the parser.
 */
import { createWriteStream } from 'node:fs';

import PDFDocument from 'pdfkit';

import { baseDocOptions } from '../../../tools/render-pdf.js';

export const LETTER: [number, number] = [612, 792];
export const A4: [number, number] = [595.92, 842.88];
export const landscape = (s: [number, number]): [number, number] => [s[1], s[0]];

/** An embedded face. `face` is the PostScript name inside a .ttc collection. */
export interface FontSpec {
  path: string;
  face?: string;
}

export interface TextRun {
  x: number;
  /** Top of the text, in points from the top of the page. */
  y: number;
  text: string;
  /** A standard face (`Courier`, `Courier-Bold`, `Times-Roman`, `Helvetica`...) or a key of WriteOptions.fonts. */
  font?: string;
  size?: number;
  underline?: boolean;
  /** Degrees, about (x, y), as pdfkit's rotate() takes them. For a diagonal watermark. */
  rotate?: number;
  /** Fill colour, e.g. `#c8c8c8`. Default black. */
  color?: string;
  /** Fill opacity 0..1. 0 draws text that is in the text layer and never seen, as an OCR layer is. */
  opacity?: number;
}

export interface ImageRun {
  path: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface RectRun {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface PdfPage {
  size: [number, number];
  runs: TextRun[];
  images?: ImageRun[];
  rects?: RectRun[];
}

export interface WriteOptions {
  fonts?: Record<string, FontSpec>;
  /**
   * RC4-128. A user password must be typed to open the file; an owner password
   * alone opens without one and only restricts what a reader may do.
   */
  encryption?: {
    userPassword?: string;
    ownerPassword: string;
    permissions?: { printing?: 'lowResolution' | 'highResolution'; modifying?: boolean; copying?: boolean; annotating?: boolean };
  };
}

export async function writePdf(pages: PdfPage[], o: WriteOptions, outPath: string): Promise<void> {
  const enc = o.encryption;
  const doc = new PDFDocument({
    ...baseDocOptions(),
    ...(enc === undefined
      ? {}
      : {
          pdfVersion: '1.4' as const,
          ownerPassword: enc.ownerPassword,
          ...(enc.userPassword === undefined ? {} : { userPassword: enc.userPassword }),
          ...(enc.permissions === undefined ? {} : { permissions: enc.permissions }),
        }),
  });
  const stream = createWriteStream(outPath);
  doc.pipe(stream);
  for (const [name, f] of Object.entries(o.fonts ?? {})) {
    if (f.face === undefined) doc.registerFont(name, f.path);
    else doc.registerFont(name, f.path, f.face);
  }
  for (const page of pages) {
    doc.addPage({ size: page.size, margin: 0 });
    for (const img of page.images ?? []) doc.image(img.path, img.x, img.y, { width: img.width, height: img.height });
    for (const r of page.rects ?? []) doc.lineWidth(0.8).rect(r.x, r.y, r.width, r.height).stroke();
    for (const run of page.runs) {
      if (run.text.trim() === '') continue;
      const size = run.size ?? 12;
      doc.font(run.font ?? 'Courier').fontSize(size);
      // Graphics state only when a run asks for it, so a plain run writes
      // exactly the bytes it always did.
      const styled = run.rotate !== undefined || run.color !== undefined || run.opacity !== undefined;
      if (styled) {
        doc.save();
        if (run.color !== undefined) doc.fillColor(run.color);
        if (run.opacity !== undefined) doc.fillOpacity(run.opacity);
        if (run.rotate !== undefined) doc.rotate(run.rotate, { origin: [run.x, run.y] });
      }
      doc.text(run.text, run.x, run.y, { lineBreak: false });
      if (styled) {
        doc.restore();
        doc.fillColor('black');
      }
      // Drawn here rather than with pdfkit's underline option, which needs a
      // layout width that a positioned run does not have.
      if (run.underline === true) {
        const under = run.y + size * 0.95;
        doc.lineWidth(0.6).moveTo(run.x, under).lineTo(run.x + doc.widthOfString(run.text), under).stroke();
      }
    }
  }
  doc.end();
  await new Promise<void>((resolve, reject) => {
    stream.on('finish', () => resolve());
    stream.on('error', reject);
  });
}

// ---------------------------------------------------------------------------
// Monospace rows -> runs
// ---------------------------------------------------------------------------

export interface Geometry {
  size: [number, number];
  /** x of column 0. */
  left: number;
  /** y of row 0. */
  top: number;
  leading: number;
  /** Advance of one source column (Courier 12 = 7.2pt). */
  charWidth: number;
  fontSize: number;
}

/** Screenplay geometry on US Letter: 1.5in left, 1in top, Courier 12 on 12. */
export const LETTER_SCREENPLAY: Geometry = { size: LETTER, left: 108, top: 72, leading: 12, charWidth: 7.2, fontSize: 12 };

/**
 * One page of text rows to runs: leading spaces become an x offset at the
 * source column, as a word processor's indents place a paragraph. `fontFor`
 * picks the face per row (an Indic line in an Indic face, the rest Courier).
 */
export function rowsToRuns(rows: string[], g: Geometry, fontFor: (text: string) => string = () => 'Courier'): TextRun[] {
  const out: TextRun[] = [];
  rows.forEach((line, row) => {
    const trimmed = line.replace(/\s+$/, '');
    if (trimmed.trim() === '') return;
    const col = trimmed.length - trimmed.trimStart().length;
    const text = trimmed.trimStart();
    out.push({ x: g.left + col * g.charWidth, y: g.top + row * g.leading, text, font: fontFor(text), size: g.fontSize });
  });
  return out;
}

/** Text pages (form-feed separated rows) to PDF pages at one geometry. */
export function textPages(pages: string[][], g: Geometry, fontFor?: (text: string) => string): PdfPage[] {
  return pages.map((rows) => ({ size: g.size, runs: rowsToRuns(rows, g, fontFor) }));
}

// ---------------------------------------------------------------------------
// Fonts on this machine (macOS). The committed PDF is the source of record; a
// rebuild needs these files.
// ---------------------------------------------------------------------------

export const FONT_DEVANAGARI: FontSpec = { path: '/System/Library/Fonts/Kohinoor.ttc', face: 'KohinoorDevanagari-Regular' };
export const FONT_TAMIL: FontSpec = { path: '/System/Library/Fonts/Supplemental/Tamil Sangam MN.ttc', face: 'TamilSangamMN' };
/** Courier New draws a combining accent; the standard Courier face has no glyph for one. */
export const FONT_COURIER_NEW: FontSpec = { path: '/System/Library/Fonts/Supplemental/Courier New.ttf' };

export const hasDevanagari = (s: string): boolean => /\p{Script=Devanagari}/u.test(s);
export const hasTamil = (s: string): boolean => /\p{Script=Tamil}/u.test(s);
