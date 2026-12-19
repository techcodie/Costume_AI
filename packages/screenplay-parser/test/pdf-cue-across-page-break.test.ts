/**
 * A PAGE BREAK IS NOT A BLANK LINE. MEASURE THE BLANK ROWS ACROSS IT.
 *
 * src/extract/pdf.ts set `blankBefore = 1` on the first line of every page.
 * Screenplay software earns that: it never ends a page on a cue (a cue is kept
 * with its speech, and a split speech is marked (MORE)/(CONT'D)), and it drops
 * the blank line before an element that opens a page. A word processor does
 * neither. It breaks wherever the page fills — between a cue and its speech —
 * and it keeps a blank row as a blank row, at the foot of one page or the head
 * of the next.
 *
 * On a flush-left word-processor script, adjacency is the ONLY thing that
 * says a capitalised line is a cue. The fabricated blank at the head of the
 * next page cut the cue at the foot off from its speech, the cue read as
 * action, and the speech went to whoever spoke before.
 *
 *   (A) the fault: measured, a cue at the foot keeps its speech.
 *   (B) a PDF classified by its margins is not measured: a heading that
 *       opens a page there has no blank above it in print, and the page
 *       break is its separation.
 *   (C) the foot of the text block is not assumed: when every page ends on a
 *       blank row, nothing shows where the foot is, and a break keeps its
 *       blank rather than letting a speech swallow the heading below it.
 *   (D) a document that separates paragraphs with SPACING, not empty rows,
 *       is not measured: the space before a paragraph that opens a page is
 *       suppressed, so a break there measures nothing, and a cue that opens
 *       a page after a speech would join the speech.
 *
 * Names are the corpus's own vocabulary; nothing here comes from a script.
 */
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { parseScreenplay } from '../src/index.js';
import type { ParseResult } from '../src/types.js';
import { renderFlushLeft } from './tools/render-flush-left.js';
import { renderTextToPdf } from './tools/render-pdf.js';

/** Every page of the word-processor document holds this many rows. */
const ROWS = 24;

function fill(rows: string[], tag: string): string[] {
  // Pad a page to ROWS with a one-line paragraph and blanks, each line unique.
  const out = [...rows];
  let n = 0;
  while (out.length < ROWS) {
    out.push(out.length === ROWS - 1 ? '' : `Filler ${tag} ${n} lies flat on the page.`);
    n += 1;
  }
  return out;
}

/**
 * Four pages, three page breaks, each break a different case:
 *
 *   1 -> 2  VESNA is the LAST row of a full page; her speech is row 0 of the
 *           next. No blank row either side: blankBefore 0, and she speaks.
 *   2 -> 3  The page ends on a blank row; the next opens on a cue. One blank.
 *   3 -> 4  The page ends full on speech; the next opens with a blank row, then
 *           a cue. One blank.
 *
 * VESNA speaks only across the first break: lose it and she is gone.
 */
const WP_PAGES: string[][] = [
  (() => {
    const rows = [
      'Scene 1 - Day 1 - Harbour Office - Morning',
      'CHARACTERS: DRAGUTIN, VESNA',
      '',
      'A grey coat on a hook, a ledger open on the desk.',
      '',
    ];
    // 5 rows above, five exchanges of 3, then 4 rows: exactly ROWS, so VESNA
    // is the last row of a full page.
    for (let i = 0; i < 5; i += 1) rows.push('DRAGUTIN', `Dragutin asks question ${i}.`, '');
    rows.push('Rain on the window.', 'Nobody moves at all.', '', 'VESNA');
    return rows;
  })(),
  fill(['Vesna answers across the break, quietly.', '', 'DRAGUTIN', 'Dragutin nods at the answer.', ''], 'p2'),
  [
    'SERGEI',
    'Sergei opens the next page with a word.',
    '',
    'Scene 2 - Day 1 - Tram Depot - Night',
    'CHARACTERS: SERGEI, ALEXEI',
    '',
    ...Array.from({ length: ROWS - 6 }, (_, i) => (i % 3 === 0 ? 'SERGEI' : i % 3 === 1 ? `Sergei line ${i}.` : '')),
  ].slice(0, ROWS - 1).concat(['Sergei finishes the page in full.']),
  ['', 'ALEXEI', 'Alexei opens the last page after a blank row.', '', 'The tram bell rings twice.'],
];

