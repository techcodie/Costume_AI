/**
 * Family w, continued: THE HEM (script-w2.ts), laid out ONE SCENE PER PAGE.
 *
 *   w2-scene-per-page-bookends   four scenes on four US Letter pages; the story returns to one room
 *
 * Each scene is paginated on its own and starts a new page, with the page
 * number top right from page 2 as everywhere else in this set. pdf and txt.
 * Nothing here reads the parser.
 */
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { renderTextToPdf } from '../../tools/render-pdf.js';
import { COL, paginate, pagesToText } from '../gen-i-o/layout.js';
import { checkPrinted, report, sceneTruth, writeTruth, type TruthFile } from './lib/truth.js';
import { W2_FITTING_ROOM, W2_SCENES } from './script-w2.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

const ID = 'w2-scene-per-page-bookends';
export const ids = [ID];

export async function build(only: Set<string> | null): Promise<void> {
  if (only !== null && !only.has(ID)) return;
  const bodies = W2_SCENES.map((s, i) => {
    const pages = paginate(s.blocks, { linesPerPage: 55, pageNumbers: 'none' });
    const only1 = pages[0];
    if (pages.length !== 1 || only1 === undefined) throw new Error(`${ID}: scene ${i + 1} does not fit on one page`);
    return only1;
  });
  // The page number sits top right from page 2, as paginate() prints it.
  const pages = bodies.map((rows, i) => (i === 0 ? ['', '', ...rows] : [`${' '.repeat(COL.pageNo)}${i + 1}.`, '', ...rows]));
  const text = pagesToText(pages);

  // Where the twice-printed slugline lands, by page, and how full the pages are.
  const printed = (rows: string[]): string[] => rows.map((r) => r.trim()).filter((r) => r !== '');
  const repeatPages = pages.flatMap((rows, i) => (printed(rows).includes(W2_FITTING_ROOM) ? [i + 1] : []));
  const firstUnderNumber = pages.every((rows, i) => !repeatPages.includes(i + 1) || printed(rows)[1] === W2_FITTING_ROOM);
  if (repeatPages.length !== 2 || !firstUnderNumber) {
    throw new Error(`${ID}: the fitting room should head two pages, under the page number; got pages ${repeatPages.join(', ')}`);
  }
  const fewest = Math.min(...pages.map((rows) => printed(rows).length));

  const dir = path.join(ROOT, ID);
  await mkdir(dir, { recursive: true });
  await writeFile(path.join(dir, 'script.txt'), text);
  await renderTextToPdf(text, path.join(dir, 'script.pdf'));
  const scenes = W2_SCENES.map(sceneTruth);
  const t: TruthFile = {
    id: ID,
    kind: 'short film, one scene per page, a room the story returns to',
    screenplay: true,
    formats: ['pdf', 'txt'],
    notes:
      `THE HEM (gen-round2/script-w2.ts): ${scenes.length} scenes of an invented short, each starting a NEW PAGE, so ` +
      `${pages.length} US Letter pages with one scene each and at least ${fewest} printed lines a page. The story ` +
      `returns to the tailor's fitting room, so \`${W2_FITTING_ROOM}\` is printed twice, word for word, as the first ` +
      `line under the page number on pages ${repeatPages.join(' and ')}. A short that comes back to a room is ordinary, ` +
      'and so is a scene that fills its page. CONVENTION ASSUMED, NOT CONFIRMED: that writers outside multi-camera ' +
      'television (u-multicam-sitcom) also start every scene on a new page. Each slugline starts a scene whatever the ' +
      'layout, so the truth is the four authored scenes.',
    scenes,
  };
  await writeTruth(ROOT, t);
  report(ID, checkPrinted(t, text), `${scenes.length} scenes on ${pages.length} pages; the repeated slugline heads pages ${repeatPages.join(', ')}`);
}
