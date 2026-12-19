/**
 * Family w: one short two-hander (script-w.ts) in the four claimed formats.
 *
 *   w-two-hander-short   US Letter, 55 rows, the corpus renderer; + fountain, fdx, txt
 *
 * The notes state, from the pages as laid out here, which cues are printed
 * among the first or last three lines of a page. That is a fact about the
 * document, worked out without the parser: a short script whose cast is two
 * people prints the same cue near the same page edge more than once.
 */
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { renderTextToPdf } from '../../tools/render-pdf.js';
import { paginate, pagesToText, toFdx, toFountain } from '../gen-i-o/layout.js';
import { checkPrinted, report, sceneTruth, writeTruth } from './lib/truth.js';
import { W_SCENES, W_TITLE } from './script-w.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

export const ids = ['w-two-hander-short'];

/** Rows within this many printed lines of a page's top or bottom count as "at the edge" in the notes. */
const EDGE_ROWS = 3;

export async function build(only: Set<string> | null): Promise<void> {
  if (only !== null && !only.has('w-two-hander-short')) return;
  const blocks = W_SCENES.flatMap((s) => s.blocks);
  const scenes = W_SCENES.map(sceneTruth);
  const pages = paginate(blocks, { linesPerPage: 55, pageNumbers: 'top-right' });
  const text = pagesToText(pages);

  // Which cue rows are printed near a page edge. A cue row is a row whose text,
  // trimmed, is a cue as the author typed it (name plus any extension).
  const cueRows = new Set(blocks.flatMap((b) => (b.kind === 'dialogue' ? [b.ext === null ? b.cue : `${b.cue} (${b.ext})`] : [])));
  const edges: string[] = [];
  pages.forEach((rows, i) => {
    const printed = rows.map((r) => r.trim()).filter((r) => r !== '' && !/^\d+\.$/.test(r));
    const top = printed.slice(0, EDGE_ROWS).filter((r) => cueRows.has(r));
    const bottom = printed.slice(-EDGE_ROWS).filter((r) => cueRows.has(r));
    if (top.length > 0) edges.push(`page ${i + 1} top: ${top.join(', ')}`);
    if (bottom.length > 0) edges.push(`page ${i + 1} bottom: ${bottom.join(', ')}`);
  });
  if (edges.length === 0) throw new Error('w: no cue is printed near a page edge, so the notes would claim nothing');

  const d = path.join(ROOT, 'w-two-hander-short');
  await mkdir(d, { recursive: true });
  await writeFile(path.join(d, 'script.txt'), text);
  await renderTextToPdf(text, path.join(d, 'script.pdf'));
  await writeFile(path.join(d, 'script.fountain'), toFountain(W_TITLE, blocks));
  await writeFile(path.join(d, 'script.fdx'), toFdx(blocks));
  const t = {
    id: 'w-two-hander-short',
    kind: 'short film, two-hander (bride and tailor)',
    screenplay: true,
    formats: ['fountain', 'fdx', 'pdf', 'txt'] as ('fountain' | 'fdx' | 'pdf' | 'txt')[],
    notes:
      `THE LAST BUTTON: a ${pages.length}-page short in which only two people speak, AMNA and MASTER FEBUP, in short ` +
      'alternating speeches, laid out like s-paper-letter (US Letter, Courier 12, 55 rows, page numbers top right from ' +
      'page 2, the corpus renderer). Because the cast is two people, the same cue is printed near a page edge on more ' +
      `than one page. Cues among the first or last ${EDGE_ROWS} printed lines of a page, page numbers aside: ` +
      `${edges.join('; ')}. A cue is a person, not a running header: removing one as page furniture takes that ` +
      'person out of the scene. Short films, ad films and web episodes are this length. The last scene has AMNA (V.O.) ' +
      'on the telephone: she speaks there and is not in the room. The Fountain and FDX twins have no pages.',
    scenes,
  };
  await writeTruth(ROOT, t);
  report(t.id, checkPrinted(t, text), `${scenes.length} scenes, ${pages.length} Letter pages; edge cues: ${edges.join('; ')}`);
}
