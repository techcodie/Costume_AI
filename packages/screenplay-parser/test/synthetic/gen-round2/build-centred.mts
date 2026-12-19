/**
 * Family x, continued: speeches CENTRED with the word processor's Center
 * button instead of indented. The script is family s (script-s.ts) and the
 * page breaks are s-paper-letter's, so any difference from it is the centring.
 *
 *   x5-centered-cues                 every character cue centred over the dialogue column
 *   x6-centered-cues-and-dialogue    the cue, the parenthetical and every dialogue line centred
 *
 * Centred means centred within the dialogue column of s-paper-letter (columns
 * 10 to 45 of the text), rounded down to a whole column, so each line starts
 * at a different place depending on its length. pdf and txt, US Letter, 55
 * rows, the corpus renderer. Nothing here reads the parser.
 */
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { renderTextToPdf } from '../../tools/render-pdf.js';
import { COL, WIDTH, paginate, pagesToText } from '../gen-i-o/layout.js';
import { checkPrinted, checkTwins, report, sceneTruth, writeTruth, type TruthFile } from './lib/truth.js';
import { S_SCENES } from './script-s.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

export const ids = ['x5-centered-cues', 'x6-centered-cues-and-dialogue'];

const KIND = 'drama spec, costume-hire house, speeches centred in a word processor';

/** Re-set every row whose indent is one of `indents`, centred in the dialogue column. */
function centre(rows: string[], indents: ReadonlySet<number>): { rows: string[]; moved: number } {
  let moved = 0;
  const out = rows.map((row) => {
    const m = /^( *)(\S.*)$/.exec(row);
    if (m === null || !indents.has((m[1] ?? '').length)) return row;
    const text = m[2] ?? '';
    moved += 1;
    return ' '.repeat(COL.dialogue + Math.max(0, Math.floor((WIDTH.dialogue - text.length) / 2))) + text;
  });
  return { rows: out, moved };
}

export async function build(only: Set<string> | null): Promise<void> {
  const blocks = S_SCENES.flatMap((s) => s.blocks);
  const scenes = S_SCENES.map(sceneTruth);
  const pages = paginate(blocks, { linesPerPage: 55, pageNumbers: 'top-right' });
  const base: TruthFile = { id: 's-paper-letter', kind: KIND, screenplay: true, formats: [], notes: '', scenes };
  // Only speech rows sit at these indents in family s: cues, (MORE) and
  // CONT'D cues at the cue column, parentheticals, dialogue. Action and
  // headings sit at 0; page numbers and transitions far right.
  const speeches = blocks.filter((b) => b.kind === 'dialogue').length;
  const variants: { id: string; indents: number[]; what: string }[] = [
    { id: 'x5-centered-cues', indents: [COL.cue], what: 'every CHARACTER CUE is centred; dialogue and parentheticals keep their indents' },
    {
      id: 'x6-centered-cues-and-dialogue',
      indents: [COL.cue, COL.paren, COL.dialogue],
      what: 'the CUE, the PARENTHETICAL and EVERY DIALOGUE LINE are centred, so a speech is a ragged block on both sides',
    },
  ];
  for (const v of variants) {
    if (only !== null && !only.has(v.id)) continue;
    let moved = 0;
    const set = new Set(v.indents);
    const centred = pages.map((rows) => {
      const r = centre(rows, set);
      moved += r.moved;
      return r.rows;
    });
    // Every cue moved at least: one row per speech is the floor.
    if (moved < speeches) throw new Error(`${v.id}: moved ${moved} rows for ${speeches} speeches`);
    const text = pagesToText(centred);
    const dir = path.join(ROOT, v.id);
    await mkdir(dir, { recursive: true });
    await writeFile(path.join(dir, 'script.txt'), text);
    await renderTextToPdf(text, path.join(dir, 'script.pdf'));
    const t: TruthFile = {
      id: v.id,
      kind: KIND,
      screenplay: true,
      formats: ['pdf', 'txt'],
      notes:
        `THE LAST FITTING, the script and page breaks of s-paper-letter (gen-round2/script-s.ts), with ${v.what}: ` +
        `${moved} rows re-set with the word processor's Center button, centred within s-paper-letter's dialogue column, ` +
        'so each starts at a column that depends on its length. Sluglines, action and transitions are untouched. ' +
        'CONVENTION ASSUMED, NOT CONFIRMED: that writers who type a script in a word processor centre speeches this way. ' +
        'Who speaks in which scene is not in doubt on the page, so the truth is s-paper-letter\'s.',
      scenes,
    };
    await writeTruth(ROOT, t);
    report(t.id, [...checkPrinted(t, text), ...checkTwins(base, t)], `${scenes.length} scenes, ${moved} rows centred`);
  }
}
