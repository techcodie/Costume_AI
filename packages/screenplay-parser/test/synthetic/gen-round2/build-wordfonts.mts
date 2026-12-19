/**
 * Family s in a PROPORTIONAL face: the screenplay typed in a word processor
 * with the usual screenplay indents (action 1.5in, dialogue 2.5in,
 * parenthetical 3.1in, cue 3.7in) but in the default body font rather than
 * Courier. The standard PDF faces stand in for the word processor's: Times-Roman
 * for Times New Roman, Helvetica for Arial.
 *
 *   s19-pdf-times-12       Times-Roman 12 on 14pt lines, 46 rows a page
 *   s20-pdf-helvetica-11   Helvetica 11 on 13pt lines, 49 rows a page
 *
 * Every row starts at the x its column has in s-paper-letter, so the indents
 * are the screenplay's; only the face, the size and the line spacing differ,
 * and with them where the pages break. pdf only: a text file has no font.
 * Nothing here reads the parser.
 */
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { paginate, pagesToText } from '../gen-i-o/layout.js';
import { LETTER_SCREENPLAY, textPages, writePdf, type Geometry } from './lib/pdf.js';
import { checkPrinted, checkTwins, report, sceneTruth, writeTruth, type TruthFile } from './lib/truth.js';
import { S_SCENES } from './script-s.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

const VARIANTS = [
  { id: 's19-pdf-times-12', font: 'Times-Roman', stands: 'Times New Roman', size: 12, leading: 14, rows: 46 },
  { id: 's20-pdf-helvetica-11', font: 'Helvetica', stands: 'Arial', size: 11, leading: 13, rows: 49 },
] as const;

export const ids = VARIANTS.map((v) => v.id);

const KIND = 'drama spec, costume-hire house (one script, more containers)';

export async function build(only: Set<string> | null): Promise<void> {
  const blocks = S_SCENES.flatMap((s) => s.blocks);
  const scenes = S_SCENES.map(sceneTruth);
  const base: TruthFile = { id: 's-paper-letter', kind: KIND, screenplay: true, formats: [], notes: '', scenes };
  for (const v of VARIANTS) {
    if (only !== null && !only.has(v.id)) continue;
    const g: Geometry = { ...LETTER_SCREENPLAY, leading: v.leading, fontSize: v.size };
    const bottom = g.top + v.rows * g.leading;
    if (bottom > g.size[1] - 54) throw new Error(`${v.id}: ${v.rows} rows of ${v.leading}pt run to y ${bottom}, past the bottom margin`);
    const pages = paginate(blocks, { linesPerPage: v.rows, pageNumbers: 'top-right' });
    const text = pagesToText(pages);
    const d = path.join(ROOT, v.id);
    await mkdir(d, { recursive: true });
    await writePdf(textPages(pages, g, () => v.font), {}, path.join(d, 'script.pdf'));
    const t: TruthFile = {
      id: v.id,
      kind: KIND,
      screenplay: true,
      formats: ['pdf'],
      notes:
        `THE LAST FITTING, the script of s-paper-letter (gen-round2/script-s.ts): the same ${scenes.length} scenes, ` +
        `typed in ${v.font} ${v.size} on ${v.leading}pt lines, as a word processor sets ${v.stands} ${v.size}, ` +
        `instead of Courier 12 on 12. ${v.rows} rows a page, so ${pages.length} US Letter pages and different page ` +
        'breaks. Every row starts at the x its column has in s-paper-letter, so the indents are the usual screenplay ' +
        'indents and a cue still starts 3.7in from the edge; what changes is the face, which is proportional, the ' +
        "size and the line spacing. A writer who types a screenplay in a word processor's default font makes this " +
        'file. The breakdown is the same as s-paper-letter.',
      scenes,
    };
    await writeTruth(ROOT, t);
    report(t.id, [...checkPrinted(t, text), ...checkTwins(base, t)], `${scenes.length} scenes, ${pages.length} pages of ${v.rows} rows, ${v.font} ${v.size}`);
  }
}
