/**
 * Watermark family: the copy a costume department is actually sent.
 *
 *   zh-watermark-diagonal           diagonal recipient mark + a SMALL per-page footer   pdf
 *   zh2-watermark-body-size-footer  the same mark + a BODY-SIZE per-page footer         pdf
 *
 * Both are the TEEN PEEDHIYAN script of zm-flashback-periods, whose own PDF
 * parses exactly, set on the same Letter geometry (Courier 12, 1.5in left,
 * 1in top, 12pt lines). So a difference here is the watermark's.
 *
 * The diagonal mark is grey Helvetica-Bold 54pt rotated 45 degrees across
 * every page. The footer names the copy and the page, so it differs on every
 * page, which is what defeats a repeated-line rule. In zh it is 9pt, under the
 * body size; in zh2 it is Courier 12, exactly body size — the case
 * src/layout/watermark.ts documents as its known limit.
 */
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { paginate } from '../gen-i-o/layout.js';
import { LETTER, LETTER_SCREENPLAY, textPages, writePdf, type PdfPage, type TextRun } from './lib/pdf.js';
import { report, sceneTruth, writeTruth, type TruthFile } from './lib/truth.js';
import { ZM_SCENES } from './script-craft.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

export const ids = ['zh-watermark-diagonal', 'zh2-watermark-body-size-footer'];

const MARK = 'COSTUME DEPT - COPY 07';

function watermark(page: PdfPage, n: number, footer: { font: string; size: number }): PdfPage {
  const diagonal: TextRun = {
    x: 150, y: 560, text: MARK, font: 'Helvetica-Bold', size: 54, rotate: -45, color: '#c8c8c8',
  };
  const foot: TextRun = {
    x: LETTER_SCREENPLAY.left, y: LETTER[1] - 42, text: `Issued to Costume Dept - copy 07 - page ${n} - do not distribute`,
    font: footer.font, size: footer.size,
  };
  return { ...page, runs: [...page.runs, diagonal, foot] };
}

const SPECS = [
  {
    id: 'zh-watermark-diagonal', footer: { font: 'Courier', size: 9 },
    kind: 'watermarked recipient copy (diagonal mark, small footer)',
    notes: 'The zm-flashback-periods script (TEEN PEEDHIYAN, whose own PDF parses exactly) as a costume department ' +
      'receives it: a grey diagonal `COSTUME DEPT - COPY 07` in Helvetica-Bold 54pt rotated 45 degrees across every ' +
      'page, and a 9pt Courier footer `Issued to Costume Dept - copy 07 - page N - do not distribute` that differs on ' +
      'every page. Both are TEXT in the PDF, not images. Same Letter geometry as zm. src/layout/watermark.ts claims ' +
      'both: the mark by angle and size, the footer by being under the body size.',
  },
  {
    id: 'zh2-watermark-body-size-footer', footer: { font: 'Courier', size: 12 },
    kind: 'watermarked recipient copy (diagonal mark, body-size footer)',
    notes: 'As zh-watermark-diagonal, but the per-page footer is Courier 12 — exactly the body size. ' +
      'src/layout/watermark.ts documents this as its KNOWN LIMIT: a footer at body size that differs on every page is ' +
      'caught neither by size nor by repetition. Included because it is how a recipient footer is often typed.',
  },
];

export async function build(only: Set<string> | null): Promise<void> {
  const blocks = ZM_SCENES.flatMap((s) => s.blocks);
  const rows = paginate(blocks, { linesPerPage: 55, pageNumbers: 'top-right' });
  for (const s of SPECS) {
    if (only !== null && !only.has(s.id)) continue;
    const dir = path.join(ROOT, s.id);
    await mkdir(dir, { recursive: true });
    const pages = textPages(rows, LETTER_SCREENPLAY).map((pg, i) => watermark(pg, i + 1, s.footer));
    await writePdf(pages, {}, path.join(dir, 'script.pdf'));
    const truth: TruthFile = {
      id: s.id, kind: s.kind, screenplay: true, formats: ['pdf'], notes: s.notes, scenes: ZM_SCENES.map(sceneTruth),
    };
    await writeTruth(ROOT, truth);
    report(s.id, [], `${ZM_SCENES.length} scenes, ${pages.length} pages`);
  }
}
