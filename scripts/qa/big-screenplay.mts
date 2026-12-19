/**
 * A 200-PAGE SCREENPLAY WHOSE RIGHT BREAKDOWN IS KNOWN, because it is written here.
 *
 * For the question "what happens with a 200-page, 5 MB PDF?" (docs/big-files.md). It writes one invented script in
 * standard format, as plain text and as a PDF rendered at screenplay geometry, and a truth file naming every scene
 * and every speaking character. The truth is the authored running order, never read back from a parse.
 *
 * Invented content only: the corpus vocabulary (VESNA, ALEXEI, DRAGUTIN MILOSAVLJEVIC, NOVEMBER 3, 1991) and
 * made-up names, places and lines. The output is large and is never committed; write it to a scratch folder.
 *
 * Geometry is the corpus fixtures' (packages/screenplay-parser/test/tools/render-pdf.ts): Courier 12, 55 rows to a
 * page; heading and action at column 0, cue at column 22, dialogue at 10, parenthetical at 15, a transition ending
 * at column 62, and the page number `N.` at column 60 on the first row of every script page after the first.
 *
 * `--picture <px>` puts one picture in the top-left margin of every page, outside the text, the way a production's
 * logo or a scanned stamp sits on a script. That is what makes a 200-page script a 5 MB file: about 100 px brings it
 * close. The text and its geometry are the same either way.
 *
 * Usage:
 *   npx tsx scripts/qa/big-screenplay.mts <out-dir> [--pages 200] [--seed 1991] [--picture 100]
 * Writes <out-dir>/big-screenplay.txt, big-screenplay.pdf and big-screenplay.truth.json.
 */
