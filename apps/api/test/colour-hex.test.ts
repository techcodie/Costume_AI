/**
 * THE TWO COPIES OF THE REPRESENTATIVE TABLE MUST AGREE.
 *
 * ── WHY A TEST AND NOT A SHARED MODULE ──
 *
 * `apps/web/lib/colour-names.ts` owns the table the PICKER shows a designer.
 * `apps/api/src/images/colour-hex.ts` owns the one the SERVER renders a swatch
 * from. The API cannot import the web module — different app, and it resolves
 * CSS keywords through `document` — and hoisting forty-four hex codes into a
 * new shared package is a lot of machinery for a constant.
 *
 * So there are two copies, which this repo has been bitten by often enough to
 * have a rule about. The mitigation is that a drift BREAKS THE BUILD instead of
 * quietly changing the colour somebody's coat is rendered in — which is the
 * failure that would otherwise be invisible: the picker shows one burgundy, the
 * image comes back another, and nothing anywhere says why.
 *
 * ── IT READS THE SOURCE, NOT AN EXPORT ──
 *
 * The web module is parsed as TEXT rather than imported, because importing it
 * would drag `document` into a node test and the point is to compare what is
 * WRITTEN in the file a developer edits.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

import { hexForWord, REPRESENTATIVE_FOR_TEST } from '../src/images/colour-hex.js';

/** The literal out of the web module, by parsing rather than importing. */
function webRepresentative(): Record<string, string> {
  const file = path.join(
    import.meta.dirname, '..', '..', 'web', 'lib', 'colour-names.ts',
  );
  const source = readFileSync(file, 'utf8');
  const start = source.indexOf('const REPRESENTATIVE: Record<string, string> = {');
  expect(start, 'REPRESENTATIVE has been renamed or moved in the web module')
    .toBeGreaterThan(-1);
  const end = source.indexOf('};', start);
  expect(end, 'could not find the end of the web REPRESENTATIVE literal')
    .toBeGreaterThan(start);
  const body = source.slice(source.indexOf('{', start) + 1, end);

  const out: Record<string, string> = {};
  for (const m of body.matchAll(/'?([a-z-]+)'?\s*:\s*'(#[0-9a-f]{6})'/gi)) {
    const [, word, hex] = m;
    if (word !== undefined && hex !== undefined) out[word] = hex;
  }
  return out;
}

describe('the server and the picker agree about what a colour word looks like', () => {
  it('has the same words with the same hexes on both sides', () => {
    const web = webRepresentative();
    const api = REPRESENTATIVE_FOR_TEST;

    // NON-VACUITY. A parse that silently matched nothing would make every
    // assertion below trivially true.
    expect(Object.keys(web).length, 'parsed no colours out of the web module')
      .toBeGreaterThan(30);

    expect(
      Object.keys(api).sort(),
      'the two representative tables list different words. Edit both, or the '
      + 'picker will show one colour and the server will render another.',
    ).toEqual(Object.keys(web).sort());

    for (const [word, hex] of Object.entries(web)) {
      expect(
        api[word],
        `${word}: the picker shows ${hex} and the server would render `
        + `${api[word] ?? 'nothing'}. A designer would pick one colour and get another.`,
      ).toBe(hex);
    }
  });

  it('resolves the CSS names a costume vocabulary actually uses', () => {
    // The browser gets these from the engine; the server has to carry them.
    for (const word of ['black', 'white', 'blue', 'brown', 'green', 'red']) {
      expect(hexForWord(word), `${word} must resolve server-side`).toMatch(/^#[0-9a-f]{6}$/);
    }
  });

  it('returns null rather than a fallback for a word it does not know', () => {
    /*
     * A grey swatch for an unknown colour would be a confident wrong answer
     * sent to an image model. Null lets the caller name the colour in words
     * instead, which is honest.
     */
    expect(hexForWord('not-a-colour')).toBeNull();
    expect(hexForWord('')).toBeNull();
  });

  it('is case and whitespace insensitive, because stored words are not normalised', () => {
    expect(hexForWord('  Navy ')).toBe(hexForWord('navy'));
  });
});
