/**
 * Cue-grammar family.
 *
 *   zv-cue-grammar   cues typed every way a costume plot has to survive   fountain, fdx, pdf, txt
 *
 * Standard screenplay layout and renderer, so a difference is about how a cue
 * is typed. The truth is each cue's PERSON as printed: extensions removed
 * (including a lower-case one on the cue line and a double one), a trailing
 * colon removed (`VUKUP:` is VUKUP), a joint cue as printed.
 */
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { renderTextToPdf } from '../../tools/render-pdf.js';
import { paginate, pagesToText, toFdx, toFountain } from '../gen-i-o/layout.js';
import { checkPrinted, report, sceneTruth, writeTruth, type TruthFile } from './lib/truth.js';
import { ZV_SCENES, ZV_TITLE } from './script-zv.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

export const ids = ['zv-cue-grammar'];

export async function build(only: Set<string> | null): Promise<void> {
  if (only !== null && !only.has('zv-cue-grammar')) return;
  const id = 'zv-cue-grammar';
  const dir = path.join(ROOT, id);
  await mkdir(dir, { recursive: true });
  const blocks = ZV_SCENES.flatMap((s) => s.blocks);
  const pages = paginate(blocks, { linesPerPage: 55, pageNumbers: 'top-right' });
  const text = pagesToText(pages);
  await writeFile(path.join(dir, 'script.txt'), text);
  await renderTextToPdf(text, path.join(dir, 'script.pdf'));
  await writeFile(path.join(dir, 'script.fountain'), toFountain(ZV_TITLE, blocks));
  await writeFile(path.join(dir, 'script.fdx'), toFdx(blocks));
  const scenes = ZV_SCENES.map(sceneTruth).map((s) => ({
    ...s,
    speakers: [...new Set(s.speakers.map((c) => c.replace(/:$/, '')))],
  }));
  const truth: TruthFile = {
    id, kind: 'drama spec, cue typing stress', screenplay: true, formats: ['fountain', 'fdx', 'pdf', 'txt'],
    notes: 'RED CARPET: a stylist\'s night at an invented film premiere in six scenes, written so that the CUES are ' +
      'typed every way a costume plot has to survive: a lower-case parenthetical on the cue line `MEERA (whispering)`; ' +
      'a colon after the name `VUKUP:`, twice; a double extension `MEERA (V.O.) (CONT\'D)`; a four-word descriptive ' +
      'cue `WOMAN IN GOLD SARI`; group cues `PHOTOGRAPHERS` and `ALL`; joint cues `MEERA/VUKUP` and `MEERA & VUKUP` ' +
      '(listed as printed, per the README); `MRS. MALHOTRA-SINGH`; `DANCER #2`; `TV ANCHOR (ON TV)`; and, as Word ' +
      'autocorrect types them, curly apostrophes in `MEERA’S MOTHER (O.S.)` and `MEERA (CONT’D)`. CONVENTION ' +
      'ASSUMED, NOT CONFIRMED: that `VUKUP:` is the person VUKUP (the colon is typing, not the name).',
    scenes,
  };
  await writeTruth(ROOT, truth);
  report(id, checkPrinted(truth, text.replace(/VUKUP:/g, 'VUKUP')), `${scenes.length} scenes, ${pages.length} pages`);
}
