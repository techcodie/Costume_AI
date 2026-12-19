/**
 * A NUMBERED SCRIPT THAT GAINED A SCENE WITHOUT A NUMBER — and the scene is
 * still found.
 *
 * Scripts typed in a word processor gain scenes after they are numbered, and
 * the new heading is often typed with no number at all: `SCENE 2 – …`, then a
 * plain `INT. TRAM – NIGHT`, then `SCENE 3 – …`. Under the keyword or numbered
 * style nothing read that line — slug.intext.v1 runs only when the whole
 * document is intext — so the inserted scene's action, cast and costume became
 * the tail of the scene before it. A missing scene, with nothing to say so.
 *
 * Measured before writing this: no such line exists in the corpus, the
 * synthetic set, or the ten real episodes checked (`--redact`, counts only).
 * So the case is written here, and the guards are pinned beside it: the ways an
 * unnumbered INT/EXT line sits INSIDE a numbered scene rather than starting one.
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

const speech = (who: string, says: string): string[] => [`${CUE}${who}`, `${DIALOGUE}${says}`, ''];

const scene = (heading: string[], who: string, says: string, wearing: string): string[] => [
  ...heading,
  '',
  `${who} comes in wearing ${wearing}.`,
  '',
  ...speech(who, says),
  '',
];

const VESNA = 'VESNA';
const DRAGUTIN = 'DRAGUTIN MILOSAVLJEVIC';
const INSERTED = `INT. TRAM ${EN} NIGHT`;

/** `SCENE n – …` headings, and one inserted scene typed with no number. */
const KEYWORD_SOURCE = [
  ...scene([`SCENE 1 ${EN} INT. HARBOUR OFFICE ${EN} NIGHT`], VESNA, 'The ship is late again.', 'a navy wool coat'),
  ...scene([`SCENE 2 ${EN} EXT. TRAM STOP ${EN} NIGHT`], DRAGUTIN, 'Two minutes, they said.', 'yellow oilskins'),
  ...scene([INSERTED], 'CONDUCTOR', 'Tickets, please.', 'a peaked cap and a brass-buttoned jacket'),
  ...scene([`SCENE 3 ${EN} INT. VESNA'S FLAT ${EN} KITCHEN ${EN} NIGHT`], VESNA, 'He never came.', 'the wet navy coat'),
  ...scene([`SCENE 4 ${EN} EXT. ROOF ${EN} DAWN`], DRAGUTIN, 'Then we are both late.', 'his oilskins again'),
].join('\n');

/**
 * `12  INT. … 12` headings in both margins, an OMITTED slot, and the same
 * inserted scene. The OMITTED slot is what makes the numbered style win: it
 * counts for slug.numbered.v1 and not for slug.intext.v1, which is the shape
 * of a real shooting script — and the case where today's parser loses the
 * inserted scene. (Without an OMITTED slot intext out-counts numbered by the
 * inserted heading itself, the document is read as intext, and nothing is lost.)
 */
const NUMBERED_SOURCE = [
  ...scene([`1   INT. HARBOUR OFFICE ${EN} NIGHT   1`], VESNA, 'The ship is late again.', 'a navy wool coat'),
  ...scene([`2   EXT. TRAM STOP ${EN} NIGHT   2`], DRAGUTIN, 'Two minutes, they said.', 'yellow oilskins'),
  ...scene([INSERTED], 'CONDUCTOR', 'Tickets, please.', 'a peaked cap and a brass-buttoned jacket'),
  '3   OMITTED   3',
  '',
  '',
  ...scene([`4   INT. VESNA'S FLAT ${EN} KITCHEN ${EN} NIGHT   4`], VESNA, 'He never came.', 'the wet navy coat'),
].join('\n');

