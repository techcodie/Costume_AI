import { describe, expect, it } from 'vitest';
import { slugSceneKeywordV1 } from '../../src/rules/slugSceneKeyword.js';
import { ctx, line } from './helpers.js';

describe('slug.scenekeyword.v1', () => {
  it('strips the keyword and number into displayNumber', () => {
    const m = slugSceneKeywordV1.test(ctx(line('SCENE 12 - RAILWAY STATION - DAY')));
    expect(m?.displayNumber).toBe('12');
    expect(m?.slug).toBe('RAILWAY STATION - DAY');
    expect(m?.intExt).toBeNull();
  });

  it('handles the hybrid form: keyword stripped, INT/EXT kept in the slug', () => {
    const m = slugSceneKeywordV1.test(ctx(line('SCENE 12 - INT. RAILWAY STATION - DAY')));
    expect(m?.displayNumber).toBe('12');
    expect(m?.slug).toBe('INT. RAILWAY STATION - DAY');
    expect(m?.intExt).toBe('INT');
  });

  it('leaves intExt null on a keyword heading that has none', () => {
    expect(slugSceneKeywordV1.test(ctx(line('SCENE 15 - CHANDNI CHOWK - NIGHT')))?.intExt).toBeNull();
  });

  it('accepts a caseless location', () => {
    const m = slugSceneKeywordV1.test(ctx(line('SCENE 3 - रुक्मिणी का घर - NIGHT')));
    expect(m?.slug).toBe('रुक्मिणी का घर - NIGHT');
  });

  it('accepts a lettered insert number', () => {
    expect(slugSceneKeywordV1.test(ctx(line('SCENE 12A - GODOWN - DAY')))?.displayNumber).toBe('12A');
  });

  it('rejects the keyword with nothing after it', () => {
    expect(slugSceneKeywordV1.test(ctx(line('SCENE 12')))).toBeNull();
  });
});
