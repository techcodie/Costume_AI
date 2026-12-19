/**
 * ONE WRITER, FIVE WAYS OF TYPING A SCENE NUMBER — and every scene still found.
 *
 * Indian scripts typed in a word processor mix their numbering inside one
 * document: `SCENE 1` alone on the line ABOVE the heading, `Sc. 2  EXT. …`,
 * `SCENE 3 – INT. …`, `SC 4. INT. …`, `SCENE 5: EXT. …`. Found by the synthetic
 * script j-indian-short-a4 (8 scenes): the parser returned the WHOLE FILM AS
 * ONE SCENE, in both its PDF and its text form.
 *
 * Three things went wrong together, and this file holds all three:
 *
 *   1. slug.scenekeyword.v1 did not know the abbreviation SC. / SC, and
 *      declined a bare `SCENE 1` line even with the heading directly below it.
 *   2. The heading below `SCENE 1` matched slug.intext.v1 — one intext
 *      candidate against eight keyword ones — and the RELATIVE gate read that
 *      as the keyword style over-matching ("a lower-priority style with 3x the
 *      matches is matching something other than headings"), when every one of
 *      the eight carries INT/EXT and is a heading on any reading.
 *   3. Nothing else survived, so the fallback returned one scene.
 *
 * The source is invented, in the corpus's anonymised vocabulary.
 */
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { parseScreenplay } from '../src/index.js';
import type { ParseResult } from '../src/index.js';
import { renderTextToPdf } from './tools/render-pdf.js';

const EN = '–';
const CUE = ' '.repeat(22);
const DIALOGUE = ' '.repeat(10);

const scene = (heading: string[], who: string, says: string, wearing: string): string[] => [
  ...heading,
  '',
  `${who} comes in wearing ${wearing}.`,
  '',
  `${CUE}${who}`,
  `${DIALOGUE}${says}`,
  '',
  '',
];

const SOURCE = [
  ...scene(['SCENE 1', `INT. HARBOUR OFFICE ${EN} NIGHT`], 'VESNA', 'The ship is late again.', 'a navy wool coat'),
  ...scene([`Sc. 2  EXT. QUAY ${EN} DAWN`], 'DRAGUTIN MILOSAVLJEVIC', 'It came in at four.', 'yellow oilskins'),
  ...scene([`SCENE 3 ${EN} INT. CUSTOMS SHED ${EN} DAY`], 'VESNA', 'Open the second crate.', 'the same navy coat'),
  ...scene([`SC 4. INT. HARBOUR OFFICE ${EN} STAIRS ${EN} DAY`], 'DRAGUTIN MILOSAVLJEVIC', 'Nobody signs for it.', 'a grey cardigan'),
  ...scene([`SCENE 5: EXT. FISH MARKET ${EN} EVENING`], 'VESNA', 'Then I will sign.', 'a borrowed raincoat'),
  ...scene([`Sc. 6 ${EN} INT. VESNA'S FLAT ${EN} KITCHEN ${EN} NIGHT`], 'DRAGUTIN MILOSAVLJEVIC', 'You kept the manifest.', 'a wet cap'),
  ...scene([`SCENE 7 ${EN} INT. VESNA'S FLAT ${EN} HALL ${EN} CONTINUOUS`], 'VESNA', 'I kept a copy.', 'house slippers'),
  ...scene([`SCENE 8   EXT. ROOF ${EN} EARLY MORNING`], 'DRAGUTIN MILOSAVLJEVIC', 'Then we are both late.', 'his oilskins again'),
].join('\n');

const WANT = [
  { n: '1', slug: `INT. HARBOUR OFFICE ${EN} NIGHT` },
  { n: '2', slug: `EXT. QUAY ${EN} DAWN` },
  { n: '3', slug: `INT. CUSTOMS SHED ${EN} DAY` },
  { n: '4', slug: `INT. HARBOUR OFFICE ${EN} STAIRS ${EN} DAY` },
  { n: '5', slug: `EXT. FISH MARKET ${EN} EVENING` },
  { n: '6', slug: `INT. VESNA'S FLAT ${EN} KITCHEN ${EN} NIGHT` },
  { n: '7', slug: `INT. VESNA'S FLAT ${EN} HALL ${EN} CONTINUOUS` },
  { n: '8', slug: `EXT. ROOF ${EN} EARLY MORNING` },
];

let dir = '';
const parsed: { format: string; r: ParseResult }[] = [];

