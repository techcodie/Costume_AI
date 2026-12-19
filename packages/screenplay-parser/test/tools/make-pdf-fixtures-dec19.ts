/**
 * Generate the two PDF fixtures added on 2026-12-19.
 *
 * A generator of its own rather than a section of make-pdf-fixtures.ts: that
 * one rewrites every PDF the corpus already pins, and adding a fixture must not
 * touch an existing one. Output is deterministic (pinned metadata, no clock, no
 * randomness), so a rerun writes byte-identical files.
 *
 *   pnpm --filter @costume/screenplay-parser exec tsx test/tools/make-pdf-fixtures-dec19.ts
 *
 * Every name and line is invented, in the corpus vocabulary.
 */
import { createWriteStream } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import PDFDocument from 'pdfkit';

import { renderFlushLeft } from './render-flush-left.js';
import { baseDocOptions, CHAR_WIDTH, LEFT_MARGIN, LINE_HEIGHT, TOP_MARGIN } from './render-pdf.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SCRIPTS = path.join(HERE, '..', 'corpus', 'scripts');

// ---------------------------------------------------------------------------
// pdf-flush-left-dialogue-heavy
// ---------------------------------------------------------------------------

/** Rows per full page. Every row is one leading; '' is a blank row. */
const ROWS = 24;

/**
 * A flush-left word-processor script, three pages, guarding two mechanisms:
 *
 *   pdf:leading-submultiple — pages 1 and 2 set more blank-separated pairs
 *     (28pt) than adjacent ones (14pt): 8 against 7 on page 1, 8 against 6
 *     on page 2. Their modal gap is the DOUBLE one, so only the sub-multiple
 *     reading recovers their blank rows, and without blank rows a flush-left
 *     cue is just a capitalised line.
 *   pdf:page-break-blanks — VESNA's cue is the LAST row of full page 1 and
 *     her only speech is the FIRST row of page 2, with no blank row either
 *     side. Page 2 ends on a blank row, so the pages that fill end at two
 *     different depths and the foot of the text block is shown.
 */
const FLUSH_LEFT_PAGES: string[][] = [
  [
    'INT. HARBOUR OFFICE - MORNING',
    '',
    'A grey coat on a hook, a ledger open on the desk.',
    'Rain runs down the window behind it.',
    '',
    'DRAGUTIN',
    'Who balanced the ledger on Friday?',
    '',
    'SERGEI',
    'The night clerk. It balanced.',
    '',
    'DRAGUTIN',
    'Then why is a page cut out of it?',
    '',
    'SERGEI',
    'Ask the night clerk.',
    '',
    'DRAGUTIN',
    'I am asking you. Where is he?',
    '',
    'SERGEI',
    'He went home. Ask her.',
    '',
    'VESNA',
  ],
  [
    'He went home at six, and he took the key.',
    '',
    'DRAGUTIN',
    'Write that down.',
    '',
    'SERGEI',
    'It is already written down.',
    '',
    'EXT. TRAM DEPOT - NIGHT',
    '',
    'A tram waits with its doors open and its lamps lit.',
    '',
    'ALEXEI',
    'Will it wait for the last ferry?',
    '',
    'SERGEI',
    'It waits for nobody.',
    '',
    'ALEXEI',
    'Then how far is the walk?',
    '',
    'SERGEI',
    'Four stops, and all of them uphill.',
    '',
  ],
  ['', 'ALEXEI', 'Walk, then.', '', 'The tram bell rings twice and the doors fold shut.'],
];

// ---------------------------------------------------------------------------
// pdf-dual-left-only
// ---------------------------------------------------------------------------

interface Run {
  col: number;
  text: string;
}
type Row = Run[];

/** Single-column speech at the standard columns: cue 22, parenthetical 16, dialogue 10. */
const speech = (name: string, ...said: string[]): Row[] => [
  [{ col: 22, text: name }],
  ...said.map((t): Row => [{ col: t.startsWith('(') ? 16 : 10, text: t }]),
];
const action = (...lines: string[]): Row[] => lines.map((t): Row => [{ col: 0, text: t }]);
const blank: Row[] = [[]];

/**
 * A dual block as a screenplay program sets one: the left column's dialogue at
 * the action margin with its cue indented over it, the right column's dialogue
 * at column 31 with its cue at 41. Rows pair up; the longer column runs on
 * alone. The same geometry as test/dual-dialogue.test.ts.
 */
