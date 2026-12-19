/**
 * Render rows the way a word processor prints a flush-left script: every line
 * at one left edge, one fixed leading, a blank row as empty space, the page
 * number centred in the footer. This is the layout of an Indian TV writing
 * room's document, and the one screenplay software never produces — so the
 * screenplay renderer in render-pdf.ts cannot stand in for it.
 *
 * Each page is given explicitly as rows; '' is a blank row. No wrapping: a
 * test that needs a wrapped paragraph writes its rows.
 *
 * `blankSpace` sets a blank as paragraph SPACING instead: that many points
 * rather than one leading, the way a document styled with "space after"
 * separates paragraphs. A page then opens on its first text row with no space
 * above it, as a word processor suppresses space before at the top of a page.
 */
import { createWriteStream } from 'node:fs';
import PDFDocument from 'pdfkit';

import { baseDocOptions } from './render-pdf.js';

export const FLUSH_LEFT = {
  font: 'Helvetica',
  size: 11,
  /** Points between baselines. 14 at 11pt, as Word sets Helvetica 11. */
  leading: 14,
  left: 72,
  top: 72,
} as const;

export async function renderFlushLeft(
  pages: string[][],
  outPath: string,
  options: { blankSpace?: number } = {},
): Promise<void> {
  const doc = new PDFDocument(baseDocOptions());
  const stream = createWriteStream(outPath);
  doc.pipe(stream);
  pages.forEach((rows, p) => {
    doc.addPage({ size: 'LETTER', margin: 0 });
    doc.font(FLUSH_LEFT.font).fontSize(FLUSH_LEFT.size);
    let y = FLUSH_LEFT.top;
    for (const text of rows) {
      if (text === '') {
        y += options.blankSpace ?? FLUSH_LEFT.leading;
        continue;
      }
      doc.text(text, FLUSH_LEFT.left, y, { lineBreak: false });
      y += FLUSH_LEFT.leading;
    }
    const number = String(p + 1);
    doc.text(number, 306 - doc.widthOfString(number) / 2, 792 - 48, { lineBreak: false });
  });
  doc.end();
  await new Promise<void>((resolve, reject) => {
    stream.on('finish', () => resolve());
    stream.on('error', reject);
  });
}