function speaking(result: ParseResult, sceneIndex: number): string[] {
  return (result.scenes[sceneIndex]?.characters ?? []).filter((c) => c.speaking).map((c) => c.cue);
}

let dir = '';
beforeAll(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'pdf-cue-break-'));
});
afterAll(async () => {
  if (dir !== '') await rm(dir, { recursive: true, force: true });
});

describe('(A) a word processor breaks a page between a cue and its speech', () => {
  it('counts the blank rows across each page break instead of assuming one', async () => {
    const pdf = path.join(dir, 'wp.pdf');
    await renderFlushLeft(WP_PAGES, pdf);
    const result = await parseScreenplay(new Uint8Array(await readFile(pdf)));

    // The fixture's own geometry, checked: pages 1 and 3 are full, none over.
    expect(WP_PAGES.map((rows) => rows.length)).toEqual([ROWS, ROWS, ROWS, 5]);
    expect(WP_PAGES[0]?.[ROWS - 1]).toBe('VESNA');
    expect(result.pageCount).toBe(WP_PAGES.length);
    const firstBody = (page: number) =>
      result.lines.find((l) => l.page === page && l.type !== 'page_furniture');
    expect(firstBody(2)?.text).toBe('Vesna answers across the break, quietly.');
    expect(firstBody(2)?.blankBefore).toBe(0);
    expect(firstBody(3)?.text).toBe('SERGEI');
    expect(firstBody(3)?.blankBefore).toBe(1);
    expect(firstBody(4)?.text).toBe('ALEXEI');
    expect(firstBody(4)?.blankBefore).toBe(1);
  });

  it('keeps the cue at the foot of a page with its speech on the next', async () => {
    const pdf = path.join(dir, 'wp.pdf');
    await renderFlushLeft(WP_PAGES, pdf);
    const result = await parseScreenplay(new Uint8Array(await readFile(pdf)));

    expect(result.scenes).toHaveLength(2);
    expect(speaking(result, 0)).toEqual(['DRAGUTIN', 'VESNA', 'SERGEI']);
    expect(speaking(result, 1)).toEqual(['SERGEI', 'ALEXEI']);
    // The cues that open pages 3 and 4 stay cues: a blank row on either side
    // of a break still separates.
    const opening = (page: number) =>
      result.lines.find((l) => l.page === page && l.type !== 'page_furniture')?.type;
    expect(opening(3)).toBe('character');
    expect(opening(4)).toBe('character');
  });
});