const WANT_KEYWORD = [
  { n: '1', slug: `INT. HARBOUR OFFICE ${EN} NIGHT`, cast: [VESNA] },
  { n: '2', slug: `EXT. TRAM STOP ${EN} NIGHT`, cast: [DRAGUTIN] },
  { n: null, slug: INSERTED, cast: ['CONDUCTOR'] },
  { n: '3', slug: `INT. VESNA'S FLAT ${EN} KITCHEN ${EN} NIGHT`, cast: [VESNA] },
  { n: '4', slug: `EXT. ROOF ${EN} DAWN`, cast: [DRAGUTIN] },
];

const WANT_NUMBERED = [
  { n: '1', slug: `INT. HARBOUR OFFICE ${EN} NIGHT`, cast: [VESNA] },
  { n: '2', slug: `EXT. TRAM STOP ${EN} NIGHT`, cast: [DRAGUTIN] },
  { n: null, slug: INSERTED, cast: ['CONDUCTOR'] },
  { n: '3', slug: 'OMITTED', cast: [] },
  { n: '4', slug: `INT. VESNA'S FLAT ${EN} KITCHEN ${EN} NIGHT`, cast: [VESNA] },
];

const shape = (r: ParseResult): { n: string | null; slug: string; cast: string[] }[] =>
  r.scenes.map((s) => ({ n: s.displayNumber, slug: s.slug, cast: s.characters.map((c) => c.cue) }));

let dir = '';
const parsed = new Map<string, ParseResult>();

beforeAll(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'unnumbered-inserted-'));
  for (const [name, source] of [['keyword', KEYWORD_SOURCE], ['numbered', NUMBERED_SOURCE]] as const) {
    const pdf = path.join(dir, `${name}.pdf`);
    await renderTextToPdf(source, pdf);
    parsed.set(`${name}/text`, await parseScreenplay(source));
    parsed.set(`${name}/pdf`, await parseScreenplay(new Uint8Array(await readFile(pdf))));
  }
});
afterAll(async () => { if (dir !== '') await rm(dir, { recursive: true, force: true }); });

const result = (key: string): ParseResult => {
  const r = parsed.get(key);
  if (r === undefined) throw new Error(`no parse for ${key}`);
  return r;
};

describe.each([
  { name: 'keyword', style: 'scene_keyword', want: WANT_KEYWORD },
  { name: 'numbered', style: 'numbered', want: WANT_NUMBERED },
])('a $name script with one scene inserted without a number', ({ name, style, want }) => {
  describe.each(['text', 'pdf'])('%s', (format) => {
    const r = (): ParseResult => result(`${name}/${format}`);

    it(`is read in the document's own numbered style (${style})`, () => {
      expect(r().profile.style).toBe(style);
    });

    it('finds the inserted scene, in its place, with its own cast', () => {
      expect(shape(r())).toEqual(want);
    });

    it('leaves the inserted scene WITHOUT a number — none is invented', () => {
      const inserted = r().scenes.find((s) => s.slug === INSERTED && s.displayNumber === null);
      expect(inserted?.boundaryRuleId).toBe('slug.unnumbered.v1');
      // Every other scene still carries the number printed for it.
      expect(r().scenes.filter((s) => s.displayNumber === null)).toHaveLength(1);
    });

    it('says so, once, at the inserted heading', () => {
      const said = r().warnings.filter((w) => w.code === 'unnumbered_scene');
      expect(said).toHaveLength(1);
      const inserted = r().scenes.find((s) => s.boundaryRuleId === 'slug.unnumbered.v1');
      expect(said[0]?.lineIndex).toBe(inserted?.lineStart);
      expect(said[0]?.severity).toBe('warn');
      expect(said[0]?.message).toContain('no printed scene number');
      // By the printed numbers either side: how a person finds it on paper.
      expect(said[0]?.message).toContain('between scenes 2 and 3');
    });
  });
});

describe('the rule reads; it does not vote', () => {
  it('the profile counts are the other rules\' own: one intext candidate, four keyword', () => {
    // slug.unnumbered.v1 names intext as the heading form it reads. Voting, it
    // would count the inserted heading a second time for intext — and on a
    // script with a few inserts, hand intext the document whose numbering it
    // exists to respect.
    const counts = result('keyword/text').profile.candidateCounts;
    expect(counts.intext).toBe(1);
    expect(counts.scene_keyword).toBe(4);
  });
});

