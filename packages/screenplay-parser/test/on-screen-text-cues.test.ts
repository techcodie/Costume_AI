/**
 * ON-SCREEN TEXT ANNOUNCED BY A KEYWORD IS NOT A CHARACTER.
 *
 * `demoteCuesWithoutSpeech` already separates on-screen text set at the cue
 * margin from a person — structurally, by nobody speaking under it. That rule
 * cannot reach the shape tested here: a writer centring a card types the
 * KEYWORD in the cue column and the card's words in the dialogue column,
 *
 *                       SUPER
 *           "TWENTY YEARS EARLIER"
 *
 * which is a cue and a speech in every respect but meaning. There IS text under
 * it, so the no-speech rule leaves it alone, and a costume breakdown gains a
 * cast member called SUPER. The same happens to `SUPER: <card text>` when the
 * card wraps onto a second line in a flush-left document: the content rules
 * read the wrap as dialogue under a cue.
 *
 * Here — and only here — the vocabulary IS the signal. `SUPER` is not a name;
 * it is the word a screenplay uses to say "this text is printed on screen". The
 * vocabulary is the one `NON_SPLITTERS` already carried for the boundary path
 * (`ON_SCREEN_TEXT` in src/rules/nonSplitters.ts): one list, two paths.
 *
 * Every name, place and line here is invented; the vocabulary is the corpus's.
 */
import { describe, expect, it } from 'vitest';

import { parseScreenplay } from '../src/index.js';
import type { ParseResult } from '../src/types.js';

const utf8 = (s: string): Uint8Array => new TextEncoder().encode(s);

/** Plain-text columns as a screenplay prints them: action 0, dialogue 10, parenthetical 16, cue 22. */
const action = (t: string): string => t;
const cue = (t: string): string => `${' '.repeat(22)}${t}`;
const said = (t: string): string => `${' '.repeat(10)}${t}`;

/**
 * A three-speech scene either side of the card, so the margin analysis has a
 * real cue column and a real dialogue column to find. `card` is the lines the
 * writer typed between the two halves.
 */
function textScript(card: string[]): Uint8Array {
  return utf8([
    'INT. HARBOUR OFFICE - DAY',
    '',
    action('VESNA sits behind a desk stacked with ledgers, in a grey wool'),
    action('cardigan buttoned to the throat and reading glasses on a chain.'),
    '',
    cue('VESNA'),
    said('We open at nine. It is ten past.'),
    '',
    cue('DUBROV'),
    said('The tide does not keep office hours.'),
    '',
    action('He drops a wet canvas bag on the ledgers.'),
    '',
    ...card,
    '',
    cue('VESNA'),
    said('Then neither do I.'),
    '',
    'EXT. HARBOUR WALL - NIGHT',
    '',
    action('DUBROV in an oilskin coat walks the wall with a lamp.'),
    '',
    cue('DUBROV'),
    said('Nobody told me it was sold.'),
    '',
    cue('VESNA'),
    said('Nobody tells the harbour anything.'),
    '',
  ].join('\n'));
}

const roster = (r: ParseResult): string[] => r.characters.map((c) => c.normalized).sort();

/** The precondition every case below depends on: the two real speakers ARE read as speakers. */
function expectRealCast(r: ParseResult): void {
  expect(roster(r).filter((n) => n === 'VESNA' || n === 'DUBROV'), 'the planted script lost its real cast').toEqual(['DUBROV', 'VESNA']);
  expect(r.scenes, 'the planted script did not parse into its two scenes').toHaveLength(2);
}

describe('the keyword in the cue column, the card in the dialogue column', () => {
  it('SUPER over a card is not a cast member, and the card is nobody\'s line', async () => {
    const r = await parseScreenplay(textScript([cue('SUPER'), said('"TWENTY YEARS EARLIER"')]));
    expectRealCast(r);
    expect(roster(r)).toEqual(['DUBROV', 'VESNA']);

    const keyword = r.lines.find((l) => l.text === 'SUPER');
    const card = r.lines.find((l) => l.text === '"TWENTY YEARS EARLIER"');
    expect(keyword?.type).toBe('super');
    expect(keyword?.reason).toContain('demoted:cue.onscreen.v1');
    // The card text is on-screen text too. Left as dialogue it would be counted
    // to whoever spoke last — DUBROV — because speech runs to the next cue.
    expect(card?.type).toBe('super');
    const dubrov = r.scenes[0]?.characters.find((c) => c.normalized === 'DUBROV');
    expect(dubrov?.lineCount).toBe(1);
  });

  it.each([
    ['SUPER'], ['SUPERIMPOSE'], ['TITLE'], ['TITLE CARD'], ['CARD'], ['CAPTION'], ['CHYRON'],
    ['LOWER THIRD'], ['ON SCREEN'], ['TEXT ON SCREEN'], ['INSERT'], ['SIGN'], ['SUBTITLE'],
    ['SUPER:'], ['Super'], ['SUPER (CONT\'D)'],
  ])('%s over a card is not a cast member', async (keyword) => {
    const r = await parseScreenplay(textScript([cue(keyword), said('THE HARBOUR, THREE MONTHS LATER')]));
    expectRealCast(r);
    expect(roster(r)).toEqual(['DUBROV', 'VESNA']);
  });

  it('the inline form at the cue margin, `CAPTION: <text>`, with the card running on beneath', async () => {
    const r = await parseScreenplay(textScript([cue('CAPTION: THE HARBOUR'), said('THREE MONTHS LATER')]));
    expectRealCast(r);
    expect(roster(r)).toEqual(['DUBROV', 'VESNA']);
  });

  it('KEEPS a real cue that merely begins with a keyword\'s letters or word', async () => {
    // Exact vocabulary only: a name is never guessed at. SIGN PAINTER is a
    // person; SUPERINTENDENT and CARDINAL are people.
    for (const name of ['SUPERINTENDENT', 'CARDINAL', 'SIGN PAINTER', 'TITLE CLERK']) {
      const r = await parseScreenplay(textScript([cue(name), said('Sign here, and here.')]));
      expectRealCast(r);
      expect(roster(r), name).toEqual(['DUBROV', 'VESNA', name].sort());
    }
  });
});

