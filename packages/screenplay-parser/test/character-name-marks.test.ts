/**
 * A CHARACTER'S ROSTER KEY KEEPS ITS COMBINING MARKS, AND IS NFC.
 *
 * Every Indic script writes most of its vowels as combining marks: the
 * Devanagari vowel signs, the Bengali ones, the virama in every conjunct. Those
 * are Unicode category M, not L. A key built from letters and numbers alone
 * turned each of them into a space, so two different people whose names differ
 * only in a vowel became ONE roster entry, and in a scene where both spoke, one
 * of them vanished from the cast. The cue was found, and FDX even typed it as a
 * Character paragraph; the person was lost afterwards, in the key.
 *
 * The same class split ONE person into two: a name with an accent typed
 * decomposed (E + U+0301) keyed differently from the same name precomposed.
 *
 * The names below are invented. Nothing here comes from a real script.
 */
import { describe, expect, it } from 'vitest';

import { parseScreenplay } from '../src/parse.js';
import { cueIdentity } from '../src/speech.js';

// Two invented names that differ ONLY in a dependent vowel sign:
// PA + U+0940 (II) + NA + U+0942 (UU), and PA + U+093E (AA) + NA + U+0942 (UU).
const PEENU = '\u092A\u0940\u0928\u0942';
const PAANU = '\u092A\u093E\u0928\u0942';
// One corpus name, typed precomposed (U+0106) and decomposed (C + U+0301).
const PRECOMPOSED = 'DRAGUTIN MILOSAVLJEVI\u0106';
const DECOMPOSED = 'DRAGUTIN MILOSAVLJEVIC\u0301';

function script(): string {
  const cue = (name: string) => `                      ${name}`;
  const line = (text: string) => `          ${text}`;
  return [
    'INT. DYE WORKS - DAY',
    '',
    'Vats of indigo. Two sisters wring out a length of cloth.',
    '',
    cue(PEENU),
    line('Pull harder.'),
    '',
    cue(PAANU),
    line('I am pulling.'),
    '',
    '',
    'EXT. DRYING FIELD - DAY',
    '',
    'Cloth hangs in rows. The foreman walks between them.',
    '',
    cue(PRECOMPOSED),
    line('Who dyed this one?'),
    '',
    cue(PEENU),
    line('We both did.'),
    '',
    cue(DECOMPOSED),
    line('Then you both fix it.'),
    '',
  ].join('\n');
}

describe('a character key keeps combining marks and is NFC', () => {
  it('the two test names really do differ only in a combining mark', () => {
    // The premise of the next test, checked rather than assumed: strip the
    // marks and the two names are identical.
    const stripMarks = (s: string) => s.replace(/\p{M}/gu, '');
    expect(PEENU).not.toBe(PAANU);
    expect(stripMarks(PEENU)).toBe(stripMarks(PAANU));
    expect(PRECOMPOSED).not.toBe(DECOMPOSED);
    expect(PRECOMPOSED.normalize('NFC')).toBe(DECOMPOSED.normalize('NFC'));
  });

  it('cueIdentity tells apart names that differ in a vowel sign, and joins NFC with NFD', () => {
    expect(cueIdentity(PEENU)).not.toBe(cueIdentity(PAANU));
    expect(cueIdentity(PRECOMPOSED)).toBe(cueIdentity(DECOMPOSED));
    // Latin capitals are untouched.
    expect(cueIdentity('VESNA (V.O.)')).toBe('VESNA');
    expect(cueIdentity("CAPT. O'HARA (CONT'D)")).toBe("CAPT O'HARA");
  });

  it('two people whose names differ in a vowel sign are both in the cast', async () => {
    const result = await parseScreenplay(new TextEncoder().encode(script()));
    expect(result.scenes).toHaveLength(2);
    const [dye, field] = result.scenes;
    expect(dye?.characters.map((c) => c.cue)).toEqual([PEENU, PAANU]);
    expect(new Set(dye?.characters.map((c) => c.normalized)).size).toBe(2);
    // One person typed two ways is one cast member, and the roster agrees.
    expect(field?.characters).toHaveLength(2);
    const rosterNames = result.characters.map((c) => c.normalized);
    expect(rosterNames).toHaveLength(3);
    expect(new Set(rosterNames).size).toBe(3);
    expect(rosterNames).toContain(PRECOMPOSED);
  });
});

