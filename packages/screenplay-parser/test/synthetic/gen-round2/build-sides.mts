/**
 * Sides: the pages of one shooting day, as the costume team carries them on set.
 *
 *   zp-sides-shoot-day   three numbered scenes from a shooting script under a call block   pdf, txt
 *
 * Sides are excerpted pages, each keeping its ORIGINAL page number and its
 * scene's locked number, so the numbers jump (12, 15, 47A; pages 14, 17, 52).
 * The first page opens with the AD's call block: the day, the call times, the
 * scenes and page count, a CAST list numbered by cast number (`1. MEERA`) and
 * a BACKGROUND line. None of it is a scene, a heading or a cue — and `1. MEERA`
 * has exactly the shape of a numbered heading.
 *
 * Laid out with the render-a-h shooting geometry (Courier 12, 1.5in left, scene
 * numbers at columns -6 and 61) so the scenes themselves are a layout the
 * parser reads exactly in r-revised-shooting-script.
 */
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { paginate, readFountain, sceneSkeleton, toBlocks, type Row } from '../render-a-h/render.js';
import { LETTER, writePdf, type PdfPage, type TextRun } from './lib/pdf.js';
import { checkPrinted, report, writeTruth, type TruthFile, type TruthScene } from './lib/truth.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

export const ids = ['zp-sides-shoot-day'];

const X = (col: number): number => 108 + col * 7.2;
const Y = (row: number): number => 72 + row * 12;
/** The left scene number sits at column -6; the text export shifts everything right by 6 so it fits. */
const SHIFT = 6;

/** Each scene of the day, in the shooting script's own Fountain, with its locked number and original page. */
const SIDES: Array<{ page: string; fountain: string }> = [
  {
    page: '14',
    fountain: `INT. ST. AGNES COLLEGE - CORRIDOR - DAY #12#

Notice boards, a water cooler, a queue outside the staff room. MEERA (21), in a cotton salwar kameez with her dupatta tied across her body like a sash, a file of sheet music under her arm, walks fast. VUKUP (23), in a faded band T-shirt under an open checked shirt, walks backwards in front of her.

VUKUP
One song. One stage. One night.

MEERA
One principal who said no.

VUKUP
(grinning)
She said no to the song. Not to you.
`,
  },
  {
    page: '17',
    fountain: `INT. ST. AGNES COLLEGE - PRINCIPAL'S OFFICE - DAY #15#

A desk under a crucifix and a ceiling fan. PRINCIPAL D'FIPEV (60), in a grey habit, reading glasses on a cord, signs forms without looking up. Meera stands, the file held to her chest.

PRINCIPAL D'FIPEV
You want the auditorium for a film song.

MEERA
For an original song, Sister. In a film style.

PRINCIPAL D'FIPEV
(looks up at last)
Then you will wear something original.
`,
  },
  {
    page: '52',
    fountain: `INT. ST. AGNES COLLEGE - GREEN ROOM - NIGHT #47A#

Costume racks, a mirror ringed with bulbs. MAPUK (26), the costume assistant, a pincushion strapped to her wrist, pins the hem of Meera's white anarkali. Vukup in the borrowed Nehru jacket, two sizes too big.

MAPUK
Stand still. Forty pins and one of them is in me.

VUKUP
Does the jacket look borrowed?

MAPUK
It looks stolen.

MEERA
(to the mirror)
It looks like us.
`,
  },
];

const ZP_TRUTH: TruthScene[] = [
  { heading: 'INT. ST. AGNES COLLEGE - CORRIDOR - DAY', number: '12', speakers: ['VUKUP', 'MEERA'], omitted: false, trap: 'The first scene of the day, under the call block and the numbered CAST list.' },
  { heading: "INT. ST. AGNES COLLEGE - PRINCIPAL'S OFFICE - DAY", number: '15', speakers: ["PRINCIPAL D'FIPEV", 'MEERA'], omitted: false, trap: 'Page 17 follows page 14: the page numbers jump, as excerpted pages do.' },
  { heading: 'INT. ST. AGNES COLLEGE - GREEN ROOM - NIGHT', number: '47A', speakers: ['MAPUK', 'VUKUP', 'MEERA'], omitted: false, trap: 'An inserted scene, 47A, on page 52.' },
];