describe('(B) screenplay software drops the blank before an element that opens a page', () => {
  /**
   * Custom-style headings (a recurring location line, no INT./EXT.) — the
   * style whose rule requires separation above every heading. Page one is the
   * longest page and page two opens on a heading with no blank row above it:
   * exactly what screenplay software prints, and what a form-feed render with
   * its boundary blanks stripped produces. Classified by margin, so the break
   * is NOT measured and keeps the separation it always had.
   */
  const at = (col: number, text: string): string => `${' '.repeat(col)}${text}`;
  const scene = (place: string, who: string[], beats: number): string[] => {
    const rows = [place, '', `${place.toLowerCase()} in grey light, the radiator ticking.`, ''];
    for (let i = 0; i < beats; i += 1) {
      const name = who[i % who.length] ?? 'VESNA';
      rows.push(at(22, name), at(10, `${name.toLowerCase()} says line ${i} in ${place.toLowerCase()}.`), '');
    }
    return rows;
  };
  const SOURCE = [
    // Each page opens on a DIFFERENT heading: one heading at the top of two
    // pages of three is, correctly, a running-header candidate.
    [...scene('THE TRAM DEPOT', ['VESNA', 'DRAGUTIN'], 6), '', ...scene('THE HARBOUR OFFICE', ['ALEXEI', 'SERGEI'], 6)],
    [...scene('THE HARBOUR OFFICE', ['DRAGUTIN', 'VESNA'], 3)],
    [...scene('THE RIVER BRIDGE', ['SERGEI', 'VESNA'], 3), '', ...scene('THE TRAM DEPOT', ['ALEXEI', 'DRAGUTIN'], 3)],
  ]
    .map((rows) => rows.join('\n'))
    .join('\n\f\n');

  it('a heading that opens a page after a full page is still a heading', async () => {
    const pdf = path.join(dir, 'custom.pdf');
    await renderTextToPdf(SOURCE, pdf);
    const result = await parseScreenplay(new Uint8Array(await readFile(pdf)));

    expect(result.profile.style).toBe('custom');
    const pageTwoOpens = result.lines.find((l) => l.page === 2 && l.type !== 'page_furniture');
    expect(pageTwoOpens?.text).toBe('THE HARBOUR OFFICE');
    expect(pageTwoOpens?.blankBefore).toBe(1);
    expect(result.scenes.map((s) => s.slug)).toEqual([
      'THE TRAM DEPOT',
      'THE HARBOUR OFFICE',
      'THE HARBOUR OFFICE',
      'THE RIVER BRIDGE',
      'THE TRAM DEPOT',
    ]);
  });
});

describe('(C) a word processor whose every page ends on a blank row', () => {
  /**
   * Three full pages, each two scenes ending on a blank row, so the deepest
   * body line on every page is one row ABOVE the foot of the text block and
   * nothing on the page shows where the foot is. Measured against that line,
   * each break reads as no blank, and the speech at the foot of a page would
   * swallow the heading that opens the next. The break must keep its blank.
   */
  const PLACES = ['Harbour Office', 'Tram Depot', 'River Bridge', 'Customs House', 'Radio Room', 'Ferry Pier'];
  const scene = (n: number): string[] => {
    const place = PLACES[n - 1] ?? 'Harbour Office';
    return [
      `Scene ${n} - Day 1 - ${place} - Morning`,
      `A grey coat on a hook in the ${place}.`,
      '',
      'VESNA',
      `Vesna speaks in the ${place}.`,
      '',
      'DRAGUTIN',
      `Dragutin answers in the ${place}.`,
      '',
    ];
  };
  const PAGES = [0, 1, 2].map((p) => [...scene(2 * p + 1), ...scene(2 * p + 2)]);

  it('keeps one blank across each break, and every heading', async () => {
    const pdf = path.join(dir, 'blank-ended.pdf');
    await renderFlushLeft(PAGES, pdf);
    const result = await parseScreenplay(new Uint8Array(await readFile(pdf)));

    expect(PAGES.every((rows) => rows[rows.length - 1] === '')).toBe(true);
    for (const page of [2, 3]) {
      const opens = result.lines.find((l) => l.page === page && l.type !== 'page_furniture');
      expect(opens?.text.startsWith('Scene ')).toBe(true);
      expect(opens?.blankBefore).toBe(1);
    }
    expect(result.scenes).toHaveLength(6);
  });
});

