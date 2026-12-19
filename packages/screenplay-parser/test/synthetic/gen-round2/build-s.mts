/**
 * Family s: ONE authored script (script-s.ts) in six containers, so that any
 * difference between the rows is the paper or the file, never the writing.
 *
 *   s-paper-letter         US Letter, 55 rows, the corpus renderer; + fountain, fdx, txt. The baseline.
 *   s2-paper-a4            the same blocks on A4 at 58 rows: same breakdown, different page breaks
 *   s3-scan-image-only     every Letter page as a JPEG, no text at all
 *   s4-scan-app-footer     the same images plus one line a phone scanner app stamps on each page
 *   s5-password-protected  the Letter pages, locked with a user password (RC4-128)
 *   s6-permissions-locked  the Letter pages with an owner password only: opens without one
 */
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { renderTextToPdf } from '../../tools/render-pdf.js';
import { paginate, pagesToText, toFdx, toFountain } from '../gen-i-o/layout.js';
import { A4, LETTER_SCREENPLAY, textPages, writePdf, type Geometry } from './lib/pdf.js';
import { writeScan } from './lib/scan.js';
import { checkPrinted, checkTwins, report, sceneTruth, writeTruth, type TruthFile } from './lib/truth.js';
import { S_SCENES, S_TITLE } from './script-s.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

export const ids = [
  's-paper-letter', 's2-paper-a4', 's3-scan-image-only', 's4-scan-app-footer', 's5-password-protected', 's6-permissions-locked',
];

const KIND = 'drama spec, costume-hire house (one script, six containers)';
const SHARED =
  'THE LAST FITTING: eight scenes in an invented Mumbai costume-hire house, written once (gen-round2/script-s.ts) and ' +
  'delivered in six containers, s to s6, which share this truth exactly. The writing is deliberately ordinary — no scene ' +
  'numbers, (O.S.) and (V.O.) cues, one long speech that may cross a page break, CUT TO: and FADE OUT. — so any difference ' +
  'between the six rows is the container. ';

/** A4 in a screenplay template: the same 1.5in left margin and columns, 58 rows between 1in margins. */
const A4_SCREENPLAY: Geometry = { ...LETTER_SCREENPLAY, size: A4 };

/** The password a reader of s5 must type. Invented; it opens a test fixture and nothing else. */
const S5_PASSWORD = 'kesarbagh';
const OWNER_PASSWORD = 'kesarbagh-owner';

