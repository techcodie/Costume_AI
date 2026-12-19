/**
 * A CUE AT THE FOOT OF A PAGE IS NOT PAGE FURNITURE.
 *
 * A word processor prints a footer (`Page N of M`) under the text block of
 * every page. On a dialogue-heavy script the last speech of a page lands in
 * the same position, just above that footer, again and again — and a
 * character cue RECURS by design: that is what a cue is. The repetition rule
 * in src/layout/cleanup.ts saw one name in one bottom slot on two of five
 * pages, called it a running footer and deleted it. The line under it then
 * went to whoever spoke before.
 *
 * What separates them is structural: furniture is printed between the text
 * block and the edge of the paper, so nothing the author wrote sits between
 * it and that edge. A cue with its speech under it is inside the text block.
 *
 * Names are the corpus's own vocabulary; nothing here comes from a script.
 */
import { describe, expect, it } from 'vitest';

import { parseScreenplay } from '../src/index.js';
import type { ParseResult } from '../src/types.js';

const PAGES = 5;
const PLACES = ['HARBOUR OFFICE', 'TRAM DEPOT', 'RIVER BRIDGE', 'CUSTOMS HOUSE', 'RADIO ROOM'];
/** VESNA speaks only at the foot of pages 2 and 3: lose those and she is gone. */
const FOOT_SPEAKER = ['ALEXEI', 'VESNA', 'VESNA', 'SERGEI', 'ALEXEI'];
/**
 * Words, not digits, make each page's edge lines differ: the repetition key
 * masks digits, so `page 2` and `page 3` would be ONE repeating line.
 */
const WORD = ['amber', 'birch', 'cobalt', 'dune', 'ember'];

const at = (col: number, text: string): string => `${' '.repeat(col)}${text}`;

/**
 * One page: a heading, a paragraph, ten exchanges, a closing speech at the
 * foot, then the footer. 37 non-blank lines, so the edge band is three slots
 * (ceil(37 * 0.06)) and the closing cue sits in `bot0`, the speech in `bot1`
 * and the footer in `bot2` — exactly where a word processor puts them.
 */
function page(n: number, footer: (n: number) => string[]): string[] {
  const out = [
    `INT. ${PLACES[n - 1] ?? 'HARBOUR OFFICE'} - DAY`,
    '',
    `Grey ${WORD[n - 1] ?? ''} light through tall windows. A coat on a hook, a ledger on`,
    'the desk, a tea glass gone cold beside it. The radiator ticks',
    'and somebody has left the window open a crack.',
    '',
  ];
  for (let e = 0; e < 10; e += 1) {
    const who = e % 2 === 0 ? 'DRAGUTIN' : 'SERGEI';
    out.push(at(22, who), at(10, `Line ${e} of page ${n}, said plainly`), at(10, 'and finished on the next line.'), '');
  }
  out.push(at(22, FOOT_SPEAKER[n - 1] ?? 'ALEXEI'), at(10, `The ${WORD[n - 1] ?? ''} file stays shut.`), '', '');
  out.push(...footer(n));
  return out;
}

function script(footer: (n: number) => string[]): string {
  return Array.from({ length: PAGES }, (_, i) => page(i + 1, footer).join('\n')).join('\n\f');
}

const pageFooter = (n: number): string[] => [at(26, `Page ${n} of ${PAGES}`)];

function speakersOf(result: ParseResult, sceneIndex: number): string[] {
  return (result.scenes[sceneIndex]?.characters ?? [])
    .filter((c) => c.speaking)
    .map((c) => c.cue);
}

describe('a character cue in the slot above a footer', () => {
  it('keeps the cue: its speech under it puts it inside the text block', async () => {
    const result = await parseScreenplay(script(pageFooter), { format: 'text' });

    // Non-vacuity: five pages, five scenes, or nothing below means anything.
    expect(result.pageCount).toBe(PAGES);
    expect(result.scenes).toHaveLength(PAGES);

    for (let p = 0; p < PAGES; p += 1) {
      expect(speakersOf(result, p), `scene on page ${p + 1}`).toContain(FOOT_SPEAKER[p]);
    }
    const furniture = result.lines.filter((l) => l.type === 'page_furniture').map((l) => l.text);
    expect(furniture).toEqual(Array.from({ length: PAGES }, (_, i) => `Page ${i + 1} of ${PAGES}`));
  });

  it('still removes a two-line footer: each line is furniture all the way to the edge', async () => {
    const twoLine = (n: number): string[] => [at(20, 'CONFIDENTIAL - DO NOT COPY'), at(26, `Page ${n} of ${PAGES}`)];
    const result = await parseScreenplay(script(twoLine), { format: 'text' });

    expect(result.scenes).toHaveLength(PAGES);
    const furniture = result.lines.filter((l) => l.type === 'page_furniture').map((l) => l.text);
    expect(furniture.filter((t) => t === 'CONFIDENTIAL - DO NOT COPY')).toHaveLength(PAGES);
    expect(furniture.filter((t) => /^Page \d of \d$/.test(t))).toHaveLength(PAGES);
    for (let p = 0; p < PAGES; p += 1) {
      expect(speakersOf(result, p), `scene on page ${p + 1}`).toContain(FOOT_SPEAKER[p]);
    }
  });
});
