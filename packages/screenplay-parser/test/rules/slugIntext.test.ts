import { describe, expect, it } from 'vitest';
import { slugIntextV1 } from '../../src/rules/slugIntext.js';
import { ctx, line, MARGINS } from './helpers.js';

describe('slug.intext.v1', () => {
  it('matches a plain heading and preserves it verbatim', () => {
    const m = slugIntextV1.test(ctx(line('INT. WAR ROOM - NIGHT')));
    expect(m?.slug).toBe('INT. WAR ROOM - NIGHT');
    expect(m?.intExt).toBe('INT');
    expect(m?.displayNumber).toBeNull();
  });

  it('preserves title case rather than shouting it back', () => {
    expect(slugIntextV1.test(ctx(line('Int. War Room - Night')))?.slug).toBe('Int. War Room - Night');
  });

  it.each([
    ['I/E. KEEPER\'S COTTAGE - DAY', 'INT/EXT'],
    ['INT./EXT. SUPPLY BOAT - DAY', 'INT/EXT'],
    ['EXT./INT. LIGHTHOUSE - GALLERY - DUSK', 'INT/EXT'],
    ['INT/EXT. LANDROVER - NIGHT', 'INT/EXT'],
    ['EST. THE LIGHTHOUSE - DAWN', 'EST'],
    ['EXT. ROCK BANK - DAWN', 'EXT'],
  ])('folds %s to %s', (text, expected) => {
    expect(slugIntextV1.test(ctx(line(text)))?.intExt).toBe(expected);
  });

  it('takes the scene number from either margin and strips both', () => {
    const m = slugIntextV1.test(ctx(line('12  INT. HOUSE - DAY  12')));
    expect(m?.displayNumber).toBe('12');
    expect(m?.slug).toBe('INT. HOUSE - DAY');
  });

  it('rejects a line whose two margin numbers disagree', () => {
    // Not a heading: a table row that happens to start and end with a digit.
    expect(slugIntextV1.test(ctx(line('12  INT. HOUSE - DAY  47')))).toBeNull();
  });

  it('does not match INTERIOR, which merely starts with INT', () => {
    expect(slugIntextV1.test(ctx(line("INTERIOR decoration was never this family's concern.")))).toBeNull();
  });

  it('does not match a heading quoted inside dialogue at the dialogue margin', () => {
    const target = line('INT. THE HOUSE - NIGHT', { x: 72 });
    expect(slugIntextV1.test(ctx(target, { margins: MARGINS }))).toBeNull();
  });
});