describe('(D) a word processor that separates paragraphs with spacing, not blank rows', () => {
  /**
   * A blank is 7pt of paragraph spacing at a 14pt leading, so separated lines
   * sit 1.5 leadings apart — not a whole number of rows. Page one is full and
   * ends on a speech at the foot; page two opens on ALEXEI's cue at the head,
   * its space before suppressed. Counted in rows that break is 0, and the cue
   * would read as more of DRAGUTIN's speech. Page two ends short, so the foot
   * IS shown: only the premise test stands between this page and that merge.
   */
  const SPACE = 7;
  const PAGE_ONE = ['Scene 1 - Day 1 - Harbour Office - Morning', 'A grey coat on a hook, a ledger open.', ''];
  for (let i = 0; i < 8; i += 1) PAGE_ONE.push('DRAGUTIN', `Dragutin asks question ${'abcdefgh'[i] ?? 'z'} of the clerk.`, '');
  PAGE_ONE.push('DRAGUTIN', 'Dragutin ends the page on a question.');
  const PAGES = [
    PAGE_ONE,
    ['ALEXEI', 'Alexei opens the page with an answer.', '', 'DRAGUTIN', 'Dragutin writes it down.', '', 'Rain on the window.'],
    ['Scene 2 - Day 1 - Tram Depot - Night', 'A tram waits with its doors open.', '', 'SERGEI', 'Sergei waves the driver on.'],
  ];

  it('keeps the cue that opens a page after a speech', async () => {
    const pdf = path.join(dir, 'spaced.pdf');
    await renderFlushLeft(PAGES, pdf, { blankSpace: SPACE });
    const result = await parseScreenplay(new Uint8Array(await readFile(pdf)));

    // The fixture's own geometry: a cue sits 1.5 leadings below the speech
    // before it, and page one ends deeper than page two.
    const body = result.lines.filter((l) => l.type !== 'page_furniture');
    const cueY = body.find((l) => l.page === 1 && l.text === 'DRAGUTIN' && l.blankBefore > 0)?.y ?? 0;
    const aboveY = body.filter((l) => l.page === 1 && l.y < cueY).pop()?.y ?? 0;
    expect(cueY - aboveY).toBe(14 + SPACE);
    const lastY = (page: number) => body.filter((l) => l.page === page).pop()?.y ?? -1;
    expect(lastY(1)).toBeGreaterThan(lastY(2));

    const opens = body.find((l) => l.page === 2);
    expect(opens?.text).toBe('ALEXEI');
    expect(opens?.type).toBe('character');
    expect(opens?.blankBefore).toBe(1);
    expect(result.scenes).toHaveLength(2);
    expect(speaking(result, 0)).toEqual(['DRAGUTIN', 'ALEXEI']);
  });
});

