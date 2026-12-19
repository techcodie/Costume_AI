/**
 * Long-slugline family.
 *
 *   zu-long-sluglines   six scenes, five headings long enough to wrap   fountain, fdx, pdf, txt
 *
 * In the txt and pdf a heading longer than the 60-column line wraps the way
 * screenwriting software wraps it: at a word boundary, the rest on the next
 * row at the heading's own margin, no blank line between. The Fountain and FDX
 * hold each heading on one line, as typed. The build prints nothing about the
 * wrap point; script-zu.ts names it per scene and this file CHECKS each claim
 * against the wrap it actually produced.
 */
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { renderTextToPdf } from '../../tools/render-pdf.js';
import { paginate, pagesToText, raw, toFdx, toFountain, wrap, WIDTH, type Block } from '../gen-i-o/layout.js';
import { checkPrinted, report, sceneTruth, writeTruth, type TruthFile } from './lib/truth.js';
import { ZU_SCENES, ZU_TITLE } from './script-zu.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

export const ids = ['zu-long-sluglines'];

export async function build(only: Set<string> | null): Promise<void> {
  if (only !== null && !only.has('zu-long-sluglines')) return;
  const id = 'zu-long-sluglines';
  const dir = path.join(ROOT, id);
  await mkdir(dir, { recursive: true });
  const problems: string[] = [];

  // Printed blocks: a long heading becomes its wrapped rows, with the second blank line a heading gets.
  const printed: Block[] = ZU_SCENES.flatMap((s, i) => s.blocks.map((b): Block => {
    if (b.kind !== 'heading' || b.text.length <= WIDTH.action) return b;
    const rows = wrap(b.text, WIDTH.action);
    // The trap names the words that land on the second row; check it rather than trust it.
    const second = rows.slice(1).join(' ');
    if (s.trap === undefined || !s.trap.includes(second)) problems.push(`scene ${i + 1}: trap does not name its second row "${second}"`);
    return raw(i === 0 ? rows : ['', ...rows]);
  }));
  const pages = paginate(printed, { linesPerPage: 55, pageNumbers: 'top-right' });
  const text = pagesToText(pages);
  await writeFile(path.join(dir, 'script.txt'), text);
  await renderTextToPdf(text, path.join(dir, 'script.pdf'));
  const blocks = ZU_SCENES.flatMap((s) => s.blocks);
  await writeFile(path.join(dir, 'script.fountain'), toFountain(ZU_TITLE, blocks));
  await writeFile(path.join(dir, 'script.fdx'), toFdx(blocks));
  const truth: TruthFile = {
    id, kind: 'drama spec with long sluglines that wrap', screenplay: true, formats: ['fountain', 'fdx', 'pdf', 'txt'],
    notes: 'THE SANGEET: a wedding designer\'s long day in six scenes. Five headings are longer than the 60-column line ' +
      'and WRAP in the txt and pdf as screenwriting software wraps them: at a word, the rest on the next row at the ' +
      'heading margin, in capitals, with no blank line between. On every one of the five the second row carries the ' +
      'time of day (EARLY MORNING, DAY, AFTERNOON, CONTINUOUS, NIGHT) — the part of a heading a costume breakdown ' +
      'leans on. The truth heading is the whole heading. One short heading is the control. Fountain and FDX hold ' +
      'each heading on one line, as typed.',
    scenes: ZU_SCENES.map(sceneTruth),
  };
  await writeTruth(ROOT, truth);
  // checkPrinted looks for each heading on one line; the wrapped ones are checked above instead.
  const unwrapped = checkPrinted({ ...truth, scenes: truth.scenes.filter((s) => (s.heading ?? '').length <= WIDTH.action) }, text);
  report(id, [...problems, ...unwrapped], `${ZU_SCENES.length} scenes, ${pages.length} pages`);
}
