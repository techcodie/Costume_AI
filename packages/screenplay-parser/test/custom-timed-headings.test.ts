/**
 * BARE `LOCATION - TIME` HEADINGS IN A CUSTOM-STYLE SCRIPT.
 *
 * A script that types every heading without its INT. or EXT. — `HARBOUR
 * OFFICE - DAY` — is read in the custom style once one of its headings
 * recurs. slug.custom.v1 then accepted a heading printed once only when it
 * shared a recurring heading's SHAPE, and the shape included a length band
 * (up to 20, 21-40, 41+ characters). A place visited once whose name is
 * shorter or longer than the recurring heading's was read as action, and its
 * scene was folded into the scene before it.
 *
 * The rule under test: a line whose last spaced-dash part is a time of day
 * from the parser's closed set, with a place in front of it, is a peer of a
 * RECURRING line of that same form at the same column standing alone the same
 * way, whatever its length.
 *
 * And what it must not reach:
 *   - an all-caps line in the action whose last part is not a time of day;
 *   - a document where no `LOCATION - TIME` line recurs (no peer to share
 *     the form with — the no-recurrence close call stays a close call).
 *
 * Names are the corpus's own vocabulary or invented; nothing here comes from
 * any script.
 */
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import { parseScreenplay } from '../src/index.js';
import { withDisabled } from '../src/mutation.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));

function scene(heading: string, cast: [string, string], beat: string): string {
  const [a, b] = cast;
  return [
    heading,
    '',
    beat,
    '',
    `                      ${a}`,
    '          Is it ready?',
    '',
    `                      ${b}`,
    '          Nearly. Give me the night.',
    '',
    '',
  ].join('\n');
}

/** Eight headings: one printed twice, six printed once, of three lengths. */
const HEADINGS = [
  'HARBOUR OFFICE - CUTTING ROOM - DAY', // 35: band 1
  'TRAM DEPOT - DAY', // 16: band 0
  "VESNA'S APARTMENT - KITCHEN - NIGHT", // 35: band 1 — printed twice
  'CUSTOMS HOUSE - LONG CORRIDOR WITH THE CLOCK - EVENING', // 54: band 2
  'RIVER BRIDGE - DAWN', // 19: band 0
  "VESNA'S APARTMENT - KITCHEN - NIGHT",
  'OLD TOWN MARKET - LATE AFTERNOON', // 32: band 1
  'RAILWAY YARD - NIGHT', // 20: band 0
];

/** One action beat per scene, none repeated: only a heading may recur. */
const BEATS = [
  'Rain on the glass. ALEXEI counts the coats twice.',
  'A tram idles with its doors open and nobody boards.',
  'The kettle is on. VESNA has not taken her coat off.',
  'Rows of benches, a clock above the door.\n\nNOBODY MOVES\n\nThe clock strikes and nobody looks at it.',
  'Mist on the water. A barge passes under them.',
  'Later. The kettle again, and the coat is off now.',
  'Stalls of buttons, braid, bolts of grey wool.',
  'Wagons in the dark, one lamp swinging.',
];

const SCRIPT = HEADINGS.map((h, i) =>
  scene(h, i % 2 === 0 ? ['VESNA', 'ALEXEI'] : ['ALEXEI', 'DRAGUTIN MILOSAVLJEVIC'], BEATS[i] ?? ''),
).join('');