/**
 * THE TRADE, PINNED. Spellings the old key folded together now key apart, on
 * purpose: whether two spellings are one person is alias resolution, not a
 * mechanical rule, and the folding was what made two people one. A later
 * "fix" that brings the folding back must fail here first. Canonically
 * equivalent spellings still fold. Invented strings, by code point.
 */
describe('what the roster key no longer folds, and what it still does', () => {
  // PHA + II + NA + UU, with and without a nukta (U+093C) on the PHA.
  const WITH_NUKTA = '\u092B\u093C\u0940\u0928\u0942';
  const WITHOUT_NUKTA = '\u092B\u0940\u0928\u0942';
  // PA + AA + (candrabindu U+0901 | anusvara U+0902) + NA.
  const CANDRABINDU = '\u092A\u093E\u0901\u0928';
  const ANUSVARA = '\u092A\u093E\u0902\u0928';
  // ZA precomposed (U+095B) and JA + nukta: canonically equivalent.
  const ZA_PRECOMPOSED = '\u095B\u093E\u0928\u0942';
  const ZA_DECOMPOSED = '\u091C\u093C\u093E\u0928\u0942';

  it('a nukta, and candrabindu against anusvara, key apart', () => {
    expect(cueIdentity(WITH_NUKTA)).not.toBe(cueIdentity(WITHOUT_NUKTA));
    expect(cueIdentity(CANDRABINDU)).not.toBe(cueIdentity(ANUSVARA));
  });

  it('a precomposed nukta letter and its decomposed spelling are one key', () => {
    expect(ZA_PRECOMPOSED).not.toBe(ZA_DECOMPOSED);
    expect(cueIdentity(ZA_PRECOMPOSED)).toBe(cueIdentity(ZA_DECOMPOSED));
  });
});

/**
 * A JOINER CHOOSES A GLYPH, NOT A LETTER. ZWNJ and ZWJ (U+200C, U+200D) ask
 * for an explicit virama, a half form or an eyelash ra; the letters are the
 * same. Input methods differ in whether they type one, so one person's name
 * may carry it in one cue and not in the next. Once marks were kept, the
 * joiner (a format character, not a mark) still became a space inside the
 * word, and the two spellings keyed apart. Invented strings, by code point.
 */
describe('a joiner in a name does not make a second person', () => {
  // KA + VIRAMA + (ZWNJ) + SSA + AA + LA + UU.
  const WITH_ZWNJ = '\u0915\u094D\u200C\u0937\u093E\u0932\u0942';
  const WITHOUT_ZWNJ = '\u0915\u094D\u0937\u093E\u0932\u0942';
  // RA + VIRAMA + (ZWJ) + YA + AA: the eyelash ra.
  const WITH_ZWJ = '\u0930\u094D\u200D\u092F\u093E';
  const WITHOUT_ZWJ = '\u0930\u094D\u092F\u093E';

  it('keys a name with and without ZWNJ or ZWJ alike, with no space inside it', () => {
    expect(cueIdentity(WITH_ZWNJ)).toBe(cueIdentity(WITHOUT_ZWNJ));
    expect(cueIdentity(WITH_ZWJ)).toBe(cueIdentity(WITHOUT_ZWJ));
    expect(cueIdentity(WITH_ZWNJ)).not.toContain(' ');
  });

  it('one person typed both ways in one scene is one cast member', async () => {
    const cue = (name: string) => `                      ${name}`;
    const line = (text: string) => `          ${text}`;
    const text = [
      'INT. DYE WORKS - DAY',
      '',
      'Vats of indigo. The foreman counts the bolts.',
      '',
      cue(WITH_ZWNJ),
      line('Twelve.'),
      '',
      cue('VESNA'),
      line('Eleven. One is still wet.'),
      '',
      cue(WITHOUT_ZWNJ),
      line('Then twelve tomorrow.'),
      '',
    ].join('\n');
    const result = await parseScreenplay(new TextEncoder().encode(text));
    expect(result.scenes).toHaveLength(1);
    expect(result.scenes[0]?.characters.map((c) => c.cue)).toEqual([WITH_ZWNJ, 'VESNA']);
    expect(result.characters).toHaveLength(2);
  });
});