describe('a scene inserted straight after an OMITTED slot', () => {
  it('is a scene: an omitted slot has no content for the heading to complete', async () => {
    const r = await parseScreenplay([
      ...scene([`1   INT. HARBOUR OFFICE ${EN} NIGHT   1`], VESNA, 'The ship is late again.', 'a navy wool coat'),
      '2   OMITTED   2',
      '',
      '',
      ...scene([INSERTED], 'CONDUCTOR', 'Tickets, please.', 'a peaked cap'),
      ...scene([`3   INT. VESNA'S FLAT ${EN} KITCHEN ${EN} NIGHT   3`], VESNA, 'He never came.', 'the wet navy coat'),
    ].join('\n'));
    expect(r.profile.style).toBe('numbered');
    expect(shape(r)).toEqual([
      { n: '1', slug: `INT. HARBOUR OFFICE ${EN} NIGHT`, cast: [VESNA] },
      { n: '2', slug: 'OMITTED', cast: [] },
      { n: null, slug: INSERTED, cast: ['CONDUCTOR'] },
      { n: '3', slug: `INT. VESNA'S FLAT ${EN} KITCHEN ${EN} NIGHT`, cast: [VESNA] },
    ]);
  });
});

// ---------------------------------------------------------------------------
// Where an unnumbered INT/EXT line is NOT a new scene
// ---------------------------------------------------------------------------

/** Parse a keyword-style document and report its scenes as number + cast. */
async function scenesOf(lines: string[]): Promise<{ n: string | null; cast: string[] }[]> {
  const r = await parseScreenplay(lines.join('\n'));
  expect(r.profile.style).toBe('scene_keyword');
  return r.scenes.map((s) => ({ n: s.displayNumber, cast: s.characters.map((c) => c.cue) }));
}

const FIRST = scene([`SCENE 1 ${EN} INT. HARBOUR OFFICE ${EN} NIGHT`], VESNA, 'The ship is late.', 'a navy coat');
const LAST = scene([`SCENE 3 ${EN} EXT. ROOF ${EN} DAWN`], DRAGUTIN, 'Late again.', 'oilskins');

