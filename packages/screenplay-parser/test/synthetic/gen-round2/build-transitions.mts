/**
 * Transitions family.
 *
 *   zc-transitions            every common transition, in every place a writer types one   fountain, fdx, pdf, txt
 *   zc2-transitions-ellipsis  zc's text with ONE action line that starts with `...`        txt
 *
 * zc2 exists to isolate one thing: the parser's format sniffer calls a file
 * Fountain when any line starts with `.` and a non-space, and an ellipsis is
 * exactly that. zc's text has no such line, so the pair separates the
 * sniffing from everything else.
 */
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { renderTextToPdf } from '../../tools/render-pdf.js';
import { a, paginate, pagesToText, toFdx, toFountain } from '../gen-i-o/layout.js';
import type { AuthoredScene } from '../gen-i-o/model.js';
import { checkPrinted, checkTwins, report, sceneTruth, writeTruth, type TruthFile } from './lib/truth.js';
import { ZC_DECLARED, ZC_PRINTED, ZC_TITLE } from './script-zc.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

export const ids = ['zc-transitions', 'zc2-transitions-ellipsis'];

const NOTES =
  'RANG: ten scenes in an invented dye works, written to put every common transition on the page in every place ' +
  'a writer types one. Printed (txt, pdf): CUT TO: right-aligned; SMASH CUT TO: typed at the LEFT margin; MATCH CUT ' +
  'TO: centred; DISSOLVE TO: right-aligned with the next heading DIRECTLY under it, no blank line; WHIP PAN TO: at ' +
  'the left margin; JUMP CUT TO: and TIME CUT: right-aligned; `CUT TO: EXT. NEELGANJ DYE WORKS - DRYING ROOF - DAY` ' +
  'typed on ONE line at the action margin; FADE TO BLACK. centred; CUT TO BLACK. right-aligned at the end. Every ' +
  'transition ends a scene, none starts one, none is a person. CONVENTION STATED: for the one-line `CUT TO: <heading>` ' +
  'the truth heading is the slugline WITHOUT the transition, `EXT. NEELGANJ DYE WORKS - DRYING ROOF - DAY` — the ' +
  'transition belongs to the cut, not to the place. `INT. NEELGANJ DYE WORKS - VAT ROOM - DAY` and `... OFFICE ...` ' +
  'each appear twice (a return is a new scene). In Fountain and Final Draft every transition is declared as one, ' +
  'wherever it was printed. Costume: a dye master with blue forearms, a buyer in cream linen, the one good kameez.';

export async function build(only: Set<string> | null): Promise<void> {
  const want = (id: string): boolean => only === null || only.has(id);
  const scenes = ZC_PRINTED.map(sceneTruth);
  const truths: TruthFile[] = [];

  if (want('zc-transitions')) {
    const id = 'zc-transitions';
    const dir = path.join(ROOT, id);
    await mkdir(dir, { recursive: true });
    const pages = paginate(ZC_PRINTED.flatMap((s) => s.blocks), { linesPerPage: 55, pageNumbers: 'top-right' });
    const text = pagesToText(pages);
    await writeFile(path.join(dir, 'script.txt'), text);
    await renderTextToPdf(text, path.join(dir, 'script.pdf'));
    const declared = ZC_DECLARED.flatMap((s) => s.blocks);
    await writeFile(path.join(dir, 'script.fountain'), toFountain(ZC_TITLE, declared));
    await writeFile(path.join(dir, 'script.fdx'), toFdx(declared));
    const truth: TruthFile = {
      id, kind: 'drama spec, transition stress', screenplay: true, formats: ['fountain', 'fdx', 'pdf', 'txt'], notes: NOTES, scenes,
    };
    await writeTruth(ROOT, truth);
    truths.push(truth);
    report(id, checkPrinted(truth, text), `${scenes.length} scenes, ${pages.length} pages`);
  }

  if (want('zc2-transitions-ellipsis')) {
    const id = 'zc2-transitions-ellipsis';
    const dir = path.join(ROOT, id);
    await mkdir(dir, { recursive: true });
    // Scene 4 (after MATCH CUT TO:) gains one action line opening with an ellipsis.
    const printed: AuthoredScene[] = ZC_PRINTED.map((s, i) =>
      i !== 3 ? s : { ...s, blocks: [...s.blocks.slice(0, 1), a('...and the same blue, running into the river.'), ...s.blocks.slice(1)] });
    const pages = paginate(printed.flatMap((s) => s.blocks), { linesPerPage: 55, pageNumbers: 'top-right' });
    const text = pagesToText(pages);
    await writeFile(path.join(dir, 'script.txt'), text);
    const truth: TruthFile = {
      id, kind: 'drama spec, transition stress (plain-text twin with one ellipsis)', screenplay: true, formats: ['txt'],
      notes: 'The zc-transitions text export, word for word, except ONE action line at the top of scene 4 (after MATCH CUT ' +
        'TO:): `...and the same blue, running into the river.` A line that starts with `.` and a non-space is what the ' +
        'parser\'s format sniffer (src/parse.ts sniffFormat) takes as a Fountain marker, so this plain-text screenplay ' +
        'may be read as Fountain — without its geometry. Same scenes, same speakers as zc; any new difference is the ' +
        'ellipsis. ' + NOTES,
      scenes: printed.map(sceneTruth),
    };
    await writeTruth(ROOT, truth);
    truths.push(truth);
    report(id, checkPrinted(truth, text), `${truth.scenes.length} scenes, ${pages.length} pages`);
  }

  const [first, second] = truths;
  if (first !== undefined && second !== undefined) report(second.id, checkTwins(first, second), `twin of ${first.id}`);
}
