/**
 * Family x, continued: sluglines typed WITHOUT `INT.` or `EXT.` — the location
 * and the time of day and nothing else, as in `KESARBAGH LANE - DAY`. The
 * script is family s (script-s.ts) with that one change, so any difference
 * from s-paper-letter is the heading convention.
 *
 *   x3-bare-sluglines-recurring  all eight scenes; one heading is printed twice (scenes 4 and 8)
 *   x4-bare-sluglines-unique     less every scene whose heading was already printed, so none is printed twice
 *
 * pdf and txt, US Letter, 55 rows, the corpus renderer. Nothing here reads the
 * parser; the truth is the authored scenes with the same headings as printed.
 */
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { renderTextToPdf } from '../../tools/render-pdf.js';
import { paginate, pagesToText, type Block } from '../gen-i-o/layout.js';
import type { AuthoredScene } from '../gen-i-o/model.js';
import { checkPrinted, report, sceneTruth, writeTruth, type TruthFile } from './lib/truth.js';
import { S_SCENES } from './script-s.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

export const ids = ['x3-bare-sluglines-recurring', 'x4-bare-sluglines-unique'];

const RE_INT_EXT = /^(?:INT|EXT)\.\s+/;

function bare(scene: AuthoredScene): AuthoredScene {
  if (scene.heading === null || !RE_INT_EXT.test(scene.heading)) throw new Error(`x3: "${scene.heading}" has no INT./EXT. to drop`);
  const heading = scene.heading.replace(RE_INT_EXT, '');
  const headings = scene.blocks.filter((b) => b.kind === 'heading');
  if (headings.length !== 1) throw new Error(`x3: expected one heading block in "${scene.heading}"`);
  return {
    ...scene,
    heading,
    blocks: scene.blocks.map((b): Block => (b.kind === 'heading' ? { kind: 'heading', text: heading } : b)),
  };
}

export async function build(only: Set<string> | null): Promise<void> {
  const all = S_SCENES.map(bare);
  const repeated = (scenes: AuthoredScene[]): string[] => {
    const seen = new Map<string, number>();
    for (const s of scenes) if (s.heading !== null) seen.set(s.heading, (seen.get(s.heading) ?? 0) + 1);
    return [...seen].filter(([, n]) => n >= 2).map(([h]) => h);
  };
  // The unique variant drops every scene whose heading was already printed.
  const firstSeen = new Set<string>();
  const unique = all.filter((s) => {
    if (s.heading === null || firstSeen.has(s.heading)) return false;
    firstSeen.add(s.heading);
    return true;
  });
  const variants: { id: string; scenes: AuthoredScene[]; which: string }[] = [
    { id: 'x3-bare-sluglines-recurring', scenes: all, which: 'all eight scenes of s-paper-letter' },
    { id: 'x4-bare-sluglines-unique', scenes: unique, which: `s-paper-letter less every scene whose heading was already printed (${all.length - unique.length} scene)` },
  ];
  for (const v of variants) {
    if (only !== null && !only.has(v.id)) continue;
    const twice = repeated(v.scenes);
    if (v.id.endsWith('-recurring') ? twice.length === 0 : twice.length > 0) {
      throw new Error(`${v.id}: repeated headings [${twice.join(', ')}] do not match the variant`);
    }
    const blocks = v.scenes.flatMap((s) => s.blocks);
    const pages = paginate(blocks, { linesPerPage: 55, pageNumbers: 'top-right' });
    const text = pagesToText(pages);
    const dir = path.join(ROOT, v.id);
    await mkdir(dir, { recursive: true });
    await writeFile(path.join(dir, 'script.txt'), text);
    await renderTextToPdf(text, path.join(dir, 'script.pdf'));
    const scenes = v.scenes.map(sceneTruth);
    const t: TruthFile = {
      id: v.id,
      kind: 'drama spec, costume-hire house, sluglines without INT./EXT.',
      screenplay: true,
      formats: ['pdf', 'txt'],
      notes:
        `THE LAST FITTING (gen-round2/script-s.ts), ${v.which}: ${scenes.length} scenes on ${pages.length} US Letter ` +
        'pages, with every slugline typed WITHOUT its INT. or EXT. (`KESARBAGH LANE - DAY`): the location and the time ' +
        'of day, at the action margin, in capitals, between blank lines. Everything else is s-paper-letter. ' +
        (twice.length > 0
          ? `One heading is printed twice (${twice.join('; ')}), as a story returns to a room. `
          : 'No heading is printed twice: every scene is in a different place, or the same place at a different time. ') +
        'CONVENTION ASSUMED, NOT CONFIRMED: that such lines are scene headings to the writer and the reader. The parser ' +
        'documents this style as its own (slug.custom.v1, confirmed by a heading that recurs), so the truth takes them as ' +
        'headings.',
      scenes,
    };
    await writeTruth(ROOT, t);
    report(t.id, checkPrinted(t, text), `${scenes.length} scenes, ${pages.length} Letter pages, ${twice.length} heading(s) printed twice`);
  }
}