export async function build(only: Set<string> | null): Promise<void> {
  const want = (id: string): boolean => only === null || only.has(id);
  const blocks = S_SCENES.flatMap((s) => s.blocks);
  const scenes = S_SCENES.map(sceneTruth);
  const letterPages = paginate(blocks, { linesPerPage: 55, pageNumbers: 'top-right' });
  const letterText = pagesToText(letterPages);
  const letterPdfPages = textPages(letterPages, LETTER_SCREENPLAY);
  const dir = async (id: string): Promise<string> => {
    const d = path.join(ROOT, id);
    await mkdir(d, { recursive: true });
    return d;
  };
  const truths: TruthFile[] = [];
  const truth = async (t: TruthFile, printed: string, summary: string): Promise<void> => {
    await writeTruth(ROOT, t);
    truths.push(t);
    report(t.id, checkPrinted(t, printed), summary);
  };

  if (want('s-paper-letter')) {
    const d = await dir('s-paper-letter');
    await writeFile(path.join(d, 'script.txt'), letterText);
    await renderTextToPdf(letterText, path.join(d, 'script.pdf'));
    await writeFile(path.join(d, 'script.fountain'), toFountain(S_TITLE, blocks));
    await writeFile(path.join(d, 'script.fdx'), toFdx(blocks));
    await truth({
      id: 's-paper-letter', kind: KIND, screenplay: true, formats: ['fountain', 'fdx', 'pdf', 'txt'],
      notes: SHARED + 'This is the baseline: US Letter (612 x 792pt), Courier 12 on 12pt leading, 1.5in left margin, 55 rows a ' +
        'page, page numbers `N.` top right from page 2, rendered by the corpus renderer (test/tools/render-pdf.ts). The ' +
        'Fountain file carries a title page; the text and PDF do not.',
      scenes,
    }, letterText, `${scenes.length} scenes, ${letterPages.length} Letter pages`);
  }

  if (want('s2-paper-a4')) {
    const d = await dir('s2-paper-a4');
    const a4Pages = paginate(blocks, { linesPerPage: 58, pageNumbers: 'top-right' });
    const a4Text = pagesToText(a4Pages);
    await writeFile(path.join(d, 'script.txt'), a4Text);
    await writePdf(textPages(a4Pages, A4_SCREENPLAY), {}, path.join(d, 'script.pdf'));
    await truth({
      id: 's2-paper-a4', kind: KIND, screenplay: true, formats: ['pdf', 'txt'],
      notes: SHARED + 'A4 (595.92 x 842.88pt), the paper most Indian writers print on: the same columns and 1.5in left margin ' +
        'as s-paper-letter (so a 0.77in right margin), 58 rows between 1in top and bottom margins, page numbers top right. ' +
        `The page BREAKS therefore fall in different places from the Letter twin (${letterPages.length} Letter pages, ` +
        `${a4Pages.length} A4), and the breakdown must not change. Each text row is its own run in the PDF.`,
      scenes,
    }, a4Text, `${scenes.length} scenes, ${a4Pages.length} A4 pages`);
  }

  if (want('s3-scan-image-only')) {
    const d = await dir('s3-scan-image-only');
    await writeScan(letterPdfPages, path.join(d, 'script.pdf'));
    await truth({
      id: 's3-scan-image-only', kind: KIND, screenplay: true, formats: ['pdf'], refusal: 'SCANNED_PDF_NO_TEXT_LAYER',
      notes: SHARED + 'A SCAN: every page of s-paper-letter rasterised at 72 dpi (612 x 792 pixels, by macOS sips), ' +
        'thresholded to black and white as the B/W mode of a document scanner saves it, and placed as the whole page. There is no text layer at all. The parser does not do OCR (src/errors.ts), so the right answer ' +
        'is to REFUSE the upload with SCANNED_PDF_NO_TEXT_LAYER and say so, not to return an empty breakdown. The scenes ' +
        'below are what is printed in the images.',
      scenes,
    }, letterText, `${scenes.length} scenes, ${letterPdfPages.length} scanned pages`);
  }

  if (want('s4-scan-app-footer')) {
    const d = await dir('s4-scan-app-footer');
    await writeScan(letterPdfPages, path.join(d, 'script.pdf'), () => ({
      x: 200, y: 770, text: 'Scanned with LoomScan Free', font: 'Helvetica', size: 9,
    }));
    await truth({
      id: 's4-scan-app-footer', kind: KIND, screenplay: true, formats: ['pdf'], refusal: 'SCANNED_PDF_NO_TEXT_LAYER',
      notes: SHARED + 'The s3 scan as a phone scanner app saves it: the same page images, plus one line of REAL text stamped ' +
        'at the foot of every page, `Scanned with LoomScan Free` (an invented app name). That footer is the only text in ' +
        'the file. It is still a scan of a script with no readable script text, so the truth is the same refusal as s3; a ' +
        'parse that returns an empty or furniture-only breakdown instead is the finding (the user is told nothing useful).',
      scenes,
    }, letterText, `${scenes.length} scenes, ${letterPdfPages.length} scanned pages + app footer`);
  }

  if (want('s5-password-protected')) {
    const d = await dir('s5-password-protected');
    await writePdf(letterPdfPages, { encryption: { userPassword: S5_PASSWORD, ownerPassword: OWNER_PASSWORD } }, path.join(d, 'script.pdf'));
    await truth({
      id: 's5-password-protected', kind: KIND, screenplay: true, formats: ['pdf'], refusal: 'PDF_PASSWORD_REQUIRED',
      password: S5_PASSWORD,
      notes: SHARED + 'The s-paper-letter pages (same geometry, drawn by gen-round2/lib/pdf.ts) locked with a USER password, ' +
        'RC4-128 (PDF 1.4), as a production house sends a script it does not want forwarded. Without the password the ' +
        'upload must be refused with PDF_PASSWORD_REQUIRED; with it (`password` above, invented for this fixture) the file ' +
        'must parse exactly like s-paper-letter.',
      scenes,
    }, letterText, `${scenes.length} scenes, ${letterPdfPages.length} locked pages`);
  }

  if (want('s6-permissions-locked')) {
    const d = await dir('s6-permissions-locked');
    await writePdf(letterPdfPages, {
      encryption: { ownerPassword: OWNER_PASSWORD, permissions: { printing: 'highResolution', copying: false, modifying: false, annotating: false } },
    }, path.join(d, 'script.pdf'));
    await truth({
      id: 's6-permissions-locked', kind: KIND, screenplay: true, formats: ['pdf'],
      notes: SHARED + 'The s-paper-letter pages with an OWNER password only (RC4-128) and copying, editing and annotating ' +
        'switched off — the "secured" PDF a studio exports. It opens in any reader without a password, so it must parse ' +
        'exactly like s-paper-letter; refusing it, or reading it as empty, is the finding.',
      scenes,
    }, letterText, `${scenes.length} scenes, ${letterPdfPages.length} permission-locked pages`);
  }

  // Twins carry one truth. Checked against what was written to disk this run.
  const first = truths[0];
  for (const t of truths.slice(1)) if (first !== undefined) report(t.id, checkTwins(first, t), `twin of ${first.id}`);
}
