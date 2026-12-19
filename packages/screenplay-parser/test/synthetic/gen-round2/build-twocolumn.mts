/**
 * Family y, continued: the family-s script with every speech set as a row of
 * a borderless two-column table — the name in a left column, the speech
 * beside it in a right column starting on the SAME line — as a word
 * processor's table lays out a dialogue sheet. Sluglines and action run the
 * full width, as in s-paper-letter.
 *
 *   y2-two-column-dialogue   txt and pdf, US Letter, Courier 12, 55 rows, page numbers top right
 *
 * Nothing here reads the parser. The scenes and sluglines are s-paper-letter's;
 * the truth's speakers are the names in the left column.
 */
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { renderTextToPdf } from '../../tools/render-pdf.js';
import { cueText, paginate, pagesToText, raw, wrap, type Block } from '../gen-i-o/layout.js';
import { checkPrinted, checkTwins, report, sceneTruth, writeTruth, type TruthFile } from './lib/truth.js';
import { S_SCENES } from './script-s.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

const ID = 'y2-two-column-dialogue';
export const ids = [ID];

/** Where the speech column starts, and how wide it is, in Courier columns. */
const SPEECH_COL = 18;
const SPEECH_WIDTH = 40;

/** A speech as table rows: the name in the left column, the speech (and any parenthetical) in the right. */
function tableRows(b: Block): Block {
  if (b.kind !== 'dialogue') return b;
  const name = cueText(b);
  if (name.length > SPEECH_COL - 2) throw new Error(`${ID}: "${name}" does not fit the name column`);
  const speech = b.parts.flatMap((p) => wrap(typeof p === 'string' ? p : p.paren, SPEECH_WIDTH));
  const rows = speech.map((line, i) => (i === 0 ? name.padEnd(SPEECH_COL) : ' '.repeat(SPEECH_COL)) + line);
  return raw(rows);
}

export async function build(only: Set<string> | null): Promise<void> {
  if (only !== null && !only.has(ID)) return;
  const authored = S_SCENES.flatMap((s) => s.blocks);
  const blocks = authored.map(tableRows);
  const pages = paginate(blocks, { linesPerPage: 55, pageNumbers: 'top-right' });
  const text = pagesToText(pages);

  // Every speech starts on its name's row: count the rows that begin with a name and carry speech after it.
  const speeches = authored.filter((b) => b.kind === 'dialogue').length;
  const names = new Set(authored.flatMap((b) => (b.kind === 'dialogue' ? [cueText(b)] : [])));
  const nameRows = text.split('\n').filter((l) => {
    const left = l.slice(0, SPEECH_COL).trimEnd();
    return names.has(left) && l.length > SPEECH_COL && l.charAt(SPEECH_COL) !== ' ';
  }).length;
  if (nameRows !== speeches) throw new Error(`${ID}: ${speeches} speeches authored but ${nameRows} name rows printed`);

  const d = path.join(ROOT, ID);
  await mkdir(d, { recursive: true });
  await writeFile(path.join(d, 'script.txt'), text);
  await renderTextToPdf(text, path.join(d, 'script.pdf'));
  const scenes = S_SCENES.map(sceneTruth);
  const base: TruthFile = { id: 's-paper-letter', kind: '', screenplay: true, formats: [], notes: '', scenes };
  const t: TruthFile = {
    id: ID,
    kind: 'drama spec, costume-hire house (dialogue set as a two-column table)',
    screenplay: true,
    formats: ['pdf', 'txt'],
    notes:
      'THE LAST FITTING, the script of s-paper-letter (gen-round2/script-s.ts), with its eight sluglines and its action ' +
      `exactly as there, but every one of its ${speeches} speeches set as a row of a borderless two-column table: the ` +
      `name as printed (extension included) in a left column at the action margin, the speech beside it from column ` +
      `${SPEECH_COL}, starting on the SAME line, wrapped at ${SPEECH_WIDTH} characters, a parenthetical on its own line ` +
      'in the speech column. A word processor lays out a dialogue sheet typed into a table this way. The scenes are ' +
      'not in question, and neither is who speaks: the left column names the speaker. The speakers listed are those ' +
      'names, extension removed. CONVENTION NOT MEASURED: how often drama scripts reach a production typed this way.',
    scenes,
  };
  await writeTruth(ROOT, t);
  report(ID, [...checkPrinted(t, text), ...checkTwins(base, t)], `${scenes.length} scenes, ${pages.length} Letter pages, ${speeches} speeches as table rows`);
}
