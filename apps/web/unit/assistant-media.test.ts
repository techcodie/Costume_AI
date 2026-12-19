/**
 * WHAT AN ANSWER BRINGS BESIDE ITS WORDS (lib/assistant-media.ts): the words Talk says, and the quoted notes'
 * pictures arranged under the source that quotes each note. A picture is found by its note and its sha256, never
 * by its place; one the page cannot read, or one whose note no source names, is counted and said, never dropped.
 */
import { describe, expect, it } from 'vitest';

import type { AssistantPicture } from '../lib/assistant-contract';
import { isAssistantPicture, mediaLine, mediaOf, NO_MEDIA, PICTURES_MISSING, pictureKey, pictureName, pictureUrl, unreadableLine } from '../lib/assistant-media';

const sha = (c: string): string => c.repeat(64);
const NOTE = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';
const pic = (itemId: string, c: string, position: number, caption: string | null = null): AssistantPicture => ({ itemId, sha256: sha(c), position, caption });
const sources = [
  { n: 1, title: 'Kurta fit note', itemId: NOTE },
  { n: 2, title: 'Your file: brief.pdf', itemId: null },
  { n: 3, title: 'Saree drape note', itemId: OTHER },
];

describe('a reply’s media', () => {
  it('puts each note’s pictures under the source that quotes it, in the admin’s order', () => {
    const m = mediaOf({ pictures: [pic(OTHER, 'c', 0), pic(NOTE, 'b', 1, 'Back'), pic(NOTE, 'a', 0, 'Front')] }, sources);
    expect(m.bySource.map((g) => [g.n, g.title, g.pictures.map((p) => p.caption ?? p.sha256.slice(0, 1))])).toEqual([
      [1, 'Kurta fit note', ['Front', 'Back']],
      [3, 'Saree drape note', ['c']],
    ]);
    expect(m.unreadable).toBe(0);
    expect(m.spoken).toBeNull();
  });

  it('a note quoted twice (a PDF from two pages) shows its pictures once, under its first source', () => {
    const twice = [{ n: 1, title: 'Fit note', itemId: NOTE }, { n: 2, title: 'Fit note', itemId: NOTE }];
    const m = mediaOf({ pictures: [pic(NOTE, 'a', 0)] }, [...twice].reverse());
    expect(m.bySource.map((g) => g.n)).toEqual([1]);
  });

  it('reads the words Talk says', () => {
    expect(mediaOf({ spoken: { text: 'A kurta is a long tunic.' } }, sources).spoken).toBe('A kurta is a long tunic.');
    expect(mediaOf({ spoken: 'not the shape' }, sources).spoken).toBeNull();
  });

  it('counts, and never shows, a picture it cannot read and one no source names', () => {
    const m = mediaOf({ pictures: [pic(NOTE, 'a', 0), { itemId: NOTE, sha256: 'cms/abc', position: 1, caption: null }, pic('33333333-3333-4333-8333-333333333333', 'd', 0)] }, sources);
    expect(m.bySource.flatMap((g) => g.pictures.map(pictureKey))).toEqual([`${NOTE}:${sha('a')}`]);
    expect(m.unreadable).toBe(2);
    expect(unreadableLine(m.unreadable)).toBe('2 pictures for this answer could not be shown.');
  });

  it('a repeat is drawn once and is not a picture that could not be shown: every picture it names was shown', () => {
    const m = mediaOf({ pictures: [pic(NOTE, 'a', 0), pic(NOTE, 'a', 2)] }, sources);
    expect(m.bySource.flatMap((g) => g.pictures.map(pictureKey))).toEqual([`${NOTE}:${sha('a')}`]);
    expect(m.unreadable).toBe(0);
    expect(mediaLine(m)).toBeNull();
  });

  it('pictures that are not a list are missing, with no count: nothing counted them', () => {
    for (const raw of ['many', null, { count: 3 }, 7]) {
      const m = mediaOf({ pictures: raw }, sources);
      expect([m.missing, m.unreadable, m.bySource]).toEqual([true, 0, []]);
      expect(mediaLine(m)).toBe(PICTURES_MISSING);
    }
  });

  it('says so when the API could not read the pictures at all, rather than looking like an answer without any', () => {
    const m = mediaOf({ picturesMissing: true }, sources);
    expect([m.missing, m.bySource, m.unreadable]).toEqual([true, [], 0]);
    expect(mediaLine(m)).toBe(PICTURES_MISSING);
    expect(mediaLine({ missing: false, unreadable: 2 })).toBe('2 pictures for this answer could not be shown.');
    expect(mediaLine(NO_MEDIA)).toBeNull();
    // Only the contract's own true: anything else is not a claim that pictures are missing.
    expect(mediaOf({ picturesMissing: 'yes' }, sources).missing).toBe(false);
  });

  it('a reply with no media has none, and says nothing about it', () => {
    expect(mediaOf({ kind: 'answer' }, sources)).toEqual(NO_MEDIA);
    expect(mediaOf(null, sources)).toEqual(NO_MEDIA);
    expect(unreadableLine(0)).toBeNull();
    expect(unreadableLine(1)).toBe('1 picture for this answer could not be shown.');
  });
});

describe('a picture', () => {
  it('is named by its caption, else by the note it is from', () => {
    expect(pictureName({ caption: 'Front of the kurta' }, 'Kurta fit note')).toBe('Front of the kurta');
    expect(pictureName({ caption: null }, 'Kurta fit note')).toBe('Picture from Kurta fit note');
    expect(pictureName({ caption: '   ' }, 'Kurta fit note')).toBe('Picture from Kurta fit note');
  });

  it('is shown at its permanent address, and known by its note and its bytes', () => {
    expect(pictureUrl(sha('a'))).toBe(`/api/cms-image/${sha('a')}`);
    expect(pictureKey(pic(NOTE, 'a', 3))).toBe(pictureKey(pic(NOTE, 'a', 0)));
    expect(pictureKey(pic(NOTE, 'a', 0))).not.toBe(pictureKey(pic(OTHER, 'a', 0)));
  });

  it('is refused by the guard when any field is the wrong shape', () => {
    expect(isAssistantPicture(pic(NOTE, 'a', 0, 'x'))).toBe(true);
    for (const bad of [{ ...pic(NOTE, 'a', 0), position: -1 }, { ...pic(NOTE, 'a', 0), position: 1.5 }, { ...pic(NOTE, 'a', 0), caption: 3 },
      { ...pic(NOTE, 'a', 0), sha256: sha('A') }, { sha256: sha('a'), position: 0, caption: null }]) {
      expect(isAssistantPicture(bad)).toBe(false);
    }
  });
});
