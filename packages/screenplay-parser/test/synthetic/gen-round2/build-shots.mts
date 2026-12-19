/**
 * Family w, continued: POLAROID FORTY (script-w3.ts), a short whose scenes are
 * full of SHOT HEADINGS — capitals at the action margin, on a line of their
 * own, where a slugline would sit — none of which starts a scene.
 *
 *   w3-shot-headings   five scenes, US Letter, 55 rows, the corpus renderer; + fountain, fdx, txt
 *
 * In the fdx every shot heading is a Shot paragraph, as Final Draft types one;
 * in the Fountain file it is a forced action line, as toFountain() writes any
 * line in capitals. Nothing here reads the parser.
 */
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { renderTextToPdf } from '../../tools/render-pdf.js';
import { paginate, pagesToText, toFdx, toFountain, type Block } from '../gen-i-o/layout.js';
import { checkPrinted, report, sceneTruth, writeTruth, type TruthFile } from './lib/truth.js';
import { W3_END, W3_SCENES, W3_SHOTS, W3_TITLE } from './script-w3.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

const ID = 'w3-shot-headings';
export const ids = [ID];

/** A paragraph in capitals. In this script that is a shot heading and nothing else; the build checks it. */
const isCaps = (s: string): boolean => s === s.toUpperCase() && /[A-Z]/.test(s);

export async function build(only: Set<string> | null): Promise<void> {
  if (only !== null && !only.has(ID)) return;
  const blocks: Block[] = [...W3_SCENES.flatMap((s) => s.blocks), W3_END];

  // Every action paragraph in capitals is a declared shot heading, and every declared one is printed.
  const capsLines = blocks.flatMap((b) => (b.kind === 'action' ? b.text.split('\n').filter(isCaps) : []));
  const undeclared = capsLines.filter((l) => !W3_SHOTS.has(l));
  const unused = [...W3_SHOTS].filter((s) => !capsLines.includes(s));
  if (undeclared.length > 0 || unused.length > 0) {
    throw new Error(`${ID}: capitals not declared as shots [${undeclared.join(', ')}], declared and unused [${unused.join(', ')}]`);
  }
  const unsafe = [...W3_SHOTS].filter((s) => /[&<>"]/.test(s));
  if (unsafe.length > 0) throw new Error(`${ID}: shot text needs XML escaping, which this build does not do: ${unsafe.join(', ')}`);

  const pages = paginate(blocks, { linesPerPage: 55, pageNumbers: 'top-right' });
  const text = pagesToText(pages);

  // Final Draft types a shot heading as a Shot paragraph: retype each one, found by its text.
  let fdx = toFdx(blocks);
  let retyped = 0;
  for (const s of W3_SHOTS) {
    const parts = fdx.split(`<Paragraph Type="Action">\n      <Text>${s}</Text>`);
    retyped += parts.length - 1;
    fdx = parts.join(`<Paragraph Type="Shot">\n      <Text>${s}</Text>`);
  }
  if (retyped !== capsLines.length) throw new Error(`${ID}: retyped ${retyped} Shot paragraphs for ${capsLines.length} shot lines`);

  const dir = path.join(ROOT, ID);
  await mkdir(dir, { recursive: true });
  await writeFile(path.join(dir, 'script.txt'), text);
  await renderTextToPdf(text, path.join(dir, 'script.pdf'));
  await writeFile(path.join(dir, 'script.fountain'), toFountain(W3_TITLE, blocks));
  await writeFile(path.join(dir, 'script.fdx'), fdx);

  const scenes = W3_SCENES.map(sceneTruth);
  const t: TruthFile = {
    id: ID,
    kind: 'short film, master scenes with shot headings inside them',
    screenplay: true,
    formats: ['fountain', 'fdx', 'pdf', 'txt'],
    notes:
      `POLAROID FORTY (gen-round2/script-w3.ts): ${scenes.length} scenes of an invented short on ${pages.length} US ` +
      `Letter pages, set in a film's costume department, with ${capsLines.length} SHOT HEADINGS among them ` +
      `(${W3_SHOTS.size} distinct): CLOSE ON, INSERT -, a POV, ANGLE ON, EXTREME CLOSE UP -, WIDE ON, ON <something>, ` +
      'and the markers BACK TO SCENE and LATER. Each is typed in capitals at the action margin on a line of its own, ' +
      'where a slugline would sit, and each is a camera direction INSIDE the scene: none starts a scene, none is a ' +
      "speaker, and a close-up of a costume is the costume department's reason to read one. In the fdx they are Shot " +
      'paragraphs, as Final Draft types them; in the Fountain file, forced action. Scene 4 is headed ' +
      '`INT. HAVELI SET - BRIDAL ROOM - MOMENTS LATER`: a full slugline, so a new scene, even though `MOMENTS LATER` ' +
      'on its own line is a marker. The truth is the five authored scenes.',
    scenes,
  };
  await writeTruth(ROOT, t);
  report(ID, checkPrinted(t, text), `${scenes.length} scenes on ${pages.length} pages, ${capsLines.length} shot headings`);
}
