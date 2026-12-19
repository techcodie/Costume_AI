/**
 * ONE HEADING, ONE SPELLING — whichever rule read it.
 *
 * Writers who type in a word processor get an EN DASH (–) between the parts
 * of a heading, because Word autocorrects ` - ` to ` – `. `Scene.slug` is the
 * heading as printed with only its structural affixes (scene number, SCENE
 * keyword) removed, so the dash the writer printed is the dash the slug holds.
 *
 * It was not. slug.intext.v1 kept the printed text when there was nothing to
 * strip, while slug.scenekeyword.v1, slug.numbered.v1, slug.montage.v1 — and
 * slug.intext.v1 itself whenever a scene number was stripped — rebuilt the
 * slug from a copy whose dashes had been turned into hyphens. So the same
 * words came back as `PLACE – NIGHT` from one rule and `PLACE - NIGHT` from the
 * next, in one script, depending only on how the number was typed.
 *
 * Splitting a heading into location and time still treats every dash alike
 * (heading.ts normalises before it splits), so keeping the printed dash costs
 * nothing there — asserted at the bottom.
 */
import { describe, expect, it } from 'vitest';

import { parseHeading } from '../src/heading.js';
import { parseScreenplay } from '../src/index.js';
import { slugIntextV1 } from '../src/rules/slugIntext.js';
import { slugMontageV1 } from '../src/rules/slugMontage.js';
import { slugNumberedV1 } from '../src/rules/slugNumbered.js';
import { slugSceneKeywordV1 } from '../src/rules/slugSceneKeyword.js';
import { ctx, line } from './rules/helpers.js';

const EN = '–';

describe('every rule keeps the dash that was printed', () => {
  it.each([
    ['slug.intext.v1, nothing stripped', slugIntextV1, `INT. HARBOUR OFFICE ${EN} NIGHT`, `INT. HARBOUR OFFICE ${EN} NIGHT`],
    ['slug.intext.v1, a scene number stripped', slugIntextV1, `12 INT. HARBOUR OFFICE ${EN} NIGHT 12`, `INT. HARBOUR OFFICE ${EN} NIGHT`],
    ['slug.scenekeyword.v1', slugSceneKeywordV1, `SCENE 12 ${EN} INT. HARBOUR OFFICE ${EN} NIGHT`, `INT. HARBOUR OFFICE ${EN} NIGHT`],
    ['slug.numbered.v1', slugNumberedV1, `12. HARBOUR OFFICE ${EN} NIGHT`, `HARBOUR OFFICE ${EN} NIGHT`],
    ['slug.montage.v1', slugMontageV1, `MONTAGE ${EN} THE LONG WINTER`, `MONTAGE ${EN} THE LONG WINTER`],
  ])('%s', (_name, rule, printed, slug) => {
    expect(rule.test(ctx(line(printed)))?.slug).toBe(slug);
  });

  it('the hyphen a writer typed is kept too — nothing is converted either way', () => {
    expect(slugSceneKeywordV1.test(ctx(line('SCENE 12 - INT. HARBOUR OFFICE - NIGHT')))?.slug)
      .toBe('INT. HARBOUR OFFICE - NIGHT');
  });

  it('an en dash between keyword and heading is still a separator, not part of the slug', () => {
    const m = slugSceneKeywordV1.test(ctx(line(`SCENE 7 ${EN} EXT. QUAY ${EN} DAWN`)));
    expect(m?.displayNumber).toBe('7');
    expect(m?.slug).toBe(`EXT. QUAY ${EN} DAWN`);
    expect(m?.intExt).toBe('EXT');
  });

  it('location and time split the same way whichever dash was printed', () => {
    const en = parseHeading(`INT. HARBOUR OFFICE ${EN} STAIRS ${EN} NIGHT`);
    const hyphen = parseHeading('INT. HARBOUR OFFICE - STAIRS - NIGHT');
    expect(en.locationParts).toEqual(hyphen.locationParts);
    expect(en.timeOfDayRaw).toBe(hyphen.timeOfDayRaw);
    expect(en.time).toEqual({ kind: 'absolute', value: 'NIGHT' });
  });

  it('a titled montage keeps MONTAGE out of the location after an en dash, as after a hyphen', () => {
    expect(parseHeading(`MONTAGE ${EN} THE LONG WINTER`).locationParts)
      .toEqual(parseHeading('MONTAGE - THE LONG WINTER').locationParts);
    expect(parseHeading(`MONTAGE ${EN} THE LONG WINTER`).locationParts).toEqual(['THE LONG WINTER']);
  });
});

describe('end to end: a keyword script typed with en dashes', () => {
  const CUE = ' '.repeat(22);
  const DIALOGUE = ' '.repeat(10);
  const SOURCE = [
    `SCENE 1 ${EN} INT. HARBOUR OFFICE ${EN} NIGHT`,
    '',
    'VESNA, in a navy wool coat, files a manifest.',
    '',
    `${CUE}VESNA`,
    `${DIALOGUE}The ship is late again.`,
    '',
    `SCENE 2 ${EN} EXT. QUAY ${EN} DAWN`,
    '',
    'DRAGUTIN MILOSAVLJEVIC waits in oilskins.',
    '',
    `${CUE}DRAGUTIN MILOSAVLJEVIC`,
    `${DIALOGUE}It came in at four.`,
    '',
  ].join('\n');

  it('slugs hold the printed en dashes, and time of day is still read', async () => {
    const r = await parseScreenplay(SOURCE);
    expect(r.scenes.map((s) => s.slug)).toEqual([
      `INT. HARBOUR OFFICE ${EN} NIGHT`,
      `EXT. QUAY ${EN} DAWN`,
    ]);
    expect(r.scenes.map((s) => s.timeOfDay)).toEqual(['NIGHT', 'DAWN']);
    expect(r.scenes.map((s) => s.location)).toEqual(['HARBOUR OFFICE', 'QUAY']);
  });
});