beforeAll(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'mixed-scene-numbers-'));
  const pdf = path.join(dir, 'mixed.pdf');
  await renderTextToPdf(SOURCE, pdf);
  parsed.push({ format: 'text', r: await parseScreenplay(SOURCE) });
  parsed.push({ format: 'pdf', r: await parseScreenplay(new Uint8Array(await readFile(pdf))) });
});
afterAll(async () => { if (dir !== '') await rm(dir, { recursive: true, force: true }); });

describe.each(['text', 'pdf'])('mixed scene-number typing, %s', (format) => {
  const result = (): ParseResult => {
    const hit = parsed.find((p) => p.format === format);
    if (hit === undefined) throw new Error(`no ${format} parse`);
    return hit.r;
  };

  it('reads the document as SCENE <n> headers, with no style rejected as over-matching', () => {
    const r = result();
    expect(r.profile.style).toBe('scene_keyword');
    expect(r.profile.gates.rejections.filter((g) => g.style === 'scene_keyword')).toEqual([]);
  });

  it('finds all eight scenes, each with the number printed for it', () => {
    const r = result();
    expect(r.scenes).toHaveLength(WANT.length);
    expect(r.scenes.map((s) => ({ n: s.displayNumber, slug: s.slug }))).toEqual(WANT);
  });

  it('the heading under a bare SCENE 1 is the heading, not the first line of action', () => {
    const first = result().scenes[0];
    expect(first?.boundaryRuleId).toBe('slug.scenekeyword.v1');
    expect(first?.timeOfDay).toBe('NIGHT');
    expect(first?.body.split('\n')[0]).toBe('VESNA comes in wearing a navy wool coat.');
  });

  it('every scene has its speaker', () => {
    expect(result().scenes.map((s) => s.characters.map((c) => c.cue))).toEqual(
      WANT.map((_, i) => [i % 2 === 0 ? 'VESNA' : 'DRAGUTIN MILOSAVLJEVIC']),
    );
  });
});

describe('the relative gate still runs: the exemption is for keyword headings that carry INT/EXT', () => {
  it('keyword candidates with no INT/EXT still count against intext', async () => {
    // Pins the GATE DECISION, not a claim that this outcome is right for such a
    // document: three bare-location keyword lines against one intext heading are
    // still 3x, and still rejected as over-matching. Only a keyword heading that
    // itself carries an INT/EXT token is exempt — and an intext heading the
    // keyword style would read as a scene inserted without a number (the next
    // test). This one prints a number of its own, so slug.unnumbered.v1 leaves
    // it to the numbered rules and it still counts for intext.
    const source = [
      ...scene([`12 INT. HARBOUR OFFICE ${EN} NIGHT`], 'VESNA', 'The ship is late.', 'a navy coat'),
      ...scene(['SCENE 2 - QUAY - DAWN'], 'DRAGUTIN MILOSAVLJEVIC', 'Four.', 'oilskins'),
      ...scene(['SCENE 3 - CUSTOMS SHED - DAY'], 'VESNA', 'Open it.', 'the coat'),
      ...scene(['SCENE 4 - FISH MARKET - EVENING'], 'DRAGUTIN MILOSAVLJEVIC', 'No.', 'a cap'),
    ].join('\n');
    const r = await parseScreenplay(source);
    expect(r.profile.gates.rejections).toContainEqual({ style: 'scene_keyword', by: 'relative' });
  });

  it('an unnumbered intext heading the keyword style reads as an inserted scene does not count against it', async () => {
    // The document the test above used before review: one `INT.` heading with
    // no number, then SCENE 2-4. It was rejected as over-matching, intext won
    // with one boundary, and SCENE 2-4 became the tail of one scene. It is a
    // keyword script whose first scene has no number.
    const source = [
      ...scene([`INT. HARBOUR OFFICE ${EN} NIGHT`], 'VESNA', 'The ship is late.', 'a navy coat'),
      ...scene(['SCENE 2 - QUAY - DAWN'], 'DRAGUTIN MILOSAVLJEVIC', 'Four.', 'oilskins'),
      ...scene(['SCENE 3 - CUSTOMS SHED - DAY'], 'VESNA', 'Open it.', 'the coat'),
      ...scene(['SCENE 4 - FISH MARKET - EVENING'], 'DRAGUTIN MILOSAVLJEVIC', 'No.', 'a cap'),
    ].join('\n');
    const r = await parseScreenplay(source);
    expect(r.profile.style).toBe('scene_keyword');
    expect(r.scenes.map((s) => s.displayNumber)).toEqual([null, '2', '3', '4']);
  });
});
