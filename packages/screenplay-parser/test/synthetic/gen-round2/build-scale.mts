/**
 * Scale family.
 *
 *   t-feature-120-pages   a feature-length spec, about 115 scenes and 25 speakers   fountain, fdx, pdf, txt
 *
 * Run the checker with --time on it: the parse time it prints is the parser's
 * own stats.parseMs on this machine, for this run — a measurement, never a
 * threshold.
 */
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { renderTextToPdf } from '../../tools/render-pdf.js';
import { paginate, pagesToText, toFdx, toFountain } from '../gen-i-o/layout.js';
import { checkPrinted, report, sceneTruth, writeTruth, type TruthFile } from './lib/truth.js';
import { T_SCENES, T_TITLE } from './script-t.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

export const ids = ['t-feature-120-pages'];

export async function build(only: Set<string> | null): Promise<void> {
  if (only !== null && !only.has('t-feature-120-pages')) return;
  const id = 't-feature-120-pages';
  const dir = path.join(ROOT, id);
  await mkdir(dir, { recursive: true });
  const blocks = T_SCENES.flatMap((s) => s.blocks);
  const pages = paginate(blocks, { linesPerPage: 55, pageNumbers: 'top-right' });
  const text = pagesToText(pages);
  await writeFile(path.join(dir, 'script.txt'), text);
  await renderTextToPdf(text, path.join(dir, 'script.pdf'));
  await writeFile(path.join(dir, 'script.fountain'), toFountain(T_TITLE, blocks));
  await writeFile(path.join(dir, 'script.fdx'), toFdx(blocks));
  const scenes = T_SCENES.map(sceneTruth);
  // The single take's length is measured from the pagination, never claimed:
  // the pages a prefix of the script fills, with and without that scene.
  const take = T_SCENES.findIndex((s) => s.heading === 'INT. ROSHAN EMPORIUM - GRAND SALE - DAY');
  if (take < 0 || T_SCENES.filter((s) => s.heading === 'INT. ROSHAN EMPORIUM - GRAND SALE - DAY').length !== 1) {
    throw new Error('t: the single-take scene must appear exactly once');
  }
  const pagesThrough = (n: number): number => paginate(T_SCENES.slice(0, n).flatMap((s) => s.blocks), { linesPerPage: 55, pageNumbers: 'top-right' }).length;
  const takePages = pagesThrough(take + 1) - pagesThrough(take) + 1;
  const floor = scenes.filter((s) => s.heading === 'INT. ROSHAN EMPORIUM - SHOP FLOOR - DAY').length;
  const truth: TruthFile = {
    id, kind: 'feature-length spec at scale (about 120 pages)', screenplay: true, formats: ['fountain', 'fdx', 'pdf', 'txt'],
    notes: `THE EMPORIUM: a feature-length spec at scale — ${scenes.length} scenes on ${pages.length} pages, ${new Set(scenes.flatMap((s) => s.speakers)).size} ` +
      'speakers, in an invented department store. Built like o-stress-feature: hand-placed trap scenes among filler ' +
      'scenes assembled from a fixed line pool by a SEEDED generator (gen-round2/script-t.ts), each row naming its own ' +
      `speakers, so the truth is the authored running order. Traps at scale: (1) \`INT. ROSHAN EMPORIUM - SHOP FLOOR - DAY\` ` +
      `${floor} times, never twice in a row by construction except where the filler lands so. (2) a six-scene CONTINUOUS chain ` +
      `through the building (stairs, landing, lift, bridal floor, fitting room, roof). (3) a single-take GRAND SALE scene ` +
      `printed across ${takePages} pages, seven speakers, long speeches. (4) NARGIS cued with six different extensions in one scene: ` +
      '(V.O.), (O.S.), (CONT\'D), (ON PHONE), (INTO MIC), (PRE-LAP) — one person. (5) long speeches throughout, broken ' +
      'across pages with (MORE) and NAME (CONT\'D). Every scene opens with an action line saying what each of its speakers ' +
      'is wearing, so the costume continuity a breakdown needs is on the page in every scene. Parse ' +
      'time is printed by `check.mts --time` and is a measurement on the machine that ran it, not a limit.',
    scenes,
  };
  await writeTruth(ROOT, truth);
  report(id, checkPrinted(truth, text), `${scenes.length} scenes, ${pages.length} pages`);
}