describe('bare LOCATION - TIME headings beside a recurring one', () => {
  it('reads every heading as a scene, whatever its length', async () => {
    const r = await parseScreenplay(SCRIPT);
    expect(r.profile.style).toBe('custom');
    expect(r.scenes.map((s) => s.slug)).toEqual(HEADINGS);
    expect(r.scenes.map((s) => s.timeOfDay)).toEqual([
      'DAY', 'DAY', 'NIGHT', 'EVENING', 'DAWN', 'NIGHT', 'AFTERNOON', 'NIGHT',
    ]);
  });

  it('does not read an all-caps action line with no time of day as a heading', async () => {
    const r = await parseScreenplay(SCRIPT);
    expect(r.scenes).toHaveLength(HEADINGS.length);
    expect(r.scenes.some((s) => s.slug === 'NOBODY MOVES')).toBe(false);
  });

  it('is the mechanism that finds them: with it disabled the length band decides again', async () => {
    const r = await withDisabled('custom:timed-peer', () => parseScreenplay(SCRIPT));
    // Then only the 21-40 character headings share the recurring heading's
    // shape; the 16-, 19-, 20- and 54-character places are read as action.
    expect(r.scenes.map((s) => s.slug)).toEqual([
      'HARBOUR OFFICE - CUTTING ROOM - DAY',
      "VESNA'S APARTMENT - KITCHEN - NIGHT",
      "VESNA'S APARTMENT - KITCHEN - NIGHT",
      'OLD TOWN MARKET - LATE AFTERNOON',
    ]);
  });

  it('needs a RECURRING peer: unique LOCATION - TIME headings alone stay unparsed', async () => {
    const unique = HEADINGS.filter((_, i) => i !== 5);
    const r = await parseScreenplay(
      unique.map((h, i) => scene(h, i % 2 === 0 ? ['VESNA', 'ALEXEI'] : ['ALEXEI', 'VESNA'], BEATS[i] ?? '')).join(''),
    );
    expect(r.profile.style).not.toBe('custom');
    expect(r.warnings.map((w) => w.code)).toContain('custom_style_no_recurrence');
  });
});

/**
 * A TIMED ON-SCREEN CARD INSIDE A CUSTOM-STYLE SCENE IS NOT A HEADING.
 *
 * `SUPER: HARBOUR - NIGHT` ends in a time of day after a spaced dash, so the
 * form above took it for a heading: an invented scene that split a real one.
 * A colon marks a label, and a heading prints none.
 *
 * The source is the committed synthetic script x3-bare-sluglines-recurring
 * (invented, custom style), with one standalone card inserted under the
 * heading of its second scene, found by that heading's text in truth.json.
 * Asserted on COUNTS and on the card's own line, never on script text: a
 * heading in this script recurs.
 */
describe('a timed on-screen card inside a custom-style scene', () => {
  const X3 = path.join(HERE, 'synthetic', 'x3-bare-sluglines-recurring');
  const CARD = 'SUPER: HARBOUR - NIGHT';

  async function withCard(): Promise<{ plain: string; carded: string }> {
    const plain = await readFile(path.join(X3, 'script.txt'), 'utf8');
    const truth = JSON.parse(await readFile(path.join(X3, 'truth.json'), 'utf8')) as { scenes: { heading: string }[] };
    const second = truth.scenes[1]?.heading ?? '';
    const lines = plain.split('\n');
    const at = lines.findIndex((l) => l.trim() === second);
    // The heading must be found exactly once, or the card lands somewhere unknown.
    expect(at).toBeGreaterThanOrEqual(0);
    expect(lines.filter((l) => l.trim() === second)).toHaveLength(1);
    // Heading, blank, card, blank, then the scene's action as before.
    lines.splice(at + 2, 0, CARD, '');
    return { plain, carded: lines.join('\n') };
  }

  it('stays inside its scene: the scene count is the count without it', async () => {
    const { plain, carded } = await withCard();
    const before = await parseScreenplay(plain);
    const after = await parseScreenplay(carded);
    expect(before.profile.style).toBe('custom');
    expect(after.profile.style).toBe('custom');
    expect(after.scenes.length).toBeGreaterThan(1);
    expect(after.scenes).toHaveLength(before.scenes.length);
    const card = after.lines.findIndex((l) => l.text.trim() === CARD);
    expect(card).toBeGreaterThanOrEqual(0);
    expect(after.scenes.filter((s) => s.lineStart === card)).toHaveLength(0);
  });

  it('is the label refusal that keeps it there: disabled, the card starts a scene', async () => {
    const { plain, carded } = await withCard();
    const before = await parseScreenplay(plain);
    const after = await withDisabled('custom:timed-label', () => parseScreenplay(carded));
    const card = after.lines.findIndex((l) => l.text.trim() === CARD);
    expect(card).toBeGreaterThanOrEqual(0);
    expect(after.scenes.filter((s) => s.lineStart === card)).toHaveLength(1);
    expect(after.scenes).toHaveLength(before.scenes.length + 1);
  });
});
