/**
 * DUAL DIALOGUE: BOTH SPEAKERS SPEAK, AND EACH SPEAKS ONLY HIS OWN COLUMN.
 *
 * Screenplay convention: two characters talking over each other are printed
 * side by side, each column a complete speech — the cue at the top, its lines
 * beneath. A PDF gives the two columns in READING ORDER, row by row, so they
 * interleave:
 *
 *     ZOE (left cue)   KIKI (right cue)
 *     left line 1      right line 1
 *     left line 2      right line 2
 *
 * Read as single-column text, the line after the LEFT cue is the RIGHT cue, so
 * the left cue looked as if nothing was spoken under it and was demoted to
 * on-screen text — the speaker vanished. And every line of both columns was
 * counted to the right-hand speaker, because speech ran to the next cue.
 *
 * The corpus fixture `pdf-dual-dialogue.pdf` could not see the first defect:
 * its left-hand speakers also speak single-column in the same scene, so the
 * cast was right for the wrong reason. Here each dual speaker speaks ONLY
 * inside the dual block.
 *
 * Every name and line here is invented.
 */
import { createWriteStream } from 'node:fs';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import PDFDocument from 'pdfkit';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { parseScreenplay } from '../src/index.js';
import { isDualHeadCue } from '../src/extract/common.js';
import { attributeSpeech, type SpeechLine } from '../src/speech.js';
import type { ClassifiedLine, ParseResult } from '../src/types.js';
import { baseDocOptions, CHAR_WIDTH, LEFT_MARGIN, LINE_HEIGHT, TOP_MARGIN } from './tools/render-pdf.js';

interface Run { col: number; text: string }
type Row = Run[];

/** Single-column speech at the standard columns: cue 22, parenthetical 16, dialogue 10. */
const speech = (name: string, ...said: string[]): Row[] => [
  [{ col: 22, text: name }],
  ...said.map((t): Row => [{ col: t.startsWith('(') ? 16 : 10, text: t }]),
];
const action = (...lines: string[]): Row[] => lines.map((t): Row => [{ col: 0, text: t }]);
const blank: Row[] = [[]];

/**
 * A dual block as Final Draft sets one: the left column's dialogue at the
 * action margin with its cue indented over it, the right column's dialogue at
 * column 31 with its cue at 41. Rows pair up; the longer column runs on alone.
 */
function dual(left: [string, ...string[]], right: [string, ...string[]]): Row[] {
  const column = (lines: string[], cueCol: number, dialogueCol: number, parenCol: number): Run[] =>
    lines.map((t, i) => ({ col: i === 0 ? cueCol : t.startsWith('(') ? parenCol : dialogueCol, text: t }));
  const l = column(left, 10, 0, 4);
  const r = column(right, 41, 31, 35);
  const rows: Row[] = [];
  for (let i = 0; i < Math.max(l.length, r.length); i += 1) {
    rows.push([...(l[i] ? [l[i]] : []), ...(r[i] ? [r[i]] : [])].filter((x): x is Run => x !== undefined));
  }
  return rows;
}

/** Every run its own text object, so dual columns arrive as separate fragments — as a real exporter emits them. */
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

const SCRIPT: Row[] = [
  [{ col: 0, text: 'INT. FITTING ROOM - NIGHT' }],
  ...blank,
  ...action('Rails of garment bags. ODILE, in a black tuxedo jacket and a', 'headset, counts the looks on a clipboard.'),
  ...blank,
  ...speech('ODILE', 'Two looks are missing. Find them.'),
  ...blank,
  ...speech('LENA', '(through pins)', 'They are on the models.'),
  ...blank,
  ...action('Two models in white robes, hair in rollers, grab the same bag.'),
  ...blank,
  ...dual(
    ['ZOE', "That one's mine, it", 'has my name on it,', 'look!'],
    ['KIKI', 'You changed the tag,', 'I watched you.'],
  ),
  ...blank,
  ...speech('ODILE', 'Neither of you is wearing it if', 'it does not exist.'),
  ...blank,
  [{ col: 0, text: 'EXT. LOADING BAY - NIGHT' }],
  ...blank,
  ...action('LENA in paint-stained dungarees drags a rail into the rain.'),
  ...blank,
  ...speech('LENA', 'Somebody hold the door.'),
  ...blank,
  ...speech('ODILE', 'Nobody holds doors in this house.'),
];

let dir = '';
let result: ParseResult;

beforeAll(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'dual-dialogue-'));
  const pdf = path.join(dir, 'dual.pdf');
  await renderRows(SCRIPT, pdf);
  result = await parseScreenplay(new Uint8Array(await readFile(pdf)));
});