/** The AD's call block, typed at the top of the first page in the body font. */
const CALL_BLOCK: string[] = [
  'SIDES - "PEHLI BAARISH"                       SHOOT DAY 14 OF 38',
  'FRIDAY 19 DECEMBER                            UNIT CALL 07:00',
  'LOCATION: ST. AGNES COLLEGE                   SHOOTING CALL 08:30',
  '',
  'SCENES: 12, 15, 47A',
  '',
  'CAST',
  '1. MEERA',
  '2. VUKUP',
  "7. PRINCIPAL D'FIPEV",
  '11. MAPUK',
  '',
  'BACKGROUND: 40 STUDENTS, 2 NUNS',
  '',
  '----------------------------------------------------------------',
];

const textRow = (row: Row): string => {
  let s = '';
  for (const run of [...row].sort((x, y) => x.col - y.col)) {
    const col = run.col + SHIFT;
    if (s.length < col) s = s.padEnd(col);
    else if (s.length > 0) s += ' ';
    s += run.text;
  }
  return s;
};

export async function build(only: Set<string> | null): Promise<void> {
  if (only !== null && !only.has('zp-sides-shoot-day')) return;
  const id = 'zp-sides-shoot-day';
  const dir = path.join(ROOT, id);
  await mkdir(dir, { recursive: true });

  const problems: string[] = [];
  const texts: string[] = [];
  const pdfPages: PdfPage[] = [];
  SIDES.forEach((side, i) => {
    const script = readFountain(side.fountain);
    const skeleton = sceneSkeleton(script);
    const want = ZP_TRUTH[i];
    const got = skeleton[0];
    if (skeleton.length !== 1 || want === undefined || got === undefined || got.number !== want.number || got.heading !== want.heading ||
      got.speakers.join('|') !== want.speakers.join('|')) {
      problems.push(`side ${i + 1}: the Fountain source does not match its truth`);
    }
    const pages = paginate(toBlocks(script), { rows: 52, shooting: true });
    if (pages.length !== 1) problems.push(`side ${i + 1}: expected one page, got ${pages.length}`);
    const rows = pages[0] ?? [];
    const head = i === 0 ? CALL_BLOCK : [];
    // Page label top right, on the original script's numbering.
    const label = `${side.page}.`;
    const labelLine = `${' '.repeat(60 + SHIFT - label.length)}${label}`;
    texts.push([labelLine, '', ...head.map((l) => `${' '.repeat(SHIFT)}${l}`.replace(/\s+$/, '')), ...(head.length > 0 ? [''] : []), ...rows.map(textRow)].join('\n'));
    const runs: TextRun[] = [{ x: X(60 - label.length), y: Y(-2), text: label }];
    head.forEach((l, r) => runs.push({ x: X(0), y: Y(r), text: l }));
    const offset = head.length > 0 ? head.length + 1 : 0;
    rows.forEach((row, r) => {
      for (const run of row) runs.push({ x: X(run.col), y: Y(r + offset), text: run.text });
    });
    pdfPages.push({ size: LETTER, runs });
  });
  const text = `${texts.join('\n\f\n')}\n`;
  await writeFile(path.join(dir, 'script.txt'), text);
  await writePdf(pdfPages, {}, path.join(dir, 'script.pdf'));

  const truth: TruthFile = {
    id, kind: 'sides for one shooting day (excerpted shooting-script pages under a call block)', screenplay: true,
    formats: ['pdf', 'txt'],
    notes: 'The pages a costume team carries on set for one day: three scenes excerpted from an invented shooting ' +
      'script, each on its ORIGINAL page (14, 17, 52) with its locked number in both margins (12, 15, 47A), so ' +
      'numbers and pages jump. The first page opens with the AD\'s call block in the body font: the title and shoot ' +
      'day, call times, location, `SCENES: 12, 15, 47A`, a CAST list numbered by cast number ' +
      '(`1. MEERA`, `2. VUKUP`, `7. PRINCIPAL D\'FIPEV`, `11. MAPUK`), a BACKGROUND line and a rule. None of the block ' +
      'is a scene, a heading or a cue; `1. MEERA` has exactly the shape of a numbered heading. CONVENTION ASSUMED, NOT ' +
      'CONFIRMED: the call-block wording; ADs vary it.',
    scenes: ZP_TRUTH,
  };
  await writeTruth(ROOT, truth);
  report(id, [...problems, ...checkPrinted(truth, text)], `${ZP_TRUTH.length} scenes, ${pdfPages.length} pages`);
}
