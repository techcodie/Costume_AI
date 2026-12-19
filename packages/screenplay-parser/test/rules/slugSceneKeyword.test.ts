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

  // Indian scripts abbreviate the keyword: `Sc. 2`, `SC 4.`, `Sc. 6 –`.
  it.each([
    ['Sc. 2 EXT. QUAY - DAWN', '2', 'EXT. QUAY - DAWN', 'EXT'],
    ['SC 4. INT. HARBOUR OFFICE - DAY', '4', 'INT. HARBOUR OFFICE - DAY', 'INT'],
    ['Sc. 6 \u2013 INT. HARBOUR OFFICE - NIGHT', '6', 'INT. HARBOUR OFFICE - NIGHT', 'INT'],
    ['SC. 12A - GODOWN - DAY', '12A', 'GODOWN - DAY', null],
  ])('reads the abbreviated keyword in %s', (text, number, slug, intExt) => {
    const m = slugSceneKeywordV1.test(ctx(line(text)));
    expect(m?.displayNumber).toBe(number);
    expect(m?.slug).toBe(slug);
    expect(m?.intExt ?? null).toBe(intExt);
  });

  it.each(['SCREAMS 3 TIMES AND RUNS', 'Scaffold 2 is down.', 'SCENIC 4 - VIEW'])(
    'does not read a word that merely starts with SC: %s',
    (text) => {
      expect(slugSceneKeywordV1.test(ctx(line(text)))).toBeNull();
    },
  );

  describe('SCENE <n> typed alone on the line ABOVE its heading', () => {
    const keyword = line('SCENE 1', { index: 0 });
    const heading = line('INT. HARBOUR OFFICE \u2013 NIGHT', { index: 1, blankBefore: 0 });
    const action = line('VESNA files a manifest.', { index: 2 });

    it('numbers the heading below it: the scene starts at the keyword, the slug is the next line', () => {
      const m = slugSceneKeywordV1.test(ctx(keyword, { lines: [keyword, heading, action] }));
      expect(m?.displayNumber).toBe('1');
      expect(m?.slug).toBe('INT. HARBOUR OFFICE \u2013 NIGHT');
      expect(m?.intExt).toBe('INT');
      expect(m?.headingLine).toBe(1);
    });

    it('works with the abbreviation too', () => {
      const sc = line('Sc. 3', { index: 0 });
      const m = slugSceneKeywordV1.test(ctx(sc, { lines: [sc, heading, action] }));
      expect(m?.displayNumber).toBe('3');
      expect(m?.headingLine).toBe(1);
    });

    it('steps over page furniture between the two (a page break)', () => {
      const furniture = line('2.', { index: 1, type: 'page_furniture' });
      const below = { ...heading, index: 2 };
      const m = slugSceneKeywordV1.test(ctx(keyword, { lines: [keyword, furniture, below, action] }));
      expect(m?.headingLine).toBe(2);
    });

    it('refuses when the next line is not a heading — a stage play prints SCENE 1 above a direction', () => {
      const direction = line("(A tailor's shop. Evening.)", { index: 1 });
      expect(slugSceneKeywordV1.test(ctx(keyword, { lines: [keyword, direction] }))).toBeNull();
    });

    it('refuses when the next line is the keyword heading of another scene', () => {
      const next = line('SCENE 2 - INT. HARBOUR OFFICE - DAY', { index: 1 });
      expect(slugSceneKeywordV1.test(ctx(keyword, { lines: [keyword, next] }))).toBeNull();
    });

    it('refuses at the end of the document', () => {
      expect(slugSceneKeywordV1.test(ctx(keyword, { lines: [keyword] }))).toBeNull();
    });
  });
});