afterAll(async () => {
  if (dir !== '') await rm(dir, { recursive: true, force: true });
});

const line = (text: string): ClassifiedLine | undefined => result.lines.find((l) => l.text === text);

describe('a PDF dual-dialogue block whose speakers speak nowhere else', () => {
  it('reads the block as dual columns — the precondition for everything below', () => {
    expect(result.scenes.map((s) => s.slug)).toEqual(['INT. FITTING ROOM - NIGHT', 'EXT. LOADING BAY - NIGHT']);
    expect(line('ZOE')?.column).toBe('left');
    expect(line('KIKI')?.column).toBe('right');
    expect(line('ZOE')?.dualGroupId).not.toBeNull();
    expect(line('ZOE')?.dualGroupId).toBe(line('KIKI')?.dualGroupId);
  });

  it('keeps the LEFT cue: its speech is in its own column, not on the next line in reading order', () => {
    expect(line('ZOE')?.type).toBe('character');
    expect(line('ZOE')?.reason).not.toContain('cue.nospeech');
  });

  it('casts both speakers, each with the lines of their own column', () => {
    const cast = result.scenes[0]?.characters ?? [];
    expect(cast.map((c) => c.cue)).toEqual(['ODILE', 'LENA', 'ZOE', 'KIKI']);
    const of = (name: string): { speaking: boolean; lineCount: number } | undefined => {
      const c = cast.find((x) => x.normalized === name);
      return c === undefined ? undefined : { speaking: c.speaking, lineCount: c.lineCount };
    };
    expect(of('ZOE')).toEqual({ speaking: true, lineCount: 3 });
    expect(of('KIKI')).toEqual({ speaking: true, lineCount: 2 });
    // The speech after the block is ODILE's again, and only hers.
    expect(of('ODILE')).toEqual({ speaking: true, lineCount: 3 });
  });

  it('attributes every line of the block to its column\'s speaker — on the parsed lines and on the stored shape', () => {
    const scene = result.scenes[0];
    if (scene === undefined) throw new Error('scene asserted above');
    const raw = result.lines.slice(scene.lineStart, scene.lineEnd + 1);
    /** What apps/api persist.ts stores: the block id travels as `dual`, and only on dual lines. */
    const stored: SpeechLine[] = raw
      .filter((l) => l.type !== 'slugline' && l.type !== 'page_furniture')
      .map((l) => ({
        type: l.type, text: l.text,
        ...(l.dualGroupId !== null && l.column !== null ? { column: l.column, dual: l.dualGroupId } : {}),
      }));
    for (const lines of [raw, stored]) {
      const who = attributeSpeech(lines);
      const said = (text: string): string | null | undefined => who[lines.findIndex((l) => l.text === text)];
      expect(said("That one's mine, it")).toBe('ZOE');
      expect(said('look!')).toBe('ZOE');
      expect(said('You changed the tag,')).toBe('KIKI');
      expect(said('I watched you.')).toBe('KIKI');
      expect(said('it does not exist.')).toBe('ODILE');
    }
  });
});

describe('a dual block whose cues are typed `NAME:` or in title case is still read by role', () => {
  /*
   * Found by review. The two-cue premise asked `isCueShaped`, which refuses a
   * colon and wants capitals, so a block opening `ZOE:` / `KIKI:` or `Zoe` /
   * `Kiki` fell back to ordinary lines: both speakers vanished, and the left
   * name, at the dialogue margin, was credited as a line of LENA's speech.
   */
  const withCues = (left: string, right: string): Row[] =>
    SCRIPT.map((row) => row.map((run) => ({
      ...run,
      text: run.text === 'ZOE' && run.col === 10 ? left : run.text === 'KIKI' && run.col === 41 ? right : run.text,
    })));

  it.each([
    ['ZOE:', 'KIKI:'],
    ['Zoe', 'Kiki'],
  ])('%s / %s: both speakers cast with their own lines, and LENA keeps hers', async (left, right) => {
    const pdf = path.join(dir, `dual-${left.replace(/\W/g, '')}.pdf`);
    await renderRows(withCues(left, right), pdf);
    const r = await parseScreenplay(new Uint8Array(await readFile(pdf)));
    const cast = r.scenes[0]?.characters ?? [];
    const count = (name: string): number | undefined => cast.find((c) => c.normalized === name)?.lineCount;
    expect(cast.map((c) => c.normalized)).toEqual(['ODILE', 'LENA', 'ZOE', 'KIKI']);
    expect(count('ZOE')).toBe(3);
    expect(count('KIKI')).toBe(2);
    expect(count('LENA')).toBe(1);
  });

  it('a column head with text after its colon is not a cue: `LOCATION: The quay.` stays refused', () => {
    expect(isDualHeadCue('LOCATION: The quay, dawn.')).toBe(false);
    expect(isDualHeadCue('MARIA:')).toBe(true);
    expect(isDualHeadCue('Maria')).toBe(true);
    expect(isDualHeadCue('It was on the boat')).toBe(false);
  });
});

