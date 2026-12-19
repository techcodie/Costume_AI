/**
 * Family x, continued: family s (script-s.ts) with a SCENE NUMBER typed in
 * front of every slugline, the way Indian production scripts number scenes
 * in the body of the page — the keyword, the number, a dash, then the
 * slugline unchanged: `SC. 3 - INT. KESARBAGH COSTUME HOUSE - DAY`.
 *
 *   x7-sc-dot-scene-numbers     `SC. 3 - INT. ...`        the keyword abbreviated
 *   x8-scene-no-scene-numbers   `SCENE NO. 3 - INT. ...`  the keyword with NO.
 *   x9-scene-keyword-control    `SCENE 3 - INT. ...`      the keyword in full: the control
 *
 * Only the prefix differs between the three, so a difference between them is
 * the prefix and nothing else. Two more print the number another way:
 *
 *   x10-scene-number-own-line      `SCENE 3` on a line of its own, directly above the slugline
 *   x11-episode-dot-scene-numbers  `SCENE 5.3 - INT. ...`, the episode and the scene
 *
 * pdf and txt, US Letter, 55 rows, the corpus renderer. Nothing here reads
 * the parser.
 */
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { renderTextToPdf } from '../../tools/render-pdf.js';
import { h, paginate, pagesToText, pre, type Block } from '../gen-i-o/layout.js';
import type { AuthoredScene } from '../gen-i-o/model.js';
import { checkPrinted, report, sceneTruth, writeTruth, type TruthFile } from './lib/truth.js';
import { S_SCENES } from './script-s.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

const VARIANTS = [
  { id: 'x7-sc-dot-scene-numbers', keyword: 'SC.', what: 'the keyword abbreviated to SC.' },
  { id: 'x8-scene-no-scene-numbers', keyword: 'SCENE NO.', what: 'the keyword written SCENE NO.' },
  { id: 'x9-scene-keyword-control', keyword: 'SCENE', what: 'the keyword written in full, the control for x7 and x8' },
] as const;

/** The episode the x11 scenes belong to. */
const EPISODE = 5;

/** Two more ways to print the number: each says what the page shows and what the truth's number is. */
const MORE = [
  {
    id: 'x10-scene-number-own-line',
    what: '`SCENE n` typed on a line of its own directly above the slugline, with no blank line between',
    head: (n: number, slug: string): Block[] => [pre(`SCENE ${n}`), h(slug)],
    marker: (n: number): string => `SCENE ${n}`,
    number: (n: number): string => String(n),
    convention:
      'Round 1 prints this form once (j-indian-short-a4, scene 1), mixed with other forms; here every scene uses it, ' +
      'so the profile sees it consistently. The truth reads it as round 1 does: the number belongs to the slugline ' +
      'below it, and the line is not a scene of its own.',
  },
  {
    id: 'x11-episode-dot-scene-numbers',
    what: `the episode and the scene, \`SCENE ${EPISODE}.n - \`, as a series can number its scenes`,
    head: (n: number, slug: string): Block[] => [h(`SCENE ${EPISODE}.${n} - ${slug}`)],
    marker: (n: number): string => `SCENE ${EPISODE}.${n} - `,
    number: (n: number): string => `${EPISODE}.${n}`,
    convention:
      `CONVENTION ASSUMED, NOT CONFIRMED: that \`${EPISODE}.1\` is episode ${EPISODE}, scene 1. The truth records the ` +
      'number exactly as printed, as every truth here does, and keeps it out of the heading. Under any reading of ' +
      `the dot, the ${S_SCENES.length} scenes do not all share the number ${EPISODE}.`,
  },
] as const;

export const ids = [...VARIANTS.map((v) => v.id), ...MORE.map((v) => v.id)];

/** The scene with its number printed in front of the slugline; the truth keeps the slugline and the number apart. */
function numbered(scene: AuthoredScene, n: number, keyword: string): AuthoredScene {
  if (scene.heading === null) throw new Error(`x7: scene ${n} has no heading to number`);
  if (scene.number !== null) throw new Error(`x7: scene ${n} already has number ${scene.number}`);
  const headings = scene.blocks.filter((b) => b.kind === 'heading');
  if (headings.length !== 1) throw new Error(`x7: expected one heading block in "${scene.heading}"`);
  const printed = `${keyword} ${n} - ${scene.heading}`;
  return {
    ...scene,
    number: String(n),
    blocks: scene.blocks.map((b): Block => (b.kind === 'heading' ? { kind: 'heading', text: printed } : b)),
  };
}