function dual(left: [string, ...string[]], right: [string, ...string[]]): Row[] {
  const column = (lines: string[], cueCol: number, dialogueCol: number, parenCol: number): Run[] =>
    lines.map((t, i) => ({ col: i === 0 ? cueCol : t.startsWith('(') ? parenCol : dialogueCol, text: t }));
  const l = column(left, 10, 0, 4);
  const r = column(right, 41, 31, 35);
  const rows: Row[] = [];
  for (let i = 0; i < Math.max(l.length, r.length); i += 1) {
    const pair: Run[] = [];
    const a = l[i];
    const b = r[i];
    if (a !== undefined) pair.push(a);
    if (b !== undefined) pair.push(b);
    rows.push(pair);
  }
  return rows;
}

/**
 * One page. MARIA is the LEFT speaker of the dual block and speaks nowhere
 * else in the script, so a left cue demoted for "no speech under it" loses
 * her from the cast. DUBROV, on the right, likewise speaks only there.
 * pdf-dual-dialogue could not show the left-hand loss: its left speaker also
 * speaks single-column in the same scene.
 */
const DUAL_ROWS: Row[] = [
  [{ col: 0, text: 'INT. CUSTOMS SHED - NIGHT' }],
  ...blank,
  ...action(
    'Crates stencilled in three alphabets. SERGEI walks the aisle',
    'with a torch; ALEXEI follows with the manifest.',
  ),
  ...blank,
  ...speech('SERGEI', 'Twelve crates on the manifest.', 'I count eleven.'),
  ...blank,
  ...speech('ALEXEI', '(turning a page)', 'Then somebody signed for a crate', 'that never came ashore.'),
  ...blank,
  ...action('The office door bangs open. MARIA and DUBROV arrive mid-argument.'),
  ...blank,
  ...dual(
    ['MARIA', 'It was on the boat when', 'I left it, I watched them', 'chain it down myself.'],
    ['DUBROV', 'You watched the wrong', 'boat. Again.'],
  ),
  ...blank,
  ...speech('SERGEI', 'Both of you, outside.'),
  ...blank,
  [{ col: 0, text: 'EXT. LOADING RAMP - NIGHT' }],
  ...blank,
  ...action('Wet planks, one lamp, the river loud underneath.'),
  ...blank,
  ...speech('ALEXEI', 'The twelfth crate is in the water.'),
  ...blank,
  ...speech('SERGEI', 'Then the water can sign for it.'),
];

/** Every run its own text object, so dual columns arrive as separate fragments, as a real exporter emits them. */
async function renderRows(rows: Row[], outPath: string): Promise<void> {
  const doc = new PDFDocument(baseDocOptions());
  const stream = createWriteStream(outPath);
  doc.pipe(stream);
  doc.addPage({ size: 'LETTER', margin: 0 });
  doc.font('Courier').fontSize(12);
  rows.forEach((row, r) => {
    for (const run of row) {
      doc.text(run.text, LEFT_MARGIN + run.col * CHAR_WIDTH, TOP_MARGIN + r * LINE_HEIGHT, { lineBreak: false });
    }
  });
  doc.end();
  await new Promise<void>((resolve, reject) => {
    stream.on('finish', () => resolve());
    stream.on('error', reject);
  });
}

async function main(): Promise<void> {
  // The construction is the ground truth, so check it rather than assume it.
  const sizes = FLUSH_LEFT_PAGES.map((rows) => rows.length);
  if (sizes[0] !== ROWS || sizes[1] !== ROWS) throw new Error(`pages 1 and 2 must hold ${ROWS} rows: ${sizes.join(', ')}`);
  if (FLUSH_LEFT_PAGES[0]?.[ROWS - 1] !== 'VESNA') throw new Error('VESNA must be the last row of page 1');
  if (FLUSH_LEFT_PAGES[1]?.[ROWS - 1] !== '') throw new Error('page 2 must end on a blank row');
  for (const [p, rows] of FLUSH_LEFT_PAGES.slice(0, 2).entries()) {
    const written = rows.map((t, r) => ({ t, r })).filter((x) => x.t !== '');
    let adjacent = 0;
    let separated = 0;
    written.slice(1).forEach((x, i) => {
      const step = x.r - (written[i]?.r ?? x.r);
      if (step === 1) adjacent += 1;
      if (step === 2) separated += 1;
    });
    if (separated <= adjacent) throw new Error(`page ${p + 1}: ${separated} separated vs ${adjacent} adjacent`);
    process.stdout.write(`pdf-flush-left-dialogue-heavy page ${p + 1}: ${adjacent} adjacent, ${separated} blank-separated\n`);
  }

  await renderFlushLeft(FLUSH_LEFT_PAGES, path.join(SCRIPTS, 'pdf-flush-left-dialogue-heavy.pdf'));
  await renderRows(DUAL_ROWS, path.join(SCRIPTS, 'pdf-dual-left-only.pdf'));
  process.stdout.write('Wrote pdf-flush-left-dialogue-heavy.pdf and pdf-dual-left-only.pdf\n');
}

await main();