describe('the same card in the formats that DECLARE a cue', () => {
  it('Fountain: SUPER typed as a character element', async () => {
    const fountain = [
      'Title: Harbour',
      '',
      'INT. HARBOUR OFFICE - DAY',
      '',
      'VESNA sits behind a desk stacked with ledgers.',
      '',
      'VESNA',
      'We open at nine.',
      '',
      'SUPER',
      '"TWENTY YEARS EARLIER"',
      '',
      'DUBROV',
      'The tide does not keep office hours.',
      '',
    ].join('\n');
    const r = await parseScreenplay(utf8(fountain));
    expect(r.sourceFormat).toBe('fountain');
    expect(roster(r)).toEqual(['DUBROV', 'VESNA']);
    expect(r.scenes[0]?.characters.find((c) => c.normalized === 'VESNA')?.lineCount).toBe(1);
  });

  it('Final Draft: a Character paragraph SUPER over a Dialogue paragraph', async () => {
    const para = (type: string, text: string): string => `    <Paragraph Type="${type}">\n      <Text>${text}</Text>\n    </Paragraph>\n`;
    const fdx = '<?xml version="1.0" encoding="UTF-8" standalone="no"?>\n'
      + '<FinalDraft DocumentType="Script" Template="No" Version="5">\n  <Content>\n'
      + para('Scene Heading', 'INT. HARBOUR OFFICE - DAY')
      + para('Action', 'VESNA sits behind a desk stacked with ledgers.')
      + para('Character', 'VESNA') + para('Dialogue', 'We open at nine.')
      + para('Character', 'SUPER') + para('Dialogue', 'TWENTY YEARS EARLIER')
      + para('Character', 'DUBROV') + para('Dialogue', 'The tide does not keep office hours.')
      + '  </Content>\n</FinalDraft>\n';
    const r = await parseScreenplay(utf8(fdx));
    expect(r.sourceFormat).toBe('fdx');
    expect(roster(r)).toEqual(['DUBROV', 'VESNA']);
    const keyword = r.lines.find((l) => l.text === 'SUPER');
    // A declared type is evidence, not gospel — and overriding it says so.
    expect(keyword?.type).toBe('super');
    expect(keyword?.declaredType).toBe('character');
    expect(keyword?.reason).toContain('demoted:cue.onscreen.v1');
  });
});

describe('the inline form in a flush-left document', () => {
  /*
   * A word-processor script with no indentation at all: the content rules read
   * an all-caps line with a line under it as a cue and its speech. An all-caps
   * `SUPER: <card>` that wraps is exactly that shape.
   */
  const flush = (card: string[]): Uint8Array => utf8([
    'Scene 1 - Day 1 - Harbour Office - Morning',
    '',
    'VESNA sits behind a desk stacked with ledgers, in a grey wool cardigan.',
    '',
    'VESNA',
    'We open at nine. It is ten past.',
    '',
    'DUBROV',
    'The tide does not keep office hours.',
    '',
    ...card,
    '',
    'He drops a wet canvas bag on the ledgers.',
    '',
    'Scene 2 - Day 1 - Harbour Wall - Night',
    '',
    'DUBROV walks the wall with a lamp, in an oilskin coat.',
    '',
    'DUBROV',
    'Nobody told me it was sold.',
    '',
    'VESNA',
    'Nobody tells the harbour anything.',
    '',
  ].join('\n'));

  it('`SUPER: <card>` wrapped onto a second line is not a cast member', async () => {
    const r = await parseScreenplay(flush(['SUPER: THREE MONTHS LATER. THE HARBOUR OFFICE IS', 'UNDER NEW OWNERSHIP.']));
    expectRealCast(r);
    expect(roster(r)).toEqual(['DUBROV', 'VESNA']);
  });

  it('`TITLE CARD: <card>` likewise', async () => {
    const r = await parseScreenplay(flush(['TITLE CARD: PART TWO. THE HARBOUR OFFICE UNDER NEW', 'OWNERSHIP.']));
    expectRealCast(r);
    expect(roster(r)).toEqual(['DUBROV', 'VESNA']);
  });
});
