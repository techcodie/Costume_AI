/**
 * Two-up family: a script printed two pages to a sheet, then saved as a PDF.
 *
 *   zo-two-up-print   the s-family script, two portrait pages side by side on each landscape sheet   pdf
 *
 * Printing "2 pages per sheet" to PDF is how a script is often shrunk for a
 * file or a phone. Each sheet is landscape Letter; each original page is
 * scaled to 0.647 (half the sheet's width) and framed, left page then right
 * page. Every row of the left page shares a baseline with the same row of the
 * right page, so a reader that joins text by baseline joins the two pages.
 * The script itself is THE LAST FITTING, whose plain Letter PDF
 * (s-paper-letter) parses exactly.
 */
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { paginate } from '../gen-i-o/layout.js';
import { LETTER, LETTER_SCREENPLAY, landscape, textPages, writePdf, type PdfPage } from './lib/pdf.js';
import { report, sceneTruth, writeTruth, type TruthFile } from './lib/truth.js';
import { S_SCENES } from './script-s.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

export const ids = ['zo-two-up-print'];

export async function build(only: Set<string> | null): Promise<void> {
  if (only !== null && !only.has('zo-two-up-print')) return;
  const id = 'zo-two-up-print';
  const dir = path.join(ROOT, id);
  await mkdir(dir, { recursive: true });
  const pages = textPages(paginate(S_SCENES.flatMap((s) => s.blocks), { linesPerPage: 55, pageNumbers: 'top-right' }), LETTER_SCREENPLAY);
  const sheet = landscape(LETTER);
  const slot = sheet[0] / 2;
  const k = Math.min(slot / LETTER[0], sheet[1] / LETTER[1]);
  const top = (sheet[1] - LETTER[1] * k) / 2;
  const sheets: PdfPage[] = [];
  for (let i = 0; i < pages.length; i += 2) {
    const pair = [pages[i], pages[i + 1]];
    const runs = pair.flatMap((pg, side) => (pg === undefined ? [] : pg.runs.map((r) => ({
      ...r, x: side * slot + r.x * k, y: top + r.y * k, size: (r.size ?? 12) * k,
    }))));
    const rects = pair.flatMap((pg, side) => (pg === undefined ? [] : [{ x: side * slot + 4, y: top, width: LETTER[0] * k - 8, height: LETTER[1] * k }]));
    sheets.push({ size: sheet, runs, rects });
  }
  await writePdf(sheets, {}, path.join(dir, 'script.pdf'));
  const truth: TruthFile = {
    id, kind: 'script printed two pages per sheet (2-up), saved as PDF', screenplay: true, formats: ['pdf'],
    notes: 'THE LAST FITTING (the s family; its plain Letter PDF parses exactly) printed TWO PAGES PER SHEET to PDF: ' +
      `${sheets.length} landscape Letter sheets, each holding two original pages scaled by ${k.toFixed(3)} and framed, ` +
      'left page then right page. Row N of the left page sits on the same baseline as row N of the right page, so ' +
      'a reader that groups text by baseline joins the two pages line by line. The truth is the script as printed, ' +
      'in reading order: the left page, then the right. CONVENTION ASSUMED, NOT CONFIRMED: that such files arrive at ' +
      'all; this is a question for the people who receive scripts.',
    scenes: S_SCENES.map(sceneTruth),
  };
  await writeTruth(ROOT, truth);
  report(id, [], `${S_SCENES.length} scenes, ${pages.length} pages on ${sheets.length} sheets`);
}