describe('an unnumbered INT/EXT line INSIDE a numbered scene does not start one', () => {
  it('the second line of a two-line heading: the number line above has no INT/EXT of its own', async () => {
    const got = await scenesOf([
      ...FIRST,
      `SCENE 2 ${EN} DAY 2`,
      `EXT. FISH MARKET ${EN} DAY`,
      '',
      'CONDUCTOR, off duty, buys bread in a cardigan.',
      '',
      ...speech('CONDUCTOR', 'Two loaves.'),
      '',
      ...LAST,
    ]);
    expect(got).toEqual([{ n: '1', cast: [VESNA] }, { n: '2', cast: ['CONDUCTOR'] }, { n: '3', cast: [DRAGUTIN] }]);
  });

  it('a heading directly under a numbered heading, nothing between: the number keeps its content', async () => {
    // Read as a new scene, scene 2 would be an empty heading and its cast would
    // sit in an unnumbered scene — the number a schedule cites, detached from
    // everything it numbers.
    const got = await scenesOf([
      ...FIRST,
      `SCENE 2 ${EN} EXT. VESNA'S BUILDING ${EN} NIGHT`,
      '',
      `INT. VESNA'S BUILDING ${EN} STAIRWELL ${EN} NIGHT`,
      '',
      'CONDUCTOR climbs in a peaked cap.',
      '',
      ...speech('CONDUCTOR', 'Fourth floor.'),
      '',
      ...LAST,
    ]);
    expect(got).toEqual([{ n: '1', cast: [VESNA] }, { n: '2', cast: ['CONDUCTOR'] }, { n: '3', cast: [DRAGUTIN] }]);
  });

  it('an intercut location, after an INTERCUT marker', async () => {
    const got = await scenesOf([
      ...FIRST,
      `SCENE 2 ${EN} INT. VESNA'S FLAT ${EN} NIGHT`,
      '',
      'VESNA dials, in a dressing gown.',
      '',
      ...speech(VESNA, 'Pick up.'),
      'INTERCUT WITH:',
      '',
      `INT. HARBOUR OFFICE ${EN} NIGHT`,
      '',
      'CONDUCTOR answers, still in his jacket.',
      '',
      ...speech('CONDUCTOR', 'Harbour office.'),
      '',
      ...LAST,
    ]);
    expect(got).toEqual([{ n: '1', cast: [VESNA] }, { n: '2', cast: [VESNA, 'CONDUCTOR'] }, { n: '3', cast: [DRAGUTIN] }]);
  });

  it('an intercut location, with the INTERCUT marker after it', async () => {
    const got = await scenesOf([
      ...FIRST,
      `SCENE 2 ${EN} INT. VESNA'S FLAT ${EN} NIGHT`,
      '',
      'VESNA dials, in a dressing gown.',
      '',
      `INT. HARBOUR OFFICE ${EN} NIGHT`,
      '',
      'CONDUCTOR answers, still in his jacket.',
      '',
      `INTERCUT ${EN} PHONE CALL`,
      '',
      ...speech(VESNA, 'Pick up.'),
      ...speech('CONDUCTOR', 'Harbour office.'),
      '',
      ...LAST,
    ]);
    expect(got).toEqual([{ n: '1', cast: [VESNA] }, { n: '2', cast: [VESNA, 'CONDUCTOR'] }, { n: '3', cast: [DRAGUTIN] }]);
  });

  it('a flashback inside the scene, opened by a FLASHBACK line above it', async () => {
    const got = await scenesOf([
      ...FIRST,
      `SCENE 2 ${EN} INT. VESNA'S FLAT ${EN} NIGHT`,
      '',
      'VESNA opens a tin box of photographs.',
      '',
      `FLASHBACK ${EN} NOVEMBER 3, 1991`,
      '',
      `EXT. VILLAGE SQUARE ${EN} DAY (FLASHBACK)`,
      '',
      'YOUNG VESNA runs past in a red school pinafore.',
      '',
      ...speech('YOUNG VESNA', 'Wait for me!'),
      '',
      ...LAST,
    ]);
    expect(got).toEqual([{ n: '1', cast: [VESNA] }, { n: '2', cast: ['YOUNG VESNA'] }, { n: '3', cast: [DRAGUTIN] }]);
  });

  it('a cutaway the scene returns from: BACK TO PRESENT below it', async () => {
    const got = await scenesOf([
      ...FIRST,
      `SCENE 2 ${EN} INT. VESNA'S FLAT ${EN} NIGHT`,
      '',
      'VESNA opens a tin box of photographs.',
      '',
      `EXT. VILLAGE SQUARE ${EN} DAY`,
      '',
      'YOUNG VESNA runs past in a red school pinafore.',
      '',
      'BACK TO PRESENT',
      '',
      'VESNA closes the box.',
      '',
      ...speech(VESNA, 'Enough.'),
      '',
      ...LAST,
    ]);
    expect(got).toEqual([{ n: '1', cast: [VESNA] }, { n: '2', cast: [VESNA] }, { n: '3', cast: [DRAGUTIN] }]);
  });

  it('a line with no time of day is not a strict heading, and stays action', async () => {
    const got = await scenesOf([
      ...FIRST,
      `SCENE 2 ${EN} EXT. TRAM STOP ${EN} NIGHT`,
      '',
      'DRAGUTIN waits in yellow oilskins.',
      '',
      'INT. TRAM',
      '',
      'CONDUCTOR punches his ticket.',
      '',
      ...speech('CONDUCTOR', 'Ticket.'),
      '',
      ...LAST,
    ]);
    expect(got).toEqual([{ n: '1', cast: [VESNA] }, { n: '2', cast: ['CONDUCTOR'] }, { n: '3', cast: [DRAGUTIN] }]);
  });
});