describe('(E) a cue or heading that opens a page keeps its blank, whatever the foot inference says', () => {
  /*
   * Found by review. Two holes in the measurement, one fix:
   *
   *   - the premise test used LEADING_TOLERANCE (0.25), so paragraph spacing
   *     of 1.86 or 2.00 leadings passed as blank lines typed as rows;
   *   - `footShown` is satisfied by any two filling pages ending at different
   *     depths, which keep-with-next produces on its own: a page ends early
   *     because the next cue is kept with its speech, while another page's
   *     last row is an empty paragraph.
   *
   * Either way a break measured 0 rows, and the heading or cue that opened the
   * next page was read as more of the speech above it: a scene lost, or a
   * speaker. A cue or a heading always follows a blank row, so it never needs
   * a count below one.
   */
  const PAGE_ONE = ['Scene 1 - Day 1 - Harbour Office - Morning', 'A grey coat on a hook, a ledger open.', ''];
  for (let i = 0; i < 8; i += 1) PAGE_ONE.push('DRAGUTIN', `Dragutin asks question ${'abcdefgh'[i] ?? 'z'} of the clerk.`, '');
  PAGE_ONE.push('DRAGUTIN', 'Dragutin ends the page on a question.');
  const CUE_OPENS = [
    PAGE_ONE,
    ['ALEXEI', 'Alexei opens the page with an answer.', '', 'DRAGUTIN', 'Dragutin writes it down.', '', 'Rain on the window.'],
    ['Scene 2 - Day 1 - Tram Depot - Night', 'A tram waits with its doors open.', '', 'SERGEI', 'Sergei waves the driver on.'],
  ];
  const HEADING_OPENS = [
    PAGE_ONE,
    ['Scene 2 - Day 1 - Tram Depot - Night', 'A tram waits with its doors open.', '', 'ALEXEI', 'Alexei answers from the step.', '', 'Rain on the window.'],
    ['Scene 3 - Day 1 - Quay - Night', 'Fog on the water.', '', 'SERGEI', 'Sergei waves the driver on.'],
  ];

  it.each([12, 14])('spacing of %ipt at a 14pt leading: the cue that opens page two keeps its speech', async (space) => {
    const pdf = path.join(dir, `spaced-cue-${space}.pdf`);
    await renderFlushLeft(CUE_OPENS, pdf, { blankSpace: space });
    const result = await parseScreenplay(new Uint8Array(await readFile(pdf)));
    const opens = result.lines.find((l) => l.page === 2 && l.type !== 'page_furniture');
    expect(opens?.text).toBe('ALEXEI');
    expect(opens?.type).toBe('character');
    expect(result.scenes).toHaveLength(2);
    expect(speaking(result, 0)).toEqual(['DRAGUTIN', 'ALEXEI']);
  });

  it.each([12, 14])('spacing of %ipt at a 14pt leading: the heading that opens page two starts its scene', async (space) => {
    const pdf = path.join(dir, `spaced-heading-${space}.pdf`);
    await renderFlushLeft(HEADING_OPENS, pdf, { blankSpace: space });
    const result = await parseScreenplay(new Uint8Array(await readFile(pdf)));
    expect(result.scenes).toHaveLength(3);
    expect(speaking(result, 0)).toEqual(['DRAGUTIN']);
    expect(speaking(result, 1)).toEqual(['ALEXEI']);
    expect(speaking(result, 2)).toEqual(['SERGEI']);
  });

  it('typed rows, keep-with-next: a heading opening page two after a page that ended on an empty paragraph', async () => {
    // Page one's last row (23) is the empty paragraph before the heading;
    // page two ends at row 20 because the next cue is kept with its speech.
    const page1 = [
      'INT. HARBOUR OFFICE - MORNING', '',
      'DRAGUTIN', 'Who balanced the ledger on Friday?', '',
      'SERGEI', 'The night clerk. It balanced.', '',
      'DRAGUTIN', 'Then why is a page cut out of it?', '',
      'SERGEI', 'Ask the night clerk.', '',
      'DRAGUTIN', 'I am asking you. Where is he?', '',
      'SERGEI', 'He went home.', '',
      'VESNA', 'He went home at six,', 'and he took the key.', '',
    ];
    const page2 = [
      'INT. TRAM DEPOT - NIGHT', '',
      'Rows of trams under one bulb.', '',
      'ALEXEI', 'Nobody comes here at night.', '',
      'VESNA', 'Somebody did.', '',
      'ALEXEI', 'Then they left nothing.', '',
      'VESNA', 'They left the key.', '',
      'ALEXEI', 'Whose key?', '',
      'VESNA', 'The night clerk\'s.', '',
    ];
    const page3 = [
      'ALEXEI', 'Then we wait for him, here, all night,', 'with the lights off and the door shut,', 'until he comes back for what he left.', '',
      'EXT. HARBOUR - DAWN', '',
      'Gulls over the water.', '',
      'DRAGUTIN', 'He did not come.', '',
      'VESNA', 'He will.',
    ];
    expect(page1).toHaveLength(ROWS);
    const pdf = path.join(dir, 'keep-with-next.pdf');
    await renderFlushLeft([page1, page2, page3], pdf);
    const result = await parseScreenplay(new Uint8Array(await readFile(pdf)));
    expect(result.scenes).toHaveLength(3);
    expect(speaking(result, 0)).toEqual(['DRAGUTIN', 'SERGEI', 'VESNA']);
    expect(speaking(result, 1)).toEqual(['ALEXEI', 'VESNA']);
    expect(speaking(result, 2)).toEqual(['DRAGUTIN', 'VESNA']);
  });
});
