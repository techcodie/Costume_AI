/**
 * OCR family: a scanned script that has been run through OCR.
 *
 *   zn-scan-with-ocr-layer   the s3 page images + an invisible word-by-word text layer   pdf
 *
 * The THE LAST FITTING script of the s family (s-paper-letter parses exactly;
 * s3-scan-image-only is the same pages with no text at all). Here the page
 * images are the same as s3's, and over them sits what OCR software writes: one
 * invisible Courier 12 run per word, on the word, with the baseline drifting
 * by a fraction of a point across the line and from page to page as a scan is
 * never quite square — and four recognition errors of the commonest kinds,
 * listed in OCR_ERRORS. A scene lost to one of them is lost to the TEXT LAYER,
 * which is all a parser can read.
 */
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { paginate } from '../gen-i-o/layout.js';
import { LETTER_SCREENPLAY, textPages, type TextRun } from './lib/pdf.js';
import { writeSearchableScan } from './lib/scan.js';
import { report, sceneTruth, writeTruth, type TruthFile } from './lib/truth.js';
import { S_SCENES } from './script-s.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

export const ids = ['zn-scan-with-ocr-layer'];

/** Each error is applied to the FIRST line that reads exactly `line`, and must apply exactly once. */
const OCR_ERRORS: Array<{ line: string; to: string; kind: string }> = [
  { line: 'INT. FILM CITY STUDIO - MAKE-UP ROOM - DAY', to: 'lNT. FILM CITY STUDIO - MAKE-UP ROOM - DAY', kind: 'a capital I read as a lower-case l, at the start of a heading' },
  { line: "INT. RHEA'S VANITY VAN - DAY", to: "INT. RHEA'S VANlTY VAN - DAY", kind: 'a capital I read as a lower-case l, inside a heading' },
  { line: 'EXT. CHHAPRA FABRIC MARKET - DAY', to: 'EXT. CHHAPRA FABRIC MARKET - DAV', kind: 'a Y read as a V, in the time of day' },
  { line: 'FARHAN', to: 'FARHAN.', kind: 'a speck after a cue read as a full stop' },
];

/** Baseline drift: a scan is never square. Fractions of a point, under the same-line tolerance of any reader. */
const SKEW_PER_POINT = 0.003;
const PAGE_SHIFT = [0, 0.8, -0.6];

export async function build(only: Set<string> | null): Promise<void> {
  if (only !== null && !only.has('zn-scan-with-ocr-layer')) return;
  const id = 'zn-scan-with-ocr-layer';
  const dir = path.join(ROOT, id);
  await mkdir(dir, { recursive: true });
  const pages = textPages(paginate(S_SCENES.flatMap((s) => s.blocks), { linesPerPage: 55, pageNumbers: 'top-right' }), LETTER_SCREENPLAY);

  const applied = new Map<string, number>();
  const ocr: TextRun[][] = pages.map((page, i) => {
    const shift = PAGE_SHIFT[i % PAGE_SHIFT.length] ?? 0;
    return page.runs.flatMap((run) => {
      const err = OCR_ERRORS.find((e) => e.line === run.text && (applied.get(e.line) ?? 0) === 0);
      if (err !== undefined) applied.set(err.line, 1);
      const text = err === undefined ? run.text : err.to;
      const words: TextRun[] = [];
      for (const m of text.matchAll(/\S+/g)) {
        const x = run.x + m.index * LETTER_SCREENPLAY.charWidth;
        words.push({ x, y: run.y + (x - LETTER_SCREENPLAY.left) * SKEW_PER_POINT + shift, text: m[0], font: 'Courier', size: 12 });
      }
      return words;
    });
  });
  for (const e of OCR_ERRORS) {
    if (applied.get(e.line) !== 1) throw new Error(`zn: OCR error for "${e.line}" did not apply exactly once`);
  }
  await writeSearchableScan(pages, ocr, path.join(dir, 'script.pdf'));

  const truth: TruthFile = {
    id, kind: 'scanned script with an OCR text layer (searchable scan)', screenplay: true, formats: ['pdf'],
    notes: 'The s-family script THE LAST FITTING (s-paper-letter parses exactly) scanned and run through OCR: the same ' +
      'page images as s3-scan-image-only, with an INVISIBLE text layer over them, one Courier 12 run per word at zero ' +
      'opacity, placed on the word, the baseline drifting by fractions of a point across each line and between pages. ' +
      'Four recognition errors of the commonest kinds are in the text layer: ' +
      OCR_ERRORS.map((e) => `\`${e.line}\` -> \`${e.to}\` (${e.kind})`).join('; ') + '. The truth is what is ' +
      'PRINTED on the page. A difference caused by one of these errors is the text layer\'s, not the parser\'s; ' +
      'whether a parser should forgive l-for-I in a heading is a question, not an assumption.',
    scenes: S_SCENES.map(sceneTruth),
  };
  await writeTruth(ROOT, truth);
  report(id, [], `${S_SCENES.length} scenes, ${pages.length} scanned pages with OCR text`);
}
