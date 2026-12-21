/**
 * THE LOOK STUDIO'S GARMENTS (routes/look-studio.ts `wardrobeFrom`): a costume's current look, listed once per thing
 * drawn, with the newest garment picture of each — found under the entry's unit or its label, since the costume
 * page's route stores whichever it was sent. Pure: no database. The two reads that feed it are covered by
 * look-studio.test.ts.
 */
import { describe, expect, it } from 'vitest';

import { wardrobeFrom, type WardrobePicture } from '../src/routes/look-studio.js';

const COAT_COSTUME = `c:vesna:p:${'4d'.repeat(16)}`;
const OTHER_COSTUME = `c:dragutin:p:${'5e'.repeat(16)}`;
const pic = (id: string, item: string, at: string, costumeKey = COAT_COSTUME, changed: string[] = []): WardrobePicture =>
  ({ id, costume_key: costumeKey, item, model: 'gpt-image-2', created_at: at, points_changed: changed });

describe('wardrobeFrom', () => {
  it('lists each entry once, by what is drawn, in the look\'s own order', () => {
    const w = wardrobeFrom([{ costume_key: COAT_COSTUME, items: [
      { item: 'long oilskin coat', layer: 'outer' }, { item: 'rubber boots' }, { item: 'long oilskin coat' },
    ] }], []);
    expect(w.get(COAT_COSTUME)).toEqual([
      { item: 'long oilskin coat', label: 'long oilskin coat', picture: null },
      { item: 'rubber boots', label: 'rubber boots', picture: null },
    ]);
  });

  it('an entry naming a choice is drawn as its unit and read as written', () => {
    const w = wardrobeFrom([{ costume_key: COAT_COSTUME, items: [{ item: 'purse or clutch' }] }], []);
    expect(w.get(COAT_COSTUME)).toEqual([{ item: 'purse', label: 'purse or clutch', picture: null }]);
  });

  it('the newest picture wins, by time and then by id, whether it was stored under the unit or the label', () => {
    const w = wardrobeFrom([{ costume_key: COAT_COSTUME, items: [{ item: 'purse or clutch' }, { item: 'rubber boots' }] }], [
      pic('a1', 'purse', '2026-12-01T10:00:00+00:00'),
      pic('a2', 'purse or clutch', '2026-12-02T10:00:00+00:00'),
      pic('b1', 'rubber boots', '2026-12-03T10:00:00+00:00'),
      pic('b2', 'rubber boots', '2026-12-03T10:00:00+00:00'),
      pic('b0', 'rubber boots', '2026-12-04T09:00:00+00:00'),
    ]);
    expect(w.get(COAT_COSTUME)?.map((g) => [g.item, g.picture?.id ?? null])).toEqual([['purse', 'a2'], ['rubber boots', 'b0']]);
    const tie = wardrobeFrom([{ costume_key: COAT_COSTUME, items: [{ item: 'rubber boots' }] }], [
      pic('b1', 'rubber boots', '2026-12-03T10:00:00+00:00'), pic('b2', 'rubber boots', '2026-12-03T10:00:00+00:00'),
    ]);
    expect(tie.get(COAT_COSTUME)?.[0]?.picture?.id).toBe('b2');
  });

  it('a picture belongs to its own costume: the same garment in another costume is not shown here', () => {
    const w = wardrobeFrom([
      { costume_key: COAT_COSTUME, items: [{ item: 'rubber boots' }] },
      { costume_key: OTHER_COSTUME, items: [{ item: 'rubber boots' }] },
    ], [pic('x', 'rubber boots', '2026-12-03T10:00:00+00:00', OTHER_COSTUME)]);
    expect(w.get(COAT_COSTUME)?.[0]?.picture).toBeNull();
    expect(w.get(OTHER_COSTUME)?.[0]?.picture).toEqual({ id: 'x', model: 'gpt-image-2', createdAt: '2026-12-03T10:00:00+00:00', pointsChanged: [] });
  });

  it('the picture carries which of its prompt points a person changed (0239), so its caption can say so', () => {
    const w = wardrobeFrom([{ costume_key: COAT_COSTUME, items: [{ item: 'rubber boots' }] }], [
      pic('y', 'rubber boots', '2026-12-05T10:00:00+00:00', COAT_COSTUME, ['garment', 'chosen']),
    ]);
    expect(w.get(COAT_COSTUME)?.[0]?.picture?.pointsChanged).toEqual(['garment', 'chosen']);
  });

  it('a costume with no look has no entry at all, rather than an empty one', () => {
    const w = wardrobeFrom([], [pic('x', 'rubber boots', '2026-12-03T10:00:00+00:00')]);
    expect(w.size).toBe(0);
  });
});