describe('a closed flashback does not hide a scene inserted after it', () => {
  it('BACK TO PRESENT closes the FLASHBACK above, so the heading below it is a scene', async () => {
    const got = await scenesOf([
      ...FIRST,
      `SCENE 2 ${EN} INT. VESNA'S FLAT ${EN} NIGHT`,
      '',
      'VESNA opens a tin box of photographs.',
      '',
      'FLASHBACK',
      '',
      'YOUNG VESNA runs past in a red school pinafore.',
      '',
      'BACK TO PRESENT',
      '',
      ...speech(VESNA, 'Enough.'),
      '',
      ...scene([INSERTED], 'CONDUCTOR', 'Tickets, please.', 'a peaked cap'),
      ...LAST,
    ]);
    expect(got).toEqual([
      { n: '1', cast: [VESNA] },
      { n: '2', cast: [VESNA] },
      { n: null, cast: ['CONDUCTOR'] },
      { n: '3', cast: [DRAGUTIN] },
    ]);
  });
});

describe('a montage, a trailing INTERCUT, a split screen and a bracketed label keep their places inside the scene', () => {
  /*
   * Found by review: markerOf knew INTERCUT and FLASHBACK only at the START of
   * a line, and nothing about montages. So a montage's shots typed as headings
   * became unnumbered scenes, the far end of `PHONE CONVERSATION - INTERCUT:`
   * and of `SPLIT SCREEN:` split off, and `(FLASHBACK)` between a number line
   * and its heading counted as action — each with a false "no printed scene
   * number" warning.
   */
  const MONTAGE_ITEMS = [
    `INT. DRAWING OFFICE ${EN} DAY`,
    '',
    'Vesna redraws the hull, sheet after sheet.',
    '',
    `EXT. DRY DOCK ${EN} NIGHT`,
    '',
    'Vesna on a ladder with a torch, checking the plating.',
    '',
    `INT. CANTEEN ${EN} DAY`,
    '',
    'Vesna asleep over a cold lunch.',
    '',
  ];

  it('a bare MONTAGE: its shots are items of scene 2, not scenes', async () => {
    const got = await scenesOf([
      ...FIRST,
      `SCENE 2 ${EN} INT./EXT. SHIPYARD ${EN} DAY`,
      '',
      'MONTAGE:',
      '',
      ...MONTAGE_ITEMS,
      'END MONTAGE',
      '',
      ...LAST,
    ]);
    expect(got).toEqual([{ n: '1', cast: [VESNA] }, { n: '2', cast: [] }, { n: '3', cast: [DRAGUTIN] }]);
  });

  it('a SERIES OF SHOTS likewise', async () => {
    const got = await scenesOf([
      ...FIRST,
      `SCENE 2 ${EN} INT./EXT. SHIPYARD ${EN} DAY`,
      '',
      'SERIES OF SHOTS:',
      '',
      ...MONTAGE_ITEMS,
      'END SERIES OF SHOTS',
      '',
      ...LAST,
    ]);
    expect(got).toEqual([{ n: '1', cast: [VESNA] }, { n: '2', cast: [] }, { n: '3', cast: [DRAGUTIN] }]);
  });

  it('END MONTAGE closes it: a heading inserted after the montage is still a scene', async () => {
    const got = await scenesOf([
      ...FIRST,
      `SCENE 2 ${EN} INT./EXT. SHIPYARD ${EN} DAY`,
      '',
      'MONTAGE:',
      '',
      ...MONTAGE_ITEMS,
      'END MONTAGE',
      '',
      ...scene([INSERTED], 'CONDUCTOR', 'Tickets, please.', 'a peaked cap'),
      ...LAST,
      // Enough numbered scenes that the keyword style still outnumbers the
      // montage's INT/EXT items: the style vote is not what this test is about.
      ...scene([`SCENE 4 ${EN} INT. HARBOUR OFFICE ${EN} DAY`], VESNA, 'Still late.', 'a dry coat'),
      ...scene([`SCENE 5 ${EN} EXT. QUAY ${EN} DAY`], DRAGUTIN, 'Here it comes.', 'oilskins'),
    ]);
    expect(got).toEqual([
      { n: '1', cast: [VESNA] },
      { n: '2', cast: [] },
      { n: null, cast: ['CONDUCTOR'] },
      { n: '3', cast: [DRAGUTIN] },
      { n: '4', cast: [VESNA] },
      { n: '5', cast: [DRAGUTIN] },
    ]);
  });

  it.each([
    ['PHONE CONVERSATION - INTERCUT:'],
    ['SPLIT SCREEN:'],
  ])('the far end of a call marked %s is inside scene 2', async (marker) => {
    const got = await scenesOf([
      ...FIRST,
      `SCENE 2 ${EN} INT. VESNA'S FLAT ${EN} NIGHT`,
      '',
      'VESNA dials. It rings a long time.',
      '',
      marker,
      '',
      `INT. HARBOUR OFFICE ${EN} NIGHT`,
      '',
      'CONDUCTOR picks up.',
      '',
      ...speech('CONDUCTOR', 'Harbour office.'),
      ...speech(VESNA, 'The ship is late.'),
      '',
      ...LAST,
    ]);
    expect(got).toEqual([{ n: '1', cast: [VESNA] }, { n: '2', cast: ['CONDUCTOR', VESNA] }, { n: '3', cast: [DRAGUTIN] }]);
  });

  it('a (FLASHBACK) label between the number line and its heading: one scene, numbered', async () => {
    const r = await parseScreenplay([
      ...FIRST,
      `SCENE 2 ${EN} DAY 2`,
      '(FLASHBACK)',
      `EXT. DRY DOCK ${EN} NIGHT`,
      '',
      'CONDUCTOR, younger, in a cadet uniform.',
      '',
      ...speech('CONDUCTOR', 'Two loaves.'),
      '',
      ...LAST,
    ].join('\n'));
    expect(r.scenes.map((s) => ({ n: s.displayNumber, cast: s.characters.map((c) => c.cue) })))
      .toEqual([{ n: '1', cast: [VESNA] }, { n: '2', cast: ['CONDUCTOR'] }, { n: '3', cast: [DRAGUTIN] }]);
    expect(r.warnings.map((w) => w.code)).not.toContain('unnumbered_scene');
  });
});

