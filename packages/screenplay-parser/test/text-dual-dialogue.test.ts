/**
 * DUAL DIALOGUE IN A PLAIN-TEXT EXPORT.
 *
 * A text export sets the two speeches side by side exactly as the page does,
 * in a monospaced grid:
 *
 *               ZOE                            KIKI
 *     That one's mine, it's got      You changed the tag, I
 *     my name on the tag, look,      watched you do it with a
 *     Z, O, E!                       biro!
 *
 * Read one line at a time, the row of two names sits at the dialogue margin
 * and became DIALOGUE — counted to whoever spoke last — and the rows beneath
 * start at the action margin and became ACTION. Both speakers vanished and the
 * previous speaker gained a line made of two names.
 *
 * Every name and line here is invented.
 */
import { describe, expect, it } from 'vitest';

import { parseScreenplay } from '../src/index.js';
import { attributeSpeech } from '../src/speech.js';
import type { ParseResult } from '../src/types.js';

const utf8 = (s: string): Uint8Array => new TextEncoder().encode(s);
const at = (col: number, text: string): string => `${' '.repeat(col)}${text}`;
/** Two runs on one row: the left at its column, the right starting at column `right`. */
const pair = (left: string, leftCol: number, right: string, rightCol: number): string => {
  const head = at(leftCol, left);
  return `${head}${' '.repeat(Math.max(1, rightCol - head.length))}${right}`;
};

/** Standard columns: action 0, dialogue 10, parenthetical 16, cue 22. Dual: left cue 10 over dialogue 0; right cue 41 over dialogue 31. */
function script(block: string[]): string {
  return [
    'INT. FITTING ROOM - NIGHT',
    '',
    'Rails of garment bags. ODILE, in a black tuxedo jacket and a',
    'headset, counts the looks on a clipboard.',
    '',
    at(22, 'ODILE'),
    at(10, 'Two looks are missing. Find them.'),
    '',
    at(22, 'LENA'),
    at(16, '(through pins)'),
    at(10, 'They are on the models.'),
    '',
    'Two models in white robes, hair in rollers, grab the same bag.',
    '',
    ...block,
    '',
    at(22, 'ODILE'),
    at(10, 'Neither of you is wearing it if'),
    at(10, 'it does not exist.'),
    '',
    'EXT. LOADING BAY - NIGHT',
    '',
    'LENA in paint-stained dungarees drags a rail into the rain.',
    '',
    at(22, 'LENA'),
    at(10, 'Somebody hold the door.'),
    '',
    at(22, 'ODILE'),
    at(10, 'Nobody holds doors in this house.'),
    '',
  ].join('\n');
}

const DUAL = [
  pair('ZOE', 10, 'KIKI', 41),
  pair("That one's mine, it's got", 0, 'You changed the tag, I', 31),
  pair('my name on the tag, look,', 0, 'watched you do it.', 31),
  at(0, 'Z, O, E!'),
];

/** The same rows, each printed as ONE run of action — the same printed height, nothing side by side. */
const FLAT = [
  'Two names on one row.',
  'A first row of two columns.',
  'A second row of two columns.',
  'A third row, the longer column alone.',
];

async function parse(text: string): Promise<ParseResult> {
  return parseScreenplay(utf8(text));
}

describe('a dual-dialogue block in a plain-text export', () => {
  it('casts both speakers, each with the lines of their own column', async () => {
    const r = await parse(script(DUAL));
    expect(r.sourceFormat).toBe('text');
    expect(r.scenes.map((s) => s.slug)).toEqual(['INT. FITTING ROOM - NIGHT', 'EXT. LOADING BAY - NIGHT']);
    const cast = r.scenes[0]?.characters ?? [];
    expect(cast.map((c) => c.cue)).toEqual(['ODILE', 'LENA', 'ZOE', 'KIKI']);
    const of = (name: string): [boolean, number] | undefined => {
      const c = cast.find((x) => x.normalized === name);
      return c === undefined ? undefined : [c.speaking, c.lineCount];
    };
    expect(of('ZOE')).toEqual([true, 3]);
    expect(of('KIKI')).toEqual([true, 2]);
    // The row of two names is nobody's line: LENA said one line, not two.
    expect(of('LENA')).toEqual([true, 1]);
  });

  it('splits each row at the gutter into a left and a right line of one block', async () => {
    const r = await parse(script(DUAL));
    const zoe = r.lines.find((l) => l.text === 'ZOE');
    const kiki = r.lines.find((l) => l.text === 'KIKI');
    expect(zoe?.type).toBe('character');
    expect(kiki?.type).toBe('character');
    expect([zoe?.column, kiki?.column]).toEqual(['left', 'right']);
    expect(zoe?.dualGroupId).not.toBeNull();
    expect(zoe?.dualGroupId).toBe(kiki?.dualGroupId);
    // The longer column's last row runs on alone and is still ZOE's.
    expect(r.lines.find((l) => l.text === 'Z, O, E!')?.column).toBe('left');

    const scene = r.scenes[0];
    if (scene === undefined) throw new Error('scene asserted above');
    const lines = r.lines.slice(scene.lineStart, scene.lineEnd + 1);
    const who = attributeSpeech(lines);
    const said = (text: string): string | null | undefined => who[lines.findIndex((l) => l.text === text)];
    expect(said("That one's mine, it's got")).toBe('ZOE');
    expect(said('Z, O, E!')).toBe('ZOE');
    expect(said('You changed the tag, I')).toBe('KIKI');
  });

  it('counts a row printed with two columns ONCE in the scene\'s length', async () => {
    // Eighths are printed lines over lines per page. Two columns on one row
    // are one printed line, so the block must measure exactly what the same
    // number of single-run rows measures.
    const dual = await parse(script(DUAL));
    const flat = await parse(script(FLAT));
    expect(flat.scenes[0]?.eighths).toBeDefined();
    expect(dual.scenes[0]?.eighths).toBe(flat.scenes[0]?.eighths);
    expect(dual.scenes[0]?.pageEndOffset).toBe(flat.scenes[0]?.pageEndOffset);
  });

  it('leaves a row of two all-caps runs alone when nothing beneath it is in two columns', async () => {
    // Two names on a row with a single-column line under them is not two
    // speeches side by side.
    const r = await parse(script([pair('ZOE', 10, 'KIKI', 41), at(10, 'Both of them, at once.')]));
    expect(r.lines.find((l) => l.text.startsWith('ZOE'))?.dualGroupId ?? null).toBeNull();
  });
});