export async function build(only: Set<string> | null): Promise<void> {
  for (const v of VARIANTS) {
    if (only !== null && !only.has(v.id)) continue;
    const authored = S_SCENES.map((s, i) => numbered(s, i + 1, v.keyword));
    const blocks = authored.flatMap((s) => s.blocks);
    const pages = paginate(blocks, { linesPerPage: 55, pageNumbers: 'top-right' });
    const text = pagesToText(pages);

    // Every slugline is printed with its prefix, at the action margin.
    const prefixed = text.split('\n').filter((l) => l.startsWith(`${v.keyword} `)).length;
    if (prefixed !== authored.length) throw new Error(`${v.id}: ${prefixed} prefixed sluglines printed for ${authored.length} scenes`);

    const dir = path.join(ROOT, v.id);
    await mkdir(dir, { recursive: true });
    await writeFile(path.join(dir, 'script.txt'), text);
    await renderTextToPdf(text, path.join(dir, 'script.pdf'));
    const scenes = authored.map(sceneTruth);
    const first = authored.find((s) => s.number === '1');
    if (first === undefined || first.heading === null) throw new Error(`${v.id}: no scene numbered 1`);
    const t: TruthFile = {
      id: v.id,
      kind: 'drama spec, costume-hire house, a scene number typed before every slugline',
      screenplay: true,
      formats: ['pdf', 'txt'],
      notes:
        `THE LAST FITTING (gen-round2/script-s.ts): the ${scenes.length} scenes of s-paper-letter on ${pages.length} US ` +
        `Letter pages, with a scene number typed in FRONT of every slugline, ${v.what}: \`${v.keyword} 1 - ` +
        `${first.heading}\`. Each slugline still begins its own line at the action margin and still ` +
        'carries INT. or EXT.; x7, x8 and x9 differ from one another only in that prefix. The truth reads each line ' +
        'as round 1 reads `Sc. 2` and `SC 4.` in j-indian-short-a4: a scene heading whose number is the one printed, ' +
        'with the keyword and the number kept out of the heading. CONVENTION NOT MEASURED: how often Indian scripts ' +
        'use each spelling of the keyword; the reading of the line is not in question.',
      scenes,
    };
    await writeTruth(ROOT, t);
    report(t.id, checkPrinted(t, text), `${scenes.length} scenes, ${pages.length} Letter pages, ${prefixed} sluglines numbered "${v.keyword} n -"`);
  }

  for (const v of MORE) {
    if (only !== null && !only.has(v.id)) continue;
    // The number is the scene's place in the authored script, carried with the scene from here on.
    const withNumbers = S_SCENES.map((s, i): { n: number; scene: AuthoredScene } => {
      const n = i + 1;
      if (s.heading === null || s.number !== null) throw new Error(`${v.id}: scene ${n} needs a heading and no number`);
      const slug = s.heading;
      const headings = s.blocks.filter((b) => b.kind === 'heading');
      if (headings.length !== 1) throw new Error(`${v.id}: expected one heading block in "${slug}"`);
      return { n, scene: { ...s, number: v.number(n), blocks: s.blocks.flatMap((b) => (b.kind === 'heading' ? v.head(n, slug) : [b])) } };
    });
    const authored = withNumbers.map((x) => x.scene);
    const blocks = authored.flatMap((s) => s.blocks);
    const pages = paginate(blocks, { linesPerPage: 55, pageNumbers: 'top-right' });
    const text = pagesToText(pages);

    // Each scene's number is printed once, at the start of a line at the action margin.
    const rows = text.split('\n');
    const unprinted = withNumbers.flatMap(({ n }) => {
      const m = v.marker(n);
      const hits = rows.filter((r) => (m.endsWith(' ') ? r.startsWith(m) : r === m)).length;
      return hits === 1 ? [] : [`${m.trim()} x${hits}`];
    });
    if (unprinted.length > 0) throw new Error(`${v.id}: numbers not printed exactly once: ${unprinted.join(', ')}`);

    const dir = path.join(ROOT, v.id);
    await mkdir(dir, { recursive: true });
    await writeFile(path.join(dir, 'script.txt'), text);
    await renderTextToPdf(text, path.join(dir, 'script.pdf'));
    const scenes = authored.map(sceneTruth);
    const t: TruthFile = {
      id: v.id,
      kind: 'drama spec, costume-hire house, every scene numbered in the body of the page',
      screenplay: true,
      formats: ['pdf', 'txt'],
      notes:
        `THE LAST FITTING (gen-round2/script-s.ts): the ${scenes.length} scenes of s-paper-letter on ${pages.length} US ` +
        `Letter pages, every scene numbered with ${v.what}. Each slugline is unchanged and still carries INT. or EXT. ` +
        v.convention,
      scenes,
    };
    await writeTruth(ROOT, t);
    report(t.id, checkPrinted(t, text), `${scenes.length} scenes, ${pages.length} Letter pages, every number printed once`);
  }
}
