/**
 * A SCENE HEADING TOO LONG FOR ONE LINE WRAPS ONTO THE NEXT — see `headingWrap`
 * in src/scenes.ts.
 *
 * Found by a 60-scene stress script on 11 Dec 2026: every heading longer than
 * the 6" line lost its second half, so the scene had no time of day, a
 * truncated location, and its first "action" line was the rest of the heading.
 * No corpus PDF has a heading that long, which is why the corpus stayed green
 * through it.
 *
 * Rendered with the corpus's own PDF renderer (Courier 12, column N at
 * 1.5in + N x 7.2pt, 12pt leading), so the geometry is the geometry every PDF
 * fixture has.
 */
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { parseScreenplay } from '../src/index.js';
import { renderTextToPdf } from './tools/render-pdf.js';

const CUE = ' '.repeat(22);
const DIALOGUE = ' '.repeat(10);

/** Three scenes: a wrapped heading, a complete heading over a capitals line, and a heading the blank line separates. */
const SOURCE = [
  'INT. VESNA\'S APARTMENT - THE KITCHEN WITH THE BROKEN WINDOW',
  'OVER THE COURTYARD - NIGHT',
  '',
  'Rain on the glass. VESNA sorts buttons into a tin.',
  '',
  `${CUE}VESNA`,
  `${DIALOGUE}Not the brass ones. Not tonight.`,
  '',
  'EXT. HARBOUR - DAY',
  'A HORN SOUNDS ACROSS THE WATER.',
  '',
  `${CUE}DRAGUTIN MILOSAVLJEVIC`,
  `${DIALOGUE}They are early.`,
  '',
  'INT. DRAGUTIN\'S WORKSHOP',
  '',
  'A BENCH. A LAMP. NOTHING ELSE.',
  '',
  `${CUE}DRAGUTIN MILOSAVLJEVIC`,
  `${DIALOGUE}Close the door.`,
  '',
].join('\n');

let dir = '';
let scenes: Awaited<ReturnType<typeof parseScreenplay>>['scenes'] = [];

beforeAll(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'wrapped-heading-'));
  const pdf = path.join(dir, 'wrapped.pdf');
  await renderTextToPdf(SOURCE, pdf);
  scenes = (await parseScreenplay(new Uint8Array(await readFile(pdf)))).scenes;
});
afterAll(async () => { if (dir !== '') await rm(dir, { recursive: true, force: true }); });

describe('a heading too long for one line', () => {
  it('finds all three scenes — the wrap does not start or swallow one', () => {
    expect(scenes).toHaveLength(3);
  });

  it('joins the second line to the heading, so the scene keeps its time of day', () => {
    const [first] = scenes;
    expect(first?.slug).toBe('INT. VESNA\'S APARTMENT - THE KITCHEN WITH THE BROKEN WINDOW OVER THE COURTYARD - NIGHT');
    expect(first?.timeOfDay).not.toBeNull();
    expect(first?.timeOfDayRaw).toBe('NIGHT');
  });

  it('does not leave the second line in the body as if it were action', () => {
    expect(scenes[0]?.body.split('\n')[0]).toMatch(/^Rain on the glass/);
  });

  it('leaves a complete heading alone, even with a capitals line straight under it', () => {
    expect(scenes[1]?.slug).toBe('EXT. HARBOUR - DAY');
    expect(scenes[1]?.body.split('\n')[0]).toBe('A HORN SOUNDS ACROSS THE WATER.');
  });

  it('does not join across the blank line that separates a heading from its action', () => {
    expect(scenes[2]?.slug).toBe('INT. DRAGUTIN\'S WORKSHOP');
    expect(scenes[2]?.timeOfDayRaw).toBeNull();
    expect(scenes[2]?.body.split('\n')[0]).toBe('A BENCH. A LAMP. NOTHING ELSE.');
  });
});