import { createWriteStream } from 'node:fs';
import { mkdir, stat, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import process from 'node:process';

import {
  CHAR_WIDTH, LEFT_MARGIN, LINE_HEIGHT, LINES_PER_PAGE, TOP_MARGIN, baseDocOptions, renderTextToPdf,
} from '../../packages/screenplay-parser/test/tools/render-pdf.js';
import { grainPng } from './grain-png.mjs';

const at = (flag: string): string | null => {
  const i = process.argv.indexOf(flag);
  return i === -1 ? null : (process.argv[i + 1] ?? null);
};
const OUT = process.argv[2];
if (OUT === undefined || OUT.startsWith('--')) {
  process.stderr.write('usage: npx tsx scripts/qa/big-screenplay.mts <out-dir> [--pages 200] [--seed 1991]\n');
  process.exit(1);
}
const PAGES = Number(at('--pages') ?? '200');
const SEED = Number(at('--seed') ?? '1991');
const PICTURE = at('--picture') === null ? null : Number(at('--picture'));
if (!Number.isInteger(PAGES) || PAGES < 3) throw new Error('--pages must be a whole number of at least 3');
if (PICTURE !== null && (!Number.isInteger(PICTURE) || PICTURE < 8)) throw new Error('--picture must be a whole number of pixels, at least 8');

/** mulberry32: the same seed writes the same script, so a measurement can be repeated on identical bytes. */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rand = rng(SEED);
const pick = <T,>(xs: readonly T[]): T => {
  const x = xs[Math.floor(rand() * xs.length)];
  if (x === undefined) throw new Error('impossible: picked from an empty list');
  return x;
};

/** The speaking cast. The first five carry the story and are picked more often. */
const LEADS = ['VESNA', 'ALEXEI', 'DRAGUTIN MILOSAVLJEVIC', 'IRENA', 'TOMISLAV'] as const;
const SUPPORT = [
  'NADIA', 'BORIS', 'LIDIJA', 'PETAR', 'ANJA', 'GORAN', 'SONJA', 'MILAN', 'KATARINA', 'STEFAN',
  'JELENA', 'MIRA', 'RADE', 'OLGA', 'EMIL', 'TEODORA', 'BRANKO', 'ZORA', 'CAPTAIN HALVOR', 'DR. MAREK',
] as const;

const PLACES = [
  'INT. WAR ROOM', 'EXT. RAILWAY PLATFORM', "INT. TAILOR'S WORKSHOP", "INT. VESNA'S APARTMENT - KITCHEN",
  'EXT. RIVERBANK', 'INT. EMBASSY CORRIDOR', 'INT. COSTUME STORE', 'EXT. MARKET SQUARE', 'INT. TRAIN COMPARTMENT',
  'INT. HOSPITAL WARD', 'EXT. BORDER CHECKPOINT', 'INT. RADIO STATION', 'EXT. ROOFTOP', 'INT. HOTEL LOBBY',
  'INT. PRINTING PRESS', 'EXT. CEMETERY', 'INT. POLICE STATION - INTERVIEW ROOM', 'EXT. FACTORY GATES',
  'INT. THEATRE - BACKSTAGE', "INT. DRESSMAKER'S SHOP",
] as const;
const TIMES = ['DAY', 'NIGHT', 'MORNING', 'EVENING'] as const;

const ACTION = [
  'Rain streaks the tall windows. A single lamp burns over a table of maps.',
  'Bolts of grey wool lean against the wall, each tagged with a number in chalk.',
  'A kettle rattles on the stove. Nobody moves to take it off.',
  'The crowd thins as the last train pulls away, leaving a scatter of newspapers.',
  'A sewing machine hums in the corner, then stops mid-seam.',
  'Footsteps echo down the corridor and fade. The door stays shut.',
  'Snow drifts against the gate. A guard stamps his boots to keep warm.',
  'Coats hang in rows, sleeves pinned, labels turned outward for the fitting.',
  'Someone has left a radio on. It plays dance music to an empty room.',
  'The clock above the counter is ten minutes slow, as it always has been.',
  'A tray of buttons spills across the floor and rolls under the cutting table.',
  'Smoke from the chimneys hangs low over the river in the still air.',
  'The printing press thunders, sheets stacking faster than anyone can read them.',
  'Two chairs face each other across a bare table. One of them is warm.',
  'A calendar on the wall is turned to NOVEMBER 3, 1991, and circled in red.',
];
const LINES = [
  'We have until morning. After that the trains stop running.',
  'Measure it again. If the shoulder is wrong, everything is wrong.',
  'I did not come all this way to be told to wait in a corridor.',
  'Nobody asked you to like the plan. They asked you to follow it.',
  'The grey coat for the first act, the blue one after the interval.',
  'Keep your voice down. The walls in this building have opinions.',
  'If the papers are not signed by noon, the border closes for all of us.',
  'You still have the ticket? Show me.',
  'The hem needs two more inches, and we have no more of that cloth.',
  'He was here an hour ago. He left in a hurry and took nothing.',
  'Tell them we will be ready. Then make sure that we are.',
  'I remember this station. It had a clock that never told the truth.',
  'There is a difference between being careful and being afraid.',
  'Bring the lamp closer. I cannot see the stitches.',
  'Every uniform in that cupboard has a name sewn inside the collar.',
  'You should eat something. You have not eaten since yesterday.',
  'The orders came by radio, not by hand. Nobody signed them.',
  'Then we go tonight, before anyone thinks to stop us.',
  'I will need the wool dyed darker. It photographs too light.',
  'Do not thank me yet. We are not across the river.',
];
const PARENS = ['quietly', 'beat', 'not looking up', 'to herself', 'reading the label', 'into the receiver'];
const TRANSITIONS = ['CUT TO:', 'DISSOLVE TO:', 'SMASH CUT TO:'];

type Block =
  | { kind: 'heading'; text: string }
  | { kind: 'action'; text: string }
  | { kind: 'dialogue'; cue: string; ext: string | null; paren: string | null; line: string }
  | { kind: 'transition'; text: string };

interface Scene { heading: string; speakers: string[]; blocks: Block[] }

/** One scene: a heading, an action paragraph, then two to four people talking, in turn, with action between. */
function makeScene(): Scene {
  const heading = `${pick(PLACES)} - ${pick(TIMES)}`;
  const size = 2 + Math.floor(rand() * 3);
  const people: string[] = [];
  while (people.length < size) {
    const who = rand() < 0.55 ? pick(LEADS) : pick(SUPPORT);
    if (!people.includes(who)) people.push(who);
  }
  const blocks: Block[] = [{ kind: 'heading', text: heading }, { kind: 'action', text: pick(ACTION) }];
  const speakers: string[] = [];
  const turns = 4 + Math.floor(rand() * 9);
  let last: string | null = null;
  for (let t = 0; t < turns; t += 1) {
    const who = pick(people);
    if (t > 0 && rand() < 0.2) blocks.push({ kind: 'action', text: pick(ACTION) });
    // A cue's extension is not part of the name: the truth carries the name alone.
    const ext = who === last && blocks[blocks.length - 1]?.kind === 'action' ? "CONT'D" : rand() < 0.06 ? 'O.S.' : null;
    blocks.push({ kind: 'dialogue', cue: who, ext, paren: rand() < 0.25 ? pick(PARENS) : null, line: `${pick(LINES)} ${rand() < 0.5 ? pick(LINES) : ''}`.trim() });
    if (!speakers.includes(who)) speakers.push(who);
    last = who;
  }
  if (rand() < 0.3) blocks.push({ kind: 'transition', text: pick(TRANSITIONS) });
  return { heading, speakers, blocks };
}

const COL = { cue: 22, dialogue: 10, paren: 15, transitionEnd: 62, pageNo: 60 } as const;
const WIDTH = { action: 60, dialogue: 35, paren: 26 } as const;

function wrap(text: string, width: number): string[] {
  const out: string[] = [];
  let line = '';
  for (const w of text.split(/\s+/).filter((x) => x !== '')) {
    if (line === '') line = w;
    else if (line.length + 1 + w.length <= width) line = `${line} ${w}`;
    else { out.push(line); line = w; }
  }
  if (line !== '') out.push(line);
  return out;
}
const pad = (col: number, s: string): string => `${' '.repeat(col)}${s}`;

function rows(b: Block): string[] {
  switch (b.kind) {
    case 'heading': return [b.text];
    case 'action': return wrap(b.text, WIDTH.action);
    case 'transition': return [pad(COL.transitionEnd - b.text.length, b.text)];
    case 'dialogue': return [
      pad(COL.cue, b.ext === null ? b.cue : `${b.cue} (${b.ext})`),
      ...(b.paren === null ? [] : wrap(`(${b.paren})`, WIDTH.paren).map((l) => pad(COL.paren, l))),
      ...wrap(b.line, WIDTH.dialogue).map((l) => pad(COL.dialogue, l)),
    ];
  }
}

/**
 * Script pages of LINES_PER_PAGE rows. A block that does not fit starts the next page whole (no speech is split, so
 * no (MORE) is needed); a heading is never the last thing on a page; two blank rows before a heading, one between
 * other blocks, none at the top of a page; every page after the first starts with `N.` and a blank row.
 */
function paginate(blocks: readonly Block[]): string[][] {
  const pages: string[][] = [];
  let cur: string[] = [];
  const top = (): string[] => (pages.length === 0 ? [] : [pad(COL.pageNo, `${pages.length + 1}.`), '']);
  cur = top();
  const furniture = (): number => (pages.length === 0 ? 0 : 2);
  for (let i = 0; i < blocks.length; i += 1) {
    const b = blocks[i];
    if (b === undefined) continue;
    const r = rows(b);
    const blanks = cur.length === furniture() ? 0 : b.kind === 'heading' ? 2 : 1;
    const next = blocks[i + 1];
    const keep = b.kind === 'heading' && next !== undefined ? 1 + Math.min(2, rows(next).length) : 0;
    if (cur.length + blanks + r.length + keep > LINES_PER_PAGE) {
      pages.push(cur);
      cur = top();
      cur.push(...r);
      continue;
    }
    for (let k = 0; k < blanks; k += 1) cur.push('');
    cur.push(...r);
  }
  if (cur.length > furniture()) pages.push(cur);
  return pages;
}

/** A title page, as a writer's software prints one: title a third down, centred; the contact block bottom left. */
function titlePage(): string[] {
  const centre = (s: string): string => pad(Math.max(0, Math.floor((60 - s.length) / 2)), s);
  return [...Array(18).fill(''), centre('THE WAR ROOM'), '', centre('Written by'), '', centre('An Invented Writer'),
    ...Array(26).fill(''), 'Draft of NOVEMBER 3, 1991', 'Contact: the production office'];
}

// Add whole scenes while the script still fits the page count, title page included.
const scenes: Scene[] = [];
for (;;) {
  const next = makeScene();
  const pages = paginate([...scenes, next].flatMap((s) => s.blocks));
  if (pages.length + 1 > PAGES) break;
  scenes.push(next);
}
const body = paginate(scenes.flatMap((s) => s.blocks));
const all = [titlePage(), ...body];
if (all.length !== PAGES && all.length !== PAGES - 1) throw new Error(`impossible: ${all.length} pages for ${PAGES}`);
const text = `${all.map((p) => p.join('\n')).join('\n\f')}\n`;

const cast = [...new Set(scenes.flatMap((s) => s.speakers))].sort();
// Every name the cast list holds speaks somewhere; an empty scene list or an unheard lead means the generator is wrong.
if (scenes.length === 0 || scenes.some((s) => s.speakers.length < 1)) throw new Error('impossible: a scene with nobody speaking');

await mkdir(OUT, { recursive: true });
const txtPath = path.join(OUT, 'big-screenplay.txt');
const pdfPath = path.join(OUT, 'big-screenplay.pdf');
await writeFile(txtPath, text);
if (PICTURE === null) {
  await renderTextToPdf(text, pdfPath);
} else {
  // renderTextToPdf's own loop (Courier 12, a column every CHAR_WIDTH from LEFT_MARGIN), plus the picture.
  const require = createRequire(new URL('../../apps/api/package.json', import.meta.url));
  const PDFDocument = require('pdfkit') as typeof import('pdfkit');
  const pictureRand = rng(SEED + 1);
  const doc = new PDFDocument(baseDocOptions());
  const stream = createWriteStream(pdfPath);
  doc.pipe(stream);
  for (const page of text.split('\f')) {
    doc.addPage({ size: 'LETTER', margin: 0 });
    doc.image(grainPng(PICTURE, pictureRand), 18, 18, { width: 54, height: 54 });
    doc.font('Courier').fontSize(12);
    page.replace(/^\n+|\n+$/g, '').split('\n').forEach((raw, i) => {
      const trimmed = raw.replace(/\s+$/, '');
      if (trimmed.trim() === '') return;
      const column = trimmed.length - trimmed.trimStart().length;
      doc.text(trimmed.trimStart(), LEFT_MARGIN + column * CHAR_WIDTH, TOP_MARGIN + i * LINE_HEIGHT, { lineBreak: false });
    });
  }
  doc.end();
  await new Promise<void>((resolve, reject) => { stream.on('finish', () => resolve()); stream.on('error', reject); });
}
await writeFile(path.join(OUT, 'big-screenplay.truth.json'), `${JSON.stringify({
  pages: all.length, seed: SEED, sceneCount: scenes.length, castCount: cast.length, cast,
  scenes: scenes.map((s) => ({ heading: s.heading, speakers: s.speakers })),
}, null, 2)}\n`);
process.stdout.write(`${all.length} pages, ${scenes.length} scenes, ${cast.length} speaking characters, PDF ${(await stat(pdfPath)).size} bytes -> ${OUT}\n`);
