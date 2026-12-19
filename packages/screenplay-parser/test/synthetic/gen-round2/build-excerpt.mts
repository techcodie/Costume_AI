/**
 * Family t, excerpted: three consecutive scenes of the feature in script-t.ts
 * — the scene before the single-take GRAND SALE, the take itself, and the
 * scene after — as a sequence is sent on its own to a department, or as a
 * short film built around one long scene is written.
 *
 *   t2-feature-excerpt-long-take   the scene before the take, the take, the scene after
 *   t3-feature-excerpt-two-scenes  the take and the scene after it
 *   t4-feature-excerpt-one-scene   the take alone: one scene, sent on its own
 *
 * Both in fountain, fdx, pdf and txt; US Letter, 55 rows, the corpus renderer.
 *
 * The notes give the page count and the pages per scene, measured from the
 * pagination here. Nothing in this file reads the parser.
 */
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { renderTextToPdf } from '../../tools/render-pdf.js';
import { paginate, pagesToText, toFdx, toFountain } from '../gen-i-o/layout.js';
import { checkPrinted, report, sceneTruth, writeTruth, type TruthFile } from './lib/truth.js';
import type { AuthoredScene } from '../gen-i-o/model.js';
import { T_SCENES, T_TITLE } from './script-t.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

export const ids = ['t2-feature-excerpt-long-take', 't3-feature-excerpt-two-scenes', 't4-feature-excerpt-one-scene'];

const TAKE = 'INT. ROSHAN EMPORIUM - GRAND SALE - DAY';

export async function build(only: Set<string> | null): Promise<void> {
  const take = T_SCENES.findIndex((s) => s.heading === TAKE);
  if (take < 1 || take + 1 >= T_SCENES.length) throw new Error('t2: the single take needs a scene before and after it');
  if (only === null || only.has('t2-feature-excerpt-long-take')) {
    await excerptOf('t2-feature-excerpt-long-take', T_SCENES.slice(take - 1, take + 2),
      'the scene before the single take, the single take, and the scene after');
  }
  if (only === null || only.has('t3-feature-excerpt-two-scenes')) {
    await excerptOf('t3-feature-excerpt-two-scenes', T_SCENES.slice(take, take + 2), 'the single take and the scene after it');
  }
  if (only === null || only.has('t4-feature-excerpt-one-scene')) {
    await excerptOf('t4-feature-excerpt-one-scene', T_SCENES.slice(take, take + 1), 'the single take alone',
      ' One scene sent on its own is the smallest excerpt there is, and src/layout/cleanup.ts records that users ' +
      'upload single scenes and excerpts constantly.');
  }
}

async function excerptOf(id: string, excerpt: AuthoredScene[], which: string, extra = ''): Promise<void> {
  const n = excerpt.length;
  const sc = (k: number): string => (k === 1 ? 'scene' : 'scenes');
  const blocks = excerpt.flatMap((s) => s.blocks);
  const pages = paginate(blocks, { linesPerPage: 55, pageNumbers: 'top-right' });
  const text = pagesToText(pages);
  const scenes = excerpt.map(sceneTruth);
  // Pages each scene is printed across. Each scene has exactly one heading
  // row, so the k-th heading row met in page order is scene k's: a scene
  // starts on that page and ends where the next heading is, or on the page
  // before it when that heading is the first thing on its page.
  const starts: { page: number; firstOnPage: boolean }[] = [];
  pages.forEach((rows, p) => {
    const firstContent = rows.findIndex((r) => r.trim() !== '' && !/^\d+\.$/.test(r.trim()));
    rows.forEach((row, r) => {
      const next = excerpt[starts.length];
      if (next !== undefined && row.trim() === next.heading) starts.push({ page: p + 1, firstOnPage: r === firstContent });
    });
  });
  if (starts.length !== excerpt.length) throw new Error(`${id}: found ${starts.length} of ${excerpt.length} heading rows`);
  const spans = starts.map((s, i) => {
    const next = starts[i + 1];
    const end = next === undefined ? pages.length : next.firstOnPage ? next.page - 1 : next.page;
    return end - s.page + 1;
  });
  const perScene = (pages.length / scenes.length).toFixed(2);

  const d = path.join(ROOT, id);
  await mkdir(d, { recursive: true });
  await writeFile(path.join(d, 'script.txt'), text);
  await renderTextToPdf(text, path.join(d, 'script.pdf'));
  await writeFile(path.join(d, 'script.fountain'), toFountain(T_TITLE, blocks));
  await writeFile(path.join(d, 'script.fdx'), toFdx(blocks));
  const t: TruthFile = {
    id,
    kind: `feature excerpt: ${n} ${sc(n)} including a long single take`,
    screenplay: true,
    formats: ['fountain', 'fdx', 'pdf', 'txt'],
    notes:
      `${n === 1 ? 'One scene' : `${n} consecutive scenes`} of t-feature-120-pages (gen-round2/script-t.ts), laid out from page 1 like ` +
      `it: ${which} (${TAKE}). ${scenes.length} ${sc(scenes.length)} on ${pages.length} ` +
      `pages, so ${perScene} pages a scene on average; the ${sc(n)} ${n === 1 ? 'is' : 'are'} printed across ${spans.join(', ')} pages ` +
      '(a page two scenes share counts for both). Every scene opens with a normal slugline, and every one has ' +
      'speakers. Long scenes are what a sequence excerpt, a chamber piece or a dialogue-driven short is made of: a ' +
      'script with few scenes for its length is still a script, and each of its sluglines still starts a scene. The ' +
      'Fountain twin carries the feature\'s title page; the FDX, text and PDF do not.' + extra,
    scenes,
  };
  await writeTruth(ROOT, t);
  report(t.id, checkPrinted(t, text), `${scenes.length} scenes, ${pages.length} Letter pages, ${perScene} pages a scene; spans ${spans.join(', ')}`);
}
