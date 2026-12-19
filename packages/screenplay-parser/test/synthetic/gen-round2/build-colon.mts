/**
 * Family y: the family-s script with every speech typed on the speaker's own
 * line after a colon — `FIPEBUF: Forty-two outfits by Friday.` — flush left,
 * as some television scripts and dialogue sheets type it, instead of under an
 * indented cue.
 *
 *   y-colon-dialogue   txt and pdf, US Letter, Courier 12, 55 rows, page numbers top right
 *
 * Nothing here reads the parser. The scenes and sluglines are s-paper-letter's;
 * the truth's speakers are the names before each colon.
 */
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { renderTextToPdf } from '../../tools/render-pdf.js';
import { a, paginate, pagesToText, type Block } from '../gen-i-o/layout.js';
import { checkPrinted, report, sceneTruth, writeTruth } from './lib/truth.js';
import { S_SCENES } from './script-s.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

export const ids = ['y-colon-dialogue'];

/** A speech as one action paragraph: the cue as printed, a colon, then the speech with any parenthetical inline. */
function colonLine(b: Block): Block {
  if (b.kind !== 'dialogue') return b;
  const cue = b.ext === null ? b.cue : `${b.cue} (${b.ext})`;
  const speech = b.parts.map((p) => (typeof p === 'string' ? p : p.paren)).join(' ');
  return a(`${cue}: ${speech}`);
}

export async function build(only: Set<string> | null): Promise<void> {
  if (only !== null && !only.has('y-colon-dialogue')) return;
  const blocks = S_SCENES.flatMap((s) => s.blocks).map(colonLine);
  const scenes = S_SCENES.map(sceneTruth);
  const pages = paginate(blocks, { linesPerPage: 55, pageNumbers: 'top-right' });
  const text = pagesToText(pages);
  const speeches = S_SCENES.flatMap((s) => s.blocks).filter((b) => b.kind === 'dialogue').length;
  const typed = blocks.filter((b) => b.kind === 'action' && /^[A-Z][A-Z .()']*: /.test(b.text)).length;
  if (typed !== speeches) throw new Error(`y: ${speeches} speeches authored but ${typed} typed as NAME: speech`);
  const d = path.join(ROOT, 'y-colon-dialogue');
  await mkdir(d, { recursive: true });
  await writeFile(path.join(d, 'script.txt'), text);
  await renderTextToPdf(text, path.join(d, 'script.pdf'));
  const t = {
    id: 'y-colon-dialogue',
    kind: 'drama spec, costume-hire house (dialogue typed NAME: speech)',
    screenplay: true,
    formats: ['pdf', 'txt'] as ('pdf' | 'txt')[],
    notes:
      'THE LAST FITTING, the script of s-paper-letter (gen-round2/script-s.ts), with its eight sluglines and its action ' +
      `exactly as there, but every one of its ${speeches} speeches typed FLUSH LEFT on one paragraph as \`NAME: speech\` ` +
      '(a parenthetical inline after the colon, an extension before it: `AD (V.O.): ...`), a layout some ' +
      'television scripts and dialogue sheets use, instead of an indented cue. Nothing on the page is indented. The ' +
      'scenes are not in question: every slugline begins INT. or EXT. on a line of its own. The speakers listed are ' +
      'the names before the colons, extension removed. Whether a `NAME:` at the start of a paragraph is a cue is a ' +
      'convention question the README does not settle (it says speakers are cues); the scene count is not.',
    scenes,
  };
  await writeTruth(ROOT, t);
  report(t.id, checkPrinted(t, text), `${scenes.length} scenes, ${speeches} colon speeches, ${pages.length} Letter pages`);
}
