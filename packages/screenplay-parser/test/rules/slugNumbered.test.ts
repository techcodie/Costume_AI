import { describe, expect, it } from 'vitest';
import { slugNumberedV1 } from '../../src/rules/slugNumbered.js';
import { ctx, line, MARGINS } from './helpers.js';

describe('slug.numbered.v1', () => {
  it('matches a numbered all-caps heading', () => {
    const m = slugNumberedV1.test(ctx(line('45  INT. FOUNDRY - PATTERN SHOP - DAY  45')));
    expect(m?.displayNumber).toBe('45');
    expect(m?.slug).toBe('INT. FOUNDRY - PATTERN SHOP - DAY');
  });

  it('recognises an OMITTED slot as a numbered scene with no location', () => {
    const m = slugNumberedV1.test(ctx(line('47  OMITTED  47')));
    expect(m?.slug).toBe('OMITTED');
    expect(m?.displayNumber).toBe('47');
  });

  it('rejects a sentence-case numbered line — the list-item false positive', () => {
    expect(slugNumberedV1.test(ctx(line('12. The committee met on Tuesday')))).toBeNull();
  });

  it('rejects a numbered line away from the action margin', () => {
    const target = line('12. WAR ROOM', { x: 158.4 });
    expect(slugNumberedV1.test(ctx(target, { margins: MARGINS }))).toBeNull();
  });

  it('requires a blank line above when there is no geometry', () => {
    const above = line('Preceding action.', { blankBefore: 0 });
    const target = line('12. WAR ROOM', { blankBefore: 0 });
    const lines = [above, target, line('Action.', { blankBefore: 0 })];
    expect(slugNumberedV1.test(ctx(target, { lines }))).toBeNull();
    expect(slugNumberedV1.test(ctx(line('12. WAR ROOM', { blankBefore: 1 })))).not.toBeNull();
  });

  it('accepts the FIRST line of a document, which can never have a blank above', () => {
    const target = line('12. WAR ROOM', { blankBefore: 0 });
    const lines = [target, line('Action follows.', { blankBefore: 1 })];
    expect(slugNumberedV1.test(ctx(target, { lines }))).not.toBeNull();
  });

  it('rejects a location shorter than three characters', () => {
    expect(slugNumberedV1.test(ctx(line('12. AB')))).toBeNull();
  });
});