describe('one inserted INT/EXT heading does not hand a long numbered script to intext', () => {
  /*
   * Found by review. In a script whose numbered headings print no INT/EXT
   * (`SCENE 7 - DRY DOCK - NIGHT`, `7. DRY DOCK - NIGHT`), the one heading
   * typed later as `INT. BRIDGE - MORNING` was the only intext candidate. The
   * relative gate read 19 >= 1 x 3 as the wrapper over-matching and rejected
   * it, slug.unnumbered.v1 (which runs only under the wrapper) never ran, and
   * intext won with ONE boundary: the ten scenes above it belonged to no
   * scene, with no warning.
   */
  const PLACES = ['SHIPYARD OFFICE - DAY', 'DRY DOCK - NIGHT', 'CANTEEN - DAY', 'QUAY - DAWN', 'TRAM DEPOT - NIGHT'];
  const WHO = [VESNA, 'ALEXEI', 'SERGEI', DRAGUTIN];
  const body = (n: number): string[] => ['', 'Rain on the glass.', '', ...speech(WHO[n % WHO.length] ?? VESNA, `Line ${n}.`)];
  const build = (heading: (n: number, place: string) => string, insert: boolean): string => {
    const out: string[] = [];
    for (let n = 1; n <= 19; n += 1) {
      out.push(heading(n, PLACES[n % PLACES.length] ?? 'QUAY - DAWN'), ...body(n));
      if (n === 10) out.push(insert ? 'INT. BRIDGE - MORNING' : heading(10.5, 'BRIDGE - MORNING').replace('10.5', '10A'), ...body(99));
    }
    return out.join('\n');
  };
  const keyword = (n: number, place: string): string => `SCENE ${n} - ${place}`;
  const numbered = (n: number, place: string): string => `${n}. ${place}`;

  it.each([
    ['scene_keyword', keyword],
    ['numbered', numbered],
  ] as const)('%s: twenty scenes, the inserted one unnumbered, and every line in a scene', async (style, heading) => {
    const control = await parseScreenplay(build(heading, false));
    expect(control.profile.style).toBe(style);
    expect(control.scenes).toHaveLength(20);

    const r = await parseScreenplay(build(heading, true));
    expect(r.profile.style).toBe(style);
    expect(r.scenes).toHaveLength(20);
    expect(r.scenes[0]?.lineStart).toBe(0);
    expect(r.scenes.filter((s) => s.displayNumber === null).map((s) => s.slug)).toEqual(['INT. BRIDGE - MORNING']);
    expect(r.warnings.filter((w) => w.code === 'unnumbered_scene')).toHaveLength(1);
  });
});