describe('columns that are not two speeches', () => {
  /*
   * A two-column page — an AV script's VISUAL / AUDIO, a table — has runs of
   * multi-column baselines on every page. Dual dialogue is two SPEECHES, and a
   * speech opens with its cue; a run whose first row is not two names is not
   * dual dialogue, and the top of each column is nobody.
   */
  const AV: Row[] = [
    [{ col: 0, text: 'INT. HARBOUR OFFICE - DAY' }],
    ...blank,
    ...action('VESNA in a grey cardigan counts ledgers at the window.'),
    ...blank,
    ...speech('VESNA', 'We open at nine.'),
    ...blank,
    ...speech('DUBROV', 'The tide does not keep office hours.'),
    ...blank,
    [{ col: 0, text: 'LOCATION: The quay, dawn.' }, { col: 38, text: 'SFX: Gulls. A winch.' }],
    [{ col: 0, text: 'Mist on the water.' }, { col: 38, text: 'NARRATOR (V.O.): Every' }],
    [{ col: 0, text: 'Nets drying.' }, { col: 38, text: 'boat here has a name.' }],
    ...blank,
    ...speech('VESNA', 'Then neither do I.'),
    ...blank,
    [{ col: 0, text: 'EXT. HARBOUR WALL - NIGHT' }],
    ...blank,
    ...action('DUBROV in an oilskin coat walks the wall with a lamp.'),
    ...blank,
    ...speech('DUBROV', 'Nobody told me it was sold.'),
  ];

  let avDir = '';
  let av: ParseResult;
  beforeAll(async () => {
    avDir = await mkdtemp(path.join(tmpdir(), 'not-dual-'));
    const pdf = path.join(avDir, 'av.pdf');
    await renderRows(AV, pdf);
    av = await parseScreenplay(new Uint8Array(await readFile(pdf)));
  });
  afterAll(async () => {
    if (avDir !== '') await rm(avDir, { recursive: true, force: true });
  });

  it('splits the rows into columns — the precondition — and does not call them dual dialogue', () => {
    const top = av.lines.find((l) => l.text === 'LOCATION: The quay, dawn.');
    expect(top, 'the two-column rows did not split into fragments').toBeDefined();
    expect(top?.dualGroupId).toBeNull();
    expect(top?.column).toBeNull();
    expect(av.lines.find((l) => l.text === 'SFX: Gulls. A winch.')?.dualGroupId).toBeNull();
  });

  it('casts nobody from the tops of the columns', () => {
    expect(av.characters.map((c) => c.normalized).sort()).toEqual(['DUBROV', 'VESNA']);
  });
});

describe('Fountain dual dialogue', () => {
  // Fountain marks the SECOND speaker of a dual pair with a caret after the
  // name: `KIKI ^`. The caret is markup, not part of anybody's name.
  const fountain = [
    'Title: Fitting',
    '',
    'INT. FITTING ROOM - NIGHT',
    '',
    'Two models in white robes grab the same bag.',
    '',
    'ZOE',
    "That one's mine.",
    '',
    'KIKI ^',
    'You changed the tag.',
    '',
    'ODILE',
    'Neither of you is wearing it.',
    '',
    'EXT. LOADING BAY - NIGHT',
    '',
    'KIKI (O.S.) ^',
    'Wait for me.',
    '',
  ].join('\n');

  it('reads the second speaker by name, without the caret', async () => {
    const r = await parseScreenplay(new TextEncoder().encode(fountain));
    expect(r.sourceFormat).toBe('fountain');
    expect(r.scenes[0]?.characters.map((c) => [c.cue, c.speaking])).toEqual([
      ['ZOE', true], ['KIKI', true], ['ODILE', true],
    ]);
    expect(r.scenes[1]?.characters.map((c) => c.cue)).toEqual(['KIKI']);
    expect(r.characters.map((c) => c.normalized).sort()).toEqual(['KIKI', 'ODILE', 'ZOE']);
  });
});
