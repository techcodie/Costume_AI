/**
 * Family zy: a wordless fashion film (script-zy.ts) in the four claimed formats.
 *
 *   zy-wordless-fashion-film     US Letter, 55 rows, the corpus renderer; + fountain, fdx, txt
 *   zy2-fashion-film-closing-vo  the same film with one closing voice-over line, as an ad film ends
 *
 * Nothing here reads the parser. The truth is the authored scenes: none of
 * zy's has a speaker, and zy2's last scene has one.
 */
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { renderTextToPdf } from '../../tools/render-pdf.js';
import { d as speech, paginate, pagesToText, toFdx, toFountain, type Block } from '../gen-i-o/layout.js';
import type { AuthoredScene } from '../gen-i-o/model.js';
import { checkPrinted, report, sceneTruth, writeTruth, type TruthFile } from './lib/truth.js';
import { ZY_END, ZY_SCENES, ZY_TITLE } from './script-zy.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

export const ids = ['zy-wordless-fashion-film', 'zy2-fashion-film-closing-vo'];

/** The SUPER that closes the film, found by its text: exactly one block carries it. */
const isSuper = (b: Block): boolean => b.kind === 'action' && b.text.startsWith('SUPER:');

/** zy's scenes with a narrator's line spoken over the last scene, just before the SUPER. */
function withClosingVo(): AuthoredScene[] {
  const owners = ZY_SCENES.filter((s) => s.blocks.some(isSuper));
  const last = owners[0];
  if (owners.length !== 1 || last === undefined) throw new Error('zy2: expected exactly one scene with the SUPER');
  return ZY_SCENES.map((s) =>
    s !== last
      ? s
      : {
          ...s,
          blocks: s.blocks.flatMap((b) =>
            isSuper(b) ? [speech('NARRATOR (V.O.)', 'Seven threads. One monsoon. Every one of them by hand.'), b] : [b],
          ),
        },
  );
}

export async function build(only: Set<string> | null): Promise<void> {
  if (only === null || only.has('zy-wordless-fashion-film')) await buildZy();
  if (only === null || only.has('zy2-fashion-film-closing-vo')) await buildZy2();
}

async function buildZy2(): Promise<void> {
  const authored = withClosingVo();
  const blocks = [...authored.flatMap((s) => s.blocks), ZY_END];
  const scenes = authored.map(sceneTruth);
  const spoken = scenes.filter((s) => s.speakers.length > 0).length;
  if (spoken !== 1) throw new Error(`zy2: expected one scene with a speaker, found ${spoken}`);
  const pages = paginate(blocks, { linesPerPage: 55, pageNumbers: 'top-right' });
  const text = pagesToText(pages);
  const dir = path.join(ROOT, 'zy2-fashion-film-closing-vo');
  await mkdir(dir, { recursive: true });
  await writeFile(path.join(dir, 'script.txt'), text);
  await renderTextToPdf(text, path.join(dir, 'script.pdf'));
  await writeFile(path.join(dir, 'script.fountain'), toFountain(ZY_TITLE, blocks));
  await writeFile(path.join(dir, 'script.fdx'), toFdx(blocks));
  const t: TruthFile = {
    id: 'zy2-fashion-film-closing-vo',
    kind: 'fashion film with one closing voice-over line, screenplay format',
    screenplay: true,
    formats: ['fountain', 'fdx', 'pdf', 'txt'],
    notes:
      `The ${scenes.length} scenes of zy-wordless-fashion-film with ONE line of dialogue: a narrator speaks over the last ` +
      'scene, `NARRATOR (V.O.)` in the cue column, just before the SUPER. That is the shape of an ad film that is all ' +
      `picture until its closing line: ${spoken} scene of ${scenes.length} has a cue. The narrator is listed as the last ` +
      "scene's speaker, as printed without the extension, like every (V.O.) cue in this set. Nothing else changes from zy.",
    scenes,
  };
  await writeTruth(ROOT, t);
  report(t.id, checkPrinted(t, text), `${scenes.length} scenes, ${pages.length} Letter pages, ${spoken} scene with a speaker`);
}

async function buildZy(): Promise<void> {
  const blocks = [...ZY_SCENES.flatMap((s) => s.blocks), ZY_END];
  const scenes = ZY_SCENES.map(sceneTruth);
  if (scenes.some((s) => s.speakers.length > 0)) throw new Error('zy: a wordless film has a speaker');
  const pages = paginate(blocks, { linesPerPage: 55, pageNumbers: 'top-right' });
  const text = pagesToText(pages);
  const d = path.join(ROOT, 'zy-wordless-fashion-film');
  await mkdir(d, { recursive: true });
  await writeFile(path.join(d, 'script.txt'), text);
  await renderTextToPdf(text, path.join(d, 'script.pdf'));
  await writeFile(path.join(d, 'script.fountain'), toFountain(ZY_TITLE, blocks));
  await writeFile(path.join(d, 'script.fdx'), toFdx(blocks));
  const t: TruthFile = {
    id: 'zy-wordless-fashion-film',
    kind: 'fashion film with no dialogue, screenplay format',
    screenplay: true,
    formats: ['fountain', 'fdx', 'pdf', 'txt'],
    notes:
      `SAAT DHAAGE: a fashion film of ${scenes.length} scenes on ${pages.length} pages in standard screenplay layout ` +
      '(sluglines, action, one SUPER at the end, FADE OUT.) with NO DIALOGUE AT ALL: one model in eight looks across ' +
      'an invented city in the rain, every look described in the action. There is no character cue anywhere, so every ' +
      'scene\'s speakers are none and the roster is empty. Every slugline begins INT. or EXT. on its own line, so the ' +
      'scenes are not in question: a script with no dialogue is still a script, and for a costume breakdown a wordless ' +
      'film is all costume. The SUPER is on-screen text, not a speaker.',
    scenes,
  };
  await writeTruth(ROOT, t);
  report(t.id, checkPrinted(t, text), `${scenes.length} scenes, ${pages.length} Letter pages, no dialogue`);
}