describe('an inserted heading that wraps onto a second line in a PDF', () => {
  /*
   * Found by review. The rule asked for a time of day on the heading's own
   * line, so a heading too long for one line — its time on the wrapped second
   * line, which scenes.ts already joins for a PDF — was declined, and the
   * inserted scene's cast merged into the scene above it.
   */
  it('is read as one heading, with its time, and starts its own scene', async () => {
    const source = [
      ...FIRST,
      ...scene([`SCENE 2 ${EN} EXT. TRAM STOP ${EN} NIGHT`], DRAGUTIN, 'Two minutes, they said.', 'yellow oilskins'),
      ...scene(
        ['INT. MILOSAVLJEVIC HOUSE - COURTYARD DECORATED FOR THE', 'WEDDING - NIGHT'],
        'CONDUCTOR',
        'Forty chairs. We asked for sixty.',
        'a borrowed suit',
      ),
      ...LAST,
    ].join('\n');
    const dirPath = await mkdtemp(path.join(tmpdir(), 'wrapped-inserted-'));
    try {
      const pdf = path.join(dirPath, 'wrapped.pdf');
      await renderTextToPdf(source, pdf);
      const r = await parseScreenplay(new Uint8Array(await readFile(pdf)));
      expect(r.profile.style).toBe('scene_keyword');
      expect(r.scenes.map((s) => ({ n: s.displayNumber, cast: s.characters.map((c) => c.cue) }))).toEqual([
        { n: '1', cast: [VESNA] },
        { n: '2', cast: [DRAGUTIN] },
        { n: null, cast: ['CONDUCTOR'] },
        { n: '3', cast: [DRAGUTIN] },
      ]);
      expect(r.scenes[2]?.slug).toBe('INT. MILOSAVLJEVIC HOUSE - COURTYARD DECORATED FOR THE WEDDING - NIGHT');
      expect(r.scenes[2]?.timeOfDay).toBe('NIGHT');
    } finally {
      await rm(dirPath, { recursive: true, force: true });
    }
  });
});

describe('a trailing INTERCUT marker also names the scene an intercut', () => {
  it.each([['PHONE CONVERSATION - INTERCUT:'], ['SPLIT SCREEN:']])('%s', async (marker) => {
    const r = await parseScreenplay([
      ...FIRST,
      `SCENE 2 ${EN} INT. VESNA'S FLAT ${EN} NIGHT`,
      '',
      'VESNA dials. It rings a long time.',
      '',
      marker,
      '',
      `INT. HARBOUR OFFICE ${EN} NIGHT`,
      '',
      ...speech('CONDUCTOR', 'Harbour office.'),
      '',
      ...LAST,
    ].join('\n'));
    expect(r.scenes.map((s) => s.sceneKind)).toEqual(['standard', 'intercut', 'standard']);
  });
});
